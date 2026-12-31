import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GiB,
  base,
  cases,
  models,
  plan,
  measure,
  runs,
} from "../src/capacity.ts";
import { requestFor, fixture, readAnswer, local } from "./inference-client.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Five capacity presets and byte-accurate GQA vs MHA", () => {
  const r = plan(base);
  assert.equal(r.perToken, 131072);
  assert.equal(r.perRequest, GiB);
  assert.deepEqual([r.raw, r.metadata, r.fits, r.waiting], [16e9, 0, 6, 2]);
  assert.equal(plan({ ...base, model: "dense" }).perRequest, 4 * GiB);
  assert.equal(plan({ ...base, bits: 4 }).weights, 4250000000);
  assert.equal(plan({ ...base, bits: 4 }).perRequest, GiB);
  assert.deepEqual(
    cases.map(([, p]) => plan(p).fits),
    [6, 24, 10, 9, 0],
  );
  assert.equal(plan({ ...cases[3][1], resident: false }).fits, 13);
});
test("KV alignment, tight budgets and impossible settings", () => {
  assert.equal(plan({ ...base, input: 15, output: 1 }).slots, 16);
  assert.equal(plan({ ...base, input: 16, output: 1 }).slots, 32);
  const tight = { ...base, memory: 24, reserve: 24 - 16e9 / GiB - 1, count: 1 };
  assert.equal(plan(tight).headroom, 0);
  assert.equal(plan(tight).fits, 1);
  assert.equal(
    plan({ ...tight, reserve: tight.reserve + 1 / GiB }).status,
    "单条序列超预算",
  );
  for (const patch of [
    { memory: 1 },
    { count: 0 },
    { reserve: NaN },
    { input: -1 },
    { bits: 3 },
    { output: 1.2 },
  ])
    assert.throws(() => plan({ ...base, ...patch }));
});
test("4032 budgets conserve memory and limit admission", () => {
  let n = 0;
  for (const model of Object.keys(models))
    for (const memory of [8, 12, 16, 24, 32, 48, 80])
      for (const bits of [4, 8, 16])
        for (const resident of [true, false])
          for (const input of [512, 1536, 7680, 32768])
            for (const count of [1, 2, 4, 8, 16, 32]) {
              const r = plan({
                ...base,
                model,
                memory,
                bits,
                resident,
                input,
                count,
              });
              assert.equal(
                r.headroom + r.weights + r.fixed + r.neighbor + r.kv,
                r.budget,
              );
              assert.equal(r.admitted + r.waiting, count);
              assert.equal(r.waiting === 0, r.total <= r.budget);
              if (r.available >= 0)
                assert.ok(r.fits * r.perRequest <= r.available);
              assert.ok((r.fits + 1) * r.perRequest > r.available);
              n++;
            }
  assert.equal(n, 4032);
});
test("Total output and goodput diverge with tighter deadlines", () => {
  const [a, b] = runs.map((rows) => measure(rows, 10, 500, 20));
  assert.deepEqual(
    [a.goodput, b.goodput, a.throughput, b.throughput],
    [0.4, 0.2, 40.4, 60.6],
  );
  assert.equal(measure(runs[1], 10, 1000, 30).passed, 6);
  const single = { first: 100, end: 100, tokens: 1, ok: true };
  const r = measure([single, { ...single, ok: false }], 1, 100, 20);
  assert.deepEqual([r.passed, r.throughput, r.details[0].step], [1, 1, null]);
  assert.throws(() => measure([], 0, 0, 0));
});
test("Two local streaming protocols survive UTF-8 boundaries and reject partial events", async () => {
  for (const name of ["ollama", "vllm"]) {
    const chunks = [];
    assert.equal(
      await readAnswer(name, fixture(name), (s) => chunks.push(s)),
      "缓存示例",
    );
    assert.equal(chunks.join(""), "缓存示例");
    const partial =
      name === "ollama" ? '{"done":false}' : 'data: {"choices":[]}';
    await assert.rejects(
      readAnswer(name, [new TextEncoder().encode(partial)], () => {}),
      /completion/,
    );
    const error = (name === "vllm" ? "data: " : "") + '{"error":"busy"}';
    await assert.rejects(
      readAnswer(name, [new TextEncoder().encode(error)], () => {}),
      /Model returned/,
    );
  }
});
test("Local clients send only the expected chat payload to a mock transport", async (t) => {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const name = url.endsWith("api/chat") ? "ollama" : "vllm";
    const cfg = requestFor(name);
    assert.deepEqual(JSON.parse(opts.body), cfg.body);
    assert.equal(opts.method, "POST");
    seen.push(url);
    return { ok: true, body: fixture(name) };
  });
  await local("ollama");
  await local("vllm");
  assert.deepEqual(seen, [
    "http://127.0.0.1:11434/api/chat",
    "http://127.0.0.1:8000/v1/chat/completions",
  ]);
});
test("Twelve infrastructure examples and the complete study route", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "capacity")
      .steps.map(([id]) => id);
  const expected = {
    gpu: [
      { rows: 1, weightMiB: 32, intensity: 1 },
      { rows: 32, weightMiB: 32, intensity: 31.51 },
    ],
    roofline: [
      { batch: 1, compute: 0.16, memory: 20, lower: 20 },
      { batch: 128, compute: 20.48, memory: 20, lower: 20.48 },
    ],
    vram: { weightsGiB: 14.9, fits: 6, waiting: 2 },
    "kv-cache": { perKiB: 128, allocatedMiB: [2, 4, 1024] },
    gqa: [
      { kv: 32, owner: 13, GiB: 4 },
      { kv: 8, owner: 3, GiB: 1 },
      { kv: 1, owner: 0, GiB: 0.125 },
    ],
    "weight-quant": [
      { q: [1, 3, 7], restored: [0.13, 0.39, 0.9] },
      { q: [0, 0, 1, 7], restored: [0, 0, 1, 7] },
    ],
    ollama: [
      { loadMs: 1800, decodeTps: 40 },
      { loadMs: 0, decodeTps: null },
    ],
    vllm: [
      { decode: 6, chunk: 506, left: 0 },
      { decode: 8, chunk: 0, left: 504 },
    ],
    "model-parallel": [
      { width: 1, replicas: 4, spare: 0 },
      { width: 2, replicas: 2, spare: 0 },
      { width: 4, replicas: 1, spare: 0 },
    ],
    "model-deploy": [false, true, false, false],
    "inference-bench": [true, false, false, true],
    "model-pool": ["mini", "doc-b", "defer"],
  };
  assert.equal(steps.length, 16);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
