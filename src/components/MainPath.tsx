import { useEffect, useState } from "react";
import lessons from "../shorts.json";
import paths from "../paths.json";
import { read, save } from "../data";
import { stages, estimate } from "../stages";
export function MainPath() {
  const [i, choose] = useState(0),
    [done, set] = useState<string[]>([]);
  useEffect(() => {
    function load() {
      const done = lessons
        .filter((t) => read("course-" + t.slug) === "done")
        .map((t) => t.slug);
      set(done);
      const saved = Number(read("stage") || -1);
      const first = stages.findIndex((s) =>
        s.lessons.some((x) => !done.includes(x)),
      );
      const open = stages[saved]?.lessons.some((x) => !done.includes(x));
      choose(open ? saved : first < 0 ? 7 : first);
    }
    load();
    window.addEventListener("pageshow", load);
    return () => window.removeEventListener("pageshow", load);
  }, []);
  const s = stages[i],
    todo = s.lessons.find((x) => !done.includes(x));
  return (
    <section className="mainpath" id="mainpath">
      <div className="mp-title">
        <b>主线 · 做一个售后助手</b>
        <a href="/course/roadmap/">查看结课任务 ↗</a>
      </div>
      <div className="mp-rail">
        {stages.map((s, j) => (
          <button
            key={j}
            aria-label={s.title}
            aria-pressed={i === j}
            onClick={() => {
              save("stage", String(j));
              choose(j);
            }}
          >
            {s.lessons.every((x) => done.includes(x)) ? "✓" : "0" + (j + 1)}
          </button>
        ))}
      </div>
      <div className="mp-body">
        <div>
          <span className="eyebrow">
            阶段 0{i + 1}　/　约 {estimate(s.lessons.length)}
          </span>
          <h2>{s.title}</h2>
          <p>{s.mission}</p>
          <p>先修 · {i ? stages[i - 1].title : "无需准备"}　/　浏览器即可</p>
          <p>
            <b>过关任务　</b>
            {s.test}
          </p>
          {todo ? (
            <a className="primary" href={"/course/" + todo + "/?main=1"}>
              学习第 {lessons.findIndex((t) => t.slug === todo) + 1} 课 →
            </a>
          ) : (
            <strong>本阶段必学已完成 ✓</strong>
          )}
          {i < 7 && (
            <button
              className="mp-next"
              onClick={() => {
                save("stage", String(i + 1));
                choose(i + 1);
              }}
            >
              下一阶段 →
            </button>
          )}
        </div>
        <div>
          <b>必学短课</b>
          {s.lessons.map((x) => (
            <a key={x} href={"/course/" + x + "/?main=1"}>
              {lessons.find((t) => t.slug === x)?.title}
              <span>{done.includes(x) ? "✓" : "↗"}</span>
            </a>
          ))}
          <a href={"#" + s.extra}>
            选修 · {paths.find((p) => p.id === s.extra)?.label} <span>↓</span>
          </a>
        </div>
      </div>
    </section>
  );
}
