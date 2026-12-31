import { cases, suite, labels } from "../src/workbench.ts";
for (const config of [
  {},
  { contract: false },
  { memory: false },
  { pinned: false },
  { steps: 2 },
]) {
  const { results, pass, calls, writes } = suite(config);
  console.log(config, { pass, calls, writes });
  console.table(
    results.map((r, i) => ({
      case: cases[i].name,
      proposal: r.proposed,
      room: r.room,
      calls: r.calls,
      writes: r.rows.length,
      result: labels[r.outcome],
      passed: r.passed,
    })),
  );
}
for (const event of suite().results[5].events)
  console.log(event.title, event.detail);
