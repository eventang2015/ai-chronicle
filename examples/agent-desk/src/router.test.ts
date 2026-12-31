import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Slots } from "./pool";
import { Router, type Send } from "./router";
import { frames, models, Fault, type Model, type Frame } from "./frames";
const p = { route: "fast" as const, subject: "保修", manual: "请联系本店" };
function stream(model: Model, reason: string | null = "stop", end = true) {
  const payload = {
    model,
    choices: [{ delta: { content: "请联系门店" }, finish_reason: reason }],
  };
  return new Response(
    "data: " +
      JSON.stringify(payload) +
      "\r\n\r\n" +
      (end ? "data: [DONE]\n\n" : ""),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}
const signal = () => new AbortController().signal;
const consume = async () => {};
test("UTF-8, CRLF, comments and multiline SSE fields across arbitrary chunks", async () => {
  const bytes = new TextEncoder().encode(
    ": ping\r\ndata: 中\r\ndata: 文\r\n\r\ndata: [DONE]\n\n",
  );
  const data = new ReadableStream<Uint8Array>({
    start(c) {
      for (const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    },
  });
  const out = [];
  for await (const s of frames(data)) out.push(s);
  assert.deepEqual(out, ["中\n文", "[DONE]"]);
});
test("balanced alternates, busy preference spills over, capacity and cancellation are bounded", async () => {
  const pool = new Slots(1);
  const a = await pool.take("balanced", signal());
  assert.equal(a.model, models[0]);
  a.release();
  const b = await pool.take("balanced", signal());
  assert.equal(b.model, models[1]);
  const c = await pool.take("quality", signal());
  assert.equal(c.model, models[0]);
  const controller = new AbortController(),
    waiting = pool.take("fast", controller.signal);
  await assert.rejects(pool.take("balanced", signal()), { status: 429 });
  controller.abort();
  await assert.rejects(waiting, { status: 504 });
  const next = pool.take("fast", signal());
  b.release();
  const d = await next;
  assert.equal(d.model, b.model);
  b.release();
  assert.equal(pool.state().active.length, 2);
  c.release();
  d.release();
  assert.deepEqual(pool.state().active, []);
});
test("pre-output 503 falls back exactly once, unavailable slot cools down", async () => {
  const sent: Model[] = [],
    rows: Frame[] = [];
  const router = new Router(async (m) => {
    sent.push(m);
    return m === models[0] ? new Response("", { status: 503 }) : stream(m);
  });
  await router.run(
    p,
    async (f) => {
      rows.push(f);
    },
    signal(),
  );
  assert.deepEqual(sent, models);
  assert.equal(rows[0].attempt, 2);
  await router.run(p, consume, signal());
  assert.equal(sent[2], models[1]);
  assert.equal(router.slots.state().active.length, 0);
});
test("do not retry invalid request or alias mismatch", async () => {
  for (const r of [new Response("", { status: 400 }), stream(models[1])]) {
    let tries = 0;
    const router = new Router(async () => {
      tries++;
      return r;
    });
    await assert.rejects(router.run(p, consume, signal()), Fault);
    assert.equal(tries, 1);
  }
});
test("partial, length-truncated and missing stop never switch after first text", async () => {
  for (const r of [
    stream(models[0], "stop", false),
    stream(models[0], "length"),
    stream(models[0], null),
  ]) {
    let tries = 0,
      count = 0;
    const router = new Router(async () => {
      tries++;
      return r;
    });
    await assert.rejects(
      router.run(
        p,
        async () => {
          count++;
        },
        signal(),
      ),
      Fault,
    );
    assert.equal(tries, 1);
    assert.equal(count, 1);
    assert.equal(router.slots.state().active.length, 0);
  }
});
const slow: Send = async (m, _, s) => {
  await sleep(800, null, { signal: s });
  return stream(m);
};
test("first content deadline cancels upstream and retries on spare", async () => {
  const r = new Router(
    async (m, p, s) => (m === models[0] ? slow(m, p, s) : stream(m)),
    { first: 30, attempt: 300, queue: 200, total: 2000 },
  );
  const out: Frame[] = [];
  await r.run(
    p,
    async (f) => {
      out.push(f);
    },
    signal(),
  );
  assert.equal(out[0].model, models[1]);
  assert.equal(out[0].attempt, 2);
});
test("overall deadline and disconnect both reclaim capacity without fallback", async () => {
  for (const cancel of [false, true]) {
    const client = new AbortController();
    let calls = 0;
    const r = new Router(
      (m, p, s) => {
        calls++;
        return slow(m, p, s);
      },
      { total: 80, queue: 500, attempt: 500, first: 300 },
    );
    const task = r.run(p, consume, client.signal);
    if (cancel) setTimeout(() => client.abort(), 10);
    await assert.rejects(task, { status: 504 });
    assert.equal(calls, 1);
    assert.equal(r.slots.state().active.length, 0);
  }
});
test("two transient failures consume exactly two tries", async () => {
  const calls: Model[] = [];
  const r = new Router(async (m) => {
    calls.push(m);
    throw new TypeError("connection");
  });
  await assert.rejects(r.run(p, consume, signal()), { status: 502 });
  assert.deepEqual(calls, models);
  await assert.rejects(r.run(p, consume, signal()), { status: 503 });
  assert.equal(calls.length, 2);
});
import { qualityIssues } from "./quality";
test("known unsupported actions are flagged while a request for evidence passes", () => {
  assert.deepEqual(qualityIssues("请补充购买凭证", "已为您补充购买凭证。"), [
    "unsupported_action",
  ]);
  assert.deepEqual(
    qualityIssues("请补充购买凭证", "您好，请您提供购买凭证。"),
    [],
  );
  assert.deepEqual(qualityIssues("请联系本店售后", "请稍候。"), [
    "missing_contact",
  ]);
});
import { embedded } from "./db";
import { Store, Runs } from "./runs";
import { LocalBus } from "./transport";
import { DraftAgent, Processor } from "./execution";
import { Inference } from "./inference";
test("failed quality review releases the hold without billing or automatic replay", async () => {
  const db = await embedded();
  try {
    const store = new Store(db),
      runs = new Runs(store),
      user = { actor: "alice", tenant: "A" },
      id = "bad-draft";
    await runs.submit(user, id, "T2");
    const provider = new Inference(true);
    provider.draft = async () => ({
      text: "已为您补充购买凭证",
      model: models[1],
      attempt: 1,
    });
    const agent = new DraftAgent(store, provider, new LocalBus()),
      processor = new Processor(store, agent);
    await processor.consume({ tenant: "A", id });
    const result = await runs.view(user, id),
      summary = await runs.overview({ tenant: "A", actor: "ann" });
    assert.equal(result.state, "failed");
    assert.equal(result.points, 0);
    assert.equal(result.attempt, 1);
    assert.equal(result.draft, null);
    assert.equal(summary.backlog.pending, 0);
    assert.deepEqual(summary.wallet, { available: 120, held: 0, spent: 0 });
  } finally {
    await db.close();
  }
});
