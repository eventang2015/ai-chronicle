import { chatRequest } from "./router";
import { Fault, type Prompt } from "./frames";
import { validateVector, unpack } from "./encoders";
import type { Report } from "./meter";
import type { Capability } from "./tariff";

export type Transport = (url: string, init: RequestInit) => Promise<Response>;
export function settings(env: NodeJS.ProcessEnv) {
  const chat = env.DESK_CHAT_MODEL || "",
    embed = env.DESK_EMBED_MODEL || "",
    rank = env.DESK_RANK_MODEL || "";
  const tenants = (env.DESK_EXTERNAL_TENANTS || "").split(",").filter(Boolean);
  if (
    [chat, embed, rank].some(Boolean) &&
    (!tenants.length || tenants.some((t) => !["A", "B"].includes(t)))
  )
    throw Error("specify external tenants");
  if ([chat, embed, rank].some((x) => x && !/^[a-zA-Z0-9._-]{1,80}$/.test(x)))
    throw Error("invalid model alias");
  if (
    ((chat || embed) && !env.DESK_OPENAI_KEY) ||
    (rank && !env.DESK_COHERE_KEY)
  )
    throw Error("missing provider key");
  if (
    rank &&
    (!env.DESK_RANK_FLOOR?.trim() ||
      !env.DESK_RANK_GAP?.trim() ||
      ![Number(env.DESK_RANK_GAP), Number(env.DESK_RANK_FLOOR)].every(
        (x) => Number.isFinite(x) && x >= 0 && x <= 1,
      ))
  )
    throw Error("rerank calibration required");
  return {
    chat,
    embed,
    rank,
    tenants,
    openai: env.DESK_OPENAI_KEY,
    cohere: env.DESK_COHERE_KEY,
  };
}
export type Settings = ReturnType<typeof settings>;
export function permit(cfg: Settings, tenant: string, parts: string[]) {
  // A small deny-list in addition to explicit per-tenant authorization. Not a DLP classifier.
  if (
    !cfg.tenants.includes(tenant) ||
    parts.some((s) =>
      /(?:\b1[3-9]\d{9}\b|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b[A-Z]-\d{4,}\b|\bO\d{3,}\b|bearer\s+\S+)/iu.test(
        s.normalize("NFKC"),
      ),
    )
  )
    throw new Fault(403);
}
function post(
  send: Transport,
  url: string,
  body: object,
  signal: AbortSignal,
  key?: string,
) {
  return send(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: "Bearer " + key } : {}),
    },
    redirect: "error",
    signal,
    body: JSON.stringify(body),
  });
}
export interface Providers {
  generate(p: Prompt, signal: AbortSignal): Promise<Response>;
  embed(text: string, query: boolean, report: Report): Promise<number[]>;
  rerank(
    query: string,
    docs: string[],
    report: Report,
  ): Promise<{ index: number; relevance_score: number }[]>;
}
async function payload(r: Response) {
  if (!r.ok || !r.headers.get("content-type")?.includes("application/json")) {
    await r.body?.cancel();
    throw new Fault(502);
  }
  return r.json();
}
export function usage(
  task: Exclude<Capability, "generate">,
  data: any,
  report: Report,
) {
  const billed = data.meta?.billed_units;
  const n =
    billed?.input_tokens ??
    data.usage?.prompt_tokens ??
    data.usage?.total_tokens;
  if (n != null) report({ kind: "tokens", input: n, output: 0, units: 0 });
  else if (task === "rerank" && billed?.search_units != null)
    report({ kind: "search", input: 0, output: 0, units: billed.search_units });
}
export class HttpProviders implements Providers {
  constructor(
    private cfg: Settings,
    private send: Transport = fetch,
  ) {}
  generate(p: Prompt, signal: AbortSignal) {
    if (!this.cfg.chat || !this.cfg.openai) throw new Fault(503);
    const {
      model,
      messages,
      max_tokens,
      stream,
      stream_options,
      response_format,
    } = chatRequest(this.cfg.chat, p);
    return post(
      this.send,
      "https://api.openai.com/v1/chat/completions",
      {
        model,
        messages,
        max_completion_tokens: max_tokens,
        stream,
        stream_options,
        store: false,
        ...(response_format
          ? {
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "choice",
                  strict: true,
                  schema: response_format.schema,
                },
              },
            }
          : {}),
      },
      signal,
      this.cfg.openai,
    );
  }
  async embed(text: string, query: boolean, report: Report) {
    const cloud = this.cfg.embed;
    const data = await payload(
      await post(
        this.send,
        cloud
          ? "https://api.openai.com/v1/embeddings"
          : "http://embed:8080/v1/embeddings",
        cloud
          ? {
              model: cloud,
              input: text,
              encoding_format: "float",
              dimensions: 512,
            }
          : {
              model: "bge-small-zh",
              input: query
                ? "为这个句子生成表示以用于检索相关文章：" + text
                : text,
            },
        AbortSignal.timeout(4500),
        cloud ? this.cfg.openai : undefined,
      ),
    );
    usage("embed", data, report);
    if (
      data.data?.length !== 1 ||
      (cloud && (data.model !== cloud || data.data[0].index !== 0))
    )
      throw new Fault(502);
    return validateVector(data.data[0].embedding);
  }
  async rerank(query: string, documents: string[], report: Report) {
    const cloud = this.cfg.rank;
    const data = await payload(
      await post(
        this.send,
        cloud
          ? "https://api.cohere.com/v2/rerank"
          : "http://rerank:8080/v1/rerank",
        {
          model: cloud || "bge-reranker",
          query,
          documents,
          ...(cloud ? { top_n: documents.length } : {}),
        },
        AbortSignal.timeout(8000),
        cloud ? this.cfg.cohere : undefined,
      ),
    );
    usage("rerank", data, report);
    return [...unpack(data.results, documents.length)].map(
      ([index, relevance_score]) => ({ index, relevance_score }),
    );
  }
}
