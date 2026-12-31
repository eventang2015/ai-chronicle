import {
  Annotation,
  StateGraph,
  START,
  END,
  interrupt,
  Command,
  type BaseCheckpointSaver,
} from "@langchain/langgraph";
import { nextRead, resumeMode } from "./graph-route";
import type { Facts, Flow, Tool } from "./tool-contract";

type Event = { node: string; tool?: Tool; model?: string; decision?: string };
type Evidence = { ref: string; line: number; body: string };
type Outcome = "running" | "done" | "blocked" | "rejected";
const State = Annotation.Root({
  goal: Annotation<Flow["goal"]>(),
  snapshot: Annotation<string>(),
  facts: Annotation<Facts>(),
  evidence: Annotation<Evidence[]>(),
  draft: Annotation<string>(),
  outcome: Annotation<Outcome>(),
  events: Annotation<Event[]>({
    reducer: (old, delta) => old.concat(delta),
    default: () => [],
  }),
});
export type DeskState = typeof State.State;
export type Decision = "approved" | "rejected";
export interface GraphPorts {
  read(facts: Facts): Promise<{ tool: Tool; model: string; fact: unknown }>;
  retrieve(snapshot: string): Promise<Evidence[]>;
  draft(manual: string): Promise<{ model: string; text: string }>;
  apply(): Promise<NonNullable<Facts["return_apply"]>>;
}
export function compileDesk(ports: GraphPorts, saver: BaseCheckpointSaver) {
  const route = (s: DeskState) =>
    nextRead(
      s.goal,
      Boolean(s.facts.order_get),
      s.facts.shipping_get?.shipping,
    );
  return new StateGraph(State)
    .addNode("read", async (s) => {
      const { tool, model, fact } = await ports.read(s.facts);
      if (tool === "return_apply" || s.facts[tool])
        throw Error("unexpected read");
      return {
        facts: { ...s.facts, [tool]: fact },
        events: [{ node: "read", tool, model }],
      };
    })
    .addNode("retrieve", async (s) => {
      const evidence = await ports.retrieve(s.snapshot);
      return { evidence, events: [{ node: "retrieve" }] };
    })
    .addNode("compose", async (s) => {
      const { text, model } = await ports.draft(
        s.evidence.map((x) => x.body).join("\n"),
      );
      return { draft: text, events: [{ node: "compose", model }] };
    })
    .addNode("human", (s) => {
      // This node restarts on resume. No inference, registration or notification here.
      const decision = interrupt({
        kind: "damage",
        facts: s.facts,
        snapshot: s.snapshot,
        refs: s.evidence.map((x) => x.ref),
        draft: s.draft,
      });
      if (decision !== "approved" && decision !== "rejected")
        throw Error("invalid review");
      return {
        outcome:
          decision === "approved"
            ? ("running" as const)
            : ("rejected" as const),
        events: [{ node: "human", decision }],
      };
    })
    .addNode("apply", async (s) => {
      const proof = await ports.apply();
      return {
        facts: { ...s.facts, return_apply: proof },
        outcome: "done" as const,
        events: [{ node: "apply", tool: "return_apply" as const }],
      };
    })
    .addNode("stop", (s) => ({
      outcome: route(s) === "done" ? ("done" as const) : ("blocked" as const),
      events: [{ node: "stop" }],
    }))
    .addEdge(START, "read")
    .addConditionalEdges("read", route, {
      read: "read",
      done: "stop",
      blocked: "stop",
      retrieve: "retrieve",
    })
    .addConditionalEdges("retrieve", (s) =>
      s.evidence.length ? "compose" : "stop",
    )
    .addEdge("compose", "human")
    .addConditionalEdges("human", (s) =>
      s.outcome === "rejected" ? END : "apply",
    )
    .addEdge("apply", END)
    .addEdge("stop", END)
    .compile({ checkpointer: saver });
}
export type Binding = {
  tenant: string;
  id: string;
  goal: Flow["goal"];
  snapshot: string;
};
export function thread(job: Binding) {
  return {
    configurable: { thread_id: ["desk", "v35", job.tenant, job.id].join(":") },
    recursionLimit: 12,
    durability: "sync" as const,
  };
}
export async function advance(
  graph: ReturnType<typeof compileDesk>,
  job: Binding,
  decision?: Decision,
) {
  const cfg = thread(job);
  const before = await graph.getState(cfg);
  const exists = Boolean(before.config.configurable?.checkpoint_id);
  const waiting = before.tasks.some((t) => t.interrupts.length > 0);
  const mode = resumeMode(exists, !!before.next.length, waiting, decision);
  if (mode === "start")
    await graph.invoke(
      {
        goal: job.goal,
        snapshot: job.snapshot,
        facts: {},
        evidence: [],
        draft: "",
        outcome: "running",
      },
      cfg,
    );
  if (mode === "continue") await graph.invoke(null, cfg);
  if (mode === "resume")
    await graph.invoke(new Command({ resume: decision }), cfg);
  const latest = await graph.getState(cfg);
  const values = latest.values as DeskState;
  if (values.goal !== job.goal || values.snapshot !== job.snapshot)
    throw Error("wrong checkpoint binding");
  const paused = latest.tasks.some((t) => t.interrupts.length > 0);
  if (!paused && (latest.next.length || values.outcome === "running"))
    throw Error("unfinished graph");
  return {
    values,
    mode,
    paused,
    checkpoint: latest.config.configurable?.checkpoint_id as string,
  };
}
