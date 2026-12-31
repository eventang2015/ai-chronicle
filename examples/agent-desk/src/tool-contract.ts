import { z } from "zod";
export const reads = ["order_get", "shipping_get"] as const;
export const tools = [...reads, "return_apply"] as const;
export type Tool = (typeof tools)[number];
export const descriptions = {
  order_get: "查询商品与订单信息",
  shipping_get: "查询物流单号和签收进度",
  return_apply: "登记已审批的破损售后申请",
};
export const args = { orderId: z.string().regex(/^O[0-9]{3}$/) };
export const results = {
  order_get: z.object({ item: z.string().min(1).max(64) }).strict(),
  shipping_get: z
    .object({
      tracking: z.string().min(1).max(64),
      shipping: z.enum(["moving", "delivered"]),
    })
    .strict(),
  return_apply: z
    .object({ receipt: z.string().uuid(), existing: z.boolean() })
    .strict(),
};
export type Facts = { [K in Tool]?: z.infer<(typeof results)[K]> };
export type Flow = {
  tenant: string;
  id: string;
  actor: string;
  order_id: string;
  goal: "track" | "damage";
  state: string;
  facts: Facts;
  rev: number;
  reviewer: string | null;
  attempts: number;
  lease: string;
  trace: unknown[];
};
export function allowed(
  f: Pick<Flow, "state" | "facts" | "reviewer" | "actor" | "goal">,
): Tool[] {
  if (f.state === "lookup") return reads.filter((k) => !f.facts[k]);
  if (
    f.state === "approved" &&
    f.goal === "damage" &&
    f.reviewer &&
    f.actor !== f.reviewer &&
    f.facts.order_get &&
    f.facts.shipping_get?.shipping === "delivered"
  )
    return ["return_apply"];
  return [];
}
export { after } from "./tool-state";
export function parseChoice(raw: string, candidates: Tool[]) {
  const { tool } = z
    .object({ tool: z.enum(reads) })
    .strict()
    .parse(JSON.parse(raw));
  if (!candidates.includes(tool)) throw Error("not available");
  return tool;
}
export function checkCatalog(
  catalog: {
    name: string;
    inputSchema: { properties?: Record<string, unknown>; required?: string[] };
  }[],
) {
  if (
    catalog.length !== tools.length ||
    new Set(catalog.map((t) => t.name)).size !== tools.length
  )
    throw Error("catalog size");
  for (const key of tools) {
    const s = catalog.find((t) => t.name === key)?.inputSchema;
    if (
      !s ||
      s.required?.join() !== "orderId" ||
      Object.keys(s.properties ?? {}).join() !== "orderId" ||
      (s.properties?.orderId as { type?: string })?.type !== "string"
    )
      throw Error("catalog drift");
  }
  return tools;
}
