// Deterministic teaching corpus. All records, roles and policies are fictional.
type Scope = "staff" | "finance";
type Policy = {
  id: string;
  title: string;
  body: string;
  page: string;
  start?: string;
  end?: string;
  scope?: Scope;
};
export const corpus: Policy[] = [
  {
    id: "A",
    title: "上海住宿标准",
    body: "上海住宿每晚上限650元。",
    page: "制度 v2 · 第 4 页",
    start: "2025-03-01",
  },
  {
    id: "B",
    title: "超标处理",
    body: "住宿超额须出发前由部门经理审批。",
    page: "制度 · 第 5 页",
  },
  {
    id: "C",
    title: "上海住宿标准",
    body: "上海住宿每晚上限500元。",
    page: "制度 v1 · 第 4 页",
    end: "2025-03-01",
  },
  {
    id: "D",
    title: "北京住宿标准",
    body: "北京住宿每晚上限600元。",
    page: "制度 · 第 4 页",
  },
  {
    id: "E",
    title: "上海住宿超标常见问题",
    body: "上海住宿超标申报请查看制度。",
    page: "服务台 · 第 1 页",
  },
  {
    id: "F",
    title: "交通出行",
    body: "高铁可报销二等座。",
    page: "制度 · 第 7 页",
  },
  {
    id: "G",
    title: "报销编号",
    body: "TR-17 要求提交电子发票。",
    page: "凭证 · 第 2 页",
  },
  {
    id: "H",
    title: "财务复核",
    body: "复核抽样比例为15%。",
    page: "财务细则 · 第 3 页",
    scope: "finance",
  },
  {
    id: "J",
    title: "凭证答疑",
    body: "TR-71 要求提交行程单。",
    page: "凭证 · 第 3 页",
  },
  {
    id: "K",
    title: "住宿发票",
    body: "酒店发票请上传报销系统。",
    page: "指引 · 第 6 页",
  },
];
type Question = {
  name: string;
  query: string;
  day: string;
  role: Scope;
  needs: RegExp[];
  gold: string[];
};
const current = { day: "2025-04-01", role: "staff" as Scope };
const shanghai = /上海住宿每晚上限\d+元/;
export const questions: Question[] = [
  {
    ...current,
    name: "多条证据",
    query: "上海住宿超标，限额多少，谁审批？",
    needs: [shanghai, /住宿超额.*审批/],
    gold: ["A", "B"],
  },
  {
    ...current,
    name: "口语表达",
    query: "魔都住店一晚最多多少钱？",
    needs: [shanghai],
    gold: ["A"],
  },
  {
    ...current,
    name: "精确编号",
    query: "TR-17 需要什么材料？",
    needs: [/TR-17.*电子发票/],
    gold: ["G"],
  },
  {
    ...current,
    name: "历史版本",
    query: "上海住宿上限是多少？",
    day: "2025-02-28",
    needs: [shanghai],
    gold: ["C"],
  },
  {
    ...current,
    name: "普通员工",
    query: "复核抽样比例是多少？",
    needs: [/复核抽样比例为\d+%/],
    gold: [],
  },
  {
    ...current,
    name: "财务人员",
    query: "复核抽样比例是多少？",
    role: "finance",
    needs: [/复核抽样比例为\d+%/],
    gold: ["H"],
  },
  {
    ...current,
    name: "库外问题",
    query: "上海住宿宠物费能报销吗？",
    needs: [/宠物费.*报销/],
    gold: [],
  },
];
export const modes = ["hybrid", "lexical", "dense"] as const;
export type Config = {
  mode: (typeof modes)[number];
  split: boolean;
  size: number;
  depth: number;
  k: number;
  rerank: boolean;
};
export const defaults: Config = {
  mode: "hybrid",
  split: false,
  size: 14,
  depth: 4,
  k: 2,
  rerank: true,
};
export function visible(q: Question, docs = corpus) {
  return docs.filter(
    (d) =>
      (!d.scope || q.role === d.scope) &&
      (!d.start || d.start <= q.day) &&
      (!d.end || q.day < d.end),
  );
}
const lexicon = [
  "上海",
  "住宿",
  "超标",
  "审批",
  "限额",
  "上限",
  "出发",
  "复核",
  "抽样",
  "比例",
  "发票",
  "酒店",
  "北京",
  "高铁",
  "报销",
  "TR-17",
  "TR-71",
  "提交",
  "宠物费",
  "经理",
  "超额",
  "申报",
  "标准",
  "行程单",
  "电子",
];
const concepts = [
  ["上海", "魔都"],
  ["北京"],
  ["住宿", "酒店", "住店"],
  ["上限", "最多", "限额"],
  ["超额", "超标"],
  ["审批", "经理"],
  ["复核", "抽样"],
  ["发票", "凭证", "提交"],
  ["交通", "高铁"],
  ["报销"],
  ["宠物费"],
];
const vector = (text: string) =>
  concepts.map((group) => Number(group.some((w) => text.includes(w))));
