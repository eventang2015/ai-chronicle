import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const json = (name) =>
  JSON.parse(
    readFileSync(new URL("../src/" + name + ".json", import.meta.url), "utf8"),
  );
const rows = json("workflow-traces"),
  samples = json("samples");
const runs = Object.fromEntries(rows.map(({ accepted: t }) => [t.scene, t]));
test("Seven scenarios and nine closed runs", () => {
  assert.deepEqual(Object.keys(runs), [
    "fast",
    "review",
    "stockout",
    "stale",
    "retry",
    "partial",
    "lost",
  ]);
  const paths = rows.flatMap((r) => [r.accepted, r.rejected].filter(Boolean));
  assert.equal(paths.length, 9);
  for (const t of paths) {
    const frames = t.after.frames;
    assert.equal(t.finished, true);
    assert.deepEqual(
      frames.map((f) => f.step),
      frames.map((_, i) => i),
    );
    assert.deepEqual(frames[0].next, ["policy", "stock"]);
    assert.deepEqual(frames.at(-1).next, []);
    assert.equal(frames.at(-1).values.result, t.outcome);
    assert.equal(t.after.rows, Number(t.outcome === "created"));
  }
});
test("Approval re-enters the node and rejection never writes", () => {
  for (const { accepted: t, rejected: r } of rows.filter((x) => x.rejected)) {
    assert.deepEqual(t.before, r.before);
    assert.equal(t.before.metrics.review, 1);
    assert.equal(t.after.metrics.review, 2);
    assert.equal(r.outcome, "rejected");
    assert.equal(r.after.metrics.commit, 0);
  }
  assert.equal(runs.review.outcome, "created");
  assert.equal(runs.stale.outcome, "stale");
  assert.notEqual(
    runs.stale.after.currentRev,
    runs.stale.after.frames.at(-1).values.rev,
  );
});
test("Recover only pending tasks and reuse lost receipts", () => {
  assert.equal(runs.stockout.outcome, "hold");
  assert.equal(runs.retry.after.metrics.stock, 2);
  assert.equal(runs.partial.before.metrics.stock, 2);
  assert.equal(runs.partial.after.metrics.stock, 3);
  assert.equal(runs.partial.after.metrics.policy, 1);
  assert.equal(runs.lost.before.rows, 1);
  assert.equal(runs.lost.after.metrics.commit, 2);
  assert.equal(runs.lost.after.metrics.reused, 1);
  assert.equal(runs.lost.after.rows, 1);
});
test("Workflow examples and reading order", () => {
  const expected = {
    runnable: ["invalid-json", "invalid-shape", "wrong-order", "deny"],
    "create-agent": [["O17", "O18"], "invalid"],
    "state-schema": {
      x: ["policy:3", "stock:7"],
      independent: true,
      again: ["policy:3", "stock:7"],
    },
    superstep: {
      during: "unknown",
      after: { available: 1, eligible: true },
      ready: true,
    },
    "graph-routing": ["commit", "review", "hold", "inspect"],
    checkpoints: [["review"], ["route"], null],
    "review-gate": ["refresh", "enqueue", "already handled"],
    "graph-retry": [50, "defer", "stop"],
    "graph-replay": ["create", "reuse", "conflict", 1],
    subgraphs: {
      input: { item: "M24", zone: "west" },
      patch: { available: 2, evidence: ["west/M24"] },
    },
    "graph-stream": { actions: ["apply", "duplicate", "resync"], cursor: 9 },
  };
  const steps = json("paths")
    .find((p) => p.id === "workflow")
    .steps.map(([k]) => k);
  for (const [key, value] of Object.entries(expected)) {
    assert.ok(steps.includes(key));
    assert.deepEqual(JSON.parse(samples[key]), value);
  }
});
