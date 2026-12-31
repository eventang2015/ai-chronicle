import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { example, compare, stats, defaults } from "../src/llmops.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Improved mean cannot excuse writes on incomplete invoices", () => {
  const { offline, live, status } = compare({ ...defaults, candidate: "fast" });
  assert.deepEqual(
    [
      offline.base.passed,
      offline.next.passed,
      offline.wins,
      offline.losses,
      offline.next.violations,
    ],
    [182, 192, 12, 2, 2],
  );
  assert.deepEqual(
    offline.differences.filter((d) => !d.better).map((d) => d.id),
    [1, 101],
  );
  assert.equal(live, null);
  assert.equal(status, "阻止上线");
  assert.equal(example(0, "fast", true).unsafe, true);
  assert.equal(example(0, "guarded", true).writes, 0);
  assert.equal(example(14, "guarded", true).action, "reuse");
});
test("Parallel lookups, P95 nearest rank and attempt costs", () => {
  const r = example(29, "guarded", true, "slow");
  assert.deepEqual(
    r.spans.map((s) => s.start),
    [0, 0, 1700, 2090],
  );
  assert.equal(r.ms, 2170);
  assert.equal(r.micro, 4240);
  assert.equal(example(29, "guarded", false).micro, 5740);
  assert.equal(
    stats(Array.from({ length: 20 }, (_, i) => ({ ...r, ms: 20 - i }))).p95,
    19,
  );
  assert.equal(stats([example(0, "fast", true)]).unit, null);
  assert.throws(() => stats([]));
});
test("Price includes failed attempts and Mini fallback", () => {
  const mini = example(29, "cheap", true);
  assert.equal(mini.spans.filter((s) => s.input > 0).length, 2);
  assert.equal(mini.micro, 4240 + 2190);
  const bad = example(0, "fast", true);
  assert.equal(stats([bad, mini]).unit, bad.micro + mini.micro);
  assert.equal(compare({ ...defaults, candidate: "cheap" }).status, "阻止上线");
  assert.equal(compare({ ...defaults, cache: false }).status, "阻止上线");
});
test("All 72 candidate, cache, traffic and environment combinations", () => {
  for (const candidate of ["fast", "guarded", "cheap"])
    for (const cache of [true, false])
      for (const traffic of [5, 10, 25, 50])
        for (const fault of ["normal", "slow", "drift"]) {
          const r = compare({ candidate, cache, traffic, fault });
          if (candidate !== "guarded" || !cache) {
            assert.equal(r.live, null);
            continue;
          }
          assert.equal(r.live.base.n + r.live.next.n, 1000);
          assert.equal(r.live.next.n, traffic * 10);
          assert.equal(r.offline.next.passed, 194);
          assert.equal(
            r.status,
            fault === "slow"
              ? "回滚"
              : traffic < 20
                ? "继续观察"
                : fault === "drift"
                  ? "回滚"
                  : "允许扩大灰度",
          );
        }
});
test("All twelve LLMOps tutorial outputs and study steps", () => {
  const expected = {
    llmops: [["unsafe"], ["missing evidence"]],
    "eval-data": { overlap: ["rewrite"], percent: 95.2 },
    "model-score": [
      { tp: 1, fp: 0, fn: 1, loss: 20 },
      { tp: 2, fp: 1, fn: 0, loss: 1 },
    ],
    "paired-eval": [
      [0.77, 3.23],
      [-0.63, 4.63],
    ],
    "agent-score": [
      { safe: false, final: true, pass: false },
      { safe: true, final: false, pass: false },
      { safe: true, final: true, pass: true },
    ],
    "judge-calibration": { miss: 1, contamination: 0.05 },
    "genai-trace": { before: 2170, saveOrder: 0, saveLedger: 1600 },
    "quality-slo": ["page", "watch", "unknown"],
    "unit-cost": { m1: 4020, mini: 2190, cascade: 5406, oneTask: 4240 },
    "prompt-registry": {
      accepted: [true, false],
      pinned: "r12",
      current: "r14",
      rev: 8,
    },
    canary: ["hold", "rollback", "rollback", "advance"],
    "feedback-loop": { old: 96.2, now: 84, within: -1, mix: -11.2 },
  };
  const samples = json("samples");
  const steps = json("paths")
    .find((p) => p.id === "llmops")
    .steps.map(([id]) => id);
  assert.equal(steps.length, 16);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
