export type Chunk = {
  ref: string;
  doc: string;
  section: string;
  line_no: number;
  body: string;
};
export const vectorSpace = (model?: string) =>
  model
    ? "openai:" + model + ":512:plain:v1"
    : "bge-small-zh-v1.5-f16:cls:512:ab9b81d9:v1";
export const encoder = vectorSpace(
  process.env.DESK_UNIFIED === "1" ? process.env.DESK_EMBED_MODEL : undefined,
);
export function terms(text: string) {
  const units =
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[a-z0-9]+(?:[-_][a-z0-9]+)*|[\p{Script=Han}]+/gu) ?? [];
  return [
    ...new Set(
      units.flatMap((w) => {
        if (/^[a-z0-9]/.test(w)) return [w.replace(/[-_]/g, "")];
        const chars = Array.from(w);
        return chars.length < 2
          ? chars
          : chars.slice(1).map((c, i) => chars[i] + c);
      }),
    ),
  ];
}
export function parse(
  doc: string,
  input: string,
  limit = 140,
  overlap = 18,
): Chunk[] {
  if (limit < 8 || overlap < 0 || overlap >= limit / 2)
    throw Error("invalid chunk bounds");
  const markdown = /\.md$/i.test(doc),
    headings: string[] = [],
    out: Chunk[] = [];
  let lines: string[] = [],
    start = 1,
    fence = "";
  function flush() {
    const chars = Array.from(lines.join(" ").trim());
    lines = [];
    let pos = 0;
    while (pos < chars.length) {
      let end = Math.min(pos + limit, chars.length);
      if (end < chars.length)
        for (let j = end; j > pos + limit * 0.65; j--) {
          if (/[。！？；.!?]/.test(chars[j - 1])) {
            end = j;
            break;
          }
        }
      const body = chars.slice(pos, end).join("").trim();
      if (body)
        out.push({
          ref: doc + "#" + (out.length + 1),
          doc,
          section: Array.from(headings.filter(Boolean).join(" / "))
            .slice(0, 80)
            .join(""),
          line_no: start,
          body,
        });
      if (end === chars.length) break;
      pos = end - overlap;
    }
  }
  const raw = input
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  raw.forEach((value, i) => {
    const line = value.trim();
    const delimiter = markdown && /^(\x60{3,}|~{3,})/.exec(line);
    if (fence) {
      if (line === fence) fence = "";
      return;
    }
    if (delimiter) {
      flush();
      fence = delimiter[1];
      return;
    }
    const h = markdown && /^(#{1,6})\s+(.+)$/.exec(line);
    if (h) {
      flush();
      headings.length = h[1].length - 1;
      headings.push(h[2]);
      return;
    }
    if (!line) {
      flush();
      return;
    }
    if (!lines.length) start = i + 1;
    lines.push(line);
  });
  if (fence) throw Error("unclosed code block");
  flush();
  return out;
}
export const material = (c: Chunk) =>
  [c.section, c.body].filter(Boolean).join("\n");
