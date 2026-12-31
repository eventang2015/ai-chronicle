export const stages = [
  {
    title: "AI 基础认知",
    mission: "客服为什么会把一条没写过的规则说得很肯定？",
    lessons: ["families", "learning", "grounding"],
    extra: "origins",
    test: "拿一条虚构的退货规定，解释模型为什么能说得流畅却没有依据。",
  },
  {
    title: "Transformer 与大模型",
    mission: "追踪一句话从文字到下一个词的全过程。",
    lessons: ["tokens", "vectors", "blocks", "attention", "qkv", "decode"],
    extra: "reasoning",
    test: "用“卡已经激活，它还能转赠吗”解释“它”会向哪里找信息。",
  },
  {
    title: "提示词与上下文",
    mission: "让助手记住用户补充的条件，资料不全时先追问。",
    lessons: ["chat", "turns", "budget", "simple"],
    extra: "harness-lab",
    test: "写出任务、材料和输出要求，删掉激活状态后检查助手会不会追问。",
  },
  {
    title: "向量数据库与 RAG",
    mission: "让每条结论都能追溯到有效条款。",
    lessons: ["mini-rag", "cosine", "store", "fusion", "rag-review"],
    extra: "knowledge",
    test: "找到原文并给出引用。删掉正确条款，再解释为什么重排也救不了。",
  },
  {
    title: "Agent、工具与 MCP",
    mission: "让助手按权限查询真实业务状态。",
    lessons: ["boundary", "calling", "react-loop", "mcp-pair"],
    extra: "actions",
    test: "画出查单时模型、宿主与工具的分工，说明在哪里拒绝跨用户查询。",
  },
  {
    title: "工作流、记忆与 Harness",
    mission: "让跨天的售后任务能停、能查、能接着做。",
    lessons: ["workflow", "mini-graph", "mini-harness", "protocol-review"],
    extra: "continuity",
    test: "区分对话历史与业务回执，模拟审批后中断，说明如何避免重复提交。",
  },
  {
    title: "网关、评估与高可用",
    mission: "在模型变慢、断流时保住必要的服务。",
    lessons: ["topology", "estimate", "failures", "systems-review"],
    extra: "resilience",
    test: "给一次售后请求设延迟和成本上限。演示断流后该怎样提示和计费。",
  },
  {
    title: "综合实验与面试复习",
    mission: "把前七步串成一套能解释、能验证的只读售后助手。",
    lessons: ["design", "whiteboard", "interviews", "roadmap"],
    extra: "project",
    test: "用 10 条普通题、5 条无答案题和 5 条越权题验收，复盘一次失败。",
  },
];
export const estimate = (n: number) => n * 5 + "–" + n * 8 + " 分钟";
