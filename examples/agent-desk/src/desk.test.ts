import "reflect-metadata";
import { test, before, after } from "node:test";
import { strict as assert } from "node:assert";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { embedded, type Database } from "./db";
import { LocalBus } from "./transport";
import { DeskModule } from "./app";
import { validation } from "./api";
import { Processor, Relay } from "./execution";

let app: INestApplication, db: Database, relay: Relay, processor: Processor;
const bus = new LocalBus();
const key = { tenant: "A", id: "r9" };
const http = () => request(app.getHttpServer());
const submit = (id = "r9", ticket = "T1", actor = "alice") =>
  http()
    .post("/v1/runs")
    .set("X-Demo-User", actor)
    .set("Idempotency-Key", id)
    .send({ ticket });
const get = (actor = "alice") =>
  http().get("/v1/runs/r9").set("X-Demo-User", actor);
const decide = (decision: string, actor = "ann") =>
  http()
    .post("/v1/runs/r9/decision")
    .set("X-Demo-User", actor)
    .send({ decision });
const sql = (s: string) => db.transaction((q) => q(s));
const wallet = async () =>
  (await http().get("/v1/overview").set("X-Demo-User", "ann").expect(200)).body
    .wallet;
before(async () => {
  db = await embedded();
  const root = await Test.createTestingModule({
    imports: [DeskModule.register(db, bus)],
  }).compile();
  app = root.createNestApplication();
  app.useGlobalPipes(validation());
  await app.init();
  processor = app.get(Processor);
  relay = app.get(Relay);
  bus.start((k) => processor.consume(k));
});
after(async () => {
  await app?.close();
  await bus.close();
  await db?.close();
});
async function reset() {
  await sql("TRUNCATE events,ledger,outbox,runs");
  await sql("UPDATE tenants SET available=120,held=0,spent=0");
  await sql("UPDATE members SET enabled=true");
  await sql("UPDATE releases SET active=false");
  await sql("UPDATE releases SET active=true WHERE rev=7");
}
test("Health, input whitelist, demo principal, role and tenant scope", async () => {
  await reset();
  await http().get("/live").expect(200);
  await http().get("/ready").expect(200);
  await http().get("/v1/overview").expect(401);
  await http().get("/v1/overview").set("X-Demo-User", "alice").expect(403);
  await http()
    .post("/v1/runs")
    .set("X-Demo-User", "alice")
    .set("Idempotency-Key", "r9")
    .send({ tenant: "B", ticket: "T1" })
    .expect(400);
  await submit("bad key").expect(400);
  await submit("r9", "T1", "ann").expect(403);
  await submit("r9", "T2", "bob").expect(404);
  await submit().expect(202);
  await get("bob").expect(404);
  await decide("approved", "alice").expect(403);
  await decide("approved").expect(409);
});
test("Two tenants may share r9 without reading the other manual", async () => {
  await reset();
  await submit().expect(202);
  await submit("r9", "T1", "bob").expect(202);
  assert.equal(await relay.tick(), 2);
  assert.match((await get()).body.draft, /购买凭证/);
  assert.match((await get("bob")).body.draft, /本店售后/);
});
test("Duplicate intent, pinned version, duplicate delivery and approval replay", async () => {
  await reset();
  await Promise.all([submit().expect(202), submit().expect(202)]);
  await submit("r9", "T2").expect(409);
  assert.deepEqual(await wallet(), { available: 108, held: 12, spent: 0 });
  await sql("UPDATE releases SET active=false WHERE tenant='A'");
  await sql("UPDATE releases SET active=true WHERE tenant='A' AND rev=8");
  await relay.tick();
  await processor.consume(key);
  await decide("approved").expect(200);
  await decide("approved").expect(200);
  await decide("rejected").expect(409);
  const { body } = await get();
  assert.equal(body.rev, 7);
  assert.match(body.draft, /购买凭证/);
  assert.deepEqual(
    body.events.map((e: { event: string }) => e.event),
    ["queued", "started", "review", "approved"],
  );
  assert.deepEqual(await wallet(), { available: 112, held: 0, spent: 8 });
  assert.equal((await submit("next")).body.rev, 8);
});
test("Expired worker cannot overwrite a newer claim", async () => {
  await reset();
  await submit().expect(202);
  const old = await processor.claim(key);
  assert.ok(old);
  assert.equal(await processor.claim(key), null);
  await sql("UPDATE runs SET lease_until=now()-interval '1 second'");
  const current = await processor.claim(key);
  assert.ok(current);
  assert.equal(await processor.complete(old, "old"), "stale");
  assert.equal(await processor.complete(current, "new"), "review");
  assert.equal((await get()).body.draft, "new");
});
test("Lost delivery is eligible again after the outbox timer", async () => {
  await reset();
  await submit().expect(202);
  bus.start(async () => {
    throw Error("offline");
  });
  try {
    await assert.rejects(() => relay.tick(), /offline/);
  } finally {
    bus.start((k) => processor.consume(k));
  }
  assert.equal(await relay.tick(), 0);
  await sql("UPDATE outbox SET next_at=now()");
  assert.equal(await relay.tick(), 1);
  assert.equal((await get()).body.state, "review");
});
test("T2 retries once and rejection does not reverse generation cost", async () => {
  await reset();
  await submit("r9", "T2").expect(202);
  await relay.tick();
  assert.equal((await get()).body.state, "queued");
  await relay.tick();
  await decide("rejected").expect(200);
  const { body } = await get();
  assert.equal(body.attempt, 2);
  assert.equal(body.points, 8);
  assert.equal(body.state, "rejected");
});
test("T3 exhausts three attempts and releases the full reservation", async () => {
  await reset();
  await submit("r9", "T3").expect(202);
  for (let i = 0; i < 3; i++) await relay.tick();
  assert.equal(await relay.tick(), 0);
  assert.equal((await get()).body.state, "failed");
  assert.deepEqual(await wallet(), { available: 120, held: 0, spent: 0 });
});
test("Revocation in flight discards draft and releases hold", async () => {
  await reset();
  await submit().expect(202);
  const claim = await processor.claim(key);
  assert.ok(claim);
  await sql("UPDATE members SET enabled=false WHERE actor='alice'");
  assert.equal(await processor.complete(claim, "not visible"), "failed");
  await get().expect(403);
  assert.equal((await get("ann")).body.draft, null);
  assert.deepEqual(await wallet(), { available: 120, held: 0, spent: 0 });
});
test("Insufficient budget rolls back both the run and its delivery", async () => {
  await reset();
  for (let i = 0; i < 10; i++) await submit("case-" + i).expect(202);
  await submit().expect(409);
  await get().expect(404);
  assert.equal((await sql("SELECT * FROM outbox")).length, 10);
});
test("A ledger constraint failure rolls back effects and recovery settles once", async () => {
  await reset();
  await submit().expect(202);
  const claim = await processor.claim(key);
  assert.ok(claim);
  await sql("ALTER TABLE ledger ADD CONSTRAINT fail_fixture CHECK(points=0)");
  try {
    await assert.rejects(
      () => processor.complete(claim, "draft"),
      /fail_fixture/,
    );
  } finally {
    await sql("ALTER TABLE ledger DROP CONSTRAINT fail_fixture");
  }
  assert.deepEqual(await wallet(), { available: 108, held: 12, spent: 0 });
  assert.equal((await get()).body.state, "running");
  assert.equal((await sql("SELECT * FROM outbox")).length, 1);
  await sql("UPDATE runs SET lease_until=now()-interval '1 second'");
  await relay.tick();
  assert.equal((await get()).body.points, 8);
});
