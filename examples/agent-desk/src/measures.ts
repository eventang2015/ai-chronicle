export function measure(ids: string[], expected: string[], k: number) {
  const gold = new Set(expected);
  if (gold.size === 0 || k <= 0)
    throw Error("use rejection metrics for negatives");
  const top = ids.slice(0, k);
  const match = top.findIndex((x) => gold.has(x));
  return {
    recall: new Set(top.filter((x) => gold.has(x))).size / gold.size,
    mrr: match < 0 ? 0 : 1 / (match + 1),
    hit: Number(match >= 0),
  };
}
