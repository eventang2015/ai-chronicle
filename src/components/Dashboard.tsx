import { useEffect, useState } from "react";
import { all, read, save, url, at, favorites } from "../data";
import { internal, resume } from "../progress";
import paths from "../paths.json";
import courses from "../shorts.json";
import { PlanSummary } from "./PlanSummary";
import { addPlanFields } from "../day-progress";
import { stages } from "../stages";
import labs from "../labs.json";

type Pair = [string, string];
const course = (id: string) => "/course/" + id + "/";
const entries = new Map<string, (s: string) => boolean>();
addPlanFields(entries);
const flag = (s: string) => s === "1" || s === "0";
const text = (s: string) => s.length > 0 && s.length <= 160;
const link = (s: string) => !!internal(s);
for (const t of courses) {
  entries.set("course-" + t.slug, (v) => ["done", "again"].includes(v));
  entries.set("oral-" + t.slug, flag);
  entries.set("lab-" + t.slug, text);
}
for (const t of all) {
  entries.set("read-" + t.id, flag);
  entries.set("review-" + t.id, flag);
}
for (const t of paths) {
  entries.set("wrong-" + t.id, flag);
  entries.set("quiz-" + t.id, (v) => /^[012]$/.test(v));
  entries.set("route-" + t.id, link);
}
for (const l of labs) entries.set("sim-" + l.href, text);
entries.set("core", flag);
entries.set("stage", (v) => /^[0-7]$/.test(v));
entries.set("last", link);
entries.set("lessonResume", link);
entries.set("route", (v) => paths.some((p) => p.id === v));
entries.set("saved", (v) => {
  const a = JSON.parse(v);
  return (
    Array.isArray(a) &&
    a.length <= all.length &&
    a.every((x) => typeof x === "string" && !!at(x))
  );
});
function backup() {
  const items = Object.fromEntries(
    [...entries.keys()].map((k) => [k, read(k)]).filter(([, v]) => v),
  );
  const blob = new Blob(
    [JSON.stringify({ format: "chronicle-1", items }, null, 2)],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "ai-chronicle-progress.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function restore(s: string) {
  const { format, items } = JSON.parse(s);
  if (
    format !== "chronicle-1" ||
    !items ||
    Array.isArray(items) ||
    typeof items !== "object"
  )
    throw Error();
  const incoming = Object.entries(items);
  for (const [k, v] of incoming)
    if (typeof v !== "string" || !entries.get(k)?.(v)) throw Error();
  let n = 0;
  for (const [k, v] of incoming as Pair[]) {
    const old = read(k);
    if (k !== "saved" && old) {
      continue;
    }
    const merged =
      k === "saved"
        ? JSON.stringify([...new Set([...favorites(), ...JSON.parse(v)])])
        : v;
    save(k, merged);
    if (read(k) !== merged) throw new Error("storage");
    n++;
  }
  return n;
}
function List({
  title,
  items,
  empty,
  id,
}: {
  title: string;
  items: Pair[];
  empty: string;
  id?: string;
}) {
  const [limit, set] = useState(5);
  return (
    <section id={id} className="my-list">
      <h2>
        {title} <small>{items.length}</small>
      </h2>
      {items.slice(0, limit).map(([href, name]) => (
        <a href={href} key={href}>
          {name}
          <span>↗</span>
        </a>
      ))}
      {!items.length && <p>{empty}</p>}
      {items.length > limit && (
        <button className="blue" onClick={() => set(limit + 12)}>
          查看更多 ↓
        </button>
      )}
    </section>
  );
}
export function Dashboard() {
  const [ready, show] = useState(0),
    [message, tell] = useState("");
  useEffect(() => {
    const load = () => show((v) => v + 1);
    load();
    window.addEventListener("pageshow", load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener("pageshow", load);
      window.removeEventListener("storage", load);
    };
  }, []);
  useEffect(() => {
    if (ready && location.hash === "#backup")
      document.getElementById("backup")?.scrollIntoView();
  }, [!!ready]);
  return (
    <>
      {ready ? <PersonalProgress /> : <p>正在读取本机进度…</p>}
      <div className="my-backup" id="backup">
        <h2>带走学习进度</h2>
        <p>
          记录只在当前浏览器。备份包含打卡、复盘笔记和结课评分。换设备前导出
          JSON，导入时补齐空缺、合并收藏，已有记录以本机为准。
        </p>
        <button className="secondary" onClick={backup}>
          导出记录 ↓
        </button>
        <label className="secondary">
          导入记录 ↑
          <input
            type="file"
            accept="application/json,.json"
            aria-label="导入记录"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 512000) throw Error();
                const n = restore(await file.text());
                show((v) => v + 1);
                tell("已合并 " + n + " 项记录。");
              } catch (e) {
                tell(
                  e instanceof Error && e.message === "storage"
                    ? "存储失败，部分记录可能未导入。"
                    : "无法读取，请使用本站或独立打卡页导出的进度文件。",
                );
              }
            }}
          />
        </label>
        <p role="status">{message}</p>
      </div>
    </>
  );
}

