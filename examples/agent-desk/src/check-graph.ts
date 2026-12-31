import { issue } from "./verify";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { setTimeout as wait } from "node:timers/promises";
const key = readFileSync(".env.desk31.key", "utf8");
const a = issue(key, "alice", "A"),
  r = issue(key, "ann", "A"),
  b = issue(key, "bob", "B");
const prefix = process.argv[3] ?? "lg-" + Date.now();
async function request(
  token: string,
  id: string,
  status: number,
  data?: object,
  review = false,
) {
  const res = await fetch(
    "http://127.0.0.1:3131/v1/flows" +
      (!data ? "/" + id : review ? "/" + id + "/decision" : ""),
    {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "Idempotency-Key": id,
      },
      body: data ? JSON.stringify(data) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    },
  );
  assert.equal(res.status, status, id + " returned " + res.status);
  return res.json();
}
async function until(token: string, id: string, state: string) {
  for (let i = 0; i < 180; i++) {
    const f = await request(token, id, 200);
    if (f.state === state && !f.graph_pending) {
      console.log(
        id,
        state,
        JSON.stringify(f.trace),
        JSON.stringify(f.facts),
        JSON.stringify(f.graph_detail),
      );
      return f;
    }
    if (f.state === "failed") throw Error(JSON.stringify(f.trace));
    await wait(500);
  }
  throw Error(id + " timeout");
}

const body = { engine: "graph", goal: "damage", orderId: "O100" };
async function pause() {
  await request(a, prefix, 400, { ...body, thread_id: "x" });
  await request(a, prefix, 400, { ...body, engine: "other" });
  await Promise.all([
    request(a, prefix, 202, body),
    request(a, prefix, 202, body),
  ]);
  await request(a, prefix, 409, { ...body, engine: "manual" });
  await request(b, prefix, 404);
  const f = await until(a, prefix, "review");
  assert.equal(f.engine, "graph");
  assert.ok(
    f.graph_detail.paused && f.graph_detail.checkpoint && f.graph_detail.draft,
  );
  assert.equal(f.graph_detail.evidence[0].ref, "returns.md#1");
  assert.match(f.graph_detail.evidence[0].body, /购买凭证/);
  assert.equal(f.graph_detail.events[0].model, "desk-1.5b");
  assert.equal(f.facts.return_apply, undefined);
  assert.equal(f.facts.order_get.item, "便携音箱");
  await request(a, prefix, 403, { rev: f.rev, decision: "approved" }, true);
  await request(r, prefix, 409, { rev: f.rev - 1, decision: "approved" }, true);
}
async function resume() {
  const f = await until(r, prefix, "review");
  const decision = { rev: f.rev, decision: "approved" };
  await request(r, prefix, 200, decision, true);
  await request(r, prefix, 409, decision, true);
  const done = await until(a, prefix, "done");
  assert.ok(done.facts.return_apply.receipt);
  assert.equal(done.graph_detail.mode, "resume");
  assert.notEqual(done.graph_detail.checkpoint, f.graph_detail.checkpoint);
  assert.equal(done.graph_snapshot, f.graph_snapshot);
  assert.equal(done.graph_detail.draft, f.graph_detail.draft);
  assert.deepEqual(
    done.graph_detail.events.map((x: { node: string }) => x.node),
    ["read", "read", "retrieve", "compose", "human", "apply"],
  );
}
async function main() {
  const mode = process.argv[2] ?? "all";
  assert.ok(["pause", "resume", "all"].includes(mode));
  if (mode !== "all") assert.ok(process.argv[3], "provide a fresh flow id");
  if (mode !== "resume") await pause();
  if (mode !== "pause") await resume();
  if (mode !== "all") return;
  // Same task id, different tenant and goal. The checkpoints must not cross.
  await request(b, prefix, 202, { ...body, goal: "track" });
  const track = await until(b, prefix, "done");
  assert.equal(track.graph_detail.events[0].model, "desk-0.5b");
  assert.equal(track.facts.order_get.item, "保温杯");
  assert.equal(track.graph_detail.evidence.length, 0);
  assert.equal(track.facts.return_apply, undefined);
  await request(a, prefix + "-moving", 202, { ...body, orderId: "O101" });
  const blocked = await until(a, prefix + "-moving", "blocked");
  assert.equal(blocked.graph_detail.draft, "");
  await request(a, prefix + "-deny", 202, body);
  const pending = await until(a, prefix + "-deny", "review");
  await request(
    r,
    prefix + "-deny",
    200,
    { decision: "rejected", rev: pending.rev },
    true,
  );
  const denied = await until(a, prefix + "-deny", "rejected");
  assert.equal(denied.facts.return_apply, undefined);
  assert.equal(denied.graph_detail.events.at(-1).decision, "rejected");
  console.log("graph acceptance passed");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
