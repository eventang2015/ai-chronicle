export const threshold = -2;
function codes(s: string) {
  return [
    ...new Set(
      s
        .normalize("NFKC")
        .toUpperCase()
        .match(/\b[A-Z]{2,12}-\d+\b/g) ?? [],
    ),
  ];
}
// Shared by the Worker and the offline teaching replay. Only complete passages fit.
export function assemble<T extends { body: string; score: number }>(
  hits: T[],
  question: string,
  budget = 220,
  floor = threshold,
  gap = 2,
) {
  const missing = new Set(codes(question)),
    explicit = missing.size > 0;
  const evidence: T[] = [],
    seen = new Set<string>();
  let context = "";
  for (const h of hits) {
    if (h.score < floor || seen.has(h.body)) continue;
    const covered = codes(h.body).filter((code) => missing.has(code));
    if (explicit ? covered.length === 0 : h.score < hits[0].score - gap)
      continue;
    const next = context ? context + "\n" + h.body : h.body;
    if (next.length > budget) continue;
    evidence.push(h);
    seen.add(h.body);
    context = next;
    for (const code of covered) missing.delete(code);
    if (evidence.length === 2) break;
  }
  if (missing.size) return { context: "", evidence: [] as T[] };
  return { context, evidence };
}
