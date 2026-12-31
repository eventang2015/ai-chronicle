import { useState, useEffect } from "react";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { at, read, save, url } from "../data";
import { follow, resume, remember } from "../progress";
import { estimate } from "../stages";
import plan from "../study-plan.json";
import paths from "../paths.json";
import "../styles/study.css";

const ordered = plan.flatMap((group) =>
  group.units.map((unit) => ({ ...unit, group: group.label })),
);
const fallback = paths.find((r) => r.id === ordered[0].route)!;
const getRoute = (id: string) => paths.find((r) => r.id === id)!;
const level = (id: string) => ordered.find((unit) => unit.route === id)!;
type Route = (typeof paths)[number];
const label = (i: number) => String(i + 1).padStart(2, "0");
const href = (r: Route, id: string) => url(id) + "?path=" + r.id;
const includes = (r: Route, id: string) => r.steps.some(([x]) => x === id);
const index = (r: Route, id: string) => r.steps.findIndex(([x]) => x === id);
const progress = (r: Route, ids: Set<string>) =>
  r.steps.filter(([x]) => ids.has(x)).length;

function useProgress() {
  const [done, setDone] = useState(new Set<string>());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const load = () =>
      setDone(
        new Set(
          paths
            .flatMap((p) => p.steps.map(([id]) => id))
            .filter((id) => read("read-" + id) === "1"),
        ),
      );
    load();
    window.addEventListener("pageshow", load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener("pageshow", load);
      window.removeEventListener("storage", load);
    };
  }, []);
  function toggle(id: string) {
    const next = new Set(done);
    if (!next.delete(id)) next.add(id);
    const value = next.has(id) ? "1" : "0";
    save("read-" + id, value);
    setFailed(read("read-" + id) !== value);
    setDone(next);
  }
  return { done, toggle, failed };
}
const warning = (
  <span role="status">浏览器限制了本地存储，刷新后进度可能丢失。</span>
);

function Quiz({ r }: { r: Route }) {
  const key = "quiz-" + r.id;
  const [choice, set] = useState(-1),
    [order, arrange] = useState(r.options.map((_, i) => i));
  const [missed, mark] = useState(false);
  function mix() {
    const indices = r.options.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    arrange(indices);
  }
  useEffect(() => {
    const value = read(key);
    if (value) set(Number(value));
    mark(read("wrong-" + r.id) === "1");
    mix();
    if (
      new URLSearchParams(location.search).has("quiz") &&
      location.hash === "#" + r.id
    )
      setTimeout(() => document.querySelector("#quiz")?.scrollIntoView(), 150);
  }, [key]);
  function pick(i: number) {
    set(i);
    save(key, String(i));
    if (i >= 0) {
      const wrong = i !== r.correct;
      mark(wrong);
      save("wrong-" + r.id, wrong ? "1" : "0");
    } else mix();
  }
  return (
    <section className="quiz" id="quiz">
      <div className="eyebrow">场景自测</div>
      <h3>{r.question}</h3>
      {order.map((i, j) => (
        <button
          key={i}
          aria-pressed={choice === i}
          disabled={choice !== -1}
          onClick={() => pick(i)}
        >
          <span>{"ABC"[j]}</span>
          {r.options[i]}
        </button>
      ))}
      <div aria-live="polite">
        {choice !== -1 && (
          <>
            <p>
              <strong>
                {choice === r.correct
                  ? "回答正确。"
                  : "建议选 " + "ABC"[order.indexOf(r.correct)] + "。"}
              </strong>
              {r.reason}
            </p>
            <a className="blue" href={"/course/" + level(r.id).lesson + "/"}>
              回看基础 ↗
            </a>
            <button
              onClick={() => {
                save(key, "");
                set(-1);
                mix();
              }}
            >
              再测一次 ↻
            </button>
          </>
        )}
      </div>
      {missed && (
        <a className="blue" href="/me/#mistakes">
          答错的题会进入错题本，答对后移出 ↗
        </a>
      )}
    </section>
  );
}

