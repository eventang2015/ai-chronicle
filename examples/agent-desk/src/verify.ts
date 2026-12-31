import { readFileSync } from "node:fs";
import { JwtService } from "@nestjs/jwt";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { issuer, audience } from "./access";

export function issue(privateKey: string, sub: string, tid: string) {
  return new JwtService().sign(
    { sub, tid },
    { privateKey, issuer, audience, algorithm: "RS256", expiresIn: 300 },
  );
}

async function verify() {
  const key = readFileSync(".env.desk31.key", "utf8");
  const alice = issue(key, "alice", "A"),
    ann = issue(key, "ann", "A"),
    bob = issue(key, "bob", "B");
  const id = "accept31";
  async function call(
    token: string,
    path: string,
    status: number,
    body?: object,
  ) {
    const r = await fetch("http://127.0.0.1:3131/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": id,
        ...(token
          ? { Authorization: "Bearer " + token }
          : { "X-Demo-User": "ann" }),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    assert.equal(r.status, status, path + " status " + r.status);
    assert.ok(r.headers.has("x-request-id"));
    return path === "metrics" ? r.text() : r.json();
  }
  await call("", "overview", 401);
  await call(alice, "metrics", 403);
  await Promise.all([
    call(alice, "runs", 202, { ticket: "T2" }),
    call(alice, "runs", 202, { ticket: "T2" }),
    call(bob, "runs", 202, { ticket: "T1" }),
  ]);
  const run = "runs/" + id;
  for (let i = 0; i < 120; i++) {
    const a = await call(alice, run, 200),
      b = await call(bob, run, 200);
    if (["review", "approved"].includes(a.state) && b.state === "review") {
      assert.equal(a.attempt, 2);
      assert.equal(b.attempt, 1);
      assert.equal(a.points, 8);
      assert.equal(b.points, 8);
      assert.match(a.draft, /延迟到货/);
      assert.match(b.draft, /保修咨询/);
      await call(ann, run + "/decision", 200, { decision: "approved" });
      const final = await call(ann, run, 200);
      assert.deepEqual(
        final.events.map((e: { event: string }) => e.event),
        ["queued", "started", "retry", "started", "review", "approved"],
      );
      const stats = await call(ann, "metrics", 200);
      assert.match(stats, /desk_outbox_pending \d+/);
      console.log({
        A: final.state,
        B: b.state,
        attempts: [a.attempt, b.attempt],
        points: [a.points, b.points],
      });
      console.log(stats);
      return;
    }
    await wait(500);
  }
  throw Error("worker timeout");
}
if (require.main === module)
  verify().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
