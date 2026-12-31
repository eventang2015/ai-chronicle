import { once } from "node:events";
import type { ServerResponse } from "node:http";
export const models = ["desk-0.5b", "desk-1.5b"] as const;
export type Model = (typeof models)[number];
export const routes = ["fast", "quality", "balanced"] as const;
export type Route = (typeof routes)[number];
export type Prompt = {
  plan?: boolean;
  tenant?: string;
  subject: string;
  manual: string;
  route: Route;
};
export type Frame = {
  model: Model | "desk-cloud";
  attempt: number;
  delta: string;
};
export type Sink = (frame: Frame, signal: AbortSignal) => Promise<void>;
export class Fault extends Error {
  constructor(
    public readonly status: number,
    public readonly retryable = false,
  ) {
    super("inference " + status);
  }
}
// Accept the LF and CRLF SSE dialect used by llama.cpp; decode before splitting lines.
export async function* frames(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true });
  let rest = "",
    data: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 524288) throw new Fault(502);
      rest += decoder.decode(value, { stream: true });
      let i;
      while ((i = rest.indexOf("\n")) !== -1) {
        const line = rest.slice(0, i).replace(/\r$/, "");
        rest = rest.slice(i + 1);
        if (line === "") {
          if (data.length) yield data.join("\n");
          data = [];
        } else if (line.startsWith("data:"))
          data.push(line.slice(5).replace(/^ /, ""));
      }
    }
    decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function writeEvent(
  res: ServerResponse,
  data: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (!res.headersSent) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
  }
  if (!res.write("data: " + data + "\n\n"))
    await once(res, "drain", { signal });
}
export async function relay(
  res: ServerResponse,
  produce: (sink: Sink, signal: AbortSignal) => Promise<void>,
) {
  const client = new AbortController();
  const close = () => client.abort();
  res.once("close", close);
  try {
    if (res.destroyed) return;
    await produce(
      (part, signal) => writeEvent(res, JSON.stringify(part), signal),
      client.signal,
    );
    if (!res.headersSent) throw new Fault(502);
    res.end("data: [DONE]\n\n");
  } catch (e) {
    if (client.signal.aborted || res.destroyed) return;
    if (res.headersSent) res.end('data: {"error":"interrupted"}\n\n');
    else {
      res.statusCode = e instanceof Fault ? e.status : 502;
      res.end();
    }
  } finally {
    res.off("close", close);
  }
}
