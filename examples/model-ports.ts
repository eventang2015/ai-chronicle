// No SDK credentials or external calls. Inject adapters after choosing a data policy.
export type Location = "local" | "managed";
export type Plan = Record<"generate" | "embed" | "rerank", Location>;
export const plans = {
  local: { generate: "local", embed: "local", rerank: "local" },
  hybrid: { generate: "managed", embed: "local", rerank: "local" },
  cloud: { generate: "managed", embed: "managed", rerank: "managed" },
} as const satisfies Record<string, Plan>;
export interface Generator {
  generate(input: { question: string; evidence: string[] }): Promise<string>;
}
export interface Embedder {
  space: string;
  embed(input: string[], kind: "query" | "document"): Promise<number[][]>;
}
export interface Reranker {
  calibration: string;
  rank(
    question: string,
    documents: string[],
  ): Promise<{ index: number; score: number }[]>;
}
export interface Stack {
  generate: Generator;
  embed: Embedder;
  rerank: Reranker;
}
export function select(plan: Plan, adapters: Record<Location, Stack>): Stack {
  return {
    generate: adapters[plan.generate].generate,
    embed: adapters[plan.embed].embed,
    rerank: adapters[plan.rerank].rerank,
  };
}
// Values are counts AFTER prompt formatting. All example prices are fictional.
export function estimate(
  plan: Plan,
  usage = { input: 500, output: 80, query: 30, index: 1200, pairs: 6 },
  price = { input: 2, output: 6, embed: 0.5, pair: 0.0001 },
) {
  const generation =
    plan.generate === "managed"
      ? (usage.input * price.input + usage.output * price.output) / 1e6
      : 0;
  const embedding =
    plan.embed === "managed" ? (usage.query * price.embed) / 1e6 : 0;
  const indexing =
    plan.embed === "managed" ? (usage.index * price.embed) / 1e6 : 0;
  const ranking = plan.rerank === "managed" ? usage.pairs * price.pair : 0;
  return { perQuery: generation + embedding + ranking, indexing };
}
type Index = { space: string; search: (vector: number[]) => Promise<string[]> };
export async function answer(
  stack: Stack,
  index: Index,
  policy: { calibration: string; floor: number },
  question: string,
) {
  // The caller has already checked that each chosen destination may receive this data.
  if (stack.embed.space !== index.space) throw Error("reindex required");
  if (
    stack.rerank.calibration !== policy.calibration ||
    !Number.isFinite(policy.floor)
  )
    throw Error("recalibrate first");
  const [query] = await stack.embed.embed([question], "query");
  if (!query?.length || !query.every(Number.isFinite))
    throw Error("invalid vector");
  const docs = await index.search(query);
  if (!docs.length) return null;
  const rows = await stack.rerank.rank(question, docs);
  if (
    rows.length !== docs.length ||
    new Set(rows.map((x) => x.index)).size !== docs.length ||
    rows.some(
      (x) =>
        !Number.isInteger(x.index) ||
        x.index < 0 ||
        x.index >= docs.length ||
        !Number.isFinite(x.score),
    )
  )
    throw Error("ranking mismatch");
  const evidence = rows
    .filter((x) => x.score >= policy.floor)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => docs[x.index]);
  if (!evidence.length) return null;
  return stack.generate.generate({ question, evidence });
}
