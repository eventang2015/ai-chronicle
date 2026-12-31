import { useState, useEffect } from "react";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { at, read, save, url } from "../data";
import paths from "../paths.json";
import "../styles/study.css";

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
  const [choice, set] = useState(-1);
  return (
    <section className="quiz" id="quiz">
      <div className="eyebrow">场景自测</div>
      <h3>{r.question}</h3>
      {r.options.map((opt, i) => (
        <button key={opt} aria-pressed={choice === i} onClick={() => set(i)}>
          <span>{"ABC"[i]}</span>
          {opt}
        </button>
      ))}
      <div aria-live="polite">
        {choice !== -1 && (
          <p>
            <strong>
              {choice === r.correct
                ? "回答正确。"
                : "建议选 " + "ABC"[r.correct] + "。"}
            </strong>
            {r.reason}
          </p>
        )}
      </div>
    </section>
  );
}

export function Study() {
  const [route, setRoute] = useState(paths[0]);
  const { done, toggle, failed } = useProgress();
  useEffect(() => {
    const load = () => {
      const key = location.hash.slice(1) || read("route");
      const found = paths.find((p) => p.id === key) ?? paths[0];
      save("route", found.id);
      if (
        innerWidth > 820 &&
        document.querySelector(".study-grid")!.getBoundingClientRect().top < 0
      )
        document.querySelector(".study-grid")?.scrollIntoView();
      setRoute(found);
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);
  const first = route.steps.find(([id]) => !done.has(id));
  const count = progress(route, done);
  return (
    <div className="study-grid">
      <div className="routes" aria-label="切换学习路线">
        {paths.map((p, i) => (
          <a
            key={p.id}
            href={"#" + p.id}
            aria-current={route === p ? "page" : undefined}
          >
            <span>{label(i)}</span>
            {p.label}
            <small>
              {progress(p, done)}/{p.steps.length}
            </small>
          </a>
        ))}
      </div>
      <section className="plan" key={route.id}>
        <div className="eyebrow">
          PATH {label(paths.indexOf(route))}　/　{route.label}
        </div>
        <h2>{route.title}</h2>
        <p>{route.desc}</p>
        {route.id === "unified" && (
          <a className="sim-cta" href="/unified/">打开统一网关实验室 · 拆解用量、降级与配额 ↗</a>
        )}
        {route.id === "desk-graph" && (
          <a className="sim-cta" href="/graph-lab/">打开 LangGraph 实验室 · 重启、中断与恢复 ↗</a>
        )}
        {route.id === "tool-flow" && (
          <a className="sim-cta" href="/tool-lab/">打开工具实验室 · 审批与故障恢复 ↗</a>
        )}
        {route.id === "enterprise-rag" && (
          <a className="sim-cta" href="/enterprise-rag/">打开知识库实验室 · 比较候选与最终引文 ↗</a>
        )}
        {route.id === "gateway" && (
          <a className="sim-cta" href="/gateway/">打开双模型实验室 · 路由和故障切换 ↗</a>
        )}
        {route.id === "desk-live" && (
          <a className="sim-cta" href="/production/">打开生产化工作台 · 权限与部署验收 ↗</a>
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
            <a className="primary" href={href(route, first[0])}>
              {count ? "继续学习" : "开始学习"} <ArrowRight size={18} />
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
        {failed && warning}
        <ol className="steps">
          {route.steps.map(([id, why], i) => (
            <li key={id}>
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
                  <small>{at(id).cn}</small>
                </div>
                <p>{why}</p>
                <ArrowUpRight size={18} />
              </a>
            </li>
          ))}
        </ol>
        <Quiz r={route} />
      </section>
    </div>
  );
}

export function ContinueReading({ id }: { id: string }) {
  const available = paths.filter((p) => includes(p, id));
  const [r, set] = useState(available[0]);
  const { done, toggle, failed } = useProgress();
  useEffect(() => {
    const key =
      new URLSearchParams(location.search).get("path") || read("route");
    const selected = paths.find((p) => p.id === key && includes(p, id));
    if (selected) {
      set(selected);
      save("route", selected.id);
    }
  }, [id]);
  if (!r) return null;
  const i = index(r, id);
  const next = r.steps[i + 1]?.[0];
  return (
    <div className="continuation">
      <a href={"/paths/#" + r.id}>
        学习路线　/　{r.label}　{label(i)} / {r.steps.length} ↗
      </a>
      <p>{r.steps[i][1]}</p>
      <div>
        <button aria-pressed={done.has(id)} onClick={() => toggle(id)}>
          <Check size={18} />
          {done.has(id) ? "已读 · 撤销" : "标为已读"}
        </button>
        <a href={next ? href(r, next) : "/paths/#" + r.id}>
          {next ? "下一篇 · " + at(next).name : "返回路线与自测"} →
        </a>
      </div>
      {failed && warning}
    </div>
  );
}
