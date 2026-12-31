// Run with Node 26 in examples/workflow. No provider, credentials or external tools.
import {
  createAgent,
  FakeToolCallingModel,
  tool,
  ToolMessage,
} from "langchain";
import { RunnableLambda } from "@langchain/core/runnables";
import {
  Command,
  END,
  interrupt,
  MemorySaver,
  ReducedValue,
  START,
  StateGraph,
  StateSchema,
  type GraphNode,
} from "@langchain/langgraph";
import * as z from "zod";

export const fixtures = [
  ["fast", "低额直通"],
  ["review", "人工审核"],
  ["stockout", "库存不足"],
  ["stale", "审批期间变更"],
  ["retry", "库存瞬时失败"],
  ["partial", "并行分支失败"],
  ["lost", "写后断线"],
] as const;
export type Scenario = (typeof fixtures)[number][0];
export type Decision = "approve" | "reject";
export type Receipt = { key: string; order: string; rev: number; sku: string };
export function register(db: Map<string, Receipt>, row: Receipt) {
  const old = db.get(row.key);
  if (
    old &&
    (old.order !== row.order || old.rev !== row.rev || old.sku !== row.sku)
  )
    throw Error("operation payload changed");
  if (!old) db.set(row.key, { ...row });
  return old ? "reuse" : "create";
}
export function combine(a: string[], b: string[]) {
  return [...new Set([...a, ...b])].sort();
}
const State = new StateSchema({
  order: z.string(),
  rev: z.number(),
  sku: z.string(),
  amount: z.number(),
  eligible: z.boolean().optional(),
  available: z.number().optional(),
  evidence: new ReducedValue(
    z.array(z.string()).default(() => []),
    { reducer: combine },
  ),
  branch: z.string().optional(),
  approved: z.boolean().optional(),
  result: z.string().optional(),
});
type StateNode = GraphNode<typeof State>;
const answer = z.object({ order: z.string(), eligible: z.boolean() });
const normalize = RunnableLambda.from(
  (content: string) => JSON.parse(content) as unknown,
).pipe(RunnableLambda.from((raw: unknown) => answer.parse(raw)));
class StockBusy extends Error {}
class LostReceipt extends Error {}

