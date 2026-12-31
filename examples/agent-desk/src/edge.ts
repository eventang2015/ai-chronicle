import { Fault } from "./frames";
export const unified = process.env.DESK_UNIFIED === "1";
export function edgeHeaders(tenant?: string): Record<string, string> {
  if (!unified) return {};
  if (!tenant || !["A", "B"].includes(tenant) || !process.env.DESK_EDGE_KEY)
    throw new Fault(403);
  return { "X-Desk-Tenant": tenant, "X-Desk-Key": process.env.DESK_EDGE_KEY };
}
export async function edgeJson(
  path: "embed" | "rerank",
  tenant: string,
  body: object,
) {
  const response = await fetch("http://gateway:8081/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...edgeHeaders(tenant) },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(path === "embed" ? 6000 : 10000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Fault(
      response.status === 429 ? 429 : response.status === 403 ? 403 : 502,
    );
  }
  return response.json();
}
