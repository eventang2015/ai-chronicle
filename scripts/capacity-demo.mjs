import { plan, cases, GiB, measure, runs } from "../src/capacity.ts";
console.table(
  cases.map(([scene, c]) => {
    const p = plan(c);
    return {
      scene,
      weightsGiB: (p.weights / GiB).toFixed(2),
      kvGiB: p.kv / GiB,
      totalGiB: (p.total / GiB).toFixed(2),
      fits: p.fits,
      waiting: p.waiting,
      status: p.status,
    };
  }),
);
console.table(
  runs.map((rows, i) => {
    const { passed, goodput, throughput } = measure(rows, 10, 500, 20);
    return { batch: i + 1, passed, goodput, throughput };
  }),
);
