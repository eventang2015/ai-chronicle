import { issue } from "./verify";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { setTimeout as wait } from "node:timers/promises";
import { frames } from "./frames";
const key = readFileSync(".env.desk31.key", "utf8");
const a = issue(key, "alice", "A"),
  b = issue(key, "bob", "B");
async function call(token: string, path: string, data?: object, status = 200) {
  const r = await fetch("http://127.0.0.1:3131/v1/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "Idempotency-Key": "rag33-proof",
    },
    body: data ? JSON.stringify(data) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(45000),
  });
  assert.equal(r.status, status, path + " returned " + r.status);
  return r;
}
async function main() {
  const search = async (token: string, question: string) =>
    (await call(token, "knowledge/search", { question })).json();
  await call(a, "knowledge/search", { question: "退换", tenant: "B" }, 400);
  const left = await search(a, "破损退换"),
    right = await search(b, "破损退换");
  assert.match(left.evidence[0].body, /购买凭证/);
  assert.match(right.evidence[0].body, /收货标签/);
  assert.notEqual(left.version, right.version);
  assert.equal((await search(b, "Redis EXPIRE 设置有效期")).abstained, true);
  const both = await search(a, "RT-417 和 RT-471 分别要提交哪些材料");
  assert.equal(both.evidence.length, 2);
  assert.ok((await search(a, "RT-999 如何处理")).abstained);
  const tech = await search(a, "Redis EXPIRE 设置有效期");
  assert.equal(tech.evidence[0].ref, "operations.md#1");
  console.log(
    "same query, different stores",
    left.evidence[0].ref,
    right.evidence[0].ref,
    "technical reference",
    tech.evidence[0].ref,
  );
  for (const route of ["fast", "quality"]) {
    const r = await call(a, "preview", { ticket: "T1", route });
    assert.equal(r.headers.get("x-knowledge-snapshot"), left.version);
    assert.deepEqual(
      JSON.parse(decodeURIComponent(r.headers.get("x-knowledge-refs")!)),
      ["returns.md#1"],
    );
    let done = false,
      text = "";
    for await (const raw of frames(r.body!)) {
      if (raw === "[DONE]") {
        done = true;
        break;
      }
      const part = JSON.parse(raw);
      assert.equal(part.model, route === "fast" ? "desk-0.5b" : "desk-1.5b");
      text += part.delta;
    }
    assert.ok(done && text.trim());
    assert.match(text, /照片|破损/);
    console.log(route, text);
  }
  for (let i = 0; i < 2; i++)
    await (await call(a, "runs", { ticket: "T2" }, 202)).json();
  for (let i = 0; i < 100; i++) {
    const run = await (await call(a, "runs/rag33-proof")).json();
    if (run.state === "failed") throw Error("draft failed");
    if (run.state === "review") {
      assert.equal(run.points, 8);
      assert.equal(run.snapshot, left.version);
      assert.equal(run.citations[0].ref, "returns.md#2");
      assert.match(run.draft, /运单|物流|快递/);
      console.log("review", run.draft, run.citations, run.points);
      return;
    }
    await wait(500);
  }
  throw Error("timeout");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
