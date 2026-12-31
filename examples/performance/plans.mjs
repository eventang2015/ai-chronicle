import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
// Reuse the existing platform exercise's pinned PGlite. No server connection.
const requireFromPlatform = createRequire(
  new URL("../platform/package.json", import.meta.url),
);
const { PGlite } = requireFromPlatform("@electric-sql/pglite");
const db = new PGlite();
const sort = " ORDER BY created_at DESC,id DESC ";
const query =
  "SELECT created_at,id,title FROM tickets WHERE tenant=1 AND state='done'";
const offset = query + sort + " OFFSET 15000 LIMIT 20";
async function explain(label, sql, params = []) {
  const report = await db.query(
    "EXPLAIN (ANALYZE,BUFFERS,TIMING OFF) " + sql,
    params,
  );
  console.log(
    label + "\n" + report.rows.map((row) => row["QUERY PLAN"]).join("\n"),
  );
  return (await db.query(sql, params)).rows;
}
try {
  await db.exec(
    readFileSync(new URL("./fixture.sql", import.meta.url), "utf8"),
  );
  const original = await explain("A / no feed index", offset);
  await db.exec(
    "CREATE INDEX ticket_feed ON tickets(tenant,state,created_at DESC,id DESC) INCLUDE(title); ANALYZE tickets;",
  );
  const indexed = await explain("B / indexed offset", offset);
  // Use OFFSET only to recreate the previous page's last tuple in this exercise.
  const [anchor] = (await db.query(query + sort + " OFFSET 14999 LIMIT 1"))
    .rows;
  const cursor = query + " AND (created_at,id)<($1,$2)" + sort + " LIMIT 20";
  const page = await explain("C / indexed seek", cursor, [
    anchor.created_at,
    anchor.id,
  ]);
  assert.equal(page.length, 20);
  assert.deepEqual(indexed, original);
  assert.deepEqual(page, original);
  console.log(
    "Same 20 rows before/after; compare actual rows under Limit, not just execution time.",
  );
} finally {
  await db.close();
}
