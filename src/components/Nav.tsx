import { useState, useRef, useEffect } from "react";
import {
  Search,
  Moon,
  Sun,
  Bookmark,
  Menu,
  X,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";
import {
  save,
  read,
  all,
  match,
  at,
  date,
  url,
  favorites,
  categories,
  type Entry,
} from "../data";
const links = [
  ["home", "时间线", "/"],
  ["me", "我的学习", "/me/"],
  ["index", "技术索引", "/topics/"],
  ["graph", "技术图谱", "/graph/"],
  ["course", "基础课", "/course/"],
  ["paths", "学习路线", "/paths/"],
  ["lab", "实验室", "/lab/"],
  ["future", "未来观察", "/future/"],
];
import { topic, results } from "../search";
function useText(enabled: boolean) {
  const [full, set] = useState<Record<string, string>>({}),
    [failed, fail] = useState(false);
  useEffect(() => {
    if (enabled)
      import("../fulltext.json")
        .then((m) => set(m.default))
        .catch(() => fail(true));
  }, [enabled]);
  return { full, failed };
}
export function Header({ page }: { page: string }) {
  const [dark, D] = useState(false),
    [menu, M] = useState(false),
    [q, Q] = useState(""),
    [panel, P] = useState(""),
    [saved, S] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  function open(type = "search") {
    M(false);
    Q("");
    S(favorites());
    P(type);
    dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current?.querySelector("input")?.focus(),
    );
  }
  useEffect(() => {
    D(read("theme") === "dark");
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") M(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function theme() {
    let t = dark ? "light" : "dark";
    D(!dark);
    save("theme", t);
    document.documentElement.dataset.theme = t;
    window.dispatchEvent(new Event("palette"));
  }
  const { full, failed } = useText(panel === "search");
  const [limit, more] = useState(8);
  const groups =
    panel === "saved"
      ? [{ kind: "我的收藏", hits: saved.filter(at).map(topic) }]
      : q.trim()
        ? results(q, full)
        : [
            {
              kind: "推荐阅读",
              hits: [
                "chatgpt",
                "rag",
                "mcp",
                "harness",
                "super-agent",
                "deerflow",
              ].map(topic),
            },
          ];
  const list = groups.flatMap((g) => g.hits);
  return (
    <>
      <header>
        <div className="wrap top">
          <a href="/" aria-label="AI演进志 首页" className="brand">
            <svg viewBox="0 0 52 38" width="45" fill="currentColor">
              <path d="M1 20 21 1v12L1 32zM16 23 36 4v12L16 35zM31 26 51 7v12L31 38z" />
            </svg>
            AI演进志<small>AI CHRONICLE</small>
          </a>
          <nav className={menu ? "shown" : ""}>
            {links.map(([key, name, path]) => (
              <a
                key={key}
                className={page === key ? "on" : ""}
                aria-current={page === key ? "page" : undefined}
                href={path}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button className="search" aria-label="搜索" onClick={() => open()}>
              <Search />
              <span>搜索</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              aria-label="我的收藏"
              title="我的收藏"
              onClick={() => open("saved")}
            >
              <Bookmark />
            </button>
            <button
              onClick={theme}
              aria-label={dark ? "切换浅色" : "切换深色"}
              title="切换明暗主题"
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="menu"
              aria-label="菜单"
              aria-expanded={menu}
              onClick={() => M(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <dialog
        ref={dialog}
        aria-label={panel === "saved" ? "收藏" : "搜索"}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <section className="dialog">
          <div className="bar">
            {panel === "saved" ? (
              <h2>我的收藏</h2>
            ) : (
              <>
                <Search />
                <input
                  aria-label="全站搜索"
                  placeholder="搜课程、路线、实验或专题…"
                  value={q}
                  onChange={(e) => {
                    Q(e.target.value);
                    more(8);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && list.length)
                      location.href = list[0].href;
                  }}
                />
              </>
            )}
            <button aria-label="关闭" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <p className="muted">
            {panel === "saved"
              ? "保存在当前浏览器"
              : q
                ? list.length + " 个结果"
                : "推荐阅读"}
          </p>
          {failed && panel === "search" && (
            <p>全文暂时不可用，仍可按标题和简介查找。</p>
          )}
          {list.length ? (
            groups.map((g) => (
              <section className="hits" key={g.kind}>
                {q.trim() && (
                  <h3>
                    {g.kind} · {g.hits.length}
                  </h3>
                )}
                {g.hits.slice(0, limit).map((t) => (
                  <a className="suggest" href={t.href} key={t.href}>
                    <b>{t.name}</b> {t.cn}
                    <ArrowUpRight size={17} />
                  </a>
                ))}
                {g.hits.length > limit && (
                  <button className="blue" onClick={() => more(limit + 16)}>
                    显示更多{g.kind} ↓
                  </button>
                )}
              </section>
            ))
          ) : (
            <p>
              {panel === "saved"
                ? "在专题中点击收藏，就可以在这里回看。"
                : "试试搜索「检索」或「智能体」。"}
            </p>
          )}
        </section>
      </dialog>
    </>
  );
}
export function Save({ id }: { id: string }) {
  const [on, set] = useState(false);
  useEffect(() => set(favorites().includes(id)), [id]);
  return (
    <button
      className={"secondary " + (on ? "selected" : "")}
      onClick={() => {
        const items = favorites().filter((k) => k !== id);
        save("saved", JSON.stringify(on ? items : [id, ...items]));
        set(!on);
      }}
      aria-pressed={on}
    >
      <Bookmark size={17} fill={on ? "currentColor" : "none"} />
      {on ? "已收藏" : "收藏"}
    </button>
  );
}
export function Rows({ items }: { items: Entry[] }) {
  return (
    <div className="rows">
      {items.map((t) => (
        <a key={t.id} className="row" href={url(t.id)}>
          <time>{date(t)}</time>
          <strong>{t.name}</strong>
          <span>{t.cn}</span>
          <small>{t.category}</small>
          <ArrowUpRight size={20} />
        </a>
      ))}
    </div>
  );
}
export function Index() {
  const [filter, F] = useState("全部"),
    [q, Q] = useState(""),
    [rev, R] = useState(true);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    Q(params.get("q") || "");
    if (params.get("order") === "asc") R(false);
  }, []);
  const { full } = useText(!!q);
  const [limit, setLimit] = useState(24);
  useEffect(() => setLimit(24), [q, filter, rev]);
  const items = all.filter(
    (t) =>
      (filter === "全部" || filter === t.category) && match(t, q, full[t.id]),
  );
  return (
    <>
      <div className="sticky-find">
        <div className="bar field">
          <Search />
          <input
            value={q}
            aria-label="检索全部专题"
            onChange={(e) => Q(e.target.value)}
            placeholder="输入概念、年份、项目或技术问题"
          />
          {q && (
            <button aria-label="清除" onClick={() => Q("")}>
              <X />
            </button>
          )}
        </div>
        <details className="cat-filter">
          <summary>分类 · {filter}</summary>
          <div className="filters">
            {categories.map((c) => (
              <button
                key={c}
                aria-pressed={filter === c}
                onClick={(e) => {
                  F(c);
                  e.currentTarget.closest("details")!.open = false;
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </details>
      </div>
      <div className="bar meta" aria-live="polite">
        <span>共 {items.length} 个专题</span>
        <button onClick={() => R(!rev)}>
          {rev ? "时间从新到旧 ↓" : "时间从旧到新 ↑"}
        </button>
      </div>
      {items.length ? (
        <>
          <Rows items={(rev ? items.reverse() : items).slice(0, limit)} />
          {limit < items.length && (
            <button className="secondary" onClick={() => setLimit(limit + 24)}>
              再看一组 · 还有 {items.length - limit} 篇 ↓
            </button>
          )}
        </>
      ) : (
        <button
          className="secondary"
          onClick={() => {
            F("全部");
            Q("");
          }}
        >
          没有匹配，重置筛选
        </button>
      )}
    </>
  );
}
