import { scenarios, simulate } from "../src/resilience.ts";
for (const [key, name] of scenarios) {
  const { rows, metrics } = simulate(key);
  console.log("\n" + name, metrics);
  console.table(
    rows.map(({ id, arrival, duration, result, primary, backup, spans }) => ({
      id,
      arrival,
      duration,
      result,
      primary,
      backup,
      trace: spans.map((s) => s.label).join(" → "),
    })),
  );
}
