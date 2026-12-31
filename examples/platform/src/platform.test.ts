import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { test, before, after } from "node:test";
import { strict as assert } from "node:assert";
import { ForbiddenException, ConflictException } from "@nestjs/common";
import { embedded, type Database } from "./db";
import { LocalQueue } from "./queue";
import {
  PlatformModule,
  Processor,
  Worker,
  Relay,
  Runs,
  ModelGateway,
} from "./platform";
import type { TestingModule } from "@nestjs/testing";
let db: Database, app: TestingModule;
const a = { tenant: "A", actor: "u1" },
  b = { tenant: "B", actor: "u2" };
const queue = new LocalQueue();
const job = { tenant: "A", id: "demo" };
before(async () => {
  db = await embedded();
  app = await Test.createTestingModule({
    imports: [PlatformModule.register(db, queue)],
  }).compile();
});
after(async () => {
  await app?.close();
  await db?.close();
});
async function one(sql: string) {
  return (await db.transaction((q) => q(sql)))[0];
}
function wallet() {
  return one("SELECT available,held,spent FROM wallet WHERE tenant='A'");
}
async function reset() {
  await db.transaction(async (q) => {
    await q("TRUNCATE usage_ledger,outbox,runs");
    await q("UPDATE wallet SET available=40,held=0,spent=0");
    await q("UPDATE registry SET active=7");
    await q("UPDATE member_access SET enabled=true");
  });
  app.get(ModelGateway).primaryHealthy = true;
}
test("Tenant scope is applied to both run keys and source documents", async () => {
  await reset();
  await assert.rejects(
    () => app.get(Runs).submit({ ...a, tenant: "B" }, "demo", "T1"),
    ForbiddenException,
  );
  for (const p of [a, b]) {
    await app.get(Runs).submit(p, "demo", "T1");
    await app.get(Processor).consume({ tenant: p.tenant, id: "demo" });
    const row = await app.get(Runs).submit(p, "demo", "T1");
    assert.ok(row.result?.startsWith(p.tenant));
  }
});
test("Duplicate submission, release switch and lost ACK produce one charge at the frozen release", async () => {
  await reset();
  const runs = app.get(Runs);
  await runs.submit(a, "demo", "T1");
  await runs.submit(a, "demo", "T1");
  await assert.rejects(() => runs.submit(a, "demo", "T2"), ConflictException);
  assert.deepEqual(await wallet(), { available: 28, held: 12, spent: 0 });
  await one("UPDATE registry SET active=8 WHERE tenant='A'");
  assert.equal(await app.get(Relay).flush(), 1);
  const delivery = await queue.take();
  assert.ok(delivery);
  assert.equal(await app.get(Processor).consume(delivery.job), "succeeded");
  assert.equal(await app.get(Worker).once(), "duplicate");
  assert.equal(await app.get(Worker).once(), "idle");
  assert.deepEqual(await wallet(), { available: 32, held: 0, spent: 8 });
  assert.equal(
    (await runs.submit(a, "demo", "T1")).result,
    "A · 请补充购买凭证",
  );
  assert.equal((await runs.submit(a, "new", "T2")).rev, 8);
});
test("Revoke while queued refunds all credits and never charges", async () => {
  await reset();
  await app.get(Runs).submit(a, "demo", "T1");
  await one("UPDATE member_access SET enabled=false WHERE tenant='A'");
  assert.equal(await app.get(Processor).consume(job), "rejected");
  assert.deepEqual(await wallet(), { available: 40, held: 0, spent: 0 });
  assert.equal(await one("SELECT * FROM usage_ledger"), undefined);
});
test("Overspending rolls back creation and outbox", async () => {
  await reset();
  for (let i = 0; i < 3; i++) await app.get(Runs).submit(a, "run" + i, "T1");
  await assert.rejects(
    () => app.get(Runs).submit(a, "last", "T1"),
    ConflictException,
  );
  assert.deepEqual(await wallet(), { available: 4, held: 36, spent: 0 });
  for (const table of ["runs", "outbox"])
    assert.equal(
      await one("SELECT * FROM " + table + " WHERE id='last'"),
      undefined,
    );
});
test("A ledger failure rolls back and leaves delivery pending for fallback", async () => {
  await reset();
  app.get(ModelGateway).primaryHealthy = false;
  await app.get(Runs).submit(a, "demo", "T1");
  await app.get(Relay).flush();
  await one(
    "ALTER TABLE usage_ledger ADD CONSTRAINT demo_guard CHECK(charge=0)",
  );
  await assert.rejects(() => app.get(Worker).once(), /demo_guard/);
  assert.deepEqual(await wallet(), { available: 28, held: 12, spent: 0 });
  assert.equal((await one("SELECT state FROM runs")).state, "queued");
  await one("ALTER TABLE usage_ledger DROP CONSTRAINT demo_guard");
  assert.equal(await app.get(Worker).once(), "succeeded");
  assert.deepEqual(await wallet(), { available: 30, held: 0, spent: 10 });
  assert.equal((await one("SELECT model FROM usage_ledger")).model, "backup");
});
