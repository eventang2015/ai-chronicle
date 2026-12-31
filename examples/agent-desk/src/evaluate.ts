import { postgres } from "./db";
import { threshold } from "./context";
import { Knowledge } from "./retrieval";
import { measure } from "./measures";
const rows: [string, string, string[]][] = [
  ["A", "破损退换", ["returns.md#1"]],
  ["A", "延迟到货", ["returns.md#2"]],
  ["A", "缺失配件", ["returns.md#3"]],
  ["A", "鞋子太小想换大一号", ["returns.md#4"]],
  ["A", "退回包裹产生的邮费怎么处理", ["returns.md#5"]],
  ["A", "收到的商品不是我下单的那款", ["returns.md#6"]],
  ["A", "申请电子发票要填哪些内容", ["returns.md#7"]],
  ["A", "RT-417", ["service.txt#1"]],
  ["A", "RT-471", ["service.txt#2"]],
  ["A", "Redis 如何让一个键在指定秒数后失效", ["operations.md#1"]],
  ["A", "compose 如何等数据库就绪后再启动服务", ["operations.md#2"]],
  ["A", "PostgreSQL RLS 策略对表所有者生效吗", ["operations.md#3"]],
  ["A", "pgvector 如何计算余弦相似度", ["operations.md#4"]],
  ["A", "全文检索使用的倒排索引是哪一种", ["operations.md#5"]],
  [
    "A",
    "退换货时商品破损且缺失配件需要什么材料",
    ["returns.md#1", "returns.md#3"],
  ],
  ["B", "保修咨询", ["returns.md#1"]],
  ["B", "破损退换", ["returns.md#2"]],
  ["B", "物流延迟到货", ["returns.md#3"]],
  ["A", "月球背面有哪些陨石坑", []],
  ["B", "本店周日几点开门", []],
  ["A", "能否帮我订机票", []],
  ["B", "Redis EXPIRE 设置有效期", []],
];
// Ambiguous wording, multi-evidence and related but unanswered questions.
rows.push(
  ["A", "包裹还在路上但运单不更新，应该给什么信息", ["returns.md#2"]],
  [
    "A",
    "RT-417 和 RT-471 分别要提交哪些材料",
    ["service.txt#1", "service.txt#2"],
  ],
  ["A", "弄丢到店取货用的码了", ["service.txt#3"]],
  ["A", "怎么查会员积分什么时候清零", ["service.txt#4"]],
  ["A", "发票丢失后多少天内可以重开", []],
  ["B", "保修期具体是几年", []],
);
async function main() {
  const db = postgres("db", process.env.DESK_APP!, ["A", "B"]);
  try {
    const kb = new Knowledge(db, true),
      stages = ["semantic", "lexical", "fused", "ranked", "evidence"] as const;
    const reports = Object.fromEntries(
      stages.map((k) => [k, { recall: 0, mrr: 0, hit: 0 }]),
    );
    let negatives = 0,
      rejected = 0,
      miss = 0,
      picked = 0,
      correct = 0;
    for (const [tenant, query, truth] of rows) {
      const r = await kb.search(tenant, query);
      console.log(
        tenant,
        query,
        r.ranked
          .slice(0, 3)
          .map((x) => x.ref + "=" + x.score.toFixed(2))
          .join(" "),
        r.evidence.map((x) => x.ref).join(",") || "ABSTAIN",
      );
      picked += r.evidence.length;
      correct += r.evidence.filter((x) => truth.includes(x.ref)).length;
      if (!truth.length) {
        negatives++;
        if (!r.evidence.length) rejected++;
        continue;
      }
      if (!r.evidence.length) miss++;
      for (const k of stages) {
        const score = measure(
          r[k].map((x) => x.ref),
          truth,
          3,
        );
        reports[k].recall += score.recall;
        reports[k].mrr += score.mrr;
        reports[k].hit += score.hit;
      }
    }
    const positives = rows.length - negatives;
    for (const stats of Object.values(reports))
      for (const k of ["recall", "mrr", "hit"] as const)
        stats[k] = Number((stats[k] / positives).toFixed(4));
    console.log(
      JSON.stringify(
        {
          threshold,
          positives,
          negatives,
          rejected,
          miss,
          picked,
          correct,
          precision: picked ? correct / picked : 0,
          reports,
        },
        null,
        2,
      ),
    );
  } finally {
    await db.close();
  }
}
main().catch((e) => {
  console.error(e.name, e.code);
  process.exitCode = 1;
});
