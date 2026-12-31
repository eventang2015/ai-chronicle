// Illustrative price book only. Integer nano-units, never floating-point currency.
export type Capability = "generate" | "embed" | "rerank";
export type Usage = {
  input: number;
  output: number;
  units: number;
  kind: "tokens" | "pairs" | "search";
};
export const tariff = "training-36";
export const holds = { generate: 2048, embed: 512, rerank: 3072 };
export const prices = {
  generate: 2000,
  completion: 6000,
  embed: 500,
  rerank: 800,
  pairs: 100000,
  search: 120000,
};
export function amount(task: Capability, u: Usage) {
  for (const n of [u.input, u.output, u.units])
    if (!Number.isSafeInteger(n) || n < 0 || n > 10000000)
      throw Error("invalid usage");
  if (u.kind !== "tokens") {
    if (task !== "rerank" || u.input || u.output || !u.units)
      throw Error("wrong unit");
    return u.units * prices[u.kind];
  }
  if (u.units || !u.input || (task !== "generate" && u.output))
    throw Error("wrong tokens");
  return u.input * prices[task] + u.output * prices.completion;
}
export function admit(
  requests: number,
  tokens: number,
  task: Capability,
  rpm: number,
  limit: number,
) {
  return requests < rpm && tokens + holds[task] <= limit;
}
