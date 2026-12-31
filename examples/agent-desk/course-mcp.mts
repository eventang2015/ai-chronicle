import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
const server = new McpServer({ name: "parcel", version: "1.0.0" });
server.registerTool(
  "track",
  { description: "查询教学包裹", inputSchema: { id: z.literal("T1") } },
  async ({ id }) => ({ content: [{ type: "text", text: id + " 已签收" }] }),
);
const client = new Client({ name: "desk", version: "1.0.0" });
const [a, b] = InMemoryTransport.createLinkedPair();
try {
  await server.connect(a);
  await client.connect(b);
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((t) => t.name),
    ["track"],
  );
  const result = await client.callTool({
    name: tools[0].name,
    arguments: { id: "T1" },
  });
  assert.deepEqual(result.content, [{ type: "text", text: "T1 已签收" }]);
  console.log("MCP", tools[0].name, result.content);
} finally {
  await client.close();
  await server.close();
}
