import { execute, fixtures } from "./workflow.ts";
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../../src/workflow-traces.json", import.meta.url);
const rows = [];
for (const [scene, label] of fixtures) {
  const accepted = await execute(scene);
  const rejected =
    accepted.pause === "review" ? await execute(scene, "reject") : null;
  rows.push({ label, accepted, rejected });
}
const json = JSON.stringify(rows, null, 2) + "\n";
if (process.argv.includes("--export")) writeFileSync(file, json);
if (
  process.argv.includes("--check") &&
  readFileSync(file, "utf8").replaceAll("\r", "") !== json
)
  throw Error("Trace drift: run npm run export and review");
console.table(
  rows.map(({ label, accepted: t }) => ({
    label,
    outcome: t.outcome,
    pause: t.pause,
    rows: t.after.rows,
    ...t.after.metrics,
  })),
);
