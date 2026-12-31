import { useState, useEffect } from "react";
import { at, url, all } from "../data";
import routes from "../paths.json";
export function MapView() {
  const [id, S] = useState("rag");
  useEffect(() => {
    const init = () => S(at(location.hash.slice(1))?.id ?? "rag");
    init();
    addEventListener("hashchange", init);
    return () => removeEventListener("hashchange", init);
  }, []);
  const t = at(id);
  const refs = [
    ...new Set([
      ...t.related,
      ...all.filter((x) => x.related.includes(id)).map((x) => x.id),
    ]),
  ].map(at);
  const pick = (key: string) => {
    location.hash = key;
    S(key);
  };
  return (
    <>
      <div className="bar mapbar">
        <p>选择中心节点，沿连线切换关联技术。</p>
        <select
          value={id}
          aria-label="中心节点"
          onChange={(e) => pick(e.target.value)}
        >
          {all.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      <div className="network" key={id}>
        <svg
          viewBox="0 0 800 400"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {refs.map((x, i) => {
            return (
              <path
                key={x.id}
                d={
                  "M400 200 C400 200 270 200 160 " +
                  (400 * (Math.floor(i / 2) + 0.5)) /
                    Math.ceil((refs.length - (i % 2)) / 2)
                }
                transform={i % 2 ? "translate(800 0) scale(-1 1)" : ""}
              />
            );
          })}
        </svg>
        {[0, 1].map((k) => (
          <div key={k} className="branch">
            {refs
              .filter((_, i) => i % 2 === k)
              .map((x) => (
                <button key={x.id} onClick={() => pick(x.id)}>
                  {x.name}
                </button>
              ))}
          </div>
        ))}
        <a href={url(id)}>
          {t.name}
          <small>阅读专题 ↗</small>
        </a>
      </div>
      <div className="mapdesc">
        {t.q} <a href={url(id)}>{t.cn} ↗</a>
      </div>
      <h2>按问题探索</h2>
      {routes.map(({ id, title, steps }) => (
        <details className="path map-path" key={id}>
          <summary>{title}</summary>
          <a href={"/paths/#" + id}>进入路线 · {steps.length} 篇 ↗</a>
          <div>
            {steps
              .map(([key]) => at(key))
              .map((x) => (
                <a key={x.id} href={url(x.id) + "?path=" + id}>
                  {x.name}
                </a>
              ))}
          </div>
        </details>
      ))}
    </>
  );
}
