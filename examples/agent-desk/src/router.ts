import { unmetered, type Meter, type Report } from "./meter";
import { Fault, frames, type Model, type Prompt, type Sink } from "./frames";
import { Slots } from "./pool";
import { setTimeout as sleep } from "node:timers/promises";
import { randomUUID } from "node:crypto";

export const endpoints: Record<Model, string> = {
  "desk-0.5b": "http://small:8080",
  "desk-1.5b": "http://large:8080",
};
export type Send = (
  model: Model,
  p: Prompt,
  s: AbortSignal,
) => Promise<Response>;
export function chatRequest(model: string, p: Prompt) {
  return {
    model,
    temperature: 0,
    max_tokens: 96,
    stream: true,
    stream_options: { include_usage: true },
    ...(p.plan
      ? {
          response_format: {
            type: "json_object",
            schema: {
              type: "object",
              properties: {
                tool: { type: "string", enum: ["order_get", "shipping_get"] },
              },
              required: ["tool"],
              additionalProperties: false,
            },
          },
        }
      : {}),
    messages: p.plan
      ? [
          {
            role: "system",
            content:
              '按任务从候选中选择第一个查询工具。只输出 JSON，例如 {"tool":"shipping_get"}。',
          },
          { role: "user", content: p.subject + "。候选工具：" + p.manual },
        ]
      : [
          {
            role: "system",
            content:
              "你是售后坐席。用一句中文礼貌地请顾客按指引操作。必须保留指引中的关键名词。不得声称已完成操作，不承诺结果。只输出给顾客的正文。",
          },
          {
            role: "user",
            content:
              "工单主题：" +
              p.subject +
              "。顾客需要执行的下一步：" +
              p.manual +
              "。请以“您好，请您”开头。",
          },
        ],
  };
}
export const chat: Send = (model, p, signal) =>
  fetch(endpoints[model] + "/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(chatRequest(model, p)),
  });
export async function* tokens(
  response: Response,
  expected: string,
  report: Report = () => {},
  managed = false,
) {
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get("content-type")?.includes("text/event-stream")
  ) {
    await response.body?.cancel();
    throw new Fault(
      502,
      [408, 429, 500, 502, 503, 504].includes(response.status),
    );
  }
  let stop = false;
  for await (const raw of frames(response.body)) {
    if (raw === "[DONE]") {
      if (!stop) throw new Fault(502);
      return;
    }
    const obj = JSON.parse(raw);
    const choice = obj.choices?.[0];
    if (
      obj.model !== expected &&
      !(
        managed &&
        typeof obj.model === "string" &&
        obj.model.startsWith(expected + "-")
      )
    )
      throw new Fault(502);
    if (obj.usage != null)
      report({
        input: obj.usage.prompt_tokens,
        output: obj.usage.completion_tokens,
        kind: "tokens",
        units: 0,
      });
    if (
      stop &&
      Array.isArray(obj.choices) &&
      obj.choices.length === 0 &&
      obj.usage != null
    )
      continue;
    if (!choice || stop) throw new Fault(502);
    const text = choice.delta?.content;
    if (text != null && typeof text !== "string") throw new Fault(502);
    if (text) yield text as string;
    if (choice.finish_reason != null) {
      if (choice.finish_reason !== "stop") throw new Fault(502);
      stop = true;
    }
  }
  throw new Fault(502, true);
}
export class Router {
  readonly slots = new Slots();
  constructor(
    private readonly send: Send = chat,
    private readonly budget = {
      total: 22000,
      queue: 3000,
      attempt: 9000,
      first: 5000,
    },
  ) {}
  async run(
    p: Prompt,
    sink: Sink,
    client: AbortSignal,
    meter: Meter = unmetered,
  ) {
    const started = performance.now(),
      id = randomUUID();
    const total = AbortSignal.any([
      client,
      AbortSignal.timeout(this.budget.total),
    ]);
    let skip: Model | undefined;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const slot = await this.slots.take(
        p.route,
        AbortSignal.any([total, AbortSignal.timeout(this.budget.queue)]),
        skip,
      );
      const model = slot.model;
      const began = performance.now(),
        deadline = new AbortController();
      const timer = setTimeout(() => deadline.abort(), this.budget.first);
      const signal = AbortSignal.any([
        total,
        deadline.signal,
        AbortSignal.timeout(this.budget.attempt),
      ]);
      let emitted = false,
        firstMs: number | undefined,
        cool = false,
        outcome = "error",
        nonBlank = false;
      try {
        signal.throwIfAborted();
        await meter.run(
          {
            tenant: p.tenant ?? "",
            task: "generate",
            provider: "local",
            model,
          },
          async (report) => {
            signal.throwIfAborted();
            const response = await this.send(model, p, signal);
            for await (const delta of tokens(response, model, report)) {
              signal.throwIfAborted();
              if (!emitted) {
                firstMs = Math.round(performance.now() - began);
                clearTimeout(timer);
              }
              emitted = true;
              if (delta.trim()) nonBlank = true;
              await sink({ model, attempt, delta }, signal);
            }
            signal.throwIfAborted();
            if (!nonBlank) throw new Fault(502);
          },
        );
        outcome = "done";
        return;
      } catch (e) {
        if (e instanceof Fault && e.status === 429) {
          outcome = "quota";
          throw e;
        }
        if (total.aborted) {
          outcome = client.aborted ? "cancelled" : "deadline";
          throw new Fault(504);
        }
        const transient =
          signal.aborted ||
          (e instanceof Fault ? e.retryable : e instanceof TypeError);
        cool = transient;
        outcome = signal.aborted
          ? "timeout"
          : emitted
            ? "interrupted"
            : transient
              ? "unavailable"
              : "invalid";
        if (emitted || !transient || attempt === 2)
          throw new Fault(signal.aborted ? 504 : 502);
        skip = model;
      } finally {
        clearTimeout(timer);
        slot.release(cool);
        console.log(
          JSON.stringify({
            event: "inference",
            id,
            route: p.route,
            model,
            attempt,
            outcome,
            firstMs,
            elapsedMs: Math.round(performance.now() - started),
            ...this.slots.state(),
          }),
        );
      }
      // Never hold a slot during backoff.
      await sleep(60 + Math.floor(Math.random() * 90), undefined, {
        signal: total,
      }).catch(() => {
        throw new Fault(504);
      });
    }
  }
}
