import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, scenarios, Breaker, Bucket } from "../src/resilience.ts";
test("token bucket caps bursts, refills with elapsed time and ignores clock regressions", () => {
  const b = new Bucket(2);
  assert.deepEqual(
    [0, 0, 0, 250, 100, 500, 500, 4500, 4500, 4500].map((ms) => b.admit(ms)),
    [true, true, false, false, false, true, false, true, true, false],
  );
});
test("only one half-open probe; older or duplicate results cannot reset the breaker", () => {
  const b = new Breaker(),
    old = b.take(0),
    a = b.take(1),
    c = b.take(2);
  a.complete(false, 100);
  a.complete(false, 110);
  assert.equal(b.take(120).trial, false);
  c.complete(false, 200);
  assert.equal(b.take(1799), null);
  const probe = b.take(1800);
  assert.equal(probe.trial, true);
  old.complete(true, 1810);
  assert.equal(b.take(1820), null);
  probe.complete(false, 1900);
  assert.equal(b.take(3499), null);
  b.take(3500).complete(true, 3510);
  assert.equal(b.take(3520).trial, false);
});
test("a fallback success cannot close the primary breaker; extra attempts are finite", () => {
  const { rows, metrics } = simulate("outage");
  assert.equal(rows[3].primary, 0);
  assert.equal(rows[3].backup, 1);
  assert.equal(rows[6].spans[1].label, "半开探测");
  assert.equal(rows[10].result, "primary");
  assert.equal(metrics.attempts, 15);
  const off = simulate("outage", { breaker: false });
  assert.equal(off.metrics.attempts, 16);
  assert.equal(off.metrics.source, 2);
});
test("isolation and admission are independent", () => {
  const r = simulate("burst").rows;
  assert.equal(r[2].spans[1].label, "并发隔离");
  assert.equal(r[2].result, "backup");
  assert.equal(r[4].result, "refused");
  const expanded = simulate("burst", { rate: 8 });
  assert.equal(expanded.metrics.refused, 0);
  assert.equal(expanded.metrics.usable, 11);
  assert.equal(expanded.rows[11].result, "failed");
  assert.equal(simulate("burst", { rate: 8, slots: 4 }).metrics.full, 12);
});
test("a partial stream must not silently switch models or degrade", () => {
  const { rows } = simulate("stream");
  assert.equal(rows[1].result, "partial");
  assert.equal(rows[1].backup, 0);
  assert.equal(rows[3].result, "backup");
});
test("degrade only with a current snapshot; full and minimum service are distinct", () => {
  const { rows, metrics } = simulate("both");
  assert.equal(rows[2].result, "source");
  assert.equal(rows[3].result, "failed");
  assert.equal(metrics.usable, 11);
  assert.equal(metrics.full, 6);
  assert.equal(simulate("both", { degrade: false }).metrics.usable, 6);
  assert.equal(simulate("slow", { deadline: 800 }).rows[1].backup, 0);
});
test("all interactive configurations finish within budget with consistent trace and counters", () => {
  for (const [scenario] of scenarios)
    for (let rate = 1; rate <= 8; rate++)
      for (let slots = 1; slots <= 5; slots++)
        for (let deadline = 800; deadline <= 2400; deadline += 100)
          for (let mask = 0; mask < 8; mask++) {
            const cfg = {
              rate,
              slots,
              deadline,
              breaker: Boolean(mask & 1),
              backup: Boolean(mask & 2),
              degrade: Boolean(mask & 4),
            };
            const { rows, metrics } = simulate(scenario, cfg);
            assert.equal(rows.length, 12);
            assert.ok(rows.filter((r) => r.primary && r.backup).length <= 4);
            assert.ok(
              metrics.full <= metrics.usable &&
                metrics.usable <= 12 - metrics.refused,
            );
            assert.equal(metrics.p95, Math.max(...rows.map((r) => r.duration)));
            for (const r of rows) {
              assert.ok(r.duration <= deadline);
              assert.equal(r.spans.at(-1).end, r.duration);
              assert.ok(
                r.spans.every(
                  (s, i) =>
                    s.start >= 0 &&
                    s.end >= s.start &&
                    (!i || s.start >= r.spans[i - 1].end),
                ),
              );
              if (!cfg.backup) assert.equal(r.backup, 0);
              if (!cfg.degrade || !r.evidence)
                assert.notEqual(r.result, "source");
              if (!cfg.breaker)
                assert.ok(!r.spans.some((s) => s.label === "熔断跳过"));
            }
          }
});
test("nine tutorial examples have reproducible outcomes", () => {
  const samples = JSON.parse(readFileSync("src/samples.json", "utf8"));
  const sample = (id) => JSON.parse(samples[id]);
  assert.deepEqual(sample("ai-gateway"), ["B"]);
  assert.equal(sample("rate-limit")[1].waitMs, 250);
  assert.equal(sample("bulkhead").overbooked, false);
  assert.equal(sample("retry-budget")[0].timeout, 890);
  assert.equal(sample("breaker").held, true);
  assert.equal(sample("failover")[1], "C");
  assert.equal(sample("degradation")[1].kind, "unavailable");
  assert.equal(sample("trace-context").covered, 1700);
  assert.deepEqual(sample("slo"), {
    hour: 15,
    recent: 20,
    page: true,
    spent: 0.3,
  });
});
