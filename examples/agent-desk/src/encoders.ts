import { edgeJson, unified } from "./edge";
import { type Chunk, material, encoder } from "./documents";
async function post(url: string, body: object, ms: number) {
  const r = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) {
    await r.body?.cancel();
    throw Error("encoder HTTP " + r.status);
  }
  return r.json();
}
export function validateVector(v: unknown): number[] {
  if (
    !Array.isArray(v) ||
    v.length !== 512 ||
    !v.every(Number.isFinite) ||
    Math.hypot(...v) < 1e-8
  )
    throw Error("invalid embedding");
  return v;
}
export async function embed(text: string, isQuery = false, tenant = "") {
  if (unified) {
    const data = await edgeJson("embed", tenant, {
      text,
      isQuery,
      space: encoder,
    });
    if (data.space !== encoder) throw Error("incompatible embedding");
    return validateVector(data.vector);
  }
  const input = isQuery
    ? "为这个句子生成表示以用于检索相关文章：" + text
    : text;
  const response = await post(
    "http://embed:8080/v1/embeddings",
    { model: "bge-small-zh", input },
    4000,
  );
  return validateVector(response.data?.[0]?.embedding);
}
export function unpack(
  rows: { index: number; relevance_score: number }[],
  count: number,
) {
  if (!Array.isArray(rows) || rows.length !== count)
    throw Error("incomplete ranking");
  const scores = new Map<number, number>();
  for (const { index, relevance_score } of rows) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= count ||
      scores.has(index) ||
      !Number.isFinite(relevance_score)
    )
      throw Error("invalid ranking");
    scores.set(index, relevance_score);
  }
  return scores;
}
export async function rerank(query: string, chunks: Chunk[], tenant = "") {
  if (!chunks.length) return new Map<number, number>();
  if (unified) {
    const profile = process.env.DESK_RANK_MODEL || "bge-reranker";
    const data = await edgeJson("rerank", tenant, {
      query,
      documents: chunks.map(material),
      profile,
    });
    if (data.profile !== profile) throw Error("wrong rerank profile");
    return unpack(data.results, chunks.length);
  }
  const response = await post(
    "http://rerank:8080/v1/rerank",
    { model: "bge-reranker", query, documents: chunks.map(material) },
    8000,
  );
  return unpack(response.results, chunks.length);
}
