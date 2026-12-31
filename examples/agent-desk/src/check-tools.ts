import { issue } from "./verify";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { setTimeout as wait } from "node:timers/promises";
const key = readFileSync(".env.desk31.key", "utf8");
const a = issue(key, "alice", "A"),
  r = issue(key, "ann", "A"),
  b = issue(key, "bob", "B");
const prefix = "mcp-" + Date.now();
async function request(
  token: string,
  id: string,
  status: number,
  data?: object,
  review = false,
) {
  const res = await fetch(
    "http://127.0.0.1:3131/v1/flows" +
      (!data ? "/" + id : review ? "/" + id + "/decision" : ""),
    {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "Idempotency-Key": id,
      },
      body: data ? JSON.stringify(data) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    },
  );
  assert.equal(res.status, status, id + " returned " + res.status);
  return res.json();
}
async function until(token: string, id: string, state: string) {
  for (let i = 0; i < 180; i++) {
    const f = await request(token, id, 200);
    if (f.state === state) {
      console.log(id, state, JSON.stringify(f.trace), JSON.stringify(f.facts));
      return f;
    }
    if (f.state === "failed") throw Error(JSON.stringify(f.trace));
    await wait(500);
  }
  throw Error(id + " timeout");
}
async function main() {
  const body = { orderId: "O100", goal: "damage" },
    id = prefix + "-ok";
  await request(a, id, 400, { ...body, tenant: "B" });
  await request(r, id, 403, body);
  await request(b, id, 404, { ...body, orderId: "O101" });
  await Promise.all([request(a, id, 202, body), request(a, id, 202, body)]);
  await request(b, id, 404);
  await request(a, id, 409, { ...body, goal: "track" });
  const f = await until(a, id, "review");
  assert.equal(f.facts.order_get.item, "便携音箱");
  assert.equal(f.trace[0].model, "desk-1.5b");
  assert.equal(f.facts.return_apply, undefined);
  const decision = { decision: "approved", rev: f.rev };
  await request(a, id, 403, decision, true);
  await request(r, id, 409, { ...decision, rev: 0 }, true);
  await request(r, id, 200, decision, true);
  await request(r, id, 409, decision, true);
  const done = await until(a, id, "done");
  assert.ok(done.facts.return_apply.receipt);
  assert.equal(
    done.trace.filter((t: any) => t.tool === "return_apply").length,
    1,
  );
  await request(b, prefix, 202, { ...body, goal: "track" });
  const other = await until(b, prefix, "done");
  assert.equal(other.facts.order_get.item, "保温杯");
  assert.equal(other.trace[0].model, "desk-0.5b");
  assert.equal(other.facts.return_apply, undefined);
  await request(a, prefix + "-no", 202, body);
  const reject = await until(a, prefix + "-no", "review");
  await request(
    r,
    prefix + "-no",
    200,
    { decision: "rejected", rev: reject.rev },
    true,
  );
  assert.equal(
    (await until(a, prefix + "-no", "rejected")).facts.return_apply,
    undefined,
  );
  await request(a, prefix + "-blocked", 202, { ...body, orderId: "O101" });
  assert.equal(
    (await until(a, prefix + "-blocked", "blocked")).facts.return_apply,
    undefined,
  );
  console.log("MCP acceptance passed");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
