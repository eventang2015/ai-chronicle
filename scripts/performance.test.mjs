import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { base, run, presets, percentile } from "../src/performance.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Cache hits reduce database traffic, not model calls for admitted jobs", () => {
  const r = run(base);
  assert.deepEqual([r.local, r.shared, r.db], [400, 300, 300]);
  const hot = run({ ...base, l1: 100 });
  assert.deepEqual([hot.local, hot.shared, hot.db], [1000, 0, 0]);
  assert.equal(hot.tokensOut, hot.completed * 100);
  assert.equal(hot.bottleneck.name, "输出配额");
});
test("Presets change the limiting stage and all final outcomes", () => {
  assert.deepEqual(
    presets.map(({ plan }) => {
      const r = run(plan);
      return [
        r.good,
        r.late,
        r.dbDrop,
        r.modelDrop,
        Math.round(r.p95),
        r.bottleneck.name,
      ];
    }),
    [
      [154, 768, 0, 78, 925, "输出配额"],
      [12, 501, 487, 0, 938, "数据库"],
      [24, 389, 0, 587, 925, "推理槽位"],
      [1000, 0, 0, 0, 551, "输出配额"],
    ],
  );
});
test("Changing the wrong resource cannot remove the output quota", () => {
  for (const plan of [base, { ...base, input: 600 }, { ...base, pool: 12 }]) {
    assert.equal(run(plan).bottleneck.rate, 90);
  }
  assert.equal(run({ ...base, rps: 90 }).good, 900);
  assert.equal(run({ ...base, input: 2000 }).bottleneck.name, "输入配额");
  assert.deepEqual(run({ ...base, pool: 12 }).good, run(base).good);
});
test("Every attempt is accounted for and late completions still cost tokens", () => {
  for (const { plan } of presets)
    for (let rps = 10; rps <= 180; rps += 10)
      for (const output of [20, 100, 160]) {
        const r = run({ ...plan, rps, output });
        assert.equal(r.local + r.shared + r.db, rps * 10);
        assert.equal(r.good + r.late + r.dbDrop + r.modelDrop, r.offered);
        assert.equal(r.completed, r.good + r.late);
        assert.ok(r.dbDrop <= r.db);
        assert.equal(r.tokensIn, r.completed * plan.input);
        assert.equal(r.tokensOut, r.completed * output);
        assert.ok(r.p95 <= r.p99);
        if (!r.good) assert.equal(r.perThousand, null);
        else
          assert.ok(
            Math.abs(
              r.perThousand -
                (2 * r.tokensIn + 8 * r.tokensOut) / 1000 / r.good,
            ) < 1e-8,
          );
      }
});
test("Nearest rank, exact deadline and zero timely cases are distinct", () => {
  assert.equal(percentile([], 0.95), null);
  assert.equal(percentile([4, 1, 3, 2], 0.5), 2);
  const exact = run({ ...base, rps: 10, input: 990, output: 140, l1: 100 });
  assert.equal(exact.good, 100);
  assert.equal(exact.p95, 800);
  const none = run({ ...base, rps: 10, output: 160 });
  assert.ok(none.completed > 0);
  assert.equal(none.perThousand, null);
});
test("Performance tutorial examples reproduce every expected output", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "performance")
      .steps.map(([id]) => id);
  const expected = {
    "workload-model": { calls: 140, attempts: 147, replicas: 8 },
    "concurrency-law": { total: 80, db: 2.4, busy: 0.6, held: 20.4 },
    "arrival-rate": [
      [0, 0, 100],
      [100, 100, 500],
      [200, 600, 500],
      [300, 700, 500],
      [400, 800, 500],
    ],
    "tail-latency": { mean: 255, global: 500, slowPercent: 9.56 },
    "perf-diagnosis": [1350, 1350, 1200, 1100],
    "node-profile": { elu: 0.9, delayMs: 42 },
    "cache-tiers": [
      { local: 400, shared: 300, source: 300 },
      { local: 0, shared: 500, source: 500 },
      { local: 0, shared: 0, source: 1000 },
    ],
    "single-flight": [true, false, 2],
    "cache-invalidation": [false, true, 8, "new"],
    "async-backpressure": [
      { running: 20, queued: 20, rejected: 15 },
      { running: 20, queued: 0, rejected: 35 },
    ],
    "pg-pool": [
      { max: 10, unused: 0 },
      { max: 9, unused: 0 },
    ],
    "pg-explain": [
      { factor: 1000, rows: 20000, workMs: 15 },
      { factor: 1, rows: 20000, workMs: 1000 },
    ],
    "seek-pagination": [7, 6],
    "token-throughput": [90, 90, 112.5],
    "token-admission": ["start", "wait", "start", "start"],
    "batch-latency": [[480, 480, 240], [400, 400, 400], []],
    "perf-gate": [
      { unit: 3, pass: false },
      { unit: 2, pass: false },
      { unit: 2, pass: true },
      { unit: null, pass: false },
    ],
  };
  assert.equal(steps.length, 22);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
