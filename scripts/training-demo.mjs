import {
  experiment,
  presets,
  defaults,
  modes,
  estimate,
} from "../src/training.ts";
console.table(
  presets.map(([name, changes]) => {
    const { curve, scores, referred } = experiment({ ...defaults, ...changes });
    return {
      name,
      train: curve.at(-1).loss.toFixed(3),
      validation: curve.at(-1).valid.toFixed(3),
      ...Object.fromEntries(modes.map((m, i) => [m, scores[i]])),
      referred,
    };
  }),
);
console.table(
  [4, 8, 16, 32].map((r) => ({ rank: r, ...estimate(r, 2, 4096, 4096, 32) })),
);
