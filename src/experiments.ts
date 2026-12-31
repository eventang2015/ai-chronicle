export const experiments = [
  {
    key: "batch",
    label: "连续批处理",
    question: "短请求能提前多少轮完成？",
    context:
      "四条请求同时到达，每个位置每轮生成一个 token。先试试把并发位置从 2 调成 1。",
    ids: ["orca", "paged"],
  },
  {
    key: "prefill",
    label: "分块预填充",
    question: "一份长输入要分几轮读完？",
    context:
      "新请求有 19 个输入 token。已有会话每轮各生成一个 token，剩余预算用于读取新输入。",
    ids: ["sarathi", "distserve"],
  },
  {
    key: "draft",
    label: "投机解码",
    question: "多猜几步一定更快吗？",
    context:
      "每步起草用 2 ms，统一核验用 16 ms，目标模型直接生成每项用 10 ms。比较输出相同数量的 token 要等多久。",
    ids: ["speculative", "transformer"],
  },
  {
    key: "routing",
    label: "模型路由",
    question: "多花预算能多答对几题？",
    context:
      "回放 8 条工单。每次使用轻量模型花 1 点，强模型花 5 点。路由分达到阈值时选强模型，两档答案已分别验收。",
    ids: ["routellm", "frugalgpt", "evals"],
  },
];
export function labFor(id: string) {
  const exp = experiments.find((x) => x.ids.includes(id));
  return exp ? { href: "/lab/#" + exp.key, label: exp.label } : null;
}
