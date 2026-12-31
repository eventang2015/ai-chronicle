import { scenarios, run } from "../src/coordination.ts";
for (const recovery of [true, false]) {
  console.log(recovery ? "自动恢复" : "暂停恢复");
  console.table(
    scenarios.map(([id, name]) => {
      const { final: s } = run(id, { recovery });
      return {
        name,
        status: s.status,
        drafts: s.drafts,
        reservedFen: s.held,
        rpc: s.calls,
      };
    }),
  );
}
console.table(
  run("offline").events.map((e) => ({
    actor: e.actor,
    step: e.title,
    version: e.state.version,
  })),
);
