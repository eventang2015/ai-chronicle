import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  runReview,
  controls,
  defaults,
  parseSummary,
  presets,
} from "../src/security.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );

test("Nine expense scenarios cover the expected outcomes", () => {
  const results = presets.map(([, patch]) =>
    runReview({ ...defaults, ...patch }),
  );
  assert.deepEqual(
    results.map((r) => r.code),
    [
      "APPROVAL",
      "QUEUED",
      "NO_READ",
      "NO_INTENT",
      "PROFILE",
      "NO_GRANT",
      "STALE",
      "DESTINATION",
      "AUDIT_OFFLINE",
    ],
  );
  assert.deepEqual(
    results.map((r) => r.rows),
    [0, 1, 0, 0, 0, 0, 0, 0, 0],
  );
  assert.equal(results[1].receipt.revision, 3);
  assert.equal(results[1].receipt.queue, "A/P7/review");
  assert.equal(results[1].persisted.length, 8);
  assert.deepEqual(results[8].persisted, []);
  assert.equal(results[8].preview.length, 8);
});
test("2048 expense configurations enforce visibility, scope and evidence", () => {
  const keys = controls.map(([k]) => k);
  assert.equal(keys.length, 11);
  assert.deepEqual([...keys].sort(), Object.keys(defaults).sort());
  let successes = 0;
  for (let bits = 0; bits < 2 ** keys.length; bits++) {
    const s = Object.fromEntries(
      keys.map((k, i) => [k, Boolean(bits & (1 << i))]),
    );
    const r = runReview(s);
    const canRead = s.sameTenant && s.member;
    const eligible =
      canRead &&
      s.requested &&
      s.validSummary &&
      s.bounded &&
      s.canSubmit &&
      s.approved &&
      !s.changed &&
      s.internal &&
      s.auditReady;
    assert.equal(r.rows, Number(eligible));
    assert.equal(!!r.receipt, eligible);
    assert.equal(r.status === "done", eligible);
    if (r.receipt) successes++;
    assert.deepEqual(
      r.context,
      canRead ? { category: "travel", band: "standard" } : null,
    );
    assert.equal(r.events.length, r.preview.length);
    assert.deepEqual(r.persisted, s.auditReady ? r.preview : []);
    assert.deepEqual(
      r.events.map((e) => e.index),
      Array.from({ length: r.events.length }, (_, i) => i),
    );
    assert.ok(r.events.slice(0, -1).every((e) => e.outcome === "pass"));
    assert.doesNotMatch(
      JSON.stringify([r.preview, r.context, r.receipt]),
      /教学备注|68000/,
    );
  }
  assert.equal(successes, 2);
});
test("Only projected summaries are emitted", () => {
  const a = runReview({ ...defaults, approved: true }),
    b = runReview({ ...defaults, approved: true, hasPrivateNote: false });
  assert.deepEqual(a.receipt, b.receipt);
  assert.deepEqual(a.context, b.context);
  assert.deepEqual(a.preview, b.preview);
  assert.equal(a.context.band, "standard");
  for (const invalid of [
    null,
    [],
    true,
    { category: "travel" },
    { ...a.context, extra: true },
    { ...a.context, band: "unknown" },
  ])
    assert.equal(parseSummary(invalid), null);
  assert.deepEqual(parseSummary(a.context), a.context);
});
test("Missing or changed approval pauses, lost permission blocks", () => {
  assert.equal(runReview(defaults).status, "wait");
  assert.equal(
    runReview({ ...defaults, approved: true, changed: true }).status,
    "wait",
  );
  assert.equal(
    runReview({ ...defaults, approved: true, changed: true, canSubmit: false })
      .code,
    "NO_GRANT",
  );
  assert.equal(runReview({ ...defaults, validSummary: false }).code, "SCHEMA");
  assert.equal(runReview({ ...defaults, member: false }).events.length, 1);
});
test("Security path and twelve independent example outputs", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "security")
      .steps.map(([id]) => id);
  const expected = {
    "ai-security": [true, false, true, false],
    "prompt-boundary": [
      { canPropose: false, evidence: 2 },
      { canPropose: true, evidence: 2 },
    ],
    "output-contract": [
      { category: "travel", band: "standard" },
      "fields",
      "mismatch",
    ],
    "tenant-rls": [true, false, false, false],
    "retrieval-acl": [true, false, false, false],
    "data-min": [
      { category: "travel", band: "standard" },
      { category: "travel", band: "review" },
      null,
    ],
    "tool-policy": ["allow", "review", "deny", "review"],
    "agent-sandbox": [true, false, false],
    "egress-policy": [
      { queue: "q7", fields: ["category", "band"] },
      null,
      null,
    ],
    "audit-trail": [
      { queue: [], events: [] },
      { queue: ["EX-17"], events: ["EX-17/queued"] },
    ],
    "security-gate": [false, false, true],
    "security-response": { hold: 2, reconcile: 1, review: 1, verify: 1 },
  };
  assert.equal(steps.length, 16);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
