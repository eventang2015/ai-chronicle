import { useState } from "react";
import {
  inspect,
  presets,
  replay,
  duration,
  alarm,
  type Case,
  type Reading,
} from "../multimodal";
import "../styles/multimodal.css";
const sec = (ms: number) => (ms / 1000).toFixed(2);
const position = (t: number) => ((100 * t) / duration).toFixed(4) + "%";
export function MultimodalLab() {
  const [cfg, set] = useState<Case>(presets[0][1]);
  const [at, seek] = useState(2250);
  const [flush, clear] = useState(true),
    [guard, protect] = useState(true);
  const r = inspect(cfg),
    audio = replay({ flush, guard });
  function update(p: Partial<Case>) {
    const next = { ...cfg, ...p };
    next.offset = Math.min(next.step - 50, next.offset);
    set(next);
  }
  const now = alarm(at);
  return (
    <>
      <div className="mm-tabs" role="group" aria-label="报修场景">
        {presets.map(([name, c]) => (
          <button
            key={name}
            aria-pressed={Object.keys(c).every(
              (k) => cfg[k as keyof Case] === c[k as keyof Case],
            )}
            onClick={() => {
              set(c);
              seek(2250);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="mm-board">
        <div className="mm-input">
          <div className="mm-line">
            <b>报修单 · P8</b>
            <small>工单 024</small>
          </div>
          <label>
            抽帧间隔
            <select
              value={cfg.step}
              onChange={(e) => update({ step: +e.target.value })}
            >
              {[100, 250, 500, 1000, 1500].map((n) => (
                <option key={n} value={n}>
                  {n} ms
                </option>
              ))}
            </select>
          </label>
          <label>
            照片 OCR
            <select
              value={cfg.photo}
              onChange={(e) => update({ photo: e.target.value as Reading })}
            >
              <option value="unclear">模糊</option>
              <option>E17</option>
              <option>E71</option>
            </select>
          </label>
          <label className="mm-range">
            <span>
              首帧偏移<b>{cfg.offset} ms</b>
            </span>
            <input
              type="range"
              min="0"
              max={cfg.step - 50}
              step="50"
              value={cfg.offset}
              onChange={(e) => update({ offset: +e.target.value })}
            />
          </label>
          <label className="mm-check">
            <input
              type="checkbox"
              checked={cfg.manual}
              onChange={(e) => update({ manual: e.target.checked })}
            />
            可用的 P8 第 3 版手册
          </label>
        </div>
        <div className="mm-scope">
          <div className="mm-line">
            <b>原片时间轴</b>
            <small>模拟录像 · 6 秒</small>
          </div>
          <div className="mm-display">
            <div>
              <span>PRINT / P8</span>
              <strong className={now ? "mm-on" : ""}>
                {now ? "E17" : "READY"}
              </strong>
            </div>
            <div>
              <span>原片 {sec(at)} s</span>
              <em>{r.frames.includes(at) ? "已采样" : "未采样"}</em>
            </div>
          </div>
          <div className="mm-strip" aria-hidden="true">
            <div className="mm-alarm" />
            {r.frames.map((n) => (
              <i
                key={n}
                className={alarm(n) ? "mm-hit" : ""}
                style={{ left: position(n) }}
              />
            ))}
            <strong style={{ left: position(at) }} />
          </div>
          <input
            className="mm-seek"
            aria-label="回看原片时间（毫秒）"
            type="range"
            value={at}
            min={0}
            max={5950}
            step={50}
            onChange={(e) => seek(+e.target.value)}
          />
          <div className="mm-line mm-legend">
            <small>0 s</small>
            <small>蓝线为采样 · 橙区为报警</small>
            <small>6 s</small>
          </div>
          <div className="mm-line mm-jump">
            <button onClick={() => seek(2250)}>定位报警起点</button>
            <button
              onClick={() =>
                seek(
                  r.frames.reduce((v, t) =>
                    Math.abs(t - at) < Math.abs(v - at) ? t : v,
                  ),
                )
              }
            >
              跳到最近采样帧
            </button>
          </div>
        </div>
      </div>
      <div className="mm-result" aria-live="polite">
        <div className="mm-stats">
          <div>
            <small>采样帧数</small>
            <b>{r.frames.length} 帧</b>
          </div>
          <div>
            <small>命中报警</small>
            <b>{r.hits.length} 帧</b>
          </div>
          <div>
            <small>录像读数</small>
            <b>{r.video ?? "未知"}</b>
          </div>
          <div>
            <small>照片读数</small>
            <b>{r.photo ?? "未知"}</b>
          </div>
        </div>
        <h3>{r.title}</h3>
        <p>{r.message}</p>
        <p>
          命中时刻　
          {r.hits.length ? r.hits.map((t) => sec(t) + " s").join("、") : "无"}
        </p>
      </div>
      <section className="mm-rank">
        <h2>手册候选如何排序？</h2>
        <p>
          先限定 P8
          和有效版本，再对两路模拟排名去重、融合。按页码点击查看原行，核对代码是否一致。
        </p>
        {r.ranked.length ? (
          r.ranked.map((p) => (
            <details key={p.id}>
              <summary>
                <b>{p.id}</b>
                <span>
                  文本 {p.a || "—"}　视觉 {p.b || "—"}
                </span>
                <b>{p.score.toFixed(3)}</b>
              </summary>
              <p>
                {p.code} · {p.meaning}　
                {p === r.page ? "与当前读数相符" : "代码不同，排除"}
              </p>
            </details>
          ))
        ) : (
          <p className="mm-empty">
            {r.code
              ? "已过滤其他机型与旧版页面，没有可引用的候选。"
              : "读数尚未确认，暂不检索手册。"}
          </p>
        )}
      </section>
      <section id="interrupt">
        <h2>改口以后，还能听到旧回答吗？</h2>
        <p>
          独立重放一段对话。系统准备念出 P9，客户在第 320 毫秒纠正为
          P8。两次音频传输跨过了这一刻。试着分别关闭两项保护。
        </p>
        <div className="mm-board mm-audio">
          <div className="mm-input">
            <label className="mm-check">
              <input
                type="checkbox"
                checked={flush}
                onChange={(e) => clear(e.target.checked)}
              />
              打断时清空待播队列
            </label>
            <label className="mm-check">
              <input
                type="checkbox"
                checked={guard}
                onChange={(e) => protect(e.target.checked)}
              />
              按轮次丢弃迟到音频
            </label>
            <div className="mm-stats" aria-live="polite">
              <div>
                <small>误播旧片段</small>
                <b>{audio.stale} 段</b>
              </div>
              <div>
                <small>打断到新首音</small>
                <b>{audio.delay} ms</b>
              </div>
            </div>
          </div>
          <ol>
            {audio.trace.map((t) => (
              <li key={t.ms} className={t.stale ? "mm-stale" : ""}>
                <small>{t.ms} ms</small>
                <b>{t.event}</b>
                <span>{t.detail}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
