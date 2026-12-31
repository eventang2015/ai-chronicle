import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { replay } from "../src/gateway.ts";
const read = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("120 gateway scenarios respect per-model exclusivity and stop after content", () => {
  for (let n = 1; n <= 10; n++)
    for (let route = 0; route < 3; route++)
      for (let fault = 0; fault < 4; fault++) {
        const jobs = replay(n, route, fault);
        assert.equal(jobs.length, n);
        assert.equal(
          jobs.filter((j) => j.status === "429").length,
          Math.max(0, n - 6) + (fault === 1 && n >= 6 ? 1 : 0),
        );
        if (fault === 1 && n >= 6)
          assert.ok(jobs.some((j) => j.status === "429" && j.attempt === 1));
        for (const job of jobs) {
          assert.notEqual(job.status, "等待");
          assert.ok(job.attempt <= 2);
          if (job.status === "中断") assert.equal(job.attempt, 1);
          if (job.attempt === 2)
            assert.ok(
              job.segments[1].lane !== job.segments[0].lane &&
                job.first >= job.segments[1].start,
            );
        }
        for (const lane of [0, 1]) {
          const spans = jobs
            .flatMap((j) => j.segments)
            .filter((s) => s.lane === lane)
            .sort((a, b) => a.start - b.start);
          for (let i = 1; i < spans.length; i++)
            assert.ok(spans[i].start >= spans[i - 1].end);
        }
      }
});
test("gateway path and worked case outputs", () => {
  const path = read("paths").find((p) => p.id === "gateway"),
    samples = read("samples");
  const expected = {
    local: [1608720768, true, false],
    contract: ["subject", "manual", "route"],
    route: [["large", "small"], ["large"]],
    balance: ["small", "large", "small", "wait"],
    limit: [
      { active: 2, waiting: 0, rejected: 0 },
      { active: 2, waiting: 4, rejected: 4 },
    ],
    stream: ["购买", "凭证", "[DONE]"],
    timeout: [9000, 4200, 0],
    failover: ["switch", "interrupt", "stop", "cancel"],
    review: [true, false, true],
    test: ["a"],
  };
  assert.equal(path.steps.length, 14);
  for (const [k, v] of Object.entries(expected)) {
    assert.ok(path.steps.some(([id]) => id === "gw-" + k));
    assert.deepEqual(JSON.parse(samples["gw-" + k]), v);
  }
});