export function Study({
  lessonTitles,
}: {
  lessonTitles: Record<string, string>;
}) {
  const [route, setRoute] = useState(fallback);
  const [expanded, expand] = useState(false);
  const [query, search] = useState("");
  const [group, filter] = useState("");
  const [hide, onlyUnread] = useState(false);
  const [core, showCore] = useState(false);
  const unit = level(route.id),
    position = ordered.indexOf(unit);
  const preferred: Record<string, string> = {
    retrieval: "knowledge",
    knowledge: "enterprise-rag",
    quality: "llmops",
    actions: "coordination",
    recovery: "workflow",
    workflow: "desk-graph",
    production: "recovery",
    serving: "capacity",
  };
  const next = preferred[route.id]
    ? level(preferred[route.id])
    : ordered[position + 1];
  const [saved, setSaved] = useState("");
  useEffect(() => {
    const load = () => setSaved(resume("route-" + route.id));
    load();
    window.addEventListener("pageshow", load);
    return () => window.removeEventListener("pageshow", load);
  }, [route]);
  const required = route.core.length;

  const shown = ordered.filter((u) => {
    if (group && group !== u.group) return false;
    const r = getRoute(u.route);
    const terms = [
      u.group,
      r.title,
      r.label,
      u.goal,
      r.desc,
      ...r.steps.map(([k]) => k + " " + at(k).cn + " " + at(k).name),
    ]
      .join(" ")
      .toLowerCase();
    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((s) => terms.includes(s));
  });
  const { done, toggle, failed } = useProgress();
  useEffect(() => {
    const load = () => {
      const key = location.hash.slice(1) || read("route");
      const found = paths.find((p) => p.id === key) ?? fallback;
      save("route", found.id);
      setRoute(found);
      expand(false);
      onlyUnread(false);
      showCore(read("core") === "1");
      if (
        location.hash &&
        !new URLSearchParams(location.search).has("quiz") &&
        paths.some((r) => r.id === key)
      )
        requestAnimationFrame(() => {
          document.querySelector(".study-grid")?.scrollIntoView();
          const current = document.querySelector<HTMLElement>(
            ".routes a[aria-current]",
          );
          if (current && current.offsetParent)
            current.scrollIntoView({ block: "nearest" });
        });
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);
  const first = route.steps.find(
    ([id]) => (!core || route.core.includes(id)) && !done.has(id),
  );
  const count = progress(route, done);
  const current = route.steps.find(
    ([id]) =>
      (!core || route.core.includes(id)) &&
      !done.has(id) &&
      saved.split("#")[0] === href(route, id),
  )?.[0];
  return (
    <div className="study-grid">
      <div className="route-picker">
        <button
          className="route-switch"
          aria-expanded={expanded}
          aria-controls="route-list"
          onClick={() => expand(!expanded)}
        >
          {expanded ? "收起路线目录" : "切换路线 · " + route.label}
          <span>{expanded ? "−" : "＋"}</span>
        </button>
        <div id="route-list" className={expanded ? "opened" : ""}>
          <div className="route-search">
            <input
              type="search"
              placeholder="搜路线或专题，如 RAG"
              aria-label="搜路线或专题"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="按学习目标筛选"
              value={group}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">全部学习目标</option>
              {plan.map((g) => (
                <option key={g.label}>{g.label}</option>
              ))}
            </select>
          </div>
          <div className="routes" aria-label="切换学习路线">
            {plan.map((g) => {
              const units = shown.filter((u) => u.group === g.label);
              if (!units.length) return null;
              return (
                <div className="route-group" key={g.label}>
                  <h3>{g.label}</h3>
                  {units.map((u) => {
                    const p = getRoute(u.route);
                    return (
                      <a
                        key={p.id}
                        href={"#" + p.id}
                        onClick={() => {
                          expand(false);
                          if (p.id === route.id)
                            document
                              .querySelector(".study-grid")
                              ?.scrollIntoView();
                        }}
                        aria-current={route === p ? "page" : undefined}
                      >
                        {p.label}
                        <small>
                          {progress(p, done)}/{p.steps.length}
                        </small>
                      </a>
                    );
                  })}
                </div>
              );
            })}
            {!shown.length && (
              <button
                className="route-clear"
                onClick={() => {
                  filter("");
                  search("");
                }}
              >
                没有匹配项，清空筛选
              </button>
            )}
          </div>
        </div>
      </div>
      <section className="plan" key={route.id}>
        <div className="eyebrow">
          {unit.group}　/　{route.label}
        </div>
        <h2>{route.title}</h2>
        <p>{route.desc}</p>
        <div className="route-goal">
          <b>
            必学 {required} 篇 · 约 {estimate(required)} · 浏览器即可
          </b>
          <p>过关任务</p>
          <p>{unit.goal}</p>
          <a href={"/course/" + unit.lesson + "/"}>
            先补基础 · {lessonTitles[unit.lesson]} ↗
          </a>
        </div>
        {route.id === "unified" && (
          <a className="sim-cta" href="/unified/">
            打开统一网关实验室 · 拆解用量、降级与配额 ↗
          </a>
        )}
        {route.id === "desk-graph" && (
          <a className="sim-cta" href="/graph-lab/">
            打开 LangGraph 实验室 · 重启、中断与恢复 ↗
          </a>
        )}
        {route.id === "tool-flow" && (
          <a className="sim-cta" href="/tool-lab/">
            打开工具实验室 · 审批与故障恢复 ↗
          </a>
        )}
        {route.id === "enterprise-rag" && (
          <a className="sim-cta" href="/enterprise-rag/">
            打开知识库实验室 · 比较候选与最终引文 ↗
          </a>
        )}
        {route.id === "gateway" && (
          <a className="sim-cta" href="/gateway/">
            打开双模型实验室 · 路由和故障切换 ↗
          </a>
        )}
        {route.id === "desk-live" && (
          <a className="sim-cta" href="/production/">
            打开生产化工作台 · 权限与部署验收 ↗
          </a>
        )}
        {route.id === "project" && (
          <a className="sim-cta" href="/project/">
            打开 Agent Desk · 项目工作台 ↗
          </a>
        )}
        {route.id === "performance" && (
          <a className="sim-cta" href="/performance/">
            回放午间高峰 · 性能实验室 ↗
          </a>
        )}
        {route.id === "availability" && (
          <a className="sim-cta" href="/availability/">
            演练跨区接管与百万积压 ↗
          </a>
        )}
        {route.id === "platform" && (
          <a className="sim-cta" href="/platform/">
            重放工单与账本 · 企业 Agent 平台实验室 ↗
          </a>
        )}
        {route.id === "coding" && (
          <a className="sim-cta" href="/coding/">
            调试包邮规则 · Coding Agent 实验室 ↗
          </a>
        )}
        {route.id === "continuity" && (
          <a className="sim-cta" href="/continuity/">
            回放偏好更正与预约恢复 · 记忆实验室 ↗
          </a>
        )}
        {route.id === "multimodal" && (
          <a className="sim-cta" href="/multimodal/">
            核对报修证据与语音打断 · 多模态实验室 ↗
          </a>
        )}
        {route.id === "training" && (
          <a className="sim-cta" href="/training/">
            对照 RAG 与微调 · 训练实验室 ↗
          </a>
        )}
        {route.id === "capacity" && (
          <a className="sim-cta" href="/capacity/">
            计算模型显存与并发预算 ↗
          </a>
        )}
        {route.id === "security" && (
          <a className="sim-cta" href="/security/">
            检查报销助手的安全边界 ↗
          </a>
        )}
        {route.id === "llmops" && (
          <a className="sim-cta" href="/llmops/">
            模拟开票助手的灰度发布 ↗
          </a>
        )}
        {route.id === "workflow" && (
          <a className="sim-cta" href="/workflow/">
            回放换货工单 · LangGraph 工作流实验室 ↗
          </a>
        )}
        {route.id === "coordination" && (
          <a className="sim-cta" href="/coordination/">
            回放 MCP 工具与 A2A 任务协作 ↗
          </a>
        )}
        {route.id === "harness-lab" && (
          <a className="sim-cta" href="/workbench/">
            演练提示、上下文与执行约束 ↗
          </a>
        )}
        {route.id === "knowledge" && (
          <a className="sim-cta" href="/knowledge/">
            对照检索排名和证据覆盖率 ↗
          </a>
        )}
        {route.id === "resilience" && (
          <a className="sim-cta" href="/reliability/">
            演练模型故障与服务恢复 ↗
          </a>
        )}
        {route.id === "production" && (
          <a className="sim-cta" href="/agent/">
            演练订单改址与故障恢复 ↗
          </a>
        )}
        {route.id === "serving" && (
          <a className="sim-cta" href="/lab/">
            打开推理实验室 ↗
          </a>
        )}
        <div className="study-meter">
          {first ? (
            <a
              className="primary"
              href={current ? saved : href(route, first[0])}
            >
              {current || count ? "继续学习" : "开始学习"}{" "}
              <ArrowRight size={18} />
            </a>
          ) : (
            <button
              className="primary"
              onClick={() => document.getElementById("quiz")?.scrollIntoView()}
            >
              前往自测 ↓
            </button>
          )}
          <div>
            <span aria-live="polite">
              已读 {count} / {route.steps.length}
            </span>
            <progress max={route.steps.length} value={count} />
          </div>
        </div>
        {first && current && current !== first[0] && (
          <a className="blue" href={href(route, first[0])}>
            补学 · {at(first[0]).cn} ↗
          </a>
        )}
        {failed && warning}
        <div className="step-head">
          <b>学习顺序</b>
          <button
            aria-pressed={core}
            onClick={() => {
              showCore(!core);
              save("core", core ? "0" : "1");
            }}
          >
            {core ? "显示选读" : "只看必学"}
          </button>
          <button aria-pressed={hide} onClick={() => onlyUnread(!hide)}>
            {hide ? "显示全部" : "只看未读"}
          </button>
        </div>
        {hide && !first && <p>当前筛选已读完，可以做下方的场景自测。</p>}
        <ol className="steps">
          {route.steps.map(([id, why], i) => (
            <li
              key={id}
              hidden={
                (hide && done.has(id)) || (core && !route.core.includes(id))
              }
            >
              <button
                aria-label={at(id).name + " 已读"}
                aria-pressed={done.has(id)}
                onClick={() => toggle(id)}
              >
                {done.has(id) ? <Check size={18} /> : label(i)}
              </button>
              <a href={href(route, id)}>
                <div>
                  <strong>{at(id).name}</strong>
                  <small>
                    {route.core.includes(id) ? "必学" : "选读"} · {at(id).cn}
                  </small>
                </div>
                <p>{why}</p>
                <ArrowUpRight size={18} />
              </a>
            </li>
          ))}
        </ol>
        <Quiz r={route} />
        <div className="route-forward">
          <a
            href={next ? "#" + next.route : "/course/roadmap/"}
            onClick={() => {
              filter("");
              search("");
            }}
          >
            {next ? "接着学 · " + getRoute(next.route).label : "做结课项目"} →
          </a>
          {route.id === "retrieval" && (
            <a href="#actions">继续做助手 · 工具调用 →</a>
          )}
          <a href="/course/interviews/">面试自测 ↗</a>
        </div>
      </section>
    </div>
  );
}

export function ContinueReading({ id }: { id: string }) {
  const available = paths.filter((p) => includes(p, id));
  const [r, set] = useState(available[0]);
  const [ready, mount] = useState(false);
  const core = ready && read("core") === "1";
  const visible =
    r?.steps.filter(([x]) => !core || x === id || r.core.includes(x)) || [];
  const pos = visible.findIndex(([x]) => x === id);
  const next = visible[pos + 1]?.[0];
  const { done, toggle, failed } = useProgress();
  useEffect(() => {
    const key =
      new URLSearchParams(location.search).get("path") || read("route");
    mount(true);
    const selected = paths.find((p) => p.id === key && includes(p, id));
    if (selected) {
      set(selected);
      save("route", selected.id);
    }
  }, [id]);
  useEffect(() => {
    if (!r || !ready) return;
    const back = document.querySelector<HTMLAnchorElement>(".crumb a");
    if (back && new URLSearchParams(location.search).get("path") === r.id) {
      back.href = "/paths/#" + r.id;
      back.textContent =
        "← " + r.label + " · " + (index(r, id) + 1) + "/" + r.steps.length;
    }
    return follow(
      "route-" + r.id,
      href(r, id),
      () => read("read-" + id) === "1",
      next ? href(r, next) : "/paths/#" + r.id,
    );
  }, [r, id, ready, next, done.has(id)]);
  if (!r) return null;
  const i = index(r, id);

  return (
    <div className="continuation">
      <a href={"/paths/#" + r.id}>
        学习路线　/　{r.label}　{label(i)} / {r.steps.length} ↗
      </a>
      <p>
        {core ? "只读必学 · " : ""}
        {r.steps[i][1]}
      </p>
      {available.length > 1 && (
        <label className="route-context">
          也可以沿这条路线读
          <select
            value={r.id}
            onChange={(e) => {
              const id = e.target.value;
              set(getRoute(id));
              save("route", id);
              const here = new URL(location.href);
              here.searchParams.set("path", id);
              history.replaceState(null, "", here);
            }}
          >
            {available.map((p) => (
              <option value={p.id} key={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {pos > 0 && (
        <a className="route-back" href={href(r, visible[pos - 1][0])}>
          ← 上一篇 · {at(visible[pos - 1][0]).cn}
        </a>
      )}
      <div>
        <button aria-pressed={done.has(id)} onClick={() => toggle(id)}>
          <Check size={18} />
          {done.has(id) ? "已读 · 撤销" : "标为已读"}
        </button>
        <a
          onClick={() => {
            if (!done.has(id)) toggle(id);
            remember("route-" + r.id, next ? href(r, next) : "/paths/#" + r.id);
          }}
          href={next ? href(r, next) : "/paths/#" + r.id}
        >
          {done.has(id) ? "" : "读完并"}
          {next ? "下一篇 · " + at(next).cn : "返回路线与自测"} →
        </a>
      </div>
      {!done.has(id) && (
        <a
          className="skip-read"
          href={next ? href(r, next) : "/paths/#" + r.id}
        >
          跳过本篇，不记已读 →
        </a>
      )}
      {failed && warning}
    </div>
  );
}
