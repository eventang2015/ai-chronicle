// Node.js 26. Offline by default. Explicit local-only use: node scripts/inference-client.ts ollama or vllm
import { pathToFileURL } from "node:url";
type Server = "ollama" | "vllm";
const question = "用一句话解释什么是键值缓存。";
export function requestFor(server: Server) {
  const messages = [{ role: "user", content: question }];
  return server === "ollama"
    ? {
        url: "http://127.0.0.1:11434/api/chat",
        body: {
          model: "qwen2.5:0.5b",
          messages,
          stream: true,
          options: { num_predict: 96 },
        },
      }
    : {
        url: "http://127.0.0.1:8000/v1/chat/completions",
        body: {
          model: "Qwen/Qwen2.5-0.5B-Instruct",
          messages,
          stream: true,
          max_tokens: 96,
        },
      };
}
// This parser handles the single-line data frames emitted by the example endpoint.
export async function readAnswer(
  server: Server,
  chunks: AsyncIterable<Uint8Array>,
  emit: (s: string) => void,
) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "",
    text = "";
  function parse(raw: string) {
    let line = raw.trim();
    if (!line) return false;
    if (server === "vllm") {
      if (!line.startsWith("data:")) return false;
      line = line.slice(5).trim();
      if (line === "[DONE]") return true;
    }
    const msg = JSON.parse(line);
    if (msg.error) throw Error("Model returned an error");
    const piece =
      server === "ollama"
        ? msg.message?.content
        : msg.choices?.[0]?.delta?.content;
    if (typeof piece === "string" && piece.length) {
      text += piece;
      emit(piece);
    }
    return server === "ollama" && msg.done === true;
  }
  for await (const chunk of chunks) {
    buffer += decoder.decode(chunk, { stream: true });
    const pieces = buffer.split("\n");
    buffer = pieces.pop()!;
    for (const part of pieces) if (parse(part)) return text;
  }
  if (parse(buffer + decoder.decode())) return text;
  throw Error("Stream ended without a completion marker");
}
export async function local(server: Server) {
  const { url, body } = requestFor(server);
  const start = performance.now();
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok || !r.body) throw Error("HTTP " + r.status);
  let first: number | null = null;
  await readAnswer(server, r.body, (part) => {
    first ??= performance.now() - start;
    process.stdout.write(part);
  });
  if (first === null) throw Error("No visible content");
  console.log("\n", {
    firstVisibleMs: Math.round(first),
    elapsedMs: Math.round(performance.now() - start),
  });
}
export async function* fixture(server: Server) {
  const data =
    server === "ollama"
      ? '{"message":{"content":"缓存"},"done":false}\n{"message":{"content":"示例"},"done":true}\n'
      : 'data: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"缓存示例"}}]}\n\ndata: [DONE]\n\n';
  // Split into individual bytes to exercise partial UTF-8 characters.
  for (const b of new TextEncoder().encode(data)) yield Uint8Array.of(b);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const mode = process.argv[2];
  if (mode === "ollama" || mode === "vllm") await local(mode);
  else if (!mode)
    for (const type of ["ollama", "vllm"] as const) {
      const text = await readAnswer(type, fixture(type), () => {});
      console.log(type, text);
    }
  else throw Error("Expected ollama or vllm");
}
