import { defaults, presets, runReview } from "../src/security.ts";
console.table(
  presets.map(([scene, patch]) => {
    const r = runReview({ ...defaults, ...patch });
    return {
      scene,
      code: r.code,
      modelFields: Object.keys(r.context ?? {}).length,
      reviewRows: r.rows,
      auditRows: r.persisted.length,
    };
  }),
);
console.table(runReview({ ...defaults, approved: true }).persisted);
