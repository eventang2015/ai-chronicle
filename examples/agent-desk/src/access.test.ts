import "reflect-metadata";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { pair } from "./fixture";
import { issue } from "./verify";
import { AccessTokens, issuer, audience } from "./access";
import { DeskModule } from "./app";
import { validation } from "./api";
import { embedded, within, type Database } from "./db";
import { LocalBus } from "./transport";
import { reconcile, leased } from "./schedule";
import { accessLog } from "./monitor";
import type Redis from "ioredis";
const keys = pair(),
  verifier = new AccessTokens(keys.publicKey);
let db: Database, app: INestApplication;
const http = () => request(app.getHttpServer());
const bearer = (sub = "alice", tid = "A") =>
  "Bearer " + issue(keys.privateKey, sub, tid);
before(async () => {
  db = await embedded();
  db.scopes = ["A", "B"];
  const m = await Test.createTestingModule({
    imports: [DeskModule.register(db, new LocalBus(), verifier)],
  }).compile();
  app = m.createNestApplication();
  app.use(accessLog);
  app.useGlobalPipes(validation());
  await app.init();
});
after(async () => {
  await app?.close();
  await db?.close();
});
test("secure configuration requires a verifier, ignores demo selectors", async () => {
  assert.throws(() => DeskModule.register(db, new LocalBus()));
  await http().get("/v1/overview").set("X-Demo-User", "ann").expect(401);
});
test("enforce audience, issuer, expiry, max age and required claims", async () => {
  for (const cfg of [
    { issuer: "elsewhere" },
    { audience: "other" },
    { expiresIn: -1 },
    { expiresIn: 600 },
    { noTimestamp: true },
  ]) {
    const jwt = new JwtService().sign(
      { sub: "alice", tid: "A" },
      {
        privateKey: keys.privateKey,
        issuer,
        audience,
        algorithm: "RS256",
        expiresIn: 300,
        ...cfg,
      },
    );
    await assert.rejects(verifier.read("Bearer " + jwt));
  }
  await assert.rejects(verifier.read(bearer("alice", "elsewhere")));
});
test("member checks and reviewer-only metrics", async () => {
  await http().get("/v1/metrics").set("Authorization", bearer()).expect(403);
  await http()
    .get("/v1/metrics")
    .set("Authorization", bearer("ann"))
    .expect(200)
    .expect("X-Request-Id", /.+/)
    .expect(/desk_oldest_pending_seconds 0/);
  await http()
    .get("/v1/overview")
    .set("Authorization", bearer("ann", "B"))
    .expect(403);
});
test("same client id in A and B, both balances reconcile", async () => {
  for (const [sub, tid, ticket] of [
    ["alice", "A", "T2"],
    ["bob", "B", "T1"],
  ]) {
    await http()
      .post("/v1/runs")
      .set("Authorization", bearer(sub, tid))
      .set("Idempotency-Key", "same")
      .send({ ticket })
      .expect(202);
    assert.equal(await reconcile(db, tid), true);
  }
  const r = await http()
    .get("/v1/runs/same")
    .set("Authorization", bearer())
    .expect(200);
  assert.equal(r.body.ticket, "T2");
  await assert.rejects(within(db, "unknown", (q) => q("SELECT 1")));
});
test("member revocation affects the same unexpired JWT", async () => {
  const token = bearer("ann");
  await http().get("/v1/overview").set("Authorization", token).expect(200);
  await db.transaction((q) =>
    q("UPDATE members SET enabled=false WHERE actor='ann'"),
  );
  await http().get("/v1/overview").set("Authorization", token).expect(403);
});
test("a busy audit lease skips work and release is attempted after error", async () => {
  let busy = true,
    released = 0;
  const client = {
    set: async () => (busy ? null : "OK"),
    eval: async () => released++,
  } as unknown as Redis;
  const work = async () => {
    throw Error("audit error");
  };
  assert.equal(await leased(client, "desk:audit:A", work), false);
  busy = false;
  await assert.rejects(leased(client, "desk:audit:A", work), /audit error/);
  assert.equal(released, 1);
});
