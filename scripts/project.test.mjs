import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blocks, cases, trace } from "../src/project.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Walkthrough mirrors the HTTP retry and approval example", () => {
  const frames = trace(cases[1]),
    last = frames.at(-1);
  assert.deepEqual(last.events, [
    "queued",
    "started",
    "retry",
    "started",
    "review",
    "approved",
  ]);
  assert.deepEqual(
    [last.available, last.held, last.spent, last.attempt, last.state],
    [112, 0, 8, 2, "approved"],
  );
  assert.equal(last.draft, "延迟到货 · 请补充购买凭证");
  assert.deepEqual(frames[1].events, ["queued"]);
});
test("A failed run returns its reservation without generating or reviewing", () => {
  const f = trace(cases[3]).at(-1);
  assert.deepEqual(
    [f.spent, f.held, f.available, f.attempt, f.draft, f.state],
    [0, 0, 120, 3, null, "failed"],
  );
  assert.ok(!f.events.includes("review"));
});
test("User rejection leaves generation cost unchanged", () => {
  const a = trace(cases[0]).at(-1),
    b = trace(cases[2]).at(-1);
  assert.equal(a.state, "approved");
  assert.equal(b.state, "rejected");
  assert.equal(a.spent, b.spent);
  assert.equal(b.spent, 8);
});
test("All replay frames conserve points and map to actual chapters", () => {
  const samples = json("samples");
  for (const scenario of cases)
    for (const f of trace(scenario)) {
      assert.equal(f.spent + f.held + f.available, 120);
      assert.ok(f.attempt <= 3);
      assert.ok(samples[blocks[f.block].topic]);
      assert.equal(Boolean(f.draft), Boolean(f.spent));
    }
});
test("Chapter outputs remain executable across the project path", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "project")
      .steps.map(([id]) => id);
  const expected = {
    "desk-scope": [
      [108, 12, 0],
      [112, 0, 8],
      [112, 0, 8],
      [120, 0, 0],
    ],
    "desk-architecture": [
      { http: true, pump: true, store: "PGlite", bull: false },
      { http: true, pump: false, store: "PostgreSQL", bull: false },
      { http: false, pump: true, store: "PostgreSQL", bull: true },
    ],
    "desk-schema": { available: 88, held: 24, spent: 8 },
    "desk-http": ["poll", "wait-human", "show-actions", "show-decision"],
    "desk-nest": ["fixture/r9", "forced-failure"],
    "desk-guard": [true, false, false, true],
    "desk-submit": ["created", "replay", "conflict", "created", "budget", 0],
    "desk-queue": [false, true, false, true, false],
    "desk-worker": ["stale", "commit", "stale", "stale"],
    "desk-draft": [
      "请补充购买凭证",
      "请提供电子订单号",
      "请联系本店售后",
      "missing",
    ],
    "desk-review": ["write", "replay", "conflict"],
    "desk-testing": [true, false, false],
    "desk-deploy": [
      { api: false, worker: false },
      { api: true, worker: false },
      { api: true, worker: true },
    ],
    "desk-ops": ["reconcile", "inspect-worker", "observe"],
  };
  assert.equal(steps.length, 22);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
