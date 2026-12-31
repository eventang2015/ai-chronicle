# Agent Desk v3.6 · 统一模型网关

[账单实验室](https://ai-chronicle-3tl.pages.dev/unified/) · [18 步教程](https://ai-chronicle-3tl.pages.dev/paths/#unified) · [接口定义](openapi.yaml) · [上一版图工作流](GRAPH.md)

**目标**　从售后制度生成一份内部草稿，回答三个问题。哪个租户发起了哪些推理？哪些文本会离开企业边界？如果只收到半条回复，哪些费用已经可以确认？

## 先跑本地基线

按[双模型手册](GATEWAY.md)和[企业知识库手册](KNOWLEDGE.md)准备两份 Qwen2.5 和两份 BGE 的 GGUF 文件、容器镜像、Node.js 和 WSL Docker。Compose 需支持 !override。只使用仓库自带公开样例，保持供应商变量空白。检查旧练习没有占用相同端口。下面从仓库根目录执行，用同一 PowerShell 窗口保留 $dc。默认项目名 chronicle-desk36，首次初始化独立数据库。已有旧版卷不会自动执行 meter.sql，请勿直接复用。

```powershell
cd examples/agent-desk
npm ci
npm test
if (!(Test-Path .env.desk31)) { npm run setup:secure }
npm run setup:rag
npm run setup:tools
npm run setup:graph
npm run setup:unified
$dc = @("compose","--env-file",".env.desk31","--env-file",".env.rag33","--env-file",".env.tools34","--env-file",".env.graph35","--env-file",".env.unified36","-f","compose.secure.yaml","-f","compose.gateway.yaml","-f","compose.rag.yaml","-f","compose.tools.yaml","-f","compose.graph.yaml","-f","compose.unified.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
wsl -d Ubuntu-24.04 -- docker @dc build api
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait --no-build db redis embed rerank small large gateway
wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps indexer
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait --no-build --scale worker=2
npm run smoke:unified
npm run smoke:rag
npm run smoke:graph
npm run smoke:tools
```

先启动网关再建库。导入器处理的文段也会计量。建库发生错误时先停下检查输出，未生成有效快照时不要继续验收。保留本地初始化文件供下次启动。不要把环境文件、密钥、模型和私有文档提交到仓库。

## 从入口跟到结算

```text
JWT → API / Worker / Indexer → NestJS Gateway
                               ├─ /embed    → BGE small    | OpenAI Embeddings
                               ├─ /rerank   → BGE reranker | Cohere Rerank v2
                               ├─ /generate → Qwen × 2     | OpenAI Chat Completions
                               └─ PgMeter   → PostgreSQL model_usage (RLS)
```

1. [业务入口](src/api.ts)从登录身份取得租户。任务使用服务端保存的归属，导入使用既定目标门店。[内部客户端](src/edge.ts)设置 X-Desk-Key 和 X-Desk-Tenant，网关只接受 A、B。教学版内部共用密钥，受信调用方可以指定门店。部署到共享环境前换成工作负载身份、短期授权和按服务限定的可访问租户。
2. [网关](src/gateway.ts)先验证输入。[调度器](src/unified.ts)检查模型空间、授权和数据字段，再为每次上游尝试申请额度。只有网关需要供应商凭据。API、Worker 与导入器不直接连接本地推理网络。Compose 网络隔离不能替代企业出口策略。
3. [供应商适配器](src/providers.ts)实现 Providers。生成返回含 SSE 的 Response，向量返回 512 个有限数值，重排返回原始文段索引与分数。用量通过 report 回调单独提交，避免把账单混进文本。要接私有端点，可实现相同接口，替换 Nest 工厂中的构造，补齐供应商标识、许可策略、计量单位、协议测试与向量空间标识。禁止让请求者直接指定上游 URL。
4. [流解析](src/router.ts)区分文本、stop、空 choices 的用量帧和 [DONE]。[向下游转发](src/frames.ts)尊重背压和取消。云生成首片前的可重试故障才允许退回本地池。已经发送内容后出错会中断，调用方丢弃不完整草稿。向量空间和重排分数没有通用换算，失败应停止。跨供应商定位以账本为准，流里的 attempt 是当前路由内部序号。
5. [计量模块](src/meter.ts)按租户拿 PostgreSQL 事务级咨询锁，在一个短事务中检查最近 60 秒尝试数和 UTC 当日用量并落预留。离开事务才请求模型。最后按租户、行号和 pending 状态条件结算。模型没有回报用量时为 unknown，网关崩溃还可能留下 pending。两者都保留当日预留。拿到有效用量后，即使业务失败也按实记录。
6. 用主管 JWT 访问 GET /v1/model-usage。rows 按能力、供应商、模型、价目版本和单位汇总。attempts 等于 settled + pending + unknown，failed 与前三者可重叠。金额与用量总数为十进制字符串，避免大整数精度损失。此表不含工单文本。模型消耗独立于业务积分。

### 对照一次真实预览

[验收脚本](src/check-unified.ts)记录两店主管的初始值，以 A 店坐席提交 T1、quality，确认流结束并计算前后差分。联调使用 22 个知识块、两台 Worker。以下是其中一次的结果，输入与输出会随模板、模型版本而变化。

|能力|输入 Token|输出 Token|教学金额 nano|
|---|---:|---:|---:|
|BGE 向量化|25|0|12,500|
|BGE 重排|220|0|176,000|
|Qwen 1.5B 生成|91|20|302,000|
|合计|336|20|490,500|

B 店账单保持不变，普通坐席查询账单返回 403。[教学价目表](src/tariff.ts)采用整数，10 亿 nano 为一个教学单位。重排优先读取可用的 input_tokens，若只有 search_units 就按搜索单位算。另提供按候选对的独立纯函数测试。日 Token 限制无法限制按搜索次数计费的金额，需另设金额预算。默认 DESK_RPM 为 300，DESK_DAILY_TOKENS 为 1000000，每店独立。阶段预留是准入估计，实耗可能超过预留。硬上限需要提前分词、约束生成长度并考虑整条链路。

## 两次故障演练

在独立的本地实例运行，避免其他请求和 UTC 日切干扰差分。第一段临时重建网关。A 店可用额度调至 512，六次检索均返回 429，只有一次嵌入通过。它结算后仍不够申请 3072 的重排预留。下一次检索不会增加账单。若只统计 HTTP 成功率，会漏掉已发生的嵌入成本。

```powershell
$limit = node dist/check-unified.js limit
if ($LASTEXITCODE -ne 0 -or $limit -notmatch '^[0-9]+$') { throw "quota read failed" }
try {
  wsl -d Ubuntu-24.04 --exec env "DESK_DAILY_TOKENS=$limit" docker @dc up -d --wait --no-build --no-deps --force-recreate gateway
  if ($LASTEXITCODE -ne 0) { throw "gateway not ready" }
  node dist/check-unified.js race
  if ($LASTEXITCODE -ne 0) { throw "race failed" }
  node dist/check-unified.js quota
  if ($LASTEXITCODE -ne 0) { throw "quota check failed" }
} finally {
  wsl -d Ubuntu-24.04 -- docker @dc up -d --wait --no-build --no-deps --force-recreate gateway
}
```

第二段停掉小模型。fast 路由第二次尝试由 1.5B 接管，首个未拿到用量的尝试留下 2048 预留。恢复后验证首选模型。慢机器若尚未就绪，等 small 健康后重新执行最后一条命令。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc stop small
try {
  node dist/check-models.js down
  if ($LASTEXITCODE -ne 0) { throw "fallback failed" }
} finally {
  wsl -d Ubuntu-24.04 -- docker @dc start small
}
Start-Sleep -Seconds 8
node dist/check-models.js recovered
```

完成后停止本次服务并保留卷。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc down
```

## 选配云端 API

默认全本地。云端实现只在[本机回环测试](src/unified.test.ts)中验证协议、独立凭据、外发拒绝和降级。下面是可选配置说明。启用有效凭据可能产生费用并发送资料。先用公开数据在独立环境验收，确认供应商协议、存储区域、保留条款、付费权限、数据分类与预算，切勿直接使用私有知识库。

|能力|可选变量|外发字段与验收要求|
|---|---|---|
|生成|DESK_CHAT_MODEL 与 DESK_OPENAI_KEY|问题、选中证据或工具选择提示。验证流式 usage、结构化 JSON、输出上限和工具选择准确率。|
|向量化|DESK_EMBED_MODEL 与 DESK_OPENAI_KEY|建库文段及在线查询。模型需支持 512 维浮点输出。使用与返回标识匹配的固定版本。|
|重排|DESK_RANK_MODEL 与 DESK_COHERE_KEY|问题与所有送排候选。另需在标注集上确定 DESK_RANK_FLOOR 和 DESK_RANK_GAP，范围 0 到 1。|

在未提交的 .env.unified36 中保留自动生成的 DESK_EDGE_KEY 与 DESK_METER。按上表只设置获准能力，DESK_EXTERNAL_TENANTS 为获准的门店列表，用英文逗号分隔。启用托管能力后，未授权门店调用该能力会返回 403。共享导入器会处理多个门店，不能依靠单店授权完成全量云端建库。外发过滤只覆盖部分手机号、邮件、演示订单、物流标识和 Bearer 字段。上线需另做内容分类、最小化、审计及出口白名单。store 关闭也不能单独保证零保留。

- **混合**　先只启用生成，沿用本地嵌入、重排和索引。用同一组问题比较首片延迟、完成率、引用正确率与每张有效草稿的总成本。端到端耗时还包含排队、检索和网络往返。
- **三类托管**　分阶段切换。Embedding 即使维度相同也要对照模型、前缀与归一化，重新编码文档和查询，重建快照后检查召回率。重排按新分数分布重标阈值，比较误答与拒答率。生产可用双索引灰度，保留旧版本供图任务恢复。示例的网关健康检查仍依赖本地生成兜底。
- **生效与回退**　先排空任务并停止旧实例。同步重建 gateway、api、worker、indexer 的配置，向量变更后按上述顺序重新导入，再允许业务流量进入。去掉托管配置并恢复匹配的索引和阈值即可退回本地。上面的 smoke 脚本固定检查本地模型，不能直接作为云端验收。
- **上线差距**　补齐密钥托管、工作负载鉴权、全局供应商速率限制、请求编号和供应商账单对账。对 unknown 与超龄 pending 统计数量和最老年龄，核实后追加有审计的调整记录。当前没有自动对账或真实扣款。

### 协议依据

[Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) · [Embeddings](https://developers.openai.com/api/reference/resources/embeddings/methods/create) · [Cohere Rerank v2](https://docs.cohere.com/v2/reference/rerank) · [数据控制](https://developers.openai.com/api/docs/guides/your-data) · [PostgreSQL 事务锁](https://www.postgresql.org/docs/16/explicit-locking.html) · [SSE](https://html.spec.whatwg.org/multipage/server-sent-events.html)
