import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { postgres, within } from "./db";
import {
  args,
  allowed,
  tools,
  descriptions,
  type Flow,
  type Tool,
} from "./tool-contract";
const { SHOP, JOB, LEASE, DESK_TOOL } = process.env;
if (!SHOP || !["A", "B"].includes(SHOP) || !JOB || !LEASE || !DESK_TOOL)
  throw Error("missing binding");
const db = postgres("db", DESK_TOOL, [SHOP], "desk_tool");
const server = new McpServer({ name: "desk-orders", version: "3.4.0" });
async function invoke(name: Tool, orderId: string) {
  return within(db, SHOP!, async (q) => {
    const [f] = await q<Flow>(
      "SELECT * FROM tool_flows WHERE tenant=$1 AND id=$2 AND lease=$3 AND due>clock_timestamp() FOR SHARE",
      [SHOP, JOB, LEASE],
    );
    if (!f || f.order_id !== orderId || !allowed(f).includes(name))
      throw Error("scope");
    const member = async (actor: string | null, role: string) =>
      (
        await q(
          "SELECT 1 FROM members WHERE tenant=$1 AND actor=$2 AND role=$3 AND enabled FOR SHARE",
          [SHOP, actor, role],
        )
      ).length === 1;
    if (!(await member(f.actor, "agent"))) throw Error("disabled");
    const [o] = await q<{ item: string; tracking: string; shipping: string }>(
      "SELECT item,tracking,shipping FROM shop_orders WHERE tenant=$1 AND order_id=$2 FOR SHARE",
      [SHOP, orderId],
    );
    if (name === "order_get") return { item: o.item };
    if (name === "shipping_get")
      return { tracking: o.tracking, shipping: o.shipping };
    if (
      !(await member(f.reviewer, "reviewer")) ||
      o.shipping !== "delivered" ||
      o.item !== f.facts.order_get?.item ||
      o.tracking !== f.facts.shipping_get?.tracking
    )
      throw Error("review stale");
    const [created] = await q<{ receipt: string }>(
      "INSERT INTO return_requests(tenant,order_id,flow_id) VALUES($1,$2,$3) ON CONFLICT (tenant,order_id) DO NOTHING RETURNING receipt",
      [SHOP, orderId, JOB],
    );
    const [receipt] = created
      ? [created]
      : await q<{ receipt: string }>(
          "SELECT receipt FROM return_requests WHERE tenant=$1 AND order_id=$2",
          [SHOP, orderId],
        );
    return { receipt: receipt.receipt, existing: !created };
  });
}
for (const name of tools) {
  server.registerTool(
    name,
    { description: descriptions[name], inputSchema: args },
    async ({ orderId }) => {
      try {
        const result = await invoke(name, orderId);
        return {
          structuredContent: result,
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch {
        return {
          isError: true,
          content: [{ type: "text", text: "tool refused or unavailable" }],
        };
      }
    },
  );
}
process.stdin.once("end", () => void db.close());
server.connect(new StdioServerTransport()).catch(() => {
  process.exitCode = 1;
  process.stdin.destroy();
  void db.close();
});
