import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  init,
  fit,
  lossAndGradient,
  training,
  validation,
  holdout,
  experiment,
  defaults,
  presets,
  estimate,
} from "../src/training.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Both low-rank derivatives agree with central differences", () => {
  const h = 1e-5;
  for (const rank of [1, 2])
    for (const noisy of [true, false]) {
      const { w } = fit({ ...defaults, steps: 6, rank, noisy });
      const g = lossAndGradient(w, noisy);
      for (const [m, d] of [
        [w.a, g.da],
        [w.b, g.db],
      ])
        for (let i = 0; i < m.length; i++)
          for (let j = 0; j < m[i].length; j++) {
            const old = m[i][j];
            m[i][j] = old + h;
            const high = lossAndGradient(w, noisy).loss;
            m[i][j] = old - h;
            const low = lossAndGradient(w, noisy).loss;
            m[i][j] = old;
            assert.ok(Math.abs((high - low) / (2 * h) - d[i][j]) < 1e-7);
          }
    }
});
test("Zero B leaves A unchanged at the first update and both learn later", () => {
  const initial = init(2),
    once = fit({ ...defaults, steps: 1 }).w,
    twice = fit({ ...defaults, steps: 2 }).w;
  assert.deepEqual(once.a, initial.a);
  assert.notDeepEqual(once.b, initial.b);
  assert.notDeepEqual(twice.a, once.a);
  const untouched = experiment({ ...defaults, steps: 0 });
  assert.deepEqual(untouched.scores, [3, 6, 3, 6]);
  assert.deepEqual(untouched.w, initial);
});
test("Four scenarios separate policies from behavior and referrals", () => {
  const all = presets.map(([, patch]) => experiment({ ...defaults, ...patch }));
  const [normal, unchanged, bad, absent] = all;
  assert.deepEqual(
    all.map((r) => r.scores),
    [
      [3, 6, 9, 12],
      [6, 6, 12, 12],
      [3, 6, 6, 9],
      [3, 0, 9, 6],
    ],
  );
  assert.deepEqual(normal.w, unchanged.w);
  assert.deepEqual(normal.w, absent.w);
  assert.equal(absent.referred, 6);
  assert.deepEqual(normal.rows[1].answers, [
    "已超期",
    "窗口内",
    "已超期",
    "窗口内",
  ]);
  assert.deepEqual(normal.rows[8].answers, [
    "资料未核实",
    "资料未核实",
    "索取凭证",
    "索取凭证",
  ]);
  assert.equal(normal.rows[3].expected, "窗口内");
  assert.ok(bad.curve.at(-1).valid > normal.curve.at(-1).valid);
  assert.ok(bad.curve.at(-1).loss < normal.curve.at(-1).loss);
  assert.equal(
    new Set(
      [...training.map((x) => x.ticket), ...validation, ...holdout].map(
        (t) => t.id,
      ),
    ).size,
    42,
  );
});
test("All 80 edge configurations produce finite curves and consistent scores", () => {
  let n = 0;
  for (const rank of [1, 2])
    for (const noisy of [false, true])
      for (const rate of [0.05, 0.1, 0.25, 0.5, 1])
        for (const p of [
          { days: 7, steps: 0 },
          { days: 14, steps: 100 },
          { days: 14, steps: 100, available: false },
          { days: 7, steps: 100 },
        ]) {
          const r = experiment({ ...defaults, rank, noisy, rate, ...p });
          assert.equal(r.curve.length, p.steps + 1);
          assert.ok(
            r.curve.every(
              (c) => Number.isFinite(c.loss) && Number.isFinite(c.valid),
            ),
          );
          r.scores.forEach((score, i) =>
            assert.equal(
              score,
              r.rows.filter((row) => row.expected === row.answers[i]).length,
            ),
          );
          n++;
        }
  assert.equal(n, 80);
  assert.throws(() => fit({ ...defaults, rate: 0 }));
  assert.throws(() => fit({ ...defaults, steps: 101 }));
});
test("Adapter parameter and memory estimates", () => {
  const sizes = estimate(8, 2, 4096, 4096, 32);
  assert.deepEqual(sizes, {
    trainable: 4194304,
    full: 1073741824,
    weightsMiB: 8,
  });
  assert.equal(estimate(64, 2, 4096, 4096, 32).weightsMiB, 64);
});
test("Twelve training examples and the reading path", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "training")
      .steps.map(([id]) => id);
  const expected = {
    pretraining: { loss: 1.386, perplexity: 4, trainingPFLOP: 300 },
    "training-data": ["overlap", "future", "review", "keep"],
    "domain-pretraining": { name: "early", domain: 81, general: 90 },
    sft: [0.573, 1.04, null],
    "train-loop": { naive: 1.25, token: 0.8 },
    "lora-update": [
      [1, 0.2, 0.4],
      [0, 0, 0],
    ],
    "qlora-memory": [
      { adapterMiB: 48, total: 7.02, within: true },
      { adapterMiB: 48, total: 9.02, within: false },
    ],
    "reward-model": { preference: 0.731, terms: [1.2, -0.8, -1.5] },
    "preference-pairs": [
      { margin: 0, loss: 0.693 },
      { margin: 2, loss: 0.313 },
    ],
    distillation: [0.982, 0.881, 0.067],
    "tuning-eval": { wins: 2, losses: 1, blocked: true },
    "rag-or-tune": [
      ["expired", "incomplete"],
      ["inside", "incomplete"],
      ["expired", "ask"],
      ["inside", "ask"],
    ],
  };
  assert.equal(steps.length, 16);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
