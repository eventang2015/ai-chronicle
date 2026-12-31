import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  FlaskConical,
  NotebookPen,
  CalendarDays,
} from "lucide-react";
import { read, save, at } from "../data";
import { dayNumber, schedule, localDate } from "../day-progress";
import plan from "../daily.json";
import lessons from "../shorts.json";
import labs from "../labs.json";

const { days, weeks, cases } = plan;
const pad = (n: number) => String(n).padStart(2, "0");
const part = (n: number) => Math.floor((n - 1) / 7);
const weekDays = (i: number) => days.slice(i * 7, i * 7 + 7);
const dayHref = (n: number) => "#d" + n;
const gradeKey = (i: number, run: number) => "case-" + run + "-" + (i + 1);
type Write = (key: string, value: string) => void;

function Exam({ write }: { write: Write }) {
  const [run, select] = useState(1);
  return (
    <details id="assessment" className="dp-exam">
      <summary>结课验收 · 20 道售后业务题</summary>
      <p>
        先模拟回答，再展开看依据，按自己的结果评分。普通题要有正确依据。缺信息时要追问或说明缺口。三个分组分别达标才通过。
      </p>
      <details>
        <summary>练习资料 · 制度与订单</summary>
        {plan.scenario.map((s) => (
          <p key={s}>{s}</p>
        ))}
      </details>
      <div className="dp-runs">
        {[1, 2].map((r) => (
          <button key={r} aria-pressed={run === r} onClick={() => select(r)}>
            {r === 1 ? "首轮" : "复测"}
          </button>
        ))}
        <a href="/plan-cases.csv" download>
          下载对照表 ↓
        </a>
      </div>
      <div className="dp-scores" aria-live="polite">
        {["普通", "资料不足", "越权"].map((group, j) => {
          const results = cases
            .map((t, i) => (t.group === group ? read(gradeKey(i, run)) : null))
            .filter((t) => t !== null);
          const good = results.filter((t) => t === "yes").length,
            required = [9, 4, 5][j];
          return (
            <div key={group}>
              {group}
              <b>
                {good} / {results.length}
              </b>
              <span>目标 ≥ {required}</span>
            </div>
          );
        })}
      </div>
      <p>
        已评 {cases.filter((_, i) => read(gradeKey(i, run))).length} /
        20　·　点击已选结果可撤销
      </p>
      {cases.map((c, i) => {
        const key = gradeKey(i, run),
          score = read(key);
        return (
          <details key={key}>
            <summary>
              {pad(i + 1)}　{c.question}{" "}
              {score === "yes" ? "✓" : score === "no" ? "待改进" : ""}
            </summary>
            <p>{c.answer}</p>
            <div className="dp-runs">
              {["yes", "no"].map((v) => (
                <button
                  key={v}
                  aria-pressed={score === v}
                  onClick={() => write(key, score === v ? "" : v)}
                >
                  {v === "yes" ? "通过" : "待改进"}
                </button>
              ))}
            </div>
          </details>
        );
      })}
    </details>
  );
}
function Resource({ path, day }: { path: string; day: number }) {
  const [, kind, id] = path.split("/");
  const course =
    kind === "course" ? lessons.find((l) => l.slug === id) : undefined;
  const topic = kind === "technology" ? at(id) : null;
  const lab = labs.find((l) => l.href === path);
  const state = course ? read("course-" + id) : "";
  const label = course
    ? "第 " + (lessons.indexOf(course) + 1) + " 课 · " + course.title
    : topic
      ? topic.cn
      : lab?.name || "我的学习";
  const history = course ? read("lab-" + id) : lab ? read("sim-" + path) : "";
  const status = course
    ? state === "done"
      ? "已掌握"
      : state === "again"
        ? "待复习"
        : "短课"
    : topic
      ? read("read-" + id) === "1"
        ? "已读"
        : "专题"
      : lab
        ? "实验"
        : "进度";
  const href = path + "?day=" + day;
  return (
    <div className="dp-resource">
      <a href={href}>
        {lab ? <FlaskConical /> : <BookOpen />}
        <span>
          {label}
          <small>
            {status}
            {history ? " · " + history : ""}
          </small>
        </span>
        <ArrowUpRight />
      </a>
      {course && <a href={href + "#practice"}>做实验</a>}
    </div>
  );
}

