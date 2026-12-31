import { questions, retrieve, benchmark } from "../src/knowledge.ts";
for (const config of [
  {},
  { rerank: false },
  { mode: "lexical" },
  { mode: "dense" },
  { depth: 1 },
  { split: true },
]) {
  const { rows, ...metrics } = benchmark(config);
  console.log(config, metrics);
  console.table(
    questions.map((q, i) => {
      const r = retrieve(q, config);
      return {
        case: q.name,
        rank: r.ranked.map((x) => x.id).join(" "),
        citations: r.quotes.map((x) => x.id).join(" "),
        ...rows[i],
      };
    }),
  );
}
