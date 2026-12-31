import { useRef, useEffect } from "react";
import type { Entry } from "../data";
type Point = [number, number];
const { sin, cos, PI, pow } = Math;
const captions: Record<string, string[]> = {
  chatgpt: ["用户输入", "上下文", "生成回复"],
  eliza: ["关键词", "规则匹配", "重组"],
  transformer: ["序列", "注意力", "聚合"],
  rag: ["检索", "筛选", "生成"],
  cot: ["提问", "拆解", "推导"],
  function: ["意图", "工具", "结果"],
  mcp: ["宿主", "协议", "工具"],
  langgraph: ["状态", "决策", "循环"],
  harness: ["规划", "执行", "验收"],
  deerflow: ["主任务", "分工", "交付"],
  "super-agent": ["规划", "协作", "交付"],
  bert: ["左语境", "掩码", "右语境"],
  word2vec: ["语料", "共现", "向量"],
  dpr: ["问题", "双编码器", "相关段落"],
  rerank: ["候选", "联合打分", "重排"],
  dpo: ["偏好对", "概率差", "更新"],
  "prompt-cache": ["前缀", "复用", "续写"],
  "self-rag": ["检索", "生成", "评判"],
  "code-mode": ["接口", "程序", "汇总"],
  "managed-agents": ["会话", "调度", "沙箱"],
  orca: ["请求", "调度", "补位"],
  speculative: ["起草", "核验", "纠正"],
  frugalgpt: ["初答", "打分", "升级"],
  routellm: ["提问", "路由", "模型"],
  distserve: ["预填充", "缓存", "解码"],
  sarathi: ["长输入", "分块", "混合批次"],
  memgpt: ["偏好", "检索", "工作区"],
  "context-editing": ["历史", "筛选", "上下文"],
  "agent-middleware": ["提议", "检查", "执行"],
  "mcp-auth": ["主体", "授权", "资源"],
  orchestrator: ["分工", "核查", "汇合"],
  interrupt: ["提案", "批准", "恢复"],
  durable: ["记录", "重放", "回执"],
  "tau-bench": ["交互", "状态", "验收"],
  "ai-gateway": ["业务", "网关", "模型"],
  "rate-limit": ["流量", "额度", "准入"],
  bulkhead: ["任务", "隔离", "资源池"],
  "retry-budget": ["失败", "退避", "再试"],
  breaker: ["闭合", "打开", "半开"],
  failover: ["主模型", "校验", "备用"],
  degradation: ["故障", "校验", "原文"],
  "trace-context": ["入口", "调用", "追踪"],
  slo: ["请求", "达标率", "预算"],
  docling: ["页面", "布局", "表格"],
  chunking: ["章节", "边界", "子块"],
  "index-release": ["变更", "构建", "快照"],
  "vector-db": ["向量", "过滤", "近邻"],
  bm25: ["词项", "倒排", "得分"],
  rrf: ["多路", "投票", "融合"],
  hyde: ["提问", "假设", "原文"],
  mmr: ["候选", "去重", "互补"],
  alce: ["结论", "引用", "核验"],
  ragas: ["样本", "评估", "回归"],
  "prompt-patterns": ["目标", "边界", "输出"],
  kate: ["请求", "近邻", "示范"],
  opro: ["候选", "评分", "更新"],
  "prompt-chain": ["抽取", "校验", "提案"],
  lingua: ["预算", "压缩", "保留"],
  longmemeval: ["写入", "更新", "撤回"],
  "tool-contract": ["动作", "校验", "结果"],
  "tool-search": ["目录", "筛选", "定义"],
  statechart: ["状态", "事件", "迁移"],
  "harness-engineering": ["环境", "执行", "验收"],
  judge: ["量表", "换位", "复核"],
  "json-rpc": ["请求", "编号", "响应"],
  "mcp-version": ["客户端", "版本", "能力"],
  "mcp-tools": ["目录", "参数", "结果"],
  "mcp-transport": ["消息", "传输", "响应"],
  "agent-card": ["技能", "接口", "绑定"],
  "a2a-task": ["消息", "任务", "交付"],
  "a2a-stream": ["订阅", "更新", "快照"],
  delegation: ["主体", "代理", "权限"],
  "agent-dag": ["依赖", "并行", "汇合"],
  "shared-state": ["版本", "校验", "合并"],
  saga: ["预留", "核对", "补偿"],
  "runnable": ["输入", "组合", "输出"],
  "create-agent": ["模型", "工具", "观察"],
  "state-schema": ["字段", "合并", "状态"],
  "superstep": ["并行", "同步", "发布"],
  "graph-routing": ["条件", "分支", "出口"],
  "checkpoints": ["线程", "快照", "进度"],
  "review-gate": ["中断", "审核", "恢复"],
  "graph-retry": ["失败", "退避", "重试"],
  "graph-replay": ["历史", "分叉", "核对"],
  "subgraphs": ["父图", "子图", "映射"],
  "graph-stream": ["事件", "游标", "同步"],
  "llmops": ["实验", "发布", "反馈"],
  "eval-data": ["任务", "切分", "复核"],
  "model-score": ["预测", "错误", "损失"],
  "paired-eval": ["配对", "差值", "区间"],
  "agent-score": ["动作", "约束", "终态"],
  "judge-calibration": ["人审", "对照", "校准"],
  "genai-trace": ["请求", "并行", "汇合"],
  "quality-slo": ["指标", "窗口", "告警"],
  "unit-cost": ["用量", "费用", "成功"],
  "prompt-registry": ["模板", "版本", "别名"],
  "canary": ["分桶", "观察", "决策"],
  "feedback-loop": ["反馈", "归因", "回归"],
  "ai-security": ["身份", "决策", "执行"],
  "prompt-boundary": ["来源", "意图", "提案"],
  "output-contract": ["结构", "事实", "用途"],
  "tenant-rls": ["企业", "策略", "行集"],
  "retrieval-acl": ["范围", "召回", "复核"],
  "data-min": ["原件", "投影", "摘要"],
  "tool-policy": ["主体", "属性", "授权"],
  "agent-sandbox": ["准入", "隔离", "回收"],
  "egress-policy": ["用途", "目标", "回执"],
  "audit-trail": ["决定", "提交", "对账"],
  "security-gate": ["条件", "执行", "验收"],
  "security-response": ["暂停", "核对", "恢复"],
  "gpu": ["线程", "分块", "复用"],
  "roofline": ["算力", "带宽", "上限"],
  "vram": ["权重", "缓存", "并发"],
  "kv-cache": ["前缀", "追加", "解码"],
  "gqa": ["查询", "分组", "共享"],
  "weight-quant": ["分组", "缩放", "还原"],
  "ollama": ["下载", "装载", "请求"],
  "vllm": ["入队", "调度", "生成"],
  "model-parallel": ["拆层", "通信", "副本"],
  "model-deploy": ["预热", "就绪", "排空"],
  "inference-bench": ["首字", "间隔", "达标"],
  "model-pool": ["能力", "容量", "路由"],
  "pretraining": ["语料", "预测", "损失"],
  "training-data": ["还原", "切分", "审核"],
  "domain-pretraining": ["底座", "领域", "回归"],
  "sft": ["示范", "掩码", "监督"],
  "train-loop": ["前向", "反向", "更新"],
  "lora-update": ["降维", "升维", "增量"],
  "qlora-memory": ["底座", "状态", "激活"],
  "reward-model": ["比较", "奖励", "策略"],
  "preference-pairs": ["配对", "参照", "分差"],
  "distillation": ["教师", "软目标", "学生"],
  "tuning-eval": ["验证", "对照", "验收"],
  "rag-or-tune": ["事实", "行为", "选型"],
  "vlm": ["图块","投影","生成"],
  "ocr": ["定位","校正","识别"],
  "layoutlm": ["文字","坐标","关联"],
  "donut": ["页面","序列","校验"],
  "asr": ["波形","频谱","文字"],
  "streaming": ["滚动","一致","提交"],
  "tts": ["读法","声学","波形"],
  "latent-diffusion": ["压缩","去噪","解码"],
  "controlnet": ["轮廓","条件","合成"],
  "video": ["取帧","时序","定位"],
  "colpali": ["图块","匹配","聚合"],
  "mm-rag": ["召回","融合","引用"],
  "turn-taking": ["检测","停顿","接话"],
  "voice-agent": ["监听","取消","恢复"],
  "mm-eval": ["反例","对照","验收"],
  "working-memory": ["目标","证据","预算"],
  "summary": ["增量","合并","校验"],
  "episodic-memory": ["事件","时间","回放"],
  "semantic-memory": ["事实","时态","版本"],
  "memory-write": ["提取","对齐","提交"],
  "user-profile": ["主体","范围","覆盖"],
  "memory-recall": ["过滤","召回","排序"],
  "forgetting": ["衰减","撤回","清理"],
  "session-state": ["线程","用户","任务"],
  "agent-handoff-log": ["拆分","验收","交接"],
  "task-wait": ["挂起","唤醒","超时"],
  "task-lease": ["领取","到期","拦截"],
  "task-outbox": ["意图","投递","核对"],
  "procedure-memory": ["轨迹","抽象","复用"],
  "continual-learning": ["反馈","回放","保留"],
  "memory-eval": ["时间线","对照","验收"],
  "repo-context": ["入口","约定","验证"],
  "repo-graph": ["定义","引用","邻域"],
  "ts-ast": ["解析","绑定","类型"],
  "lsp": ["同步","定位","校验"],
  "code-index": ["索引","失效","发布"],
  "code-context": ["检索","装配","追查"],
  "change-scope": ["复现","定位","缩小"],
  "patch-edit": ["定位","前提","应用"],
  "tool-runner": ["请求","执行","反馈"],
  "coding-sandbox": ["准入","隔离","回收"],
  "reproducer": ["反例","断言","复测"],
  "test-oracle": ["契约","执行","回归"],
  "self-debug": ["诊断","修改","复测"],
  "coding-gates": ["规则","检查","验收"],
  "long-coding": ["规划","快照","恢复"],
  "agent-verifier": ["候选","验证","选择"],
  "mini-coder": ["读代码","打补丁","跑测试"],
  "platform-planes": ["发布","运行","运营"],
  "tenant-placement": ["身份","放置","隔离"],
  "agent-registry": ["登记","发布","解析"],
  "release-bundle": ["冻结","校验","迁移"],
  "policy-eval": ["主体","关系","决策"],
  "tool-market": ["发现","安装","执行"],
  "gateway-routing": ["过滤","路由","核算"],
  "knowledge-service": ["入库","发布","引用"],
  "run-engine": ["调度","执行","提交"],
  "pg-claims": ["筛选","锁定","租约"],
  "outbox-relay": ["提交","发布","补偿"],
  "redis-streams": ["追加","领取","确认"],
  "fair-scheduler": ["隔离","轮转","背压"],
  "usage-meter": ["计量","定价","核对"],
  "budget-ledger": ["预占","结算","释放"],
  "platform-trace": ["关联","诊断","演练"],
  "nest-platform": ["模块","事务","测试"],
  "cell-layout": ["分组","路由","隔离"],
  "two-phase": ["准备","决议","恢复"],
  "saga-coordinator": ["前进","核对","补偿"],
  "consumer-inbox": ["登记","生效","确认"],
  "ordered-events": ["分组","排序","补缺"],
  "dlq-redrive": ["分类","隔离","回放"],
  "service-endpoints": ["发现","筛选","路由"],
  "call-deadlines": ["预算","传递","取消"],
  "k8s-rollout": ["副本","分布","发布"],
  "pod-drain": ["启动","排空","接管"],
  "queue-scaling": ["度量","计算","稳定"],
  "time-buckets": ["分桶","分片","领取"],
  "capacity-drain": ["到达","服务","追平"],
  "regional-dr": ["目标","评估","切换"],
  "wal-recovery": ["写入","落盘","回放"],
  "write-fence": ["授权","隔离","拒绝"],
  "failback-drill": ["对账","演练","回切"],
  "workload-model": ["画像","放大","余量"],
  "concurrency-law": ["流量","时间","在途"],
  "arrival-rate": ["计划","发起","完成"],
  "tail-latency": ["排序","合并","扇出"],
  "perf-diagnosis": ["分段","归因","验证"],
  "node-profile": ["采样","定位","分离"],
  "cache-tiers": ["本地","共享","回源"],
  "single-flight": ["选主","共享","清理"],
  "cache-invalidation": ["版本","失效","复核"],
  "async-backpressure": ["限流","排队","拒绝"],
  "pg-pool": ["分配","借用","释放"],
  "pg-explain": ["估算","实测","核验"],
  "seek-pagination": ["排序","定位","批读"],
  "token-throughput": ["输入","输出","瓶颈"],
  "token-admission": ["估算","预留","释放"],
  "batch-latency": ["解码","切块","调度"],
  "perf-gate": ["核算","对照","发布"],
  "desk-scope": ["需求","边界","验收"],
  "desk-architecture": ["入口","数据","执行"],
  "desk-schema": ["实体","约束","索引"],
  "desk-http": ["提交","查询","决策"],
  "desk-nest": ["模块","令牌","实例"],
  "desk-guard": ["身份","形状","授权"],
  "desk-submit": ["登记","冻结","待发"],
  "desk-queue": ["领取","投递","补发"],
  "desk-worker": ["租约","调用","复核"],
  "desk-draft": ["读单","检索","起草"],
  "desk-review": ["结算","审核","审计"],
  "desk-testing": ["准备","故障","断言"],
  "desk-deploy": ["构建","启动","验证"],
  "prod-jwt": ["签发","验证","身份"],
  "prod-rbac": ["成员","权限","对象"],
  "prod-rls": ["角色","策略","行集"],
  "prod-pg": ["借用","事务","归还"],
  "prod-redis": ["命中","回源","容量"],
  "prod-scheduler": ["登记","触发","补发"],
  "prod-lock": ["占用","过期","校验"],
  "prod-metrics": ["请求","积压","核账"],
  "prod-compose": ["配置","健康","扩容"],
  "ug-entry": ["入口","策略","调度"],
  "ug-ports": ["能力","端口","实现"],
  "ug-adapter": ["配置","映射","校验"],
  "ug-stream": ["字节","事件","用量"],
  "ug-embed": ["模型","空间","索引"],
  "ug-rank": ["索引","分数","校准"],
  "ug-fallback": ["首片","切换","中断"],
  "ug-quota": ["加锁","预留","释放"],
  "ug-pricing": ["口径","费率","合计"],
  "ug-ledger": ["预留","结算","核实"],
  "ug-privacy": ["授权","最小化","审计"],
  "ug-deploy": ["隔离","灰度","回退"],
  "ug-verify": ["基线","调用","差分"],
  "ug-ops": ["指标","归因","优化"],
  "lgd-scope": ["目标","流程","权责"],
  "lgd-channels": ["字段","更新","合并"],
  "lgd-edges": ["事实","路由","终止"],
  "lgd-mcp": ["发现","选择","复核"],
  "lgd-rag": ["版本","检索","草稿"],
  "lgd-checkpoint": ["线程","边界","快照"],
  "lgd-interrupt": ["暂停","审批","继续"],
  "lgd-projection": ["检查点","投影","修复"],
  "lgd-recovery": ["写入","重放","对账"],
  "lgd-restart": ["暂停","重建","验证"],
  "lgd-testing": ["分支","断言","监测"],
  "lgd-tradeoffs": ["对照","成本","决策"],
  "act-boundary": ["意图","授权","回执"],
  "act-stdio": ["启动","协商","关闭"],
  "act-catalog": ["发现","核对","过滤"],
  "act-planner": ["候选","选择","校验"],
  "act-invoke": ["请求","解析","核验"],
  "act-scope": ["身份","租户","复查"],
  "act-state": ["事实","转移","暂停"],
  "act-review": ["快照","审批","竞争"],
  "act-lease": ["领取","执行","校验"],
  "act-replay": ["落库","失联","对账"],
  "act-accept": ["运行","断言","复盘"],
  "act-ops": ["分层","指标","告警"],
  "act-ports": ["接口","装配","边界"],
  "act-migration": ["重建","校准","灰度"],
  "kb-scope": ["取数","检索","回答"],
  "kb-parse": ["校验","分段","定位"],
  "kb-chunk": ["标题","边界","重叠"],
  "kb-embed": ["分词","编码","距离"],
  "kb-vector": ["向量","过滤","排序"],
  "kb-version": ["构建","发布","固定"],
  "kb-hybrid": ["切词","双路","候选"],
  "kb-rrf": ["名次","加权","去重"],
  "kb-rank": ["配对","打分","排序"],
  "kb-context": ["门槛","覆盖","引用"],
  "kb-eval": ["标注","度量","归因"],
  "kb-deploy": ["建库","验证","回退"],
  "gw-local": ["权重","实例","地址"],
  "gw-contract": ["校验","推理","归一"],
  "gw-route": ["意图","偏好","候选"],
  "gw-balance": ["轮转","忙闲","溢出"],
  "gw-limit": ["准入","等待","拒绝"],
  "gw-stream": ["字节","事件","正文"],
  "gw-timeout": ["排队","首片","截止"],
  "gw-failover": ["分类","冷却","切换"],
  "gw-review": ["事实","复核","结算"],
  "gw-test": ["故障","证据","恢复"],
  "prod-drill": ["重放","复核","交付"],
  "desk-ops": ["定位","核对","恢复"],
  m: ["输入", "编码", "输出"],
  k: ["文档", "索引", "匹配"],
  v: ["视觉", "特征", "语义"],
  e: ["输入", "处理", "输出"],
  a: ["目标", "行动", "反馈"],
  r: ["问题", "推理", "回答"],
};
const families: Record<string, string> = {
  知识增强: "k",
  多模态: "v",
  工程系统: "e",
  智能体: "a",
  模型基础: "m",
  对齐与推理: "r",
};
export function Figure({ item }: { item: Entry }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { id } = item,
    family = families[item.category],
    labels = captions[id] ?? captions[family];
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    const size = 2;
    canvas.width = 760 * size;
    canvas.height = 496 * size;
    ctx.scale(size, size);
    let frame = 0;
    function draw() {
      cancelAnimationFrame(frame);
      const dark = document.documentElement.dataset.theme === "dark";
      const blue = dark ? "127,164,255" : "20,51,246";
      const ink = dark ? "186,204,255" : "34,44,90";
      let seed = 8;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const jitter = () => rand() + rand() + rand() - 1.5;
      function dot(x: number, y: number, r: number, c: string) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, PI * 2);
        ctx.fill();
      }
      function line(
        x: number,
        y: number,
        X: number,
        Y: number,
        c: string,
        w: number,
      ) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(X, Y);
        ctx.stroke();
      }
      const color = (a: number, c = blue) => "rgba(" + c + "," + a + ")";
      ctx.clearRect(0, 0, 760, 496);
      // Registration marks and drafting guides
      for (const x of [52, 380, 708])
        for (const y of [54, 440]) {
          line(x - 5, y, x + 5, y, color(0.54, ink), 1);
          line(x, y - 5, x, y + 5, color(0.54, ink), 1);
        }
      ctx.setLineDash([2, 6]);
      for (const x of [52, 380, 708])
        line(x, 64, x, 430, color(0.23, ink), 0.8);
      for (const y of [54, 247, 440])
        line(62, y, 698, y, color(0.23, ink), 0.8);
      ctx.setLineDash([]);
      const mode =
        id === "chatgpt"
          ? "loop"
          : id === "rag"
            ? "rag"
            : id === "transformer"
              ? "attention"
              : id === "mcp"
                ? "bus"
                : id === "super-agent"
                  ? "star"
                  : id === "harness"
                    ? "torus"
                    : id === "deerflow"
                      ? "star"
                      : family;
      const shift = [...id].reduce((v, s) => v + s.charCodeAt(0), 0) % 13;
      // A bundle of projected parametric curves. Each strand also serves as a particle path.
      function point(t: number, u: number): Point {
        const a = t * PI * 2,
          b = u * PI * 2,
          d = u - 0.5;
        let x = 0,
          y = 0;
        if (mode === "loop") {
          const width = 1 + 0.12 * cos(b + a * 2.0) + 0.055 * sin(3 * a + b);
          x = 263 * cos(a) * width + 26 * sin(b + 2 * a);
          y =
            121 * sin(2 * a) +
            48 * sin(b + 3 * a) +
            17 * cos(b - a * 2) -
            0.208 * x;
        } else if (mode === "rag" || mode === "k") {
          x =
            t * 665 -
            335 +
            (mode === "rag" ? 75 * sin(b * 7) * (1 - t) ** 5 : 0);
          const group = Math.floor(u * 3) - 1;
          y =
            (group * 132 + 25 * cos(a * 1.5 + b)) * pow(1 - t, 1.45) +
            sin(a * 1.45 + b * 2) * pow(1 - t, 3) * 86;
          if (mode === "k") y += 60 * sin(t * PI) * sin(shift + b * 2);
        } else if (mode === "attention" || mode === "bus" || mode === "e") {
          x = 600 * t - 300;
          const i = Math.floor(u * 6) - 2.5;
          y =
            i * 57 * cos(PI * t) +
            (mode === "bus"
              ? 100 * sin(b * 3) * t
              : 75 * sin(6 * b) * sin(PI * t)) +
            (mode === "e" ? 46 * sin(PI * t * 2 + d * shift) : 0);
        } else if (mode === "torus" || mode === "a" || mode === "star") {
          const f = mode === "star" ? 5 : mode === "a" ? 3 : 2;
          const r =
            151 + (65 + 14 * sin(b * 3)) * cos(f * a + b * 0.46) + 20 * cos(b);
          x = r * cos(a) * 1.32;
          y = r * sin(a) * 0.82 + 34 * sin(b + 2 * a) - 0.15 * x;
        } else if (mode === "m") {
          x = 617 * t - 309;
          y =
            sin(a * (1.1 + shift * 0.034) + b * 0.75) * 134 * sin(PI * t) +
            95 * d +
            28 * cos(a * 3 + b);
        } else {
          const r = 154 + 72 * sin(a * 3 + b) + 18 * sin(a * shift);
          x = 1.28 * r * cos(a);
          y = 0.87 * r * sin(a) + 31 * sin(a * 2 - b);
        }
        return [x + 380, y + 248];
      }
      for (let i = 0; i < 3200; i++) {
        const [x, y] = point(rand(), rand()),
          v = rand();
        const X = x + jitter() * 150 * v,
          Y = y + jitter() * 154 * v;
        if (Y > 22 && Y < 471 && X > 13 && X < 745)
          dot(
            X,
            Y,
            rand() ** 4 * 1.5 + 0.32,
            color(0.12 + rand() * 0.58, rand() > 0.2 ? blue : ink),
          );
      }
      const N = 188;
      for (let i = 0; i < N; i++) {
        const u = (i + 0.25) / N;
        ctx.beginPath();
        for (let k = 0; k <= 360; k++) {
          const [x, y] = point(k / 360, u);
          if (!k) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = color(i % 8 === 0 ? 0.87 : 0.21 + rand() * 0.39);
        ctx.lineWidth = i % 13 === 0 ? 1.3 : 0.32 + rand() * 0.58;
        ctx.stroke();
      }
      for (let i = 0; i < 5200; i++) {
        const [x, y] = point(rand(), rand());
        dot(
          x + jitter() * 9,
          y + jitter() * 9,
          rand() ** 4 * 1.22 + 0.28,
          color(rand() * 0.74),
        );
      }
      if (mode === "rag") {
        for (let i = 0; i < 24; i++) {
          const x = 19 + rand() * 134,
            y = 95 + rand() * 296;
          ctx.strokeStyle = color(0.3, ink);
          ctx.lineWidth = 0.9;
          ctx.strokeRect(x, y, 13, 18);
          for (let j = 1; j <= 3; j++)
            line(x + 3, y + j * 4, x + 10, y + j * 4, color(0.4, ink), 0.8);
        }
        dot(710, 248, 5, "#ff5829");
        for (const y of [151, 248, 344]) {
          ctx.fillStyle = dark ? "#0a1020" : "#fafaf7";
          ctx.fillRect(174, y - 20, 32, 40);
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = color(0.98);
          ctx.strokeRect(174, y - 20, 32, 40);
          for (let j = -1; j < 2; j++)
            line(180, y + 7 * j, 200, y + 7 * j, color(0.98), 1.6);
        }
      }
      const staticLayer = document.createElement("canvas");
      staticLayer.width = canvas.width;
      staticLayer.height = canvas.height;
      staticLayer.getContext("2d")!.drawImage(canvas, 0, 0);
      let then = 0;
      function animate(now: number) {
        if (
          !document.hidden &&
          now - then > 48 &&
          canvas.getBoundingClientRect().bottom > 0
        ) {
          then = now;
          ctx.clearRect(0, 0, 760, 496);
          ctx.drawImage(staticLayer, 0, 0, 760, 496);
          for (let i = 0; i < 28; i++) {
            const t = (now / 12000 + i * 0.173) % 1,
              u = (i * 0.29) % 1;
            const [x, y] = point(t, u);
            dot(x, y, i % 7 ? 1.9 : 3.6, i % 7 ? color(0.92) : "#ff5829");
            if (i % 7 === 0) dot(x, y, 8, "#ff582925");
          }
        }
        frame = requestAnimationFrame(animate);
      }
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        frame = requestAnimationFrame(animate);
    }
    draw();
    window.addEventListener("palette", draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("palette", draw);
    };
  }, [id, family]);
  return (
    <div
      className={"art " + id}
      key={id}
      role="img"
      aria-label={item.name + " 示意，" + labels.join("、")}
    >
      <canvas ref={ref} />
      {labels.map((s, i) => (
        <span className={"tag tag" + i} key={i}>
          <b>0{i + 1}</b> {s}
        </span>
      ))}
    </div>
  );
}
