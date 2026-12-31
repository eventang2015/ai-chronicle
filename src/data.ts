import records from "./records.json";
export const all = records;
export type Entry = (typeof all)[number];
export const at = (id: string) => all.find((t) => t.id === id)!;
export const url = (id: string) => "/technology/" + id + "/";
export const milestones =
  "eliza transformer rag chatgpt mcp super-agent deerflow".split(" ").map(at);
export const categories = ["全部", ...new Set(all.map((t) => t.category))];
export const match = (t: Entry, q: string, body = "") =>
  q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((s) =>
      [
        t.name,
        t.cn,
        t.category,
        t.headline,
        t.org,
        t.date,
        t.kind,
        t.intro,
        body,
        t.q,
        t.id.replaceAll("-", " "),
      ]
        .join(" ")
        .toLowerCase()
        .includes(s),
    );
export const date = (t: Entry) => t.date.replace("-", ".");
export function read(key: string) {
  try {
    return localStorage.getItem("chronicle-" + key) ?? "";
  } catch {
    return "";
  }
}
export function save(key: string, v: string) {
  try {
    localStorage.setItem("chronicle-" + key, v);
  } catch {}
}
export function favorites(): string[] {
  try {
    const list = JSON.parse(read("saved") || "[]");
    return Array.isArray(list)
      ? list.filter((id) => typeof id === "string" && at(id))
      : [];
  } catch {
    return [];
  }
}
