import test from "node:test";
import assert from "node:assert/strict";
import { execute, combine, register } from "./workflow.ts";
test("reducer is invariant under order and duplicates", () => {
  assert.deepEqual(combine(["b"], ["a", "b"]), combine(["a", "b"], ["b"]));
});
test("low value and stockout have different effects", async () => {
  const low = await execute("fast"),
    stop = await execute("stockout");
  assert.equal(low.after.rows, 1);
  assert.equal(low.after.metrics.review, 0);
  assert.equal(stop.outcome, "hold");
  assert.equal(stop.after.metrics.commit, 0);
});
test("approver decides once but interrupt node starts twice", async () => {
  const a = await execute("review"),
    r = await execute("review", "reject");
  assert.equal(a.before?.metrics.review, 1);
  assert.equal(a.after.metrics.review, 2);
  assert.deepEqual(a.before?.frames.at(-1)?.next, ["review"]);
  assert.equal(a.after.rows, 1);
  assert.equal(r.after.metrics.commit, 0);
  assert.equal(r.outcome, "rejected");
});
test("order revision invalidates prior approval", async () => {
  const x = await execute("stale");
  assert.equal(x.outcome, "stale");
  assert.equal(x.after.rows, 0);
});
test("retry and same-thread resume preserve completed sibling writes", async () => {
  const a = await execute("retry"),
    b = await execute("partial");
  assert.equal(a.pause, null);
  assert.equal(a.after.metrics.stock, 2);
  assert.equal(b.before?.metrics.stock, 2);
  assert.equal(b.after.metrics.stock, 3);
  assert.equal(b.after.metrics.policy, 1);
  assert.deepEqual(b.after.frames.at(-1)?.values.evidence, [
    "policy:O17",
    "stock:M24",
  ]);
});
test("reply loss and conflicting idempotency key", async () => {
  const a = await execute("lost");
  assert.equal(a.after.metrics.commit, 2);
  assert.equal(a.after.metrics.reused, 1);
  assert.equal(a.before?.rows, 1);
  assert.equal(a.after.rows, 1);
  const db = new Map(),
    row = { key: "k", order: "O17", rev: 3, sku: "M24" };
  assert.equal(register(db, row), "create");
  assert.throws(() => register(db, { ...row, sku: "M25" }));
});
