import { within, type Database } from "./db";
import { type Chunk, terms, encoder } from "./documents";
import { embed, rerank } from "./encoders";

import { assemble } from "./context";
export type Hit = Chunk & { score: number };
export function fuse(semantic: Chunk[], lexical: Chunk[], k = 60) {
  const ranks = new Map<string, Chunk & { rrf: number }>();
  for (const list of [semantic, lexical])
    list.forEach((item, i) => {
      const entry = ranks.get(item.ref) ?? { ...item, rrf: 0 };
      entry.rrf += 1 / (k + i + 1);
      ranks.set(item.ref, entry);
    });
  return [...ranks.values()].sort(
    (a, b) => b.rrf - a.rrf || a.ref.localeCompare(b.ref),
  );
}
export class Knowledge {
  constructor(
    private db: Database,
    readonly enabled: boolean,
  ) {}
  async search(tenant: string, question: string, snapshot?: string) {
    if (!this.enabled) throw Error("knowledge disabled");
    const vector = await embed(question, true, tenant),
      words = terms(question).join(" | ");
    const { version, semantic, lexical } = await within(
      this.db,
      tenant,
      async (q) => {
        const [v] = await q<{ snapshot: string; encoder: string }>(
          "SELECT snapshot,encoder FROM kb_versions WHERE tenant=$1 AND CASE WHEN $2::text IS NULL THEN active ELSE snapshot=$2 END",
          [tenant, snapshot ?? null],
        );
        if (!v || v.encoder !== encoder) throw Error("no compatible snapshot");
        const base =
          "SELECT ref,doc,section,line_no,body FROM kb_chunks WHERE tenant=$1 AND snapshot=$2 ";
        const semantic = await q<Chunk>(
          base + "ORDER BY embedding <=> $3::vector,ref LIMIT 8",
          [tenant, v.snapshot, JSON.stringify(vector)],
        );
        const lexical = words
          ? await q<Chunk>(
              base +
                "AND lex @@ to_tsquery('simple',$3) ORDER BY ts_rank(lex,to_tsquery('simple',$3)) DESC,ref LIMIT 8",
              [tenant, v.snapshot, words],
            )
          : [];
        return { version: v.snapshot, semantic, lexical };
      },
    );
    const fused = fuse(semantic, lexical).slice(0, 6);
    const scores = await rerank(question, fused, tenant);
    const ranked = fused
      .map((hit, i) => ({ ...hit, score: scores.get(i)! }))
      .sort((a, b) => b.score - a.score || b.rrf - a.rrf);
    const cloud =
      process.env.DESK_UNIFIED === "1" && process.env.DESK_RANK_MODEL;
    const floor = cloud ? Number(process.env.DESK_RANK_FLOOR) : -2,
      gap = cloud ? Number(process.env.DESK_RANK_GAP) : 2;
    if (
      !Number.isFinite(floor) ||
      !Number.isFinite(gap) ||
      gap < 0 ||
      (cloud && (!process.env.DESK_RANK_FLOOR || !process.env.DESK_RANK_GAP))
    )
      throw Error("calibration required");
    const { context, evidence } = assemble(ranked, question, 220, floor, gap);
    return { version, semantic, lexical, fused, ranked, evidence, context };
  }
}
