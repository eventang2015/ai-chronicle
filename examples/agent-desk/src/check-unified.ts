import { issue } from "./verify";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";

import { frames } from "./frames";
const key = readFileSync(".env.desk31.key", "utf8");
const a = issue(key, "alice", "A"),
  ann = issue(key, "ann", "A"),
  ben = issue(key, "ben", "B");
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

type Row = {
  capability: string;
  model: string;
  attempts: number;
  settled: number;
  pending: number;
  unknown: number;
  reserved: string;
  nanos: string;
  input_tokens: string;
  output_tokens: string;
};
async function report(token: string): Promise<Row[]> {
  const data = await (await call(token, "model-usage")).json();
  assert.equal(data.day, "UTC");
  assert.doesNotMatch(
    JSON.stringify(data),
    /returns\.md|购买凭证|外包装|A-5566/,
  );
  return data.rows;
}
function sum(
  rows: Row[],
  field:
    | "settled"
    | "unknown"
    | "attempts"
    | "nanos"
    | "input_tokens"
    | "output_tokens",
  task?: string,
) {
  return rows
    .filter((r) => !task || r.capability === task)
    .reduce((n, r) => n + Number(r[field]), 0);
}
async function main() {
  await call(a, "model-usage", undefined, 403);
  const before = await report(ann),
    other = await report(ben);
  if (process.argv[2] === "limit") {
    const consumed =
      sum(before, "input_tokens") +
      sum(before, "output_tokens") +
      before.reduce((n, r) => n + Number(r.reserved), 0);
    console.log(consumed + 512);
    return;
  }
  if (process.argv[2] === "quota") {
    await call(a, "knowledge/search", { question: "破损退换" }, 429);
    assert.deepEqual(await report(ann), before);
    console.log("429 before dispatch; no additional bill");
    return;
  }
  if (process.argv[2] === "race") {
    const values = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const r = await fetch("http://127.0.0.1:3131/v1/knowledge/search", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + a,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ question: "破损退换" }),
          signal: AbortSignal.timeout(14000),
        });
        await r.body?.cancel();
        return r.status;
      }),
    );
    assert.ok(values.every((x) => x === 429));
    const spent = sum(await report(ann), "attempts") - sum(before, "attempts");
    assert.equal(spent, 1);
    console.log(
      "concurrent requests",
      values,
      "admitted upstream calls",
      spent,
    );
    return;
  }
  const r = await call(a, "preview", { ticket: "T1", route: "quality" });
  let done = false,
    model = "",
    chars = 0;
  for await (const raw of frames(r.body!)) {
    if (raw === "[DONE]") {
      done = true;
      break;
    }
    const part = JSON.parse(raw);
    model = part.model;
    chars += part.delta.length;
  }
  assert.ok(done && chars > 0);
  assert.equal(model, "desk-1.5b");
  const after = await report(ann);
  for (const task of ["generate", "embed", "rerank"]) {
    assert.equal(sum(after, "settled", task) - sum(before, "settled", task), 1);
    const input =
      sum(after, "input_tokens", task) - sum(before, "input_tokens", task);
    const output =
      sum(after, "output_tokens", task) - sum(before, "output_tokens", task);
    const nanos = sum(after, "nanos", task) - sum(before, "nanos", task);
    assert.ok(input > 0 && nanos > 0);
    if (task === "generate") assert.ok(output > 0);
    console.log({ task, input, output, nanos });
  }
  assert.deepEqual(await report(ben), other);
  assert.equal(sum(after, "unknown"), sum(before, "unknown"));
  console.log("usage accepted, other store unchanged");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
