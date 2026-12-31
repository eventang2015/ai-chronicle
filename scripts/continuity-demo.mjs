import { view, views, breaks, restore } from "../src/continuity.ts";
console.table(
  views.map(([scenario, v]) => {
    const { ticket, suggestion, version } = view(v);
    return {
      scenario,
      day: v.day,
      known: v.known,
      ticket,
      suggestion,
      version,
    };
  }),
);
console.table(
  breaks.flatMap((fault) =>
    [false, true].map((unsafe) => {
      const { action, saved, count, outcome } = restore(fault, unsafe);
      return { fault, unsafe, action, saved, count, outcome };
    }),
  ),
);
