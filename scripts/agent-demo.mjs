import { scenarios, run } from "../src/agent-case.ts";
for (const [scene, title] of scenarios) {
  console.log("\n" + title);
  console.table(
    run(scene).map(
      ({ state, address, version, attempts, writes, evidence }) => ({
        state,
        address,
        version,
        attempts,
        writes,
        evidence,
      }),
    ),
  );
}