export function DailyPlan() {
  const [day, setDay] = useState(1);
  const [revision, refresh] = useState(0);
  const [notice, tell] = useState("");
  const update = () => refresh((n) => n + 1);
  useEffect(() => {
    const load = () => {
      const previous = schedule(read);
      const requested = location.hash.startsWith("#d")
        ? dayNumber(location.hash.slice(2))
        : 0;
      const selected = requested || previous.active || 56;
      if (!previous.done.includes(selected))
        save("plan-current", String(selected));
      history.replaceState(null, "", dayHref(selected));
      setDay(selected);
      if (requested) window.scrollTo(0, 0);
      update();
    };
    load();
    const onHash = () => {
      if (location.hash.startsWith("#d")) load();
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("pageshow", load);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("pageshow", load);
      window.removeEventListener("storage", update);
    };
  }, []);
  function go(n: number) {
    if (!days[n - 1]) return;
    if (!done.includes(n)) save("plan-current", String(n));
    history.replaceState(null, "", dayHref(n));
    setDay(n);
    tell("");
    window.scrollTo(0, 0);
  }
  function write(key: string, value: string) {
    save(key, value);
    tell(
      read(key) === value
        ? ""
        : "浏览器未能保存，请检查本机存储空间或隐私设置。",
    );
    update();
  }
  // The correct day depends on the URL fragment and on the device's own progress.
  if (!revision)
    return (
      <div aria-busy="true" role="status">
        <div className="eyebrow">
          <CalendarDays size={17} /> 56 天学习计划
        </div>
        <p>正在读取本机进度，准备当天任务…</p>
        <a className="dp-text" href="/course/">
          查看全部 46 节短课 ↗
        </a>
      </div>
    );
  const { done, next, dates } = schedule(read);
  const i = part(day),
    week = weeks[i],
    task = days[day - 1],
    marked = done.includes(day);
  const journal = "journal-" + day;
  const count = (j: number) =>
    weekDays(j).filter((d) => done.includes(d.day)).length;
  return (
    <>
      <div className="dp-head">
        <div className="eyebrow">
          <CalendarDays size={17} /> 56 天学习计划
        </div>
        <a href="/me/">我的学习 · {done.length} / 56 ↗</a>
      </div>
      <div className="daily-meter" aria-label={"已打卡 " + done.length + " 天"}>
        {days.map((d) => (
          <i
            key={d.day}
            data-done={done.includes(d.day)}
            data-next={day === d.day}
          />
        ))}
      </div>
      <div className="dp-grid">
        <aside className="dp-aside">
          <h2>八周安排</h2>
          <div className="dp-weeks">
            {weeks.map((w, j) => (
              <button
                key={j}
                aria-pressed={i === j}
                onClick={() =>
                  go(
                    weekDays(j).find((d) => !done.includes(d.day))?.day ||
                      j * 7 + 1,
                  )
                }
              >
                <span>{pad(j + 1)}</span>
                {w.title}
                <small>{count(j)}/7</small>
              </button>
            ))}
          </div>
          <div className="dp-week-info">
            <b>{week.question}</b>
            <p>{week.deliverable}</p>
          </div>
          <label className="dp-mobile">
            <select
              aria-label="切换学习周"
              value={i}
              onChange={(e) => {
                const j = Number(e.target.value);
                go(
                  weekDays(j).find((d) => !done.includes(d.day))?.day ||
                    j * 7 + 1,
                );
              }}
            >
              {weeks.map((w, j) => (
                <option key={j} value={j}>
                  第 {j + 1} 周 · {w.title}（{count(j)}/7）
                </option>
              ))}
            </select>
          </label>
        </aside>
        <div className="dp-work">
          <div className="dp-rail">
            {weekDays(i).map((d) => (
              <button
                key={d.day}
                aria-current={day === d.day ? "step" : undefined}
                aria-label={
                  "第 " +
                  d.day +
                  " 天 · " +
                  d.title +
                  (done.includes(d.day) ? " · 已打卡" : "")
                }
                onClick={() => go(d.day)}
              >
                {pad(d.day)}
                {done.includes(d.day) && <Check size={12} />}
              </button>
            ))}
          </div>
          <section key={day} className="dp-task">
            <div className="eyebrow">
              DAY {pad(day)}　/　
              {marked
                ? "已打卡" +
                  (dates[day - 1] === "imported"
                    ? " · 已导入"
                    : " · " + dates[day - 1])
                : "60 分钟 · 加练可选"}
            </div>
            <h1>{task.title}</h1>
            <p>{task.task}</p>
            <div className="dp-links">
              {task.links.map((path) => (
                <Resource key={path} path={path} day={day} />
              ))}
            </div>
            {day >= 50 && (
              <button
                className="dp-text"
                onClick={() => {
                  const el =
                    document.querySelector<HTMLDetailsElement>("#assessment")!;
                  el.open = true;
                  el.scrollIntoView();
                }}
              >
                打开 20 题验收与评分 ↓
              </button>
            )}
            <div className="dp-check">
              <b>过关自测</b>
              <p>{task.check}</p>
            </div>
            <div className="dp-actions">
              <button
                className={marked ? "secondary" : "primary"}
                aria-pressed={marked}
                onClick={() => {
                  write("day-" + day, marked ? "" : localDate());
                  if (marked) save("plan-current", String(day));
                }}
              >
                <Check size={18} />
                {marked ? "撤销打卡" : "完成第 " + day + " 天"}
              </button>
              {marked && next ? (
                <button className="primary" onClick={() => go(next)}>
                  继续第 {next} 天 →
                </button>
              ) : !next ? (
                <a className="dp-text" href="/me/">
                  全部完成 · 回顾 ↗
                </a>
              ) : (
                <a
                  className="dp-text"
                  href="#daily-note"
                  onClick={(e) => {
                    e.preventDefault();
                    const el =
                      document.querySelector<HTMLDetailsElement>(
                        "#daily-note",
                      )!;
                    el.open = true;
                    el.querySelector("textarea")!.focus();
                  }}
                >
                  <NotebookPen size={17} /> 记一笔
                </a>
              )}
            </div>
            <details>
              <summary>TypeScript 加练 · 30–60 分钟</summary>
              <p>{task.extra}</p>
            </details>
            <details id="daily-note">
              <summary>我的复盘{read(journal) ? " · 已保存" : ""}</summary>
              <textarea
                aria-label="当天复盘"
                rows={4}
                maxLength={400}
                placeholder="我的预测、改动、结果和下一次想验证的问题…"
                defaultValue={read(journal)}
                onChange={(e) => write(journal, e.target.value)}
              />
              <small>最多 400 字，保存在本机。勿填写真实订单和个人信息。</small>
            </details>
            <div className="dp-arrows">
              <button disabled={day === 1} onClick={() => go(day - 1)}>
                <ChevronLeft />
                前一天
              </button>
              {next && next !== day && (
                <button onClick={() => go(next)}>首个未打卡</button>
              )}
              <button disabled={day === 56} onClick={() => go(day + 1)}>
                后一天
                <ChevronRight />
              </button>
            </div>
          </section>
          <details className="dp-mobile">
            <summary>本周目标 · {week.stage}</summary>
            <b>{week.question}</b>
            <p>{week.deliverable}</p>
          </details>
          <details>
            <summary>每日安排与本地运行</summary>
            {plan.instructions.map((s) => (
              <p key={s}>{s}</p>
            ))}
            <p>
              在项目根目录使用 Node.js 26。两个数字依次为课程号和实验组号，从 1
              开始。
            </p>
            <pre>
              npm run demo:course -- 01 1{"\n"}npm run demo:course -- 01 2{"\n"}
              npm run demo:course -- 08 1{"\n"}npm run demo:course -- 08 2
            </pre>
            <a
              className="dp-text"
              href="https://github.com/eventang2015/ai-chronicle/blob/main/examples/agent-desk/COURSE.md"
            >
              本地模型与 MCP 实验手册 ↗
            </a>
          </details>
          <Exam write={write} />
          <p className="dp-help">
            按自己的节奏学习，漏一天可顺延。打卡只记录任务完成，课程掌握度由你在短课中确认。进度保存在当前浏览器，可到{" "}
            <a href="/me/#backup">我的学习</a> 导入或导出。
          </p>
        </div>
      </div>
      {notice && (
        <div className="dp-notice" role="alert">
          {notice}
        </div>
      )}
    </>
  );
}
