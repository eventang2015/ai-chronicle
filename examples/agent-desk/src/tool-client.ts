import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join } from "node:path";
import { Inference } from "./inference";
import {
  allowed,
  checkCatalog,
  descriptions,
  parseChoice,
  results,
  type Flow,
  type Tool,
} from "./tool-contract";

export class StepError extends Error {
  constructor(readonly stage: string) {
    super("step failed");
  }
}
export async function callStep(f: Flow, inference: Inference) {
  let stage = "connect";
  const client = new Client({ name: "agent-desk", version: "3.4.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(__dirname, "tool-server.js")],
    env: {
      SHOP: f.tenant,
      JOB: f.id,
      LEASE: f.lease,
      DESK_TOOL: process.env.DESK_TOOL!,
    },
    stderr: "ignore",
    maxBufferSize: 65536,
  });
  try {
    await client.connect(transport, { timeout: 5000 });
    stage = "discovery";
    const catalog = await client.listTools({}, { timeout: 4000 });
    if (catalog.nextCursor) throw Error("unexpected page");
    const names = checkCatalog(catalog.tools);
    const available = allowed(f).filter((n) => names.includes(n));
    if (!available.length) throw Error("empty action set");
    let tool: Tool = available[0],
      model = "policy";
    if (available.length > 1) {
      stage = "model";
      const plan = await inference.draft({
        tenant: f.tenant,
        plan: true,
        route: f.goal === "track" ? "fast" : "quality",
        subject:
          f.goal === "track"
            ? "先确认包裹物流进度，再核对商品"
            : "先核对订单商品，再确认破损售后签收条件",
        manual: available
          .map((key) => key + " " + descriptions[key])
          .join("；"),
      });
      stage = "plan_validation";
      tool = parseChoice(plan.text, available);
      model = plan.model;
    }
    stage = "call";
    const answer = await client.callTool(
      { name: tool, arguments: { orderId: f.order_id } },
      undefined,
      { timeout: 5000 },
    );
    stage = "tool";
    if (answer.isError) throw Error("tool error");
    stage = "result_validation";
    const fact = results[tool].parse(answer.structuredContent);
    return { tool, model, catalog: names, fact };
  } catch {
    throw new StepError(stage);
  } finally {
    await client.close();
  }
}
