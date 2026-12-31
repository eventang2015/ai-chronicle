import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { roles, actions, credentials, inspect } from "../src/production.ts";
const read = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("All 36 identity and operation choices stop at the first denial", () => {
  for (const role of roles)
    for (const op of actions)
      for (const state of credentials) {
        const { status, steps } = inspect(role, op, state);
        const ok = state === "有效" && (role[2] === "主管" || op === "查工单");
        assert.equal(status, state === "已过期" ? 401 : ok ? 200 : 403);
        assert.equal(steps.length, ok ? 4 : status === 401 ? 1 : 2);
        if (ok && op === "查工单")
          assert.match(
            steps.at(-1)[1],
            role[1] === "A" ? /延迟到货/ : /保修咨询/,
          );
      }
});
test("Production route covers all ten runnable experiments", () => {
  const path = read("paths").find((x) => x.id === "desk-live"),
    samples = read("samples");
  const expected = {
    jwt: [true, false, false, false],
    rbac: [false, true, false, false],
    rls: [[], ["T1", "T2", "T3"], ["T1"]],
    pg: [
      { need: 12, spare: 10 },
      { need: 24, spare: -2 },
    ],
    redis: [
      "desk:v1:manual:A:7",
      "desk:v1:manual:B:7",
      "desk:v1:manual:A:8",
      10,
      200,
    ],
    scheduler: [2, "balance-A", "balance-B"],
    lock: ["W2", null, false, false, true],
    metrics: ["inspect-worker", "reconcile", "check-scheduler"],
    compose: [
      { api: true, worker: false },
      { api: true, worker: true },
      { api: false, worker: false },
    ],
    drill: [true, false, false, false],
  };
  assert.equal(path.steps.length, 14);
  for (const [k, v] of Object.entries(expected)) {
    assert.ok(path.steps.some(([id]) => id === "prod-" + k));
    assert.deepEqual(JSON.parse(samples["prod-" + k]), v);
  }
});
