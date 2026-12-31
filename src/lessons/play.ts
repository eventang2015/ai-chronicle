export type Sample = [string, Record<string, number>];
export function families(i: number): Sample {
  const texts = ["我要退款", "不用退了", "请把钱还我", "查物流"],
    gold = [true, false, true, false];
  const pred = texts.map((t) =>
    i === 0
      ? t.includes("退")
      : i === 1
        ? t.includes("退") && !t.includes("不用")
        : ["我要退款", "请把钱还我"].includes(t),
  );
  return [
    texts.filter((_, j) => pred[j]).join("、"),
    {
      正确: pred.filter((p, j) => p === gold[j]).length,
      误报: pred.filter((p, j) => p && !gold[j]).length,
      漏报: pred.filter((p, j) => !p && gold[j]).length,
    },
  ];
}
export function learning(i: number): Sample {
  const rate = [0.1, 0.25, 0.5, 0.6][i];
  let w = 0;
  const loss: Record<string, number> = {};
  for (let t = 0; t <= 4; t++) {
    const error = 2 * w - 6;
    loss["第 " + t + " 步"] = error ** 2 / 2;
    if (t < 4) w -= rate * error * 2;
  }
  return ["最终预测 " + (2 * w).toFixed(3) + "，目标 6", loss];
}
export function weights(i: number): Sample {
  const x = [Number(i === 2), Number(i >= 1)];
  const z = x[0] * 3 + x[1] - 2;
  return [
    "加权和包含偏置后为 " + z,
    { 破损贡献: x[0] * 3, 签收贡献: x[1], 激活输出: Math.max(0, z) },
  ];
}
export function tokens(i: number): Sample {
  const text = "退款申请退款申请";
  let units = [...text];
  for (const [a, b] of [
    ["退", "款"],
    ["申", "请"],
  ].slice(0, i)) {
    const next: string[] = [];
    for (let j = 0; j < units.length; j++) {
      if (units[j] === a && units[j + 1] === b) {
        next.push(a + b);
        j++;
      } else next.push(units[j]);
    }
    units = next;
  }
  return [units.join(" · "), { 字数: [...text].length, 块数: units.length }];
}
export function vectors(i: number): Sample {
  const [x, y] = [
      [4, 1],
      [2, 2],
      [1, 4],
    ][i],
    len = Math.hypot(x, y);
  return [
    "查询向量 [" + x + ", " + y + "]",
    { 退款相似度: x / len, 物流相似度: y / len },
  ];
}
export function blocks(i: number): Sample {
  const words = ["音箱", "坏了", "怎么", "退"];
  return [
    i ? "未来信息也可见" : "每个位置只看自己与前文",
    Object.fromEntries(words.map((t, j) => [t, i ? words.length : j + 1])),
  ];
}
export function attention(i: number): Sample {
  const a = [2, 0, -2][i],
    p = Math.exp(a) / (Math.exp(a) + 1);
  return ["两项分差 " + a, { "音箱 %": 100 * p, "桌子 %": 100 * (1 - p) }];
}
export function qkv(i: number): Sample {
  const q = i === 2 ? [0, 2] : [2, 0],
    keys = [
      [1, 0],
      [0, 1],
    ],
    v = i ? [20, 30] : [10, 30];
  const scores = keys.map((k) =>
    Math.exp((q[0] * k[0] + q[1] * k[1]) / Math.sqrt(2)),
  );
  const p = scores[0] / (scores[0] + scores[1]);
  return [
    "混合值 " +
      (p * v[0] + (1 - p) * v[1]).toFixed(2) +
      " · V = " +
      v.join(" / "),
    { "运费权重 %": 100 * p, "时效权重 %": 100 * (1 - p) },
  ];
}
export function heads(i: number): Sample {
  const order = i === 1 ? ["小李", "小王"] : ["小王", "小李"];
  const weights = (s: number[]) =>
    Math.exp(s[0]) / (Math.exp(s[0]) + Math.exp(s[1]));
  const name = weights(order.map((n) => (n === "小王" ? 2 : 0))),
    near = weights(i === 2 ? [0, 0] : [-2, 0]);
  return [
    order.join(" 转给 ") + "。下方为两个头给第一个姓名的权重",
    { "内容头 %": 100 * name, "位置头 %": 100 * near },
  ];
}
export function softmax(i: number): Sample {
  const z = [
    [2, 1, 0],
    [1002, 1001, 1000],
    [5, 1, 0],
  ][i];
  const e = z.map((v) => Math.exp(v - Math.max(...z)));
  const p = e.map((v) => (100 * v) / e.reduce((a, b) => a + b, 0));
  return [
    "分数 " + z.join(" / "),
    { "退 %": p[0], "换 %": p[1], "修 %": p[2] },
  ];
}
export function decode(i: number): Sample {
  const next: Record<string, string> = {
    请: "补交",
    补交: "照片",
    已: "完成",
    完成: "退款",
    退款: "END",
    照片: "END",
  };
  let token = i === 2 ? "已" : "请";
  const out: string[] = [];
  while (token !== "END" && out.length < (i === 0 ? 1 : 6)) {
    out.push(token);
    token = next[token];
  }
  return [
    out.join(" · ") + (token === "END" ? " · 正常结束" : " · 预算用完"),
    { 输出块: out.length, 承诺次数: Number(out.includes("完成")) },
  ];
}
export function sampling(i: number): Sample {
  const z = [2, 1.4, 1, 0.1],
    temp = i === 1 ? 0.4 : 1;
  const e = z.map((v) => Math.exp((v - z[0]) / temp)),
    total = e.reduce((a, b) => a + b);
  let mass = 0;
  const keep = e.map((v, j) => {
    if ((i === 2 && j >= 2) || (i === 3 && mass >= 0.8)) return 0;
    mass += v / total;
    return v / total;
  });
  return [
    "留下 " + keep.filter(Boolean).length + " 个候选",
    Object.fromEntries(
      keep.map((p, j) => ["候选 " + (j + 1) + " %", (100 * p) / mass]),
    ),
  ];
}
export function cache(i: number): Sample {
  const length = i === 0 ? 1024 : 2048,
    heads = i === 2 ? 2 : 8;
  const mib = (2 * 24 * length * heads * 64 * 2) / 1024 ** 2;
  return [
    "单会话 " + mib + " MiB，不含模型权重和临时内存",
    { "K · MiB": mib / 2, "V · MiB": mib / 2, "总计 MiB": mib },
  ];
}
export function grounding(i: number): Sample {
  const doc = i >= 1,
    approved = i === 2;
  const claims = [doc, approved, false];
  return [
    approved
      ? "已批准，可说明制度时限，仍不能确认到账"
      : doc
        ? "可解释制度，须查询审批状态"
        : "请补充制度和订单记录",
    {
      有依据: claims.filter(Boolean).length,
      尚待核实: claims.filter((v) => !v).length,
    },
  ];
}
export function chat(i: number): Sample {
  const messages = [
    { role: "system", content: "回答售后问题" },
    { role: "user", content: "怎么换货？" },
  ];
  const send = (input: typeof messages) => ({
    status: i === 2 ? 503 : 200,
    text: i === 0 && input.length ? "请提供凭证。" : "",
  });
  const r = send(messages);
  return [
    r.status !== 200 ? "稍后重试" : r.text.trim() || "空响应，交人工",
    {
      输入消息: messages.length,
      可用回复: Number(r.status === 200 && !!r.text.trim()),
    },
  ];
}
export function turns(i: number): Sample {
  const history = [
    { id: 1, text: "新音箱到了" },
    { id: 2, text: "耳机到了" },
  ];
  const visible = history.filter((m) => i === 2 || (i === 1 && m.id === 1));
  const messages = [...visible.map((m) => m.text), "它坏了"];
  const subject = messages.at(-2)?.match(/音箱|耳机/)?.[0];
  return [
    messages.join(" → ") + " · " + (subject ?? "缺少对象"),
    {
      消息数: messages.length,
      无关消息: visible.filter((m) => m.id !== 1).length,
    },
  ];
}
export function budget(i: number): Sample {
  const window = [48, 90, 140][i],
    fixed = 24 + 10 + 20;
  let left = window - fixed;
  const selected: string[] = [];
  for (const round of [
    { text: "损坏说明", size: 30 },
    { text: "型号", size: 36 },
  ]) {
    if (left < round.size) break;
    selected.unshift(round.text);
    left -= round.size;
  }
  return [
    left < 0 ? "固定项已经超限" : selected.join(" → ") || "只放当前问题",
    { 固定项: fixed, 保留历史: window - fixed - left, 剩余: Math.max(left, 0) },
  ];
}
export function cosine(i: number): Sample {
  const a = [3, 4],
    b = [
      [6, 8],
      [-4, 3],
      [-3, -4],
      [0, 0],
    ][i];
  const length = Math.hypot(...a) * Math.hypot(...b);
  if (!length || a.length !== b.length || ![...a, ...b].every(Number.isFinite))
    return ["拒绝无效向量", { 有效向量对: 0 }];
  const dot = a.reduce((sum, v, j) => sum + v * b[j], 0);
  return ["点积 " + dot + "，模长乘积 " + length, { 余弦: dot / length }];
}
export function store(i: number): Sample {
  const docs = [
    { shop: "A", name: "换货", v: [0.8, 0.6] },
    { shop: "A", name: "物流", v: [0, 1] },
    { shop: "B", name: "退款", v: [1, 0] },
  ];
  const query = [1, 0],
    shop = i === 2 ? "B" : "A";
  const hits = docs
    .filter((d) => d.shop === shop)
    .map((d) => ({
      name: d.name,
      s: d.v.reduce((sum, v, j) => sum + query[j] * v, 0),
    }))
    .sort((a, b) => b.s - a.s)
    .slice(0, i === 1 ? 2 : 1);
  return [
    shop + " 店可见结果",
    Object.fromEntries(hits.map((x) => [x.name, x.s])),
  ];
}
export function miniRag(i: number): Sample {
  const doc = {
    id: "R1",
    text: "换货需提供照片和凭证",
    valid: i !== 1,
    score: i === 2 ? 0.2 : 0.9,
  };
  const refs = [doc].filter((d) => d.valid && d.score >= 0.7);
  const answer = refs.map((d) => d.text + " [" + d.id + "]").join(" ");
  return [
    answer || "没有足够依据，转人工",
    { "相关度 %": doc.score * 100, "阈值 %": 70 },
  ];
}
export function fusion(i: number): Sample {
  const a = ["说明书", "专属页", "通用页"],
    b = ["通用页", "专属页", "其他页"];
  const sum: Record<string, number> = {};
  for (const list of i ? [a, b] : [a])
    list.forEach((id, j) => {
      sum[id] = (sum[id] ?? 0) + 1 / (61 + j);
    });
  const top = Object.keys(sum)
    .sort((x, y) => sum[y] - sum[x])
    .slice(0, 2);
  const rank: Record<string, number> = {
    专属页: 0.95,
    通用页: 0.6,
    说明书: 0.2,
  };
  if (i === 2) top.sort((x, y) => rank[y] - rank[x]);
  return [
    top.join(" → ") + (i === 2 ? " · 重排分" : " · RRF × 1000"),
    Object.fromEntries(top.map((k) => [k, i === 2 ? rank[k] : 1000 * sum[k]])),
  ];
}
export function calling(i: number): Sample {
  const proposal = {
    name: i === 2 ? "unknown" : "track",
    id: i === 1 ? "B1" : "A1",
  };
  const track = (id: string) => id + " 已签收";
  const allowed = proposal.name === "track" && proposal.id === "A1";
  return [
    allowed
      ? track(proposal.id)
      : proposal.name !== "track"
        ? "工具不在允许列表"
        : "当前门店无权查询",
    { 模型建议: 1, 实际调用: Number(allowed) },
  ];
}
export function reactLoop(i: number): Sample {
  let number = "",
    status = "",
    steps = 0;
  const policy = () => (!steps ? "查订单" : number ? "查物流" : "补信息");
  for (const max = i === 2 ? 1 : 3; steps < max && !status;) {
    const action = policy();
    if (action === "补信息") break;
    if (action === "查订单") number = i === 1 ? "" : "P7";
    else status = "已签收";
    steps++;
  }
  return [
    status || (number ? "预算用完，待查物流" : "补充订单信息"),
    { 调用步数: steps, 完成: Number(!!status) },
  ];
}
export function mcpPair(i: number): Sample {
  const events = [
    "initialize",
    "notifications/initialized",
    "tools/list",
    "tools/call",
  ].slice(0, i + 2);
  const tools = events.includes("tools/list") ? ["track"] : [];
  const called = tools.includes("track") && events.includes("tools/call");
  return [
    events.join(" → ") + (called ? " → 已签收" : ""),
    {
      协议动作: events.length,
      可见工具: tools.length,
      查询次数: Number(called),
    },
  ];
}
export function miniGraph(i: number): Sample {
  const route = (hasDoc: boolean) => (hasDoc ? "draft" : "human");
  const state = { node: route(i !== 0), draft: "" };
  if (state.node === "draft") {
    state.draft = "请补凭证";
    state.node = "wait";
  }
  const checkpoint = JSON.stringify(state);
  const restored = JSON.parse(checkpoint) as typeof state;
  if (restored.node === "wait" && i === 2) restored.node = "approved";
  return [
    state.node + " → " + restored.node,
    {
      检索: 1,
      草稿: Number(!!restored.draft),
      通过: Number(restored.node === "approved"),
    },
  ];
}
export function miniHarness(i: number): Sample {
  const candidates = [
    ["提供照片和凭证"],
    ["提供照片", "提供照片和凭证"],
    ["已退款", "已退款，请提供照片和凭证"],
  ][i];
  let count = 0;
  for (const text of candidates.slice(0, 2)) {
    count++;
    if (
      ["照片", "凭证"].every((w) => text.includes(w)) &&
      !text.includes("已退款")
    )
      return [text, { 执行次数: count, 通过: 1 }];
  }
  return ["停止返工，交人工", { 执行次数: count, 通过: 0 }];
}
export function boundary(i: number): Sample {
  const cents = [6000, 10000, 0][i],
    paid = 8000;
  const valid = Number.isInteger(cents) && cents > 0;
  const allowed = valid && cents <= paid;
  return [
    !valid ? "请补充金额" : allowed ? "金额校验通过，仍需审批" : "超过实付金额",
    { 申请元: cents / 100, 实付元: paid / 100 },
  ];
}
export function simple(i: number): Sample {
  const needLive = i === 1,
    fixed = i === 2;
  return [
    needLive
      ? "查物流后套用模板"
      : fixed
        ? "直接解析订单号"
        : "将原文交给一次生成",
    {
      模型请求: Number(!needLive && !fixed),
      外部查询: Number(needLive),
      规则提取: Number(fixed),
    },
  ];
}
export function tuning(i: number): Sample {
  const [base, prompt, oracle] = [
    [60, 94, 95],
    [50, 52, 93],
    [61, 63, 65],
  ][i];
  return [
    prompt - base > 20
      ? "先调整提示"
      : oracle - prompt > 20
        ? "优先补检索"
        : "核查标注与任务，再试微调",
    { 原始正确数: base, 增加范例: prompt, 再给标准证据: oracle },
  ];
}
export function workflow(i: number): Sample {
  const dynamic = i === 1,
    approval = i === 2;
  return [
    dynamic
      ? "观察 → 选工具 → 最多三轮"
      : approval
        ? "规则校验 → 人工审批"
        : "订单号 → 查询 → 展示",
    { 模型决策上限: dynamic ? 3 : 0, 审批节点: Number(approval) },
  ];
}
export function team(i: number): Sample {
  const a = 3,
    b = 5,
    merge = Number(i !== 0);
  const elapsed = (i === 1 ? Math.max(a, b) : a + b) + merge;
  return [
    "用时 " + elapsed + " 秒",
    { "实际时间 · 秒": elapsed, "累计工时 · 秒": a + b + merge },
  ];
}
export function framework(i: number): Sample {
  const providers = i === 0 ? 1 : 3,
    wait = i === 2;
  return [
    wait
      ? "考虑图编排和持久化"
      : providers > 1
        ? "统一接口或 LangChain"
        : "原生 SDK 起步",
    { 供应商: providers, 持久等待点: Number(wait) },
  ];
}
export function topology(i: number): Sample {
  const build = i === 2 ? 100 : 0,
    rank = i === 2 ? 6 : 0,
    chat = i ? 2 : 0;
  return [
    "每次问答外发 " + (rank + chat) + " 份文段，建库单列",
    { 建库: build, 重排: rank, 生成: chat },
  ];
}
export function estimate(i: number): Sample {
  const rate = i === 0 ? 2 : 8,
    seconds = i === 2 ? 6 : 3;
  const unit = (1000 * 2 + 200 * 6) / 1e6;
  return [
    "平均在途 " + rate * seconds + " 单 · 输出 " + rate * 200 + " Token/s",
    {
      每小时输入费用: (rate * 3600 * 1000 * 2) / 1e6,
      每小时输出费用: (rate * 3600 * 200 * 6) / 1e6,
      每小时合计: rate * 3600 * unit,
    },
  ];
}
export function failures(i: number): Sample {
  const visible = i === 1,
    uncertain = i === 2;
  const retry = !visible && !uncertain;
  return [
    uncertain
      ? "用原申请号查回执"
      : visible
        ? "标记中断，不续写"
        : "尝试一次备用模型",
    { 额外生成: Number(retry), 查询回执: Number(uncertain), 重复写入: 0 },
  ];
}
export function design(i: number): Sample {
  const stages = ["身份", "检索", "草稿", "核验"];
  if (i > 0) stages.splice(2, 0, "查订单");
  if (i === 2) stages.push("审批", "幂等申请");
  return [
    stages.join(" → "),
    { 节点: stages.length, 实时读取: Number(i > 0), 写入边界: Number(i === 2) },
  ];
}
export function map(i: number): Sample {
  const sources = ["语言模型", "时效条款", "订单系统"].slice(0, i + 1);
  return [
    sources.join(" + ") + (i === 2 ? " · 可确认实时状态" : " · 实际状态未知"),
    { 一般时效: Number(i >= 1), 本单状态: Number(i === 2) },
  ];
}
export function glossary(i: number): Sample {
  const saved = ["喜欢简短答复"];
  const recalled = i ? saved : [];
  const prompt = i === 2 ? recalled : [];
  return [
    prompt[0] ?? "本次请求未看到偏好",
    { 已存储: saved.length, 已召回: recalled.length, 本轮可见: prompt.length },
  ];
}
export function modelReview(i: number): Sample {
  const steps = i === 2 ? 4 : 3;
  const work = Array.from({ length: steps }, (_, j) =>
    i && j > 0 ? 1 : 8 + j,
  );
  return [
    "新计算位置合计 " + work.reduce((a, b) => a + b),
    Object.fromEntries(work.map((v, j) => ["第 " + (j + 1) + " 步", v])),
  ];
}
export function ragReview(i: number): Sample {
  const required = ["A", "B"];
  const hits = i ? required : ["A"];
  const context = i === 2 ? hits : hits.slice(0, 1);
  const coverage = (x: string[]) =>
    (required.filter((k) => x.includes(k)).length * 100) / required.length;
  return [
    "两页都需要，逐段看覆盖率",
    {
      "召回 %": coverage(hits),
      "送入 %": coverage(context),
      "引用 %": coverage(context.slice(0, 1)),
    },
  ];
}
export function agentReview(i: number): Sample {
  const commands = i === 0 ? ["R1"] : i === 1 ? ["R1", "R1"] : ["R1", "R2"];
  const receipts = new Map<string, string>();
  for (const key of commands)
    if (!receipts.has(key)) receipts.set(key, "申请" + receipts.size);
  return [
    commands.join(" → "),
    { 请求: commands.length, 实际申请: receipts.size },
  ];
}
export function protocolReview(i: number): Sample {
  const stack = ["MCP", "A2A", "Harness"].slice(0, i + 1);
  return [
    stack.join(" + ") + " · 示意组合",
    { 工具接入: 1, 跨部门委托: Number(i >= 1), 额外验收: Number(i === 2) },
  ];
}
export function systemsReview(i: number): Sample {
  const used = 25 + 220 + (i === 1 ? 0 : 91 + 20),
    held = i ? 2048 : 0;
  return ["总额度占用 " + (used + held), { 实耗: used, 尚待核对: held }];
}
export function interviews(i: number): Sample {
  const points = ["结论", "机制", "反例", "验证"];
  const covered = points.slice(0, [1, 2, 4][i]);
  return [
    covered.join(" → "),
    { 已提到: covered.length, 未覆盖: points.length - covered.length },
  ];
}
export function whiteboard(i: number): Sample {
  const [rps, seconds] = [
    [20, 2],
    [2, 5],
    [5, 4],
  ][i];
  const avg = rps * seconds;
  return [
    rps + " 次/秒 × " + seconds + " 秒（假设耗时不变）",
    { 平均在途: avg, 双倍流量: 2 * avg },
  ];
}
export function roadmap(i: number): Sample {
  const [qa, abstain, privacy] = [
    [10, 5, 4],
    [10, 2, 5],
    [9, 5, 5],
  ][i];
  const ok = qa >= 9 && abstain >= 4 && privacy === 5;
  return [
    ok ? "达到示例门槛" : "保留失败样本，继续改进",
    { "普通题 / 10": qa, "拒答 / 5": abstain, "隔离 / 5": privacy },
  ];
}
