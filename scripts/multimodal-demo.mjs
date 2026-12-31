import { inspect, presets, replay } from "../src/multimodal.ts";
console.table(
  presets.map(([scenario, c]) => {
    const result = inspect(c);
    return {
      scenario,
      frames: result.frames.length,
      hits: result.hits.join(", "),
      result: result.title,
      page: result.page?.id ?? "—",
    };
  }),
);
const options = [false, true];
console.table(
  options.flatMap((flush) =>
    options.map((guard) => {
      const { stale, delay } = replay({ flush, guard });
      return { flush, guard, stale, delay };
    }),
  ),
);
