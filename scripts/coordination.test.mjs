import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run, merge, scenarios } from "../src/coordination.ts";

test("MCP metadata, headers and request IDs match the illustrated 2026-07-28 exchange", () => {
  const [catalog, lookup] = run("ok")
    .events.filter((x) => x.channel === "MCP")
    .map((x) => x.data);
  for (const { request, response, headers } of [catalog, lookup]) {
    assert.equal(request.jsonrpc, "2.0");
    assert.equal(response.id, request.id);
    assert.equal(
      request.params._meta["io.modelcontextprotocol/protocolVersion"],
      "2026-07-28",
    );
    assert.equal(headers["MCP-Protocol-Version"], "2026-07-28");
    assert.equal(headers["Mcp-Method"], request.method);
    assert.equal(response.result.resultType, "complete");
  }
  assert.equal(catalog.request.method, "tools/list");
  assert.equal(lookup.request.method, "tools/call");
  assert.equal(
    lookup.headers["Mcp-Name"],
    catalog.response.result.tools[0].name,
  );
  assert.equal(lookup.request.params.name, lookup.headers["Mcp-Name"]);
  assert.equal(lookup.response.result.structuredContent.available, 4);
});
test("A2A follow-up uses the original task, a fresh message ID and no finance details", () => {
  const list = run("input")
    .events.filter((x) => x.channel === "A2A")
    .map((x) => x.data);
  const [initial, follow] = list.filter(
    (x) =>
      x.request.method === "SendMessage" && x.response.result.task.id === "t7",
  );
  assert.equal(
    initial.response.result.task.status.state,
    "TASK_STATE_INPUT_REQUIRED",
  );
  const a = initial.request.params.message,
    b = follow.request.params.message;
  assert.equal(b.taskId, initial.response.result.task.id);
  assert.equal(b.contextId, initial.response.result.task.contextId);
  assert.notEqual(a.messageId, b.messageId);
  assert.equal(b.role, "ROLE_USER");
  assert.ok(!JSON.stringify([a, b]).includes("150000"));
  for (const x of list) {
    assert.equal(x.headers["A2A-Version"], "1.0");
    assert.equal(x.request.id, x.response.id);
  }
});
test("reconnect recovers the original task exactly once without a new delegation", () => {
  const paused = run("offline", { recovery: false });
  assert.equal(paused.final.status, "待查报价");
  assert.equal(paused.final.quote, null);
  const trace = run("offline")
    .events.filter((x) => x.channel === "A2A")
    .map((x) => x.data.request);
  assert.equal(trace.filter((r) => r.method === "SendMessage").length, 2);
  assert.deepEqual(
    trace.filter((r) => r.params.id === "t7").map((r) => r.method),
    ["SubscribeToTask", "GetTask"],
  );
});
test("stale, malformed, conflicting and repeated updates do not corrupt shared state", () => {
  const state = { ...run("ok").events[0].state };
  const patch = { rev: 3, task: "t7", branch: "quote", amount: 132000 };
  assert.equal(merge(state, { ...patch, task: "t6" }, 0), "obsolete");
  assert.equal(merge(state, { ...patch, rev: 2 }, 0), "obsolete");
  assert.equal(merge(state, { ...patch, amount: -1 }, 0), "invalid");
  assert.equal(merge(state, patch, 1), "reload");
  assert.equal(merge(state, patch, 0), "saved");
  assert.equal(merge(state, patch, 0), "duplicate");
  assert.equal(merge(state, { ...patch, amount: 0 }, 1), "conflict");
  assert.equal(state.version, 1);
  assert.equal(state.quote, 132000);
  assert.equal(run("late").final.quote, 132000);
});
test("unconfirmed write retains the reservation; rejection and failed compensation differ", () => {
  const unknown = run("lost", { recovery: false }).final;
  assert.equal(unknown.status, "待核对");
  assert.equal(unknown.drafts, 1);
  assert.equal(unknown.held, 132000);
  assert.equal(run("lost").final.drafts, 1);
  assert.equal(run("reject", { recovery: false }).final.held, 0);
  const pending = run("release", { recovery: false }).final;
  assert.equal(pending.status, "待补偿");
  assert.equal(pending.held, 132000);
  assert.equal(pending.drafts, 0);
  assert.equal(run("release").final.held, 0);
});
test("all combinations preserve authority, budget, convergence and single-write invariants", () => {
  let count = 0;
  for (const [scene] of scenarios)
    for (let limit = 1000; limit <= 1800; limit += 20)
      for (let mask = 0; mask < 8; mask++) {
        const approval = !!(mask & 1),
          recovery = !!(mask & 2),
          financeFirst = !!(mask & 4);
        const { events, final: s } = run(scene, {
          limit,
          approval,
          recovery,
          financeFirst,
        });
        assert.equal(s.budget, limit * 100);
        assert.equal(s.version, scene === "offline" && !recovery ? 1 : 2);
        assert.equal(events[0].state.version, 0);
        assert.equal(events.at(-1).state.status, s.status);
        const canWrite =
          approval &&
          limit >= 1320 &&
          scene !== "revoked" &&
          (scene !== "offline" || recovery);
        assert.equal(
          s.drafts,
          Number(canWrite && scene !== "reject" && scene !== "release"),
        );
        assert.equal(
          s.held,
          s.drafts || (canWrite && scene === "release" && !recovery)
            ? 132000
            : 0,
        );
        const ids = new Set();
        for (const e of events) {
          if (!canWrite) assert.equal(e.state.held, 0);
          if (e.state.drafts) assert.equal(e.state.held, 132000);
          if (["A2A", "MCP"].includes(e.channel)) {
            const { request, response } = e.data;
            assert.ok(!ids.has(request.id));
            ids.add(request.id);
            assert.equal(request.id, response.id);
          }
        }
        assert.equal(s.calls, ids.size);
        count++;
      }
  assert.equal(count, 2624);
});
test("eleven tutorial examples match stated outcomes", () => {
  const samples = JSON.parse(readFileSync("src/samples.json", "utf8"));
  const sample = (id) => JSON.parse(samples[id]);
  assert.equal(sample("json-rpc")[0].stock, 0);
  assert.equal(sample("mcp-version")[1], "legacy-handshake");
  assert.deepEqual(sample("mcp-tools"), [
    "rpc-error",
    "pause",
    "tool-error",
    0,
  ]);
  assert.equal(sample("mcp-transport").headers["Mcp-Name"], "inventory.read");
  assert.deepEqual(sample("agent-card"), [
    "https://vendor.example/rpc",
    null,
    null,
  ]);
  assert.equal(sample("a2a-task")[1].taskId, "t7");
  assert.deepEqual(sample("a2a-stream"), ["poll", "review", "verify-details"]);
  assert.deepEqual(sample("agent-dag")[1], ["quote"]);
  assert.equal(sample("shared-state").state.version, 9);
  assert.deepEqual(sample("delegation"), [true, false, false, false]);
  assert.deepEqual(sample("saga"), [
    "reconcile-by-key",
    "keep-reservation",
    "retry-release",
    "compensated",
  ]);
});
