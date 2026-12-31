import { useState } from "react";
import { assemble } from "../../examples/agent-desk/src/context";
import data from "../kbCases.json";

const labels = [
  "A 店破损",
  "B 店破损",
  "口语换码",
  "两项诉求",
  "双编号",
  "技术文档",
  "库外问题",
  "运费争议",
];
const gold = [
  ["returns.md#1"],
  ["returns.md#2"],
  ["returns.md#4"],
  ["returns.md#1", "returns.md#3"],
  ["service.txt#1", "service.txt#2"],
  ["operations.md#1"],
  [],
  ["returns.md#5"],
];
const hints = [
  "客户需要提供哪两种材料？切到 B 店，观察同一问法如何得到不同的制度。",
  "文件名相同，门店和条款不同。必须在数据库取候选时就限制租户。",
  "口语和制度只有很少的词面重叠。把门槛升到 -1，观察正确证据是否还在。",
  "两个条件各需要一段。缩小预算，观察首段命中时还能否答全。",
  "两条重排分相差超过 2，但各覆盖一个编号。把门槛调至 -1，只剩一个编号时会整体拒答。",
  "来源是 Redis 官方文档的中文摘要。问句没写 EXPIRE，观察两条检索路径的名次。",
  "B 店没有技术笔记。把门槛降到 -10，观察无关材料如何混入上下文。",
  "破损照片不回答运费问题。把门槛调到 -1，比较精度，再试试同一门槛下的双编号。",
];
const sources = [
  "https://redis.io/docs/latest/commands/expire/",
  "https://docs.docker.com/compose/how-tos/startup-order/",
  "https://www.postgresql.org/docs/16/ddl-rowsecurity.html",
  "https://github.com/pgvector/pgvector",
  "https://www.postgresql.org/docs/16/textsearch-indexes.html",
];
export function RagLab() {
  const [i, choose] = useState(4),
    [budget, resize] = useState(220),
    [floor, tune] = useState(-2),
    [inspect, open] = useState(0);
  const { rows, store, question } = data[i];
  const { context, evidence } = assemble(rows, question, budget, floor);
  const correct = evidence.filter((x) => gold[i].includes(x.ref)).length;
  const focus = rows[inspect],
    extra = evidence.length - correct;
  const missing = gold[i].length - correct;
  const result = !evidence.length
    ? missing
      ? "拒答 · 缺少证据"
      : "正确拒答"
    : missing
      ? "回答依据不全"
      : extra
        ? "混入无关片段"
        : "证据完整";
  return (
    <div className="kb-demo">
      <div className="kb-cases" role="group" aria-label="选择回放">
        {labels.map((label, index) => (
          <button
            key={label}
            aria-pressed={i === index}
            onClick={() => {
              choose(index);
              open(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="kb-prompt">
        <small>
          门店 {store}　/　样例 0{i + 1}
        </small>
        <h2>{question}</h2>
        <p>{hints[i]}</p>
      </div>
      <div className="kb-controls">
        <label>
          最低重排分 <b>{floor.toFixed(1)}</b>
          <input
            aria-label="最低重排分"
            type="range"
            min="-11"
            max="5"
            step="0.1"
            value={floor}
            onChange={(e) => tune(+e.target.value)}
          />
        </label>
        <label>
          上下文预算 <b>{budget} 码元</b>
          <input
            aria-label="上下文预算"
            type="range"
            min="10"
            max="220"
            step="5"
            value={budget}
            onChange={(e) => resize(+e.target.value)}
          />
        </label>
        <button
          onClick={() => {
            resize(220);
            tune(-2);
          }}
        >
          恢复默认
        </button>
      </div>
      <div className="kb-grid">
        <div className="kb-ranks">
          <strong>候选排名</strong>
          <small>点击一行查看原文</small>
          <div className="kb-row">
            <span>片段</span>
            <span>语义</span>
            <span>词法</span>
            <span>RRF</span>
            <span>重排</span>
          </div>
          {rows.map((r, n) => (
            <button
              key={r.ref}
              className="kb-row"
              aria-pressed={inspect === n}
              onClick={() => open(n)}
            >
              <span>
                {r.ref.split(".")[0]} #{r.ref.split("#")[1]}
              </span>
              <span>{r.semantic || "–"}</span>
              <span>{r.lexical || "–"}</span>
              <span>{r.rrf.toFixed(4)}</span>
              <b>{r.score.toFixed(2)}</b>
            </button>
          ))}
          <div className="kb-detail">
            <small>
              {focus.ref} · 第 {focus.line} 行 ·{" "}
              {gold[i].includes(focus.ref) ? "标注相关" : "标注无关"}
              {focus.section && " · " + focus.section}
            </small>
            <p>{focus.body}</p>
            {focus.ref.startsWith("operations.md#") && (
              <a href={sources[Number(focus.ref.split("#")[1]) - 1]}>
                阅读官方原文 ↗
              </a>
            )}
          </div>
        </div>
        <div className="kb-output" aria-live="polite">
          <small>提交给生成模型的上下文</small>
          <h3>{result}</h3>
          <div className="kb-meter">
            <div style={{ width: (100 * context.length) / budget + "%" }} />
          </div>
          <small>
            {context.length} / {budget} 码元　·　入选 {evidence.length} 段
          </small>
          {evidence.map((r) => (
            <div key={r.ref} className="kb-cite">
              <b>
                {r.ref} · L{r.line}
              </b>{" "}
              <small>{gold[i].includes(r.ref) ? "命中" : "多余"}</small>
              <p>{r.body}</p>
            </div>
          ))}
          {!evidence.length && (
            <p>
              没有形成可用上下文。预览会在生成前停止，请核对分数、预算和编号覆盖。
            </p>
          )}
          <div className="kb-total">
            标注 {gold[i].length}　命中 {correct}　遗漏 {missing}　多余 {extra}
          </div>
        </div>
      </div>
    </div>
  );
}
