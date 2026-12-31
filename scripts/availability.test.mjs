import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { base, forecast, presets, duration } from "../src/availability.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Parallel recovery and steady-state drain use separate clocks", () => {
  const p = forecast(base);
  assert.deepEqual(
    [p.seconds, p.done, p.net, p.drain, p.series[10], p.series[20]],
    [95, 2000, 1000, 1000, 400000, 0],
  );
  assert.equal(duration(p.drain), "16 分 40 秒");
  assert.equal(forecast({ ...base, prepare: 10 }).seconds, 80);
  assert.equal(forecast({ ...base, prepare: 80 }).seconds, 135);
});
test("Both physical fencing and business evidence are required", () => {
  assert.deepEqual(
    presets.map((s) => forecast(s.plan).gate),
    [null, "需隔离旧主", "恢复点超标", null],
  );
  for (const fenced of [true, false])
    for (const verified of [true, false])
      for (const gap of [0, 5, 6, 15]) {
        const p = forecast({ ...base, fenced, verified, gap });
        assert.equal(!p.gate, fenced && verified && gap <= 5);
      }
});
test("Quota limits scale-out and zero or negative net rates never report completion", () => {
  for (const incoming of [2000, 2500]) {
    const p = forecast({ ...base, incoming, pods: 96 });
    assert.equal(p.capacity, 2400);
    assert.equal(p.drain, null);
    assert.equal(p.series[20], 1000000 + (incoming - 2000) * 1200);
  }
});
test("Ten-minute capacity is sufficient and minimal after integer rounding", () => {
  for (let incoming = 0; incoming <= 3000; incoming += 100)
    for (let retry = 0; retry <= 60; retry += 5) {
      const plan = { ...base, incoming, retry };
      const { minRate, requiredPods } = forecast(plan);
      const meet = (quota, pods) =>
        forecast({ ...plan, quota, pods }).series[10] === 0;
      assert.ok(meet(minRate, requiredPods));
      assert.ok(!meet(minRate - 1, requiredPods));
      assert.ok(!meet(minRate, requiredPods - 1));
    }
});
test("No negative queue or divergent time estimates on the slider grid", () => {
  for (let pods = 8; pods <= 96; pods += 4)
    for (let quota = 600; quota <= 4800; quota += 100)
      for (const retry of [0, 20, 60]) {
        const { drain, series, net } = forecast({
          ...base,
          pods,
          quota,
          retry,
        });
        assert.equal(series.length, 21);
        assert.ok(series.every((n) => n >= 0));
        assert.equal(drain, net > 0 ? Math.ceil(1000000 / net) : null);
      }
});
test("All distributed systems snippets match the 22-step route", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "availability")
      .steps.map(([id]) => id);
  const expected = {
    "cell-layout": [
      { safe: 1200, shortfall: 0 },
      { safe: 600, shortfall: 500 },
    ],
    "two-phase": ["wait", "commit-prepared", "rollback-prepared"],
    "saga-coordinator": ["query-original", "settle", "manual-review"],
    "consumer-inbox": ["apply", "duplicate", "conflict", "apply"],
    "ordered-events": [4, 4, 6, 6, 7],
    "dlq-redrive": [
      { rate: 15, seconds: 1334 },
      { rate: 0, seconds: null },
    ],
    "service-endpoints": ["n2", "defer"],
    "call-deadlines": [1100, "defer", "reconcile"],
    "k8s-rollout": [
      { after: 200, zoneLoss: true, surge: false },
      { after: 100, zoneLoss: false, surge: true },
    ],
    "pod-drain": ["finish", "checkpoint", "persist-operation", "ack"],
    "queue-scaling": [
      { pods: 20, possible: true },
      { pods: 28, possible: false },
      { pods: 20, possible: false },
    ],
    "time-buckets": [
      { max: 1000000, reads: 4000 },
      { max: 15625, reads: 4032 },
    ],
    "capacity-drain": [
      { completed: 2000, net: 1000, seconds: 1000 },
      { completed: 1500, net: 500, seconds: 2000 },
      { completed: 2000, net: 0, seconds: null },
    ],
    "regional-dr": [
      { seconds: 95, timeOK: true, dataOK: true },
      { seconds: 135, timeOK: false, dataOK: true },
      { seconds: 95, timeOK: true, dataOK: null },
    ],
    "wal-recovery": ["replayed", "wait-replay", "verify-source"],
    "write-fence": ["fenced", "committed", "duplicate"],
    "failback-drill": [["reconcile", "fence-old"], []],
  };
  assert.equal(steps.length, 22);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
