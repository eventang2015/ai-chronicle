import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scenarios, run, initial, receive, finish } from "../src/agent-case.ts";
const cmd = {
  tenant: "T1",
  user: "U7",
  order: "O17",
  target: "B@2",
  expected: 7,
  op: "OP9",
};
test("all paths terminate, and only approved writes change an address", () => {
  for (const [s] of scenarios)
    for (const decision of ["approve", "reject"])
      for (const mode of ["query", "retry"]) {
        const frames = run(s, decision, mode);
        const last = frames.at(-1);
        const success =
          ["normal", "race", "lost"].includes(s) && decision === "approve";
        assert.equal(last.phase, success ? "done" : "stop", s);
        assert.equal(last.writes, success ? 1 : 0);
        assert.equal(last.address, success ? "B@2" : "A@1");
        assert.equal(
          last.version,
          success || (s === "sealed" && decision === "approve") ? 8 : 7,
        );
        if (last.writes)
          assert.ok(
            frames.findIndex((f) => f.phase === "approve") <
              frames.findIndex((f) => f.writes === 1),
          );
        for (const f of frames)
          assert.ok(
            readFileSync("src/content/" + f.topic + ".mdx", "utf8").length,
          );
      }
});
test("lost reply leaves an unknown outcome at the caller", () => {
  const a = run("lost", "approve", "query"),
    b = run("lost", "approve", "retry");
  assert.equal(a.find((f) => f.phase === "unknown").writes, 1);
  assert.equal(a.at(-1).attempts, 1);
  assert.equal(b.at(-1).attempts, 2);
  assert.equal(b.at(-1).writes, 1);
  assert.equal(run("race").at(-1).attempts, 2);
});
test("request identity, authorization and immutable consent are independent", () => {
  const db = initial();
  for (const patch of [
    { tenant: "T2" },
    { order: "O18" },
    { user: "U8" },
    { target: "T2/B@2" },
  ]) {
    const c = { ...cmd, ...patch };
    assert.equal(receive(db, c, c), "denied");
  }
  assert.equal(receive(db, cmd, null), "unapproved");
  assert.equal(receive(db, cmd, cmd, false), "denied");
  assert.equal(receive(db, { ...cmd, target: "C@1" }, cmd), "unapproved");
  assert.equal(db.writes, 0);
});
test("matching receipt wins before stale version, different payload conflicts", () => {
  const db = initial();
  assert.equal(receive(db, cmd, cmd), "committed");
  assert.equal(receive(db, cmd, cmd), "duplicate");
  const c = { ...cmd, target: "C@1" };
  assert.equal(receive(db, c, c), "conflict");
  const d = { ...cmd, op: "OP10" };
  assert.equal(receive(db, d, d), "stale");
  assert.equal(db.writes, 1);
  assert.equal(db.order.version, 8);
  assert.equal(db.receipts.size, 1);
});
test("the current worker generation alone can finish a task once", () => {
  const task = { generation: 2, status: "running" };
  assert.equal(finish(task, 1), false);
  assert.equal(task.status, "running");
  assert.equal(finish(task, 2), true);
  assert.equal(finish(task, 2), false);
});
test("the eight engineering articles have executable evidence", () => {
  const samples = JSON.parse(readFileSync("src/samples.json", "utf8"));
  const sample = (id) => JSON.parse(samples[id]);
  assert.deepEqual(sample("memgpt"), ["驿站", "家"]);
  assert.equal(sample("context-editing").left, 40);
  assert.equal(sample("agent-middleware").remaining, 1);
  assert.deepEqual(sample("mcp-auth"), { own: true, other: false });
  assert.equal(sample("interrupt"), "重新核查");
  assert.equal(sample("orchestrator"), "停止写入");
  assert.equal(sample("durable").writes, 1);
  assert.deepEqual(sample("tau-bench"), [
    [],
    ["写入次数异常"],
    ["缺少事前批准"],
  ]);
});
