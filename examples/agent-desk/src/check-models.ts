import { qualityIssues } from "./quality";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { issue } from "./verify";
import { frames, models, type Route, type Frame } from "./frames";

const key = readFileSync(".env.desk31.key", "utf8");
const alice = issue(key, "alice", "A"),
  ann = issue(key, "ann", "A"),
  bob = issue(key, "bob", "B");
const id = "desk32-live";
function call(
  path: string,
  body?: object,
  token = alice,
  signal = AbortSignal.timeout(28000),
) {
  return fetch("http://127.0.0.1:3131/v1/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": id,
      Authorization: "Bearer " + token,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
}
async function preview(route: Route, cancel = false) {
  const began = performance.now(),
    controller = new AbortController();
  const r = await call(
    "preview",
    { ticket: "T1", route },
    alice,
    AbortSignal.any([controller.signal, AbortSignal.timeout(28000)]),
  );
  if (!r.ok) {
    await r.body?.cancel();
    return {
      status: r.status,
      model: undefined,
      attempt: undefined,
      firstMs: undefined,
    };
  }
  assert.match(r.headers.get("content-type") ?? "", /text\/event-stream/);
  let count = 0,
    text = "",
    firstMs = 0,
    first: Frame | undefined,
    done = false;
  for await (const data of frames(r.body!)) {
    if (data === "[DONE]") {
      done = true;
      break;
    }
    const part: Frame = JSON.parse(data);
    assert.ok(part.model !== "desk-cloud" && models.includes(part.model), data);
    if (!first) {
      first = part;
      firstMs = Math.round(performance.now() - began);
    }
    assert.equal(first.model, part.model);
    assert.equal(part.attempt, first.attempt);
    text += part.delta;
    count++;
    if (cancel) {
      controller.abort();
      break;
    }
  }
  if (!cancel) {
    assert.equal(done, true);
    assert.ok(count > 1 && text.trim());
  }
  const row = {
    status: 200,
    route,
    model: first?.model,
    attempt: first?.attempt,
    count,
    firstMs,
    totalMs: Math.round(performance.now() - began),
  };
  console.log(row, cancel ? "cancelled" : text.slice(0, 100));
  return row;
}
async function test() {
  const mode = process.argv[2] ?? "normal";
  if (mode === "down" || mode === "timeout" || mode === "recovered") {
    const row = await preview("fast");
    assert.equal(row.model, models[mode === "recovered" ? 0 : 1]);
    assert.equal(row.attempt, mode === "recovered" ? 1 : 2);
    if (mode === "timeout") assert.ok(row.firstMs! >= 4900);
    return;
  }
  if (mode === "busy") {
    const rows = await Promise.all(
      Array.from({ length: 10 }, () => preview("balanced")),
    );
    console.log(
      "burst statuses",
      rows.map((r) => r.status),
    );
    assert.ok(
      rows.some((r) => r.status === 429) && rows.some((r) => r.status === 200),
    );
    assert.ok(rows.every((r) => [200, 429, 504].includes(r.status)));
    return;
  }
  if (mode === "cancel") {
    await preview("fast", true);
    return;
  }
  assert.equal(mode, "normal");
  assert.equal(
    (await call("preview", { ticket: "T1", route: "fast" }, ann)).status,
    403,
  );
  assert.equal(
    (await call("preview", { ticket: "T2", route: "fast" }, bob)).status,
    404,
  );
  assert.equal(
    (await call("preview", { ticket: "T1", route: "other" })).status,
    400,
  );
  assert.equal((await preview("fast")).model, models[0]);
  assert.equal((await preview("quality")).model, models[1]);
  const pair = await Promise.all([preview("balanced"), preview("balanced")]);
  assert.deepEqual(pair.map((r) => r.model).sort(), [...models]);
  for (const receipt of await Promise.all([
    call("runs", { ticket: "T2" }),
    call("runs", { ticket: "T2" }),
  ])) {
    assert.equal(receipt.status, 202);
    await receipt.body?.cancel();
  }
  for (let i = 0; i < 140; i++) {
    const r = await call("runs/" + id);
    assert.equal(r.status, 200);
    const row = await r.json();
    if (row.state === "review") {
      assert.equal(row.points, 8);
      assert.ok(row.draft?.trim());
      assert.deepEqual(qualityIssues("请补充购买凭证", row.draft), []);
      assert.equal(
        row.events.filter((e: { event: string }) => e.event === "review")
          .length,
        1,
      );
      console.log("review", row.attempt, row.points, row.draft);
      return;
    }
    if (row.state === "failed") throw Error("worker failed");
    await sleep(500);
  }
  throw Error("worker timeout");
}
test().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