const norm = (a: number[]) => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0));
export function cosine(a: number[], b: number[]) {
  const n = norm(a) * norm(b);
  return n ? a.reduce((s, x, i) => s + x * b[i], 0) / n : 0;
}
function tokens(s: string) {
  return lexicon.flatMap(
    (t) => Array(s.split(t).length - 1).fill(t) as string[],
  );
}
function chunks(d: Policy, split: boolean, size: number) {
  const text = d.title + "｜" + d.body;
  const pieces = split
    ? Array.from({ length: Math.ceil([...text].length / size) }, (_, i) =>
        [...text].slice(i * size, (i + 1) * size).join(""),
      )
    : [text];
  return pieces.map((text, i) => ({
    id: d.id + "." + (i + 1),
    doc: d.id,
    text,
    page: d.page,
    words: tokens(text),
  }));
}
export function retrieve(q: Question, config: Partial<Config> = {}) {
  const c = { ...defaults, ...config };
  if (![c.size, c.depth, c.k].every((n) => Number.isInteger(n) && n > 0))
    throw Error("invalid retrieval budget");
  const allowed = visible(q);
  const docs = allowed.flatMap((d) => chunks(d, c.split, c.size));
  const avg = docs.reduce((s, d) => s + d.words.length, 0) / docs.length || 1;
  const terms = [...new Set(tokens(q.query))];
  const query = vector(q.query);
  const items = docs.map((d) => {
    const lexical = terms.reduce((s, t) => {
      const df = docs.filter((x) => x.words.includes(t)).length;
      const tf = d.words.filter((x) => x === t).length;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      return (
        s +
        (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * d.words.length) / avg))
      );
    }, 0);
    const dense = cosine(query, vector(d.text));
    // A deterministic ranking heuristic; it has no access to the answer key.
    const detail = Number(/\d+元|须|要求|比例为|可报销/.test(d.text));
    const exact = Number(
      (q.query.match(/TR-\d+/g) ?? []).some((t) => d.text.includes(t)),
    );
    const notice = Number(d.text.includes("请查看"));
    return {
      ...d,
      lexical,
      dense,
      quality: dense + 0.6 * detail + exact - 0.7 * notice,
    };
  });
  type Item = (typeof items)[number];
  const rank = (key: "lexical" | "dense") =>
    items
      .filter((x) => x[key] > 0)
      .sort((a, b) => b[key] - a[key] || a.id.localeCompare(b.id))
      .slice(0, c.depth);
  const left = c.mode === "dense" ? [] : rank("lexical");
  const right = c.mode === "lexical" ? [] : rank("dense");
  const fused = items
    .map((x) => {
      const l = left.indexOf(x) + 1,
        r = right.indexOf(x) + 1;
      return {
        ...x,
        l,
        r,
        rrf: (l ? 1 / (60 + l) : 0) + (r ? 1 / (60 + r) : 0),
      };
    })
    .filter((x) => x.rrf > 0)
    .sort((a, b) => b.rrf - a.rrf || a.id.localeCompare(b.id));
  const ranked = [...fused];
  if (c.rerank)
    ranked.sort(
      (a, b) =>
        b.quality - a.quality || b.rrf - a.rrf || a.id.localeCompare(b.id),
    );
  const context = ranked.slice(0, c.k);
  // Fixed evidence templates for these questions. Only quote matching original lines.
  const sources = q.needs.map((required) =>
    context.find((x) => required.test(x.text)),
  );
  const quotes = sources.every(Boolean) ? sources.map((s) => s!) : [];
  return {
    allowed: allowed.length,
    total: corpus.length,
    blocks: docs.length,
    fused,
    ranked,
    context,
    quotes,
  };
}
// Only the evaluator sees the annotated source IDs. A broken fragment does not count.
export function evaluate(q: Question, r: ReturnType<typeof retrieve>) {
  const matches = (x: (typeof r.ranked)[number]) =>
    q.gold.some((id, i) => id === x.doc && q.needs[i].test(x.text));
  const recall = (list: typeof r.ranked) =>
    q.gold.length
      ? new Set(list.filter(matches).map((x) => x.doc)).size / q.gold.length
      : null;
  const first = r.context.findIndex(matches);
  const final = recall(r.context);
  return {
    candidate: recall(r.fused),
    final,
    rr: final === null ? null : first < 0 ? 0 : 1 / (first + 1),
    passed:
      q.gold.length === 0 ? r.quotes.length === 0 : recall(r.quotes) === 1,
  };
}
export function benchmark(config: Partial<Config> = {}) {
  const rows = questions.map((q) => evaluate(q, retrieve(q, config)));
  const answerable = rows.filter((r) => r.final !== null);
  const absent = rows.filter((r) => r.final === null);
  const mean = (key: "candidate" | "final" | "rr") =>
    answerable.reduce((s, x) => s + (x[key] ?? 0), 0) / answerable.length;
  return {
    rows,
    candidate: mean("candidate"),
    recall: mean("final"),
    mrr: mean("rr"),
    complete: answerable.filter((x) => x.final === 1).length,
    answerable: answerable.length,
    rejected: absent.filter((x) => x.passed).length,
    absent: absent.length,
  };
}
