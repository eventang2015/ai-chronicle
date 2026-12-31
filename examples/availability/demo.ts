import { DatabaseSync } from "node:sqlite";
import { strict as assert } from "node:assert";
import { base, forecast } from "../../src/availability.ts";

// A single authoritative database. Infrastructure fencing is a precondition.
const db = new DatabaseSync(":memory:");
db.exec(`
 CREATE TABLE authority(owner TEXT NOT NULL,epoch INTEGER NOT NULL);
 INSERT INTO authority VALUES('A',41);
 CREATE TABLE inbox(tenant TEXT,op TEXT,points INTEGER NOT NULL,PRIMARY KEY(tenant,op));
 CREATE TABLE wallet(tenant TEXT PRIMARY KEY,spent INTEGER NOT NULL CHECK(spent>=0));
 INSERT INTO wallet VALUES('A',0);
 CREATE TABLE outbox(tenant TEXT,op TEXT,PRIMARY KEY(tenant,op));
`);
function settle(owner: string, epoch: number, points: number, fail = false) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const allowed = db
      .prepare("SELECT 1 FROM authority WHERE owner=? AND epoch=?")
      .get(owner, epoch);
    if (!allowed) {
      db.exec("ROLLBACK");
      return "fenced";
    }
    const inserted = db
      .prepare(
        "INSERT INTO inbox VALUES('A','R9',?) ON CONFLICT(tenant,op) DO NOTHING",
      )
      .run(points);
    if (!inserted.changes) {
      const row = db
        .prepare("SELECT points FROM inbox WHERE tenant='A' AND op='R9'")
        .get();
      db.exec("ROLLBACK");
      return row?.points === points ? "duplicate" : "conflict";
    }
    const update = db
      .prepare("UPDATE wallet SET spent=spent+? WHERE tenant='A'")
      .run(points);
    if (update.changes !== 1 || fail) throw Error("abort before outbox");
    db.exec("INSERT INTO outbox VALUES('A','R9'); COMMIT");
    return "settled";
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
try {
  // The exercise assumes the old region is isolated and R9 was confirmed by the issuer.
  db.exec(
    "UPDATE authority SET owner='B',epoch=42 WHERE owner='A' AND epoch=41",
  );
  assert.equal(settle("A", 41, 8), "fenced");
  assert.throws(() => settle("B", 42, 8, true), /abort before outbox/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM inbox").get()?.n, 0);
  assert.equal(db.prepare("SELECT spent FROM wallet").get()?.spent, 0);
  const results = [settle("B", 42, 8), settle("B", 42, 8), settle("B", 42, 9)];
  assert.deepEqual(results, ["settled", "duplicate", "conflict"]);
  assert.equal(db.prepare("SELECT spent FROM wallet").get()?.spent, 8);
  assert.equal(db.prepare("SELECT count(*) AS n FROM outbox").get()?.n, 1);
  console.log(
    "old writer fenced, rollback verified",
    results,
    "spent 8, outbox 1",
  );
} finally {
  db.close();
}

// A single due bucket spread over 64 virtual shards. Visit one batch per shard per pass.
const total = 1_000_000,
  shards = 64,
  batch = 250;
const queues = Array.from({ length: shards }, () => [] as number[]);
for (let id = 0; id < total; id++) queues[id % shards].push(id);
const seen = new Uint8Array(total);
let claimed = 0,
  reads = 0;
for (
  let offset = 0;
  offset < Math.max(...queues.map((q) => q.length));
  offset += batch
) {
  for (const q of queues) {
    if (offset >= q.length) continue;
    reads++;
    for (let i = offset; i < Math.min(offset + batch, q.length); i++) {
      const id = q[i];
      if (seen[id]) throw Error("duplicate " + id);
      seen[id] = 1;
      claimed++;
    }
  }
}
assert.equal(claimed, total);
assert.ok(seen.every((value) => value === 1));
assert.equal(reads, 4032);
console.log({ shards, reads, claimed, duplicates: 0 });
const { seconds, net, drain } = forecast(base);
assert.deepEqual([seconds, net, drain], [95, 1000, 1000]);
console.log(
  "estimated seconds until cutover",
  seconds,
  "then to clear backlog",
  drain,
);
