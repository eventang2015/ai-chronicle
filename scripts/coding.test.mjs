import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cases,
  expressions,
  check,
  simulate,
  defaults,
  propose,
  scenarios,
} from "../src/coding.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Complete repair runs the boundary edit and then protects both paths", () => {
  const run = simulate(defaults);
  assert.deepEqual(
    run.rounds.map((r) => r.rule),
    ["base", "boundary", "complete"],
  );
  assert.deepEqual(
    run.rounds.map((r) => r.failed),
    [["exact", "far", "farVip"], ["far", "farVip"], []],
  );
  assert.equal(run.stop, "passed");
  assert.equal(expressions.complete, "!remote && (vip || cents >= 9900)");
  assert.equal(new Set(cases.map((x) => x.id)).size, 6);
});
test("Independent acceptance catches missing regional or boundary feedback", () => {
  const local = simulate({ ...defaults, scope: "local" });
  const remote = simulate({ ...defaults, scope: "remote" });
  for (const t of [local, remote]) {
    assert.equal(t.stop, "partial");
    assert.deepEqual(t.rounds.at(-1).failed, []);
  }
  assert.deepEqual(
    local.rounds.map((r) => r.rule),
    ["base", "boundary"],
  );
  assert.deepEqual(
    remote.rounds.map((r) => r.rule),
    ["base", "region"],
  );
  assert.deepEqual(
    check("region")
      .filter((x) => !x.pass)
      .map((x) => x.id),
    ["exact"],
  );
});
test("No code changes when the snapshot changed, a protected target was requested or budget ran out", () => {
  for (const [patch, expected] of [
    [{ stale: true }, "stale"],
    [{ reject: true, stale: true }, "denied"],
    [{ budget: 0 }, "limit"],
  ]) {
    const r = simulate({ ...defaults, ...patch });
    assert.equal(r.stop, expected);
    assert.equal(r.rounds.length, 1);
  }
  for (const budget of [-1, 1.1, 4, NaN])
    assert.throws(() => simulate({ ...defaults, budget }), RangeError);
  assert.deepEqual(
    scenarios.map(([, p]) => simulate({ ...defaults, ...p }).stop),
    ["passed", "partial", "stale", "limit"],
  );
});
test("Unknown failures never produce a new edit", () => {
  for (const rule of Object.keys(expressions)) {
    assert.equal(propose(rule, ["runner"]), null);
    assert.equal(propose(rule, []), null);
  }
});
test("All feedback modes, budgets and gate combinations are finite and reproducible", () => {
  let n = 0;
  for (const budget of [0, 1, 2, 3])
    for (const scope of ["all", "local", "remote"])
      for (const stale of [false, true])
        for (const reject of [false, true]) {
          const cfg = { budget, scope, stale, reject };
          const r = simulate(cfg);
          assert.ok(r.rounds.length <= budget + 1);
          assert.equal(
            r.rounds.length,
            new Set(r.rounds.map((s) => s.rule)).size,
          );
          assert.equal(
            r.stop === "passed",
            !stale && !reject && budget >= 2 && scope === "all",
          );
          for (const row of r.rounds) {
            assert.equal(row.results.length, 6);
            assert.deepEqual(
              row.failed,
              row.results
                .filter((c) => c.visible && c.actual !== c.free)
                .map((c) => c.id),
            );
          }
          assert.deepEqual(simulate(cfg), r);
          n++;
        }
  assert.equal(n, 48);
});
test("Twenty-one step coding path includes seventeen verified snippets", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "coding")
      .steps.map(([id]) => id);
  const expected = {
    "repo-context": ["shipping.ts"],
    "repo-graph": [
      ["checkout", "batch"],
      ["web", "cron"],
    ],
    "ts-ast": ["cents>=9900", "points>9900"],
    lsp: [{ line: 0, character: 7, codePoints: 6 }, "refresh"],
    "code-index": [["shipping"], ["batch", "checkout", "shipping", "web"]],
    "code-context": [
      "compress",
      ["contract", "caller", "rule", "test"],
      ["contract", "caller", "rule", "test", "related"],
    ],
    "change-scope": {
      boundary: [false, false, true],
      region: [true, true],
      vip: [false, true],
    },
    "patch-edit": ["cents >= 9900", "stale", "mismatch"],
    "tool-runner": ["incomplete", "interrupted", "runner-error", "verified"],
    "coding-sandbox": ["ready", "deny", "queue"],
    reproducer: [9900],
    "test-oracle": [
      [1, 0],
      [1, 1],
    ],
    "self-debug": [
      { fixed: ["exact"], added: [], action: "continue" },
      { fixed: ["far", "farVip"], added: ["member"], action: "review" },
    ],
    "coding-gates": [[], ["scope", "stale", "coverage"]],
    "long-coding": ["continue", "relocate", "retest", "handoff"],
    "agent-verifier": { covered: 2, delivered: 1, unit: 9 },
    "mini-coder": ["boundary", "complete", "verify", "handoff"],
  };
  assert.equal(steps.length, 21);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
