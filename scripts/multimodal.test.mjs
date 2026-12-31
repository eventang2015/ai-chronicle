import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  sample,
  alarm,
  inspect,
  presets,
  replay,
  rankPages,
} from "../src/multimodal.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("The event includes 2250 but excludes 2550 and frame grid excludes the end", () => {
  assert.deepEqual([2249, 2250, 2549, 2550].map(alarm), [
    false,
    true,
    true,
    false,
  ]);
  assert.deepEqual(sample(1000, 0), [0, 1000, 2000, 3000, 4000, 5000]);
  for (const args of [
    [0, 0],
    [-1, 0],
    [Infinity, 0],
    [100, 100],
    [200, -1],
    [250, NaN],
  ])
    assert.throws(() => sample(...args), RangeError);
});
test("Rerun all four ticket scenarios and change only the sampling phase", () => {
  const all = presets.map(([, p]) => inspect(p));
  assert.deepEqual(
    all.map((r) => r.state),
    ["match", "unseen", "conflict", "missing"],
  );
  assert.deepEqual(all[0].hits, [2250, 2500]);
  assert.equal(all[0].page.id, "P8 · p.12");
  for (const r of all.slice(1)) {
    assert.equal(r.page, undefined);
    assert.deepEqual(r.ranked, []);
  }
  assert.deepEqual(inspect({ ...presets[1][1], offset: 300 }).hits, [2300]);
  const hidden = inspect({ ...presets[2][1], step: 1000 });
  assert.equal(hidden.page.code, "E71");
});
test("All sampling grids and evidence combinations agree with an independent time grid", () => {
  let count = 0;
  for (const step of [100, 250, 500, 1000, 1500])
    for (let offset = 0; offset < step; offset += 50)
      for (const photo of ["E17", "E71", "unclear"])
        for (const manual of [true, false]) {
          const r = inspect({ step, offset, photo, manual });
          const hits = [2250, 2300, 2350, 2400, 2450, 2500].filter(
            (t) => t % step === offset,
          );
          assert.deepEqual(r.hits, hits);
          const state =
            hits.length && photo === "E71"
              ? "conflict"
              : !hits.length && photo === "unclear"
                ? "unseen"
                : manual
                  ? "match"
                  : "missing";
          assert.equal(r.state, state);
          assert.equal(!!r.page, state === "match");
          assert.ok(!r.message.includes("undefined"));
          count++;
        }
  assert.equal(count, 402);
});
test("RRF filters inapplicable pages before deduplication and ignores repeated hits", () => {
  const pages = rankPages(true, "E17");
  assert.deepEqual(
    pages.map((p) => [p.id, p.a, p.b]),
    [
      ["P8 · p.12", 2, 1],
      ["P8 · p.09", 1, 0],
      ["P8 · p.07", 0, 2],
    ],
  );
  assert.equal(pages[0].score, 1 / 11 + 1 / 12);
  assert.deepEqual(rankPages(false, "E17"), []);
});
test("Flushing and turn filtering independently remove different stale audio chunks", () => {
  for (const flush of [false, true])
    for (const guard of [false, true]) {
      const r = replay({ flush, guard });
      const expected = [
        ...(flush ? [] : ["P9 的手册"]),
        ...(guard ? [] : ["第九页"]),
      ];
      assert.deepEqual(
        r.trace.filter((t) => t.stale).map((t) => t.detail),
        expected,
      );
      assert.equal(r.stale, expected.length);
      assert.equal(r.trace.at(-1).detail, "好的，确认是 P8");
      assert.equal(r.delay, 180 + 160 * r.stale);
    }
});
test("Multimodal path and all fifteen TypeScript example results", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "multimodal")
      .steps.map(([id]) => id);
  const expected = {
    vlm: [
      { visual: 576, remaining: 816 },
      { visual: 1152, remaining: 240 },
      { visual: 2304, remaining: -912 },
    ],
    ocr: ["A117", "A17", "A17"],
    layoutlm: ["P8", "review", "P9"],
    donut: ["matched", "review", "invalid"],
    asr: [1 / 3, 1 / 3, null],
    streaming: ["", "设备E", "17", "报警", "revision"],
    tts: [
      { first: 120, gap: 50, end: 470 },
      { first: 180, gap: 0, end: 480 },
    ],
    "latent-diffusion": [
      [0.2, -0.1],
      [0.5, 0.1],
      [1.1, 0.5],
    ],
    controlnet: { out: [24, 80, 100, 40], error: 0 },
    video: [[], [2300], [2250, 2500]],
    colpali: [
      { sum: 2, at: [0, 1] },
      { sum: 1.4, at: [0, 0] },
    ],
    "mm-rag": ["p12", "p9", "p7"],
    "turn-taking": [
      { ends: [910, 1900, 3300], cut: true, miss: false },
      { ends: [null, 2250, 3650], cut: false, miss: false },
      { ends: [null, null, 4100], cut: false, miss: true },
    ],
    "voice-agent": { late: false, queue: ["确认是 P8"] },
    "mm-eval": { coverage: 2 / 3, accuracy: 1, unsupported: 0.5 },
  };
  assert.equal(steps.length, 18);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
