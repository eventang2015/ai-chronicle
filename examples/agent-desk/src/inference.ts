import { edgeHeaders, unified } from "./edge";
import {
  Fault,
  frames,
  models,
  type Frame,
  type Prompt,
  type Sink,
} from "./frames";
export class Inference {
  constructor(readonly enabled: boolean) {}
  async stream(p: Prompt, sink: Sink, client: AbortSignal) {
    const signal = AbortSignal.any([client, AbortSignal.timeout(24000)]);
    try {
      const r = await fetch("http://gateway:8081/generate", {
        method: "POST",
        redirect: "error",
        headers: {
          ...edgeHeaders(p.tenant),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...p, tenant: undefined }),
        signal,
      });
      if (!r.ok || !r.body) {
        await r.body?.cancel();
        throw new Fault(
          [403, 429, 503, 504].includes(r.status) ? r.status : 502,
        );
      }
      let first: Frame | undefined;
      for await (const data of frames(r.body)) {
        if (data === "[DONE]" && first) return;
        const part: Frame = JSON.parse(data);
        if (
          !(part.model === "desk-cloud"
            ? unified
            : models.includes(part.model)) ||
          typeof part.delta !== "string" ||
          ![1, 2].includes(part.attempt) ||
          (first &&
            (part.model !== first.model || part.attempt !== first.attempt))
        )
          throw new Fault(502);
        first ??= part;
        await sink(part, signal);
      }
      throw new Fault(502);
    } catch (e) {
      if (signal.aborted) throw new Fault(504);
      if (e instanceof Fault) throw e;
      throw new Fault(502);
    }
  }
  async draft(p: Prompt) {
    let text = "",
      model = "",
      attempt = 0;
    await this.stream(
      p,
      async (part) => {
        text += part.delta;
        model = part.model;
        attempt = part.attempt;
      },
      new AbortController().signal,
    );
    if (!text.trim()) throw new Fault(502);
    return { text: text.trim(), model, attempt };
  }
}
