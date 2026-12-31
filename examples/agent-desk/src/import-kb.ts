import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, lstatSync } from "node:fs";
import { parse, terms, encoder, material, type Chunk } from "./documents";
import { embed } from "./encoders";
import { postgres, within, type Database } from "./db";

function readCorpus(tenant: string) {
  const dir = "/input/" + tenant;
  if (!lstatSync(dir).isDirectory()) throw Error("missing tenant directory");
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((x) => !x.name.startsWith("."))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const chunks: Chunk[] = [];
  for (const file of files) {
    const path = dir + "/" + file.name;
    if (
      !file.isFile() ||
      !/^[-_ .\p{L}\p{N}]{1,90}\.(md|txt)$/iu.test(file.name) ||
      statSync(path).size > 1048576
    )
      throw Error("expect regular UTF-8 Markdown or text under 1 MiB");
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(
      readFileSync(path),
    );
    if (raw.includes("\0")) throw Error("binary input");
    const rows = parse(file.name, raw);
    if (!rows.length) throw Error("empty document");
    chunks.push(...rows);
    if (chunks.length > 2000) throw Error("exercise limit exceeded");
  }
  if (!chunks.length) throw Error("empty corpus");
  return chunks;
}
async function publish(db: Database, tenant: string) {
  const chunks = readCorpus(tenant);
  const snapshot = createHash("sha256")
    .update(JSON.stringify([encoder, chunks]))
    .digest("hex");
  const found = await within(db, tenant, (q) =>
    q("SELECT 1 FROM kb_versions WHERE tenant=$1 AND snapshot=$2", [
      tenant,
      snapshot,
    ]),
  );
  const vectors: number[][] = [];
  if (!found.length)
    for (const chunk of chunks)
      vectors.push(await embed(material(chunk), false, tenant));
  // Only publication holds a database connection. Concurrent publishers serialize per store.
  await within(db, tenant, async (q) => {
    await q("SELECT pg_advisory_xact_lock(333,$1::int)", [
      tenant.charCodeAt(0),
    ]);
    const fresh = await q(
      "INSERT INTO kb_versions(tenant,snapshot,encoder) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING snapshot",
      [tenant, snapshot, encoder],
    );
    if (fresh.length) {
      if (vectors.length !== chunks.length) throw Error("index changed");
      for (const [i, c] of chunks.entries()) {
        await q(
          "INSERT INTO kb_chunks(tenant,snapshot,ref,doc,section,line_no,body,lex,embedding) VALUES($1,$2,$3,$4,$5,$6,$7,to_tsvector('simple',$8),$9::vector)",
          [
            tenant,
            snapshot,
            c.ref,
            c.doc,
            c.section,
            c.line_no,
            c.body,
            terms(material(c)).join(" "),
            JSON.stringify(vectors[i]),
          ],
        );
      }
    }
    await q("UPDATE kb_versions SET active=false WHERE tenant=$1 AND active", [
      tenant,
    ]);
    await q(
      "UPDATE kb_versions SET active=true WHERE tenant=$1 AND snapshot=$2",
      [tenant, snapshot],
    );
  });
  console.log({
    tenant,
    snapshot,
    chunks: chunks.length,
    embedded: vectors.length,
  });
}
async function main() {
  const password = process.env.DESK_IMPORT;
  if (!password) throw Error("missing importer config");
  const tenants = ["A", "B"],
    chosen = process.argv.slice(2);
  if (chosen.some((t) => !tenants.includes(t))) throw Error("unknown tenant");
  const db = postgres("db", password, tenants, "desk_loader");
  try {
    for (const t of chosen.length ? chosen : tenants) await publish(db, t);
  } finally {
    await db.close();
  }
}
main().catch((e) => {
  console.error("Import stopped", e.code ?? e.name);
  process.exitCode = 1;
});
