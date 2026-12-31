import { strict as assert } from "node:assert";
import { performance, monitorEventLoopDelay } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { run, presets, percentile } from "../../src/performance.ts";

console.log("Virtual time, 10 s arrival cohorts");
console.table(
  presets.map(({ name, plan }) => {
    const r = run(plan);
    assert.equal(r.good + r.late + r.dbDrop + r.modelDrop, r.offered);
    return {
      name,
      good: r.good,
      late: r.late,
      dropped: r.dbDrop + r.modelDrop,
      p95ms: Math.round(r.p95!),
      costPer1k: r.perThousand?.toFixed(2),
    };
  }),
);

const pending = new Map<string, Promise<string>>();
function once(key: string, read: () => Promise<string>) {
  const existing = pending.get(key);
  if (existing) return existing;
  const p: Promise<string> = Promise.resolve()
    .then(read)
    .finally(() => {
      if (pending.get(key) === p) pending.delete(key);
    });
  pending.set(key, p);
  return p;
}
let reads = 0;
const key = "A:manual:7";
const cached = await Promise.all(
  Array.from({ length: 200 }, () =>
    once(key, async () => {
      reads++;
      await sleep(10);
      return "v7";
    }),
  ),
);
assert.equal(reads, 1);
assert.ok(cached.every((x) => x === "v7"));
await assert.rejects(
  once(key, async () => {
    throw Error("fixture failure");
  }),
  /fixture failure/,
);
assert.equal(await once(key, async () => "recovered"), "recovered");
assert.equal(pending.size, 0);
console.log(
  "200 concurrent same-key callers, 1 underlying read, rejection cleanup verified",
);

// Real timers, no HTTP or model. Arrival clock independent of completions.
async function trial(rate: number) {
  const lag = monitorEventLoopDelay({ resolution: 5 });
  const start = performance.now() + 20;
  const samples: number[] = [],
    skew: number[] = [];
  let busy = 0,
    peak = 0,
    rejected = 0;
  lag.enable();
  const work = Array.from({ length: rate }, async (_, i) => {
    const due = start + (i * 1000) / rate;
    await sleep(Math.max(0, Math.ceil(due - performance.now())));
    skew.push(Math.max(0, performance.now() - due));
    if (busy >= 4) {
      rejected++;
      return;
    }
    busy++;
    peak = Math.max(peak, busy);
    try {
      await sleep(30);
      samples.push(performance.now() - due);
    } finally {
      busy--;
    }
  });
  await Promise.all(work);
  lag.disable();
  assert.equal(samples.length + rejected, rate);
  assert.ok(peak <= 4 && busy === 0);
  return {
    rate,
    completed: samples.length,
    rejected,
    peak,
    startLagP95: percentile(skew, 0.95)?.toFixed(2),
    totalP95: percentile(samples, 0.95)?.toFixed(2),
    loopP99: (lag.percentile(99) / 1e6).toFixed(2),
  };
}
console.log("Real timer exercise, 1 s per rate, latency in ms");
const rows = [];
for (const rate of [50, 100, 200]) rows.push(await trial(rate));
console.table(rows);
