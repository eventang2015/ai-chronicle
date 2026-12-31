import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Pause,
  Play,
  ChevronDown,
} from "lucide-react";
import { all, at, date, url, milestones } from "../data";
import { Figure } from "./Figure";
import { resume } from "../progress";
import { Rows } from "./Nav";
export function Timeline() {
  const [id, set] = useState("chatgpt"),
    [full, F] = useState(false),
    [play, P] = useState(false),
    [count, C] = useState(7),
    [picker, B] = useState(false);
  const [last, change] = useState("");
  useEffect(() => {
    const load = () => change(resume());
    load();
    window.addEventListener("pageshow", load);
    return () => window.removeEventListener("pageshow", load);
  }, []);
  const start = useRef([0, 0]);
  const items = full ? all : milestones,
    t = at(id),
    i = items.indexOf(t);
  const first = Math.min(
    items.length - count,
    Math.max(0, i - Math.floor(count / 2)),
  );
  function go(id: string, auto = false) {
    if (!auto) P(false);
    set(id);
    B(false);
    history.replaceState(null, "", "#" + id);
  }
  function dir(n: number, auto = false) {
    go(items[(i + n + items.length) % items.length].id, auto);
  }
  useEffect(() => {
    function init() {
      const hash = location.hash.slice(1);
      if (at(hash)) {
        set(hash);
        F(!milestones.includes(at(hash)));
      }
    }
    function size() {
      C(innerWidth < 540 ? 3 : innerWidth < 940 ? 5 : 7);
    }
    init();
    size();
    addEventListener("resize", size);
    addEventListener("hashchange", init);
    return () => {
      removeEventListener("resize", size);
      removeEventListener("hashchange", init);
    };
  }, []);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]") || e.altKey || e.ctrlKey)
        return;
      if (e.key === "ArrowRight") dir(1);
      if (e.key === "ArrowLeft") dir(-1);
      if (e.key === "Escape") B(false);
    }
    addEventListener("keydown", keys);
    const timer = play
      ? setTimeout(() => {
          if (i === items.length - 1) P(false);
          else dir(1, true);
        }, 5200)
      : undefined;
    return () => {
      removeEventListener("keydown", keys);
      clearTimeout(timer);
    };
  });
  const toggle = () => {
    if (full && !milestones.includes(t))
      go(milestones.filter((x) => x.date <= t.date).pop()?.id ?? "eliza");
    F(!full);
    P(false);
    B(false);
  };
  return (
    <div className="wrap home">
      <div
        onTouchStart={(e) =>
          (start.current = [e.touches[0].clientX, e.touches[0].clientY])
        }
        onTouchEnd={(e) => {
          const x = e.changedTouches[0].clientX - start.current[0],
            y = e.changedTouches[0].clientY - start.current[1];
          if (Math.abs(x) > 55 && Math.abs(x) > 1.6 * Math.abs(y))
            dir(x < 0 ? 1 : -1);
        }}
      >
        <section className="hero">
          <div className="copy" aria-live="polite" key={id}>
            <div className="eyebrow">
              <time>{date(t)}</time>
              <i>/</i>
              {t.kind}
            </div>
            <h1 className={t.headline.length > 9 ? "lengthy" : ""}>
              {t.headline}
            </h1>
            <div className={"topic " + (t.name.length > 12 ? "long" : "")}>
              <a href={url(t.id)}>{t.name}</a>
              <span>{t.cn}</span>
            </div>
            <p>{t.q}</p>
            <a href={url(t.id)} className="primary">
              阅读专题 <ArrowUpRight size={20} />
            </a>{" "}
            <a className="hero-learn" href={last || "/paths/"}>
              {last ? "继续上次" : "开始学 AI"} →
            </a>
          </div>
          <Figure item={t} />
        </section>
        <section className="rail">
          <div className="bar controls">
            <h2>技术时间线</h2>
            <div className="switch">
              <button aria-pressed={!full} onClick={() => full && toggle()}>
                里程碑
              </button>
              <button aria-pressed={full} onClick={() => !full && toggle()}>
                全部 {all.length}
              </button>
            </div>
            <div className="picker">
              <button
                className="jump"
                aria-label="跳转年份"
                aria-expanded={picker}
                onClick={() => {
                  P(false);
                  B(!picker);
                }}
              >
                <span>跳转年份</span>
                <ChevronDown size={15} />
              </button>
              {picker && (
                <div className="years">
                  {[...new Set(all.map((x) => x.date.slice(0, 4)))].map((y) => (
                    <button
                      key={y}
                      onClick={() => {
                        F(true);
                        go(all.find((x) => x.date.startsWith(y))!.id);
                      }}
                    >
                      {y}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="arrows">
              <button
                className="round"
                title="上一个技术"
                aria-label="上一个技术"
                onClick={() => dir(-1)}
              >
                <ArrowLeft />
              </button>
              <button
                className="round"
                aria-label={play ? "暂停" : "自动播放"}
                title={play ? "暂停" : "自动播放"}
                onClick={() => P(!play)}
              >
                {play ? (
                  <Pause size={15} />
                ) : (
                  <Play size={15} fill="currentColor" />
                )}
              </button>
              <button
                className="round"
                title="下一个技术"
                aria-label="下一个技术"
                onClick={() => dir(1)}
              >
                <ArrowRight />
              </button>
            </div>
          </div>
          <div className="scale">
            <div className="ticks" />
            {items.slice(first, first + count).map((m, j) => (
              <button
                className={"tick " + (t === m ? "current" : "")}
                key={m.id}
                onClick={() =>
                  m === t ? location.assign(url(m.id)) : go(m.id)
                }
                aria-pressed={m === t}
              >
                {j !== count - 1 && (
                  <svg viewBox="0 0 200 45" preserveAspectRatio="none">
                    <path
                      d="M0 44 Q100 -30 200 44"
                      fill="none"
                      stroke="currentColor"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}
                <span className="pin" />
                <strong>{full ? date(m) : m.date.slice(0, 4)}</strong>
                <span>{m.name}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <a className="agent-promo" href="/course/">
        <span className="eyebrow">V4.1　/　46 LESSONS</span>
        <strong>46 节基础课，读懂 369 篇 AI 专题</strong>
        <span>
          进入课程 <ArrowRight size={17} />
        </span>
      </a>
      <section className="below">
        <div className="bar">
          <h2>沿着问题读下去</h2>
          <a href="/topics/">
            全部专题 <ArrowRight size={17} />
          </a>
        </div>
        <div className="follow">
          {t.related
            .slice(0, 3)
            .map(at)
            .map((d) => (
              <a key={d.id} href={url(d.id)}>
                <time>
                  {date(d)}　/　{d.name}
                </time>
                <h3>{d.q}</h3>
                <ArrowUpRight />
              </a>
            ))}
        </div>
      </section>
      <section className="below">
        <div className="bar">
          <h2>近期节点</h2>
          <a href="/future/">
            未来观察 <ArrowRight size={17} />
          </a>
        </div>
        <Rows items={all.slice(-4).reverse()} />
      </section>
    </div>
  );
}