function PersonalProgress() {
  const done = courses.filter((t) => read("course-" + t.slug) === "done");
  const seen = all.filter((t) => read("read-" + t.id) === "1");
  const wrong = paths.filter((p) => read("wrong-" + p.id) === "1");
  const route = paths.find((p) => p.id === read("route"));
  const next =
    resume() ||
    resume("lessonResume") ||
    course(courses.find((t) => !done.includes(t))?.slug || "roadmap");
  const first = courses.find((t) => !done.includes(t));
  const main = stages.find((s) =>
    s.lessons.some((l) => read("course-" + l) !== "done"),
  );
  const old = read("stage");
  const number =
    old &&
    stages[Number(old)]?.lessons.some((l) => read("course-" + l) !== "done")
      ? Number(old)
      : stages.indexOf(main!);
  const nextTitle =
    courses.find((t) => next.startsWith(course(t.slug)))?.title ??
    all.find((t) => next.startsWith(url(t.id)))?.cn ??
    "路线与自测";
  return (
    <>
      <PlanSummary />
      <div className="my-top">
        <div>
          <div className="eyebrow">{resume() ? "接着上次读" : "推荐起点"}</div>
          <h2>{nextTitle}</h2>
          <a className="primary" href={next}>
            {resume() || done.length ? "继续学习" : "开始第一课"} →
          </a>
          {first && !next.startsWith(course(first.slug)) && (
            <a className="blue" href={course(first.slug)}>
              补学第 {courses.indexOf(first) + 1} 课 ↗
            </a>
          )}
        </div>
        <div>
          <a href="/paths/">
            {number < 0
              ? "八阶段主线已完成"
              : "主线 0" + (number + 1) + " · " + stages[number].title}{" "}
            ↗
          </a>
          <a href="/course/">
            已掌握 {done.length} / {courses.length} 课 ↗
          </a>
          <progress
            value={done.length}
            max={courses.length}
            aria-label="短课进度"
          />
          <a href="/paths/">
            已读 {seen.length} / {all.length} 篇 ↗
          </a>
          <progress
            value={seen.length}
            max={all.length}
            aria-label="专题进度"
          />
          {route && (
            <a href={"/paths/#" + route.id}>
              当前路线 · {route.label}{" "}
              {route.steps.filter(([id]) => read("read-" + id) === "1").length}/
              {route.steps.length} ↗
            </a>
          )}
        </div>
      </div>
      <div className="my-grid">
        <List
          id="mistakes"
          title="错题本"
          empty="路线自测答错后会记录在这里，答对后自动移出。"
          items={wrong.map((r) => [
            "/paths/?quiz=1#" + r.id,
            r.label + " · " + r.question,
          ])}
        />
        <List
          title="待复习"
          empty="在短课、专题和面试题旁标记，下次从这里复习。"
          items={[
            ...courses
              .filter((t) => read("course-" + t.slug) === "again")
              .map<Pair>((t) => [course(t.slug), t.title]),
            ...courses
              .filter((t) => read("oral-" + t.slug) === "1")
              .map<Pair>((t) => [
                "/course/interviews/#oral-" + t.slug,
                "口述 · " + t.question,
              ]),
            ...all
              .filter((t) => read("review-" + t.id) === "1")
              .map<Pair>((t) => [url(t.id), t.cn]),
          ]}
        />
        <List
          title="我的收藏"
          empty="打开一篇专题，点右上角的收藏。"
          items={favorites().map((id) => [url(id), at(id).cn])}
        />
        <List
          title="实验记录"
          empty="改动实验参数后，在这里回看最近一次操作。"
          items={[
            ...labs
              .filter((l) => read("sim-" + l.href))
              .map<Pair>((l) => [
                l.href,
                l.name + " · " + read("sim-" + l.href),
              ]),
            ...courses
              .filter((t) => read("lab-" + t.slug))
              .map<Pair>((t) => [
                course(t.slug) + "#practice",
                t.title + " · " + read("lab-" + t.slug),
              ]),
          ]}
        />
        <List
          title="已掌握"
          empty="在短课末尾标记已掌握。"
          items={done.map((t) => [course(t.slug), t.title])}
        />
        <List
          title="已读专题"
          empty="在专题末尾选择读完并下一篇。"
          items={seen.map((t) => [url(t.id), t.cn])}
        />
      </div>
    </>
  );
}
