import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { HttpProviders, permit, settings, usage } from "./providers";
import { Fault, type Prompt } from "./frames";
import { amount, admit, type Usage } from "./tariff";
import { Router } from "./router";
import { Unified } from "./unified";
import { unmetered, type Meter } from "./meter";
import { vectorSpace } from "./documents";
const encoder = vectorSpace("vector");
const mock = settings({
  DESK_CHAT_MODEL: "lesson",
  DESK_EMBED_MODEL: "vector",
  DESK_RANK_MODEL: "sort",
  DESK_EXTERNAL_TENANTS: "A",
  DESK_OPENAI_KEY: "example-only",
  DESK_COHERE_KEY: "other-example",
  DESK_RANK_FLOOR: "0.45",
  DESK_RANK_GAP: "0.15",
});
const p: Prompt = {
  tenant: "A",
  manual: "请提供照片",
  subject: "破损退换",
  route: "quality",
};
const make = () => new AbortController().signal;
function wire(model: string, end = true) {
  const rows = [
    { model, choices: [{ delta: { content: "收到" }, finish_reason: null }] },
  ];
  return (
    rows.map((r) => "data: " + JSON.stringify(r) + "\n\n").join("") +
    (end
      ? "data: " +
        JSON.stringify({
          model,
          choices: [{ delta: {}, finish_reason: "stop" }],
        }) +
        "\n\ndata: " +
        JSON.stringify({
          model,
          choices: [],
          usage: { prompt_tokens: 51, completion_tokens: 3 },
        }) +
        "\n\ndata: [DONE]\n\n"
      : "")
  );
}
function sse(model: string, end = true) {
  return new Response(wire(model, end), {
    headers: { "Content-Type": "text/event-stream" },
  });
}
test("three real HTTP protocols against loopback only, with distinct credentials and usage", async () => {
  const calls: { path: string; auth: string; body: any }[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const part of req) raw += part;
    const body = JSON.parse(raw);
    calls.push({ path: req.url!, auth: req.headers.authorization!, body });
    if (req.url === "/v1/chat/completions") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end(wire("lesson-2026"));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        req.url === "/v1/embeddings"
          ? {
              model: "vector",
              data: [{ index: 0, embedding: Array(512).fill(0.2) }],
              usage: { prompt_tokens: 8 },
            }
          : {
              results: [
                { index: 1, relevance_score: 0.9 },
                { index: 0, relevance_score: 0.1 },
              ],
              meta: { billed_units: { input_tokens: 24 } },
            },
      ),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const a = server.address();
    if (!a || typeof a === "string") throw Error();
    const prices: number[] = [];
    const m: Meter = {
      run: (d, run) =>
        run((u) => {
          prices.push(amount(d.task, u));
        }),
    };
    const remote = new HttpProviders(mock, (url, init) =>
      fetch("http://127.0.0.1:" + a.port + new URL(url).pathname, init),
    );
    const service = new Unified(
      new Router(async () => {
        throw Error("unexpected local call");
      }),
      mock,
      remote,
      m,
    );
    const events: string[] = [];
    await service.generate(
      p,
      async (part) => {
        events.push(part.model, part.delta);
      },
      make(),
    );
    const e = await service.embed("A", "换货", true, encoder);
    const r = await service.rerank("A", "换货", ["运费", "尺码"], "sort");
    assert.deepEqual(events, ["desk-cloud", "收到"]);
    assert.equal(e.vector.length, 512);
    assert.equal(r.results[0].index, 1);
    assert.deepEqual(prices, [120000, 4000, 19200]);
    assert.deepEqual(
      calls.map((x) => x.path),
      ["/v1/chat/completions", "/v1/embeddings", "/v2/rerank"],
    );
    assert.deepEqual(
      calls.map((x) => x.auth),
      ["Bearer example-only", "Bearer example-only", "Bearer other-example"],
    );
    assert.equal(calls[0].body.stream_options.include_usage, true);
    assert.equal(calls[0].body.store, false);
    assert.equal(calls[1].body.input, "换货");
    assert.equal(calls[1].body.dimensions, 512);
    assert.ok(!calls.some((x) => "tenant" in x.body));
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
test("egress denials and profile drift happen before transport", async () => {
  let calls = 0;
  const provider = new HttpProviders(mock, async () => {
    calls++;
    throw Error();
  });
  const s = new Unified(new Router(), mock, provider, unmetered);
  await assert.rejects(
    s.generate({ ...p, tenant: "B" }, async () => {}, make()),
    Fault,
  );
  await assert.rejects(
    s.embed("A", "contact@example.com", true, encoder),
    Fault,
  );
  await assert.rejects(s.rerank("A", "查询", ["订单 O100"], "sort"), Fault);
  await assert.rejects(s.rerank("A", "查询", ["订单"], "wrong"), Fault);
  await assert.rejects(s.embed("A", "资料", false, "other-512"), Fault);
  assert.throws(() => permit(mock, "A", ["运单 A-5566"]));
  assert.throws(() => settings({ DESK_CHAT_MODEL: "test" }));
  assert.throws(() =>
    settings({
      DESK_RANK_MODEL: "rank",
      DESK_COHERE_KEY: "demo",
      DESK_EXTERNAL_TENANTS: "A",
    }),
  );
  assert.equal(calls, 0);
});
test("transient cloud failure can fall back before the first event, never afterwards", async () => {
  let local = 0;
  const router = new Router(async (model) => {
    local++;
    return sse(model);
  });
  const cases = [
    new Response(null, { status: 503 }),
    sse("lesson", false),
    new Response(null, { status: 401 }),
  ];
  const service = new Unified(
    router,
    mock,
    new HttpProviders(mock, async () => cases.shift()!),
    unmetered,
  );
  const seen: string[] = [];
  const sink = async (x: { model: string }) => {
    seen.push(x.model);
  };
  await service.generate(p, sink, make());
  await assert.rejects(service.generate(p, sink, make()));
  await assert.rejects(service.generate(p, sink, make()));
  assert.equal(local, 1);
  assert.deepEqual(seen, ["desk-1.5b", "desk-cloud"]);
});
test("token, pair and search-unit prices never silently mix", () => {
  const list: Usage[] = [];
  usage("rerank", { meta: { billed_units: { search_units: 2 } } }, (u) =>
    list.push(u),
  );
  assert.equal(amount("rerank", list[0]), 240000);
  assert.equal(
    amount("rerank", { input: 0, output: 0, kind: "pairs", units: 6 }),
    600000,
  );
  assert.throws(() => amount("embed", list[0]));
  assert.throws(() =>
    amount("generate", { input: -1, output: 2, kind: "tokens", units: 0 }),
  );
  assert.equal(admit(1, 0, "generate", 2, 2048), true);
  assert.equal(admit(2, 0, "generate", 2, 2048), false);
  assert.equal(admit(0, 1, "generate", 2, 2048), false);
});
test("quota refusal contacts neither endpoint; a missing usage tail never invents a token count", async () => {
  let calls = 0,
    reported = false;
  const router = new Router(async (m) => {
    calls++;
    return new Response(
      wire(m)
        .split("data: ")
        .filter((x) => !x.includes("prompt_tokens"))
        .join("data: "),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  });
  await assert.rejects(
    router.run(p, async () => {}, make(), {
      run: async () => {
        throw new Fault(429);
      },
    }),
    (e) => e instanceof Fault && e.status === 429,
  );
  assert.equal(calls, 0);
  await router.run(p, async () => {}, make(), {
    run: (_, fn) =>
      fn(() => {
        reported = true;
      }),
  });
  assert.equal(reported, false);
  assert.equal(calls, 1);
});
