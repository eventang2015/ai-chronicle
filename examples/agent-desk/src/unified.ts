import { vectorSpace } from "./documents";
import { Fault, type Prompt, type Sink } from "./frames";
import { Router, tokens } from "./router";
import { permit, type Providers, type Settings } from "./providers";
import type { Meter } from "./meter";
export class Unified {
  constructor(
    private readonly local: Router,
    private cfg: Settings,
    private providers: Providers,
    private meter: Meter,
  ) {}
  async generate(p: Prompt, sink: Sink, client: AbortSignal) {
    const tenant = p.tenant!;
    const total = AbortSignal.any([client, AbortSignal.timeout(22000)]);
    if (this.cfg.chat) {
      permit(this.cfg, tenant, [p.subject, p.manual]);
      let started = false;
      const signal = AbortSignal.any([total, AbortSignal.timeout(8500)]);
      try {
        await this.meter.run(
          {
            tenant,
            task: "generate",
            provider: "openai",
            model: this.cfg.chat,
          },
          async (report) => {
            signal.throwIfAborted();
            const r = await this.providers.generate(p, signal);
            let content = false;
            for await (const delta of tokens(r, this.cfg.chat, report, true)) {
              signal.throwIfAborted();
              started = true;
              if (delta.trim()) content = true;
              await sink({ model: "desk-cloud", attempt: 1, delta }, signal);
            }
            if (!content) throw new Fault(502);
          },
        );
        return;
      } catch (e) {
        if (
          started ||
          total.aborted ||
          !(
            signal.aborted ||
            e instanceof TypeError ||
            (e instanceof Fault && e.retryable)
          )
        )
          throw e;
      }
    }
    return this.local.run(p, sink, total, this.meter);
  }
  async embed(tenant: string, text: string, isQuery: boolean, space: string) {
    if (space !== vectorSpace(this.cfg.embed)) throw new Fault(409);
    if (this.cfg.embed) permit(this.cfg, tenant, [text]);
    const vector = await this.meter.run(
      {
        tenant,
        task: "embed",
        provider: this.cfg.embed ? "openai" : "local",
        model: this.cfg.embed || "bge-small-zh",
      },
      (r) => this.providers.embed(text, isQuery, r),
    );
    return { space, vector };
  }
  async rerank(
    tenant: string,
    query: string,
    documents: string[],
    profile: string,
  ) {
    if (profile !== (this.cfg.rank || "bge-reranker")) throw new Fault(409);
    if (this.cfg.rank) permit(this.cfg, tenant, [query, ...documents]);
    const results = await this.meter.run(
      {
        tenant,
        task: "rerank",
        provider: this.cfg.rank ? "cohere" : "local",
        model: profile,
      },
      (r) => this.providers.rerank(query, documents, r),
    );
    return { profile, results };
  }
}
