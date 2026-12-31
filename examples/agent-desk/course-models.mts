import assert from "node:assert/strict";
const endpoints = {
  small: "desk-0.5b",
  large: "desk-1.5b",
  embed: "bge-small-zh",
  rerank: "bge-reranker",
};
type Service = keyof typeof endpoints;
async function ready(host: Service) {
  for (let t = 0; t < 90; t++) {
    try {
      const r = await fetch("http://" + host + ":8080/health", {
        signal: AbortSignal.timeout(1800),
      });
      await r.body?.cancel();
      if (r.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw Error("服务未就绪 " + host);
}
async function post(host: Service, path: string, data: object) {
  const response = await fetch("http://" + host + ":8080/v1/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ model: endpoints[host], ...data }),
  });
  if (!response.ok) throw Error(host + " " + response.status);
  return response.json();
}
type Message = { role: "system" | "user" | "assistant"; content: string };
async function chat(model: "small" | "large", messages: Message[]) {
  const data = await post(model, "chat/completions", {
    messages,
    max_tokens: 80,
    temperature: 0,
    stream: false,
  });
  const answer = data.choices[0].message.content;
  assert.ok(typeof answer === "string" && answer.trim());
  console.log(model, answer.trim(), data.usage.total_tokens, "tokens");
  return answer;
}
async function embed(text: string, query = false): Promise<number[]> {
  const input = (query ? "为这个句子生成表示以用于检索相关文章：" : "") + text;
  const vector = (await post("embed", "embeddings", { input })).data[0]
    .embedding;
  assert.ok(vector.length === 512 && vector.every(Number.isFinite));
  return vector;
}
function cosine(a: number[], b: number[]) {
  const denom = Math.hypot(...a) * Math.hypot(...b);
  assert.ok(denom > 0 && a.length === b.length);
  return a.reduce((sum, x, j) => sum + x * b[j], 0) / denom;
}
await Promise.all((Object.keys(endpoints) as Service[]).map(ready));
const hello: Message = { role: "user", content: "请用一句话介绍音箱。" };
const first = await chat("small", [hello]);
const short = await chat("small", [
  hello,
  { role: "assistant", content: first },
  { role: "user", content: "把刚才的话缩短到十个字以内。" },
]);
const size = Array.from(short).length;
console.log("第二轮码点数", size, size > 10 ? "超长，需改写" : "长度通过");
const docs = [
  "音箱破损申请换货，需提供外包装照片和购买凭证。",
  "查询包裹物流请提供运单号。",
  "耳机保修期以发票为准。",
];
const query = "收到的音箱摔坏了，换货需要准备什么？";
const q = await embed(query, true);
const hits: { index: number; score: number }[] = [];
for (const [index, doc] of docs.entries())
  hits.push({ index, score: cosine(q, await embed(doc)) });
hits.sort((a, b) => b.score - a.score);
console.table(hits);
const literal = docs
  .map((doc, index) => ({
    index,
    n: ["音箱", "换货", "物流"].filter(
      (t) => query.includes(t) && doc.includes(t),
    ).length,
  }))
  .sort((a, b) => b.n - a.n);
const fused = hits
  .map(({ index }, rank) => ({
    index,
    rrf:
      1 / (61 + rank) + 1 / (61 + literal.findIndex((r) => r.index === index)),
  }))
  .sort((a, b) => b.rrf - a.rrf)
  .slice(0, 2);
const documents = fused.map((h) => docs[h.index]);
const { results } = await post("rerank", "rerank", { query, documents });
assert.equal(results.length, 2);
assert.deepEqual(results.map((r: { index: number }) => r.index).sort(), [0, 1]);
for (const r of results) assert.ok(Number.isFinite(r.relevance_score));
results.sort(
  (a: { relevance_score: number }, b: { relevance_score: number }) =>
    b.relevance_score - a.relevance_score,
);
const source = fused[results[0].index].index;
console.log("重排", results, "最终原文编号", source);
assert.equal(source, 0);
const answer = await chat("large", [
  { role: "system", content: "仅根据给定资料简短回答。无依据时说不知道。" },
  { role: "user", content: "资料：" + docs[source] + " 问题：" + query },
]);
const missing = ["照片", "凭证"].filter((x) => !answer.includes(x));
console.log(
  missing.length
    ? "转人工复核，缺少 " + missing.join("、")
    : "命中两个关键词，仍需核对原文",
);
console.log("引用", source, docs[source]);
