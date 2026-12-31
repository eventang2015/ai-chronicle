import { all, at, url } from "./data";
import courses from "./shorts.json";
import routes from "./paths.json";
import dayTitles from "./day-titles.json";
import labs from "./labs.json";
type Hit = { href: string; name: string; cn: string; kind: string };
const aliases: Record<string, string> = {
  interviews: "面试 面试题 面试复习",
  design: "架构设计 系统设计",
  qkv: "QKV 查询键值",
  grounding: "幻觉",
  "mini-rag": "最小RAG",
  "mini-harness": "Harness Engineering",
  cache: "KVCache",
};
export const topic = (id: string): Hit => ({
  href: url(id),
  name: at(id).name,
  cn: at(id).cn,
  kind: "专题",
});
const norm = (s: string) => s.toLowerCase().replace(/[、,，/\s·_-]/g, "");
const entries = [
  {
    hit: {
      href: "/plan/",
      name: "56 天学习计划",
      cn: "8 周 · 每日任务",
      kind: "计划",
    },
    alias: ["打卡", "学习计划", "56天", "每日任务", "今日任务"],
    text: "Node.js 后端 每日打卡 学习日历",
  },
  ...dayTitles.map((title, i) => ({
    hit: {
      href: "/plan/#d" + (i + 1),
      name: title,
      cn: "第 " + (i + 1) + " 天",
      kind: "计划",
    },
    alias: ["Day" + (i + 1)],
    text: "",
  })),
  ...courses.map((c, i) => ({
    hit: {
      href: "/course/" + c.slug + "/",
      name: c.title,
      cn: "第 " + (i + 1) + " 课",
      kind: "基础课",
    },
    alias: [c.slug, ...(aliases[c.slug] || "").split(" ")],
    text: c.lead + " " + c.question,
  })),
  ...routes.map((r) => ({
    hit: { href: "/paths/#" + r.id, name: r.label, cn: r.title, kind: "路线" },
    alias: r.id === "resilience" ? ["架构设计", "高可用"] : [],
    text: r.desc + " " + r.steps.map((s) => at(s[0]).name).join(" "),
  })),
  ...labs.map((l) => ({
    hit: { href: l.href, name: l.name, cn: l.group, kind: "实验" },
    alias: [],
    text: "",
  })),
  ...all.map((t) => ({
    hit: topic(t.id),
    alias: [t.id],
    id: t.id,
    text: [t.org, t.category, t.date, t.kind, t.headline, t.q, t.intro].join(
      " ",
    ),
  })),
];
export function results(q: string, full: Record<string, string>) {
  const key = norm(q),
    words = q.trim().split(/\s+/).map(norm);
  if (!key) return [];
  const scored = entries
    .map((e) => {
      const { hit: h } = e;
      const titles = [h.name, h.cn].map(norm);
      const exact =
        titles.includes(key) || e.alias.some((x) => norm(x) === key);
      const details = norm(h.name + h.cn + e.alias.join(" ") + e.text);
      const body = "id" in e ? full[e.id as string] : "";
      const score = exact
        ? 5
        : titles.some((t) => t.startsWith(key))
          ? 4
          : titles.some((t) => t.includes(key))
            ? 3
            : words.every((w) => details.includes(w))
              ? 2
              : body &&
                  words.every(
                    (w) => details.includes(w) || norm(body).includes(w),
                  )
                ? 1
                : 0;
      return { h, score };
    })
    .filter((t) => t.score)
    .sort((a, b) => b.score - a.score);
  const kinds = [...new Set(scored.map((s) => s.h.kind))];
  return kinds.map((kind) => ({
    kind,
    hits: scored.filter((s) => s.h.kind === kind).map((s) => s.h),
  }));
}
