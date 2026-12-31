import { compare, defaults, example } from "../src/llmops.ts";
const settings = [
  { candidate: "fast" },
  { candidate: "cheap" },
  { traffic: 5 },
  { fault: "slow" },
  { fault: "drift" },
  { cache: false },
  {},
];
console.table(
  settings.map((item) => {
    const o = { ...defaults, ...item };
    const { status, why, offline, live } = compare(o);
    return {
      candidate: o.candidate,
      cache: o.cache,
      fault: o.fault,
      traffic: o.traffic,
      offline: offline.next.quality,
      violations: offline.next.violations,
      online: live?.next.quality ?? "—",
      status,
      why,
    };
  }),
);
console.table(example(29, "guarded", true, "slow").spans);