export async function execute(scene: Scenario, decision: Decision = "approve") {
  const thread = "exchange:" + scene;
  const config = { configurable: { thread_id: thread }, recursionLimit: 16 };
  const input = {
    order: "O17",
    sku: "M24",
    rev: 3,
    amount: scene === "review" || scene === "stale" ? 129900 : 29900,
  };
  const db = new Map<string, Receipt>();
  let currentRev = input.rev;
  const metrics = { policy: 0, stock: 0, review: 0, commit: 0, reused: 0 };
  // Tool choice is scripted. The real createAgent loop runs the tool and returns a ToolMessage.
  const policy: StateNode = async (s) => {
    metrics.policy++;
    const check = tool(
      ({ order }) => JSON.stringify({ order, eligible: order === input.order }),
      {
        name: "read_policy",
        description: "Read the exchange eligibility of this order",
        schema: z.object({ order: z.string() }),
      },
    );
    const model = new FakeToolCallingModel({
      toolCalls: [
        [{ name: "read_policy", args: { order: s.order }, id: "call1" }],
        [],
      ],
    });
    const agent = createAgent({ model, tools: [check] });
    const response = await agent.invoke(
      { messages: [{ role: "user", content: "核验订单 " + s.order }] },
      { recursionLimit: 6 },
    );
    const msg = response.messages.find((m) => m instanceof ToolMessage);
    if (!msg || msg.tool_call_id !== "call1" || typeof msg.content !== "string")
      throw Error("missing tool result");
    const fact = await normalize.invoke(msg.content);
    if (fact.order !== s.order) throw Error("wrong order");
    return { eligible: fact.eligible, evidence: ["policy:" + s.order] };
  };
  const stock: StateNode = () => {
    metrics.stock++;
    if (
      (scene === "retry" && metrics.stock === 1) ||
      (scene === "partial" && metrics.stock <= 2)
    )
      throw new StockBusy("stock busy");
    return { available: scene === "stockout" ? 0 : 1, evidence: ["stock:M24"] };
  };
  const route: StateNode = (s) => ({
    branch:
      !s.eligible || !s.available
        ? "hold"
        : s.amount >= 100000
          ? "review"
          : "commit",
  });
  const review: StateNode = (s) => {
    metrics.review++;
    const reply = z
      .object({ order: z.string(), rev: z.number(), approved: z.boolean() })
      .parse(
        interrupt({
          order: s.order,
          rev: s.rev,
          amount: s.amount,
          action: "exchange",
        }),
      );
    if (reply.order !== s.order || reply.rev !== s.rev)
      throw Error("approval mismatch");
    return { approved: reply.approved };
  };
  const commit: StateNode = (s) => {
    metrics.commit++;
    if (currentRev !== s.rev) return { result: "stale" };
    if (
      s.eligible !== true ||
      !s.available ||
      (s.amount >= 100000 && s.approved !== true)
    )
      throw Error("missing approval or evidence");
    const action = register(db, {
      order: s.order,
      rev: s.rev,
      sku: s.sku,
      key: s.order + "/v" + s.rev + "/exchange",
    });
    if (action === "reuse") metrics.reused++;
    if (scene === "lost" && metrics.commit === 1)
      throw new LostReceipt("receipt lost");
    return { result: "created" };
  };
  const saver = new MemorySaver();
  const graph = new StateGraph(State)
    .addNode("policy", policy)
    .addNode("stock", stock, {
      retryPolicy: {
        maxAttempts: 2,
        initialInterval: 1,
        jitter: false,
        retryOn: (e) => e instanceof StockBusy,
      },
    })
    .addNode("route", route)
    .addNode("review", review)
    .addNode("hold", () => ({ result: "hold" }))
    .addNode("reject", () => ({ result: "rejected" }))
    .addNode("commit", commit)
    .addEdge(START, "policy")
    .addEdge(START, "stock")
    .addEdge(["policy", "stock"], "route")
    .addConditionalEdges("route", (s) => s.branch!, {
      hold: "hold",
      review: "review",
      commit: "commit",
    })
    .addConditionalEdges("review", (s) => (s.approved ? "commit" : "reject"), {
      commit: "commit",
      reject: "reject",
    })
    .addEdge("hold", END)
    .addEdge("reject", END)
    .addEdge("commit", END)
    .compile({ checkpointer: saver });

  async function inspect() {
    const frames = [];
    for await (const snap of graph.getStateHistory(config)) {
      const step = snap.metadata?.step ?? -1;
      if (step < 0) continue;
      frames.push({ step, next: [...snap.next].sort(), values: snap.values });
    }
    return {
      frames: frames.reverse(),
      metrics: { ...metrics },
      rows: db.size,
      currentRev,
    };
  }
  let pause: "review" | "partial" | "lost" | null = null;
  try {
    const result = await graph.invoke(input, config);
    if (
      "__interrupt__" in result &&
      Array.isArray(result.__interrupt__) &&
      result.__interrupt__.length
    )
      pause = "review";
  } catch (e) {
    if (e instanceof StockBusy) pause = "partial";
    else if (e instanceof LostReceipt) pause = "lost";
    else throw e;
  }
  const before = pause ? await inspect() : null;
  if (pause === "review") {
    if (scene === "stale") currentRev++;
    const resume = {
      order: input.order,
      rev: input.rev,
      approved: decision === "approve",
    };
    await graph.invoke(new Command({ resume }), config);
  } else if (pause) {
    // A failed super-step resumes on the same thread, without a fresh business input.
    await graph.invoke(null, config);
  }
  const after = await inspect();
  const final = await graph.getState(config);
  return {
    scene,
    thread,
    pause,
    before,
    after,
    outcome: String(final.values.result),
    finished: final.next.length === 0,
  };
}
