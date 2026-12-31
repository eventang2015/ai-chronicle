# Agent Desk · 企业售后助手工程实战

[v3.6 统一模型网关](UNIFIED.md)串联生成、Embedding 和重排，提供可替换云端适配器、流式降级、配额竞争与用量账本。默认仍用四个本地模型。

[v3.5 LangGraph 工作流](GRAPH.md)在原工具接口增加可选图引擎，集成检索、草稿、人工中断和 PostgreSQL 检查点。包含跨进程恢复与写入丢确认演练。

[v3.4 MCP 工具工作流](TOOLS.md)使用本地双模型、独立工具进程与 PostgreSQL，覆盖订单查询、物流、售后、主管审批和回执恢复。

[v3.3 企业知识库](KNOWLEDGE.md)增加本地向量检索、重排和引用回放。先用公开样例完成联调，再挂载仓库外的文本目录。

[v3.2 双模型网关](GATEWAY.md)使用额外的 Compose 文件接入本地 Qwen2.5，包含流式预览、正式工单和停机验收。基础模式和单独的 v3.1 环境仍使用模拟生成器。

[v3.1 生产化改造](PRODUCTION.md)使用 JWT、公钥验签和独立的 PostgreSQL、Redis 与 BullMQ。新版从 3131 访问，下文的 3030 和 X-Demo-User 只适用于原始练习。

[图解与源码](https://ai-chronicle-3tl.pages.dev/project/) · [学习路线](https://ai-chronicle-3tl.pages.dev/paths/#project) · [OpenAPI 3.1](openapi.yaml) · [运维演练](RUNBOOK.md)

下面的基础模式使用确定性函数，工具只读模拟工单。审批只记录决定，不向客户发消息。所有演练数据均为虚构。仅限受信本地练习，X-Demo-User 可以切换角色，不提供生产身份认证。不要将端口暴露到公网。

## 1. 先跑通验收

以下使用 Node.js 26，从仓库根目录进入独立工程。站点本身不需要安装这里的依赖。

```sh
cd examples/agent-desk
npm ci
npm run demo
npm test
```

demo 在随机回环端口启动 NestJS，用 HTTP 提交 T2 两次，轮询 r9，最后让 ann 批准。第一次模拟模型超时会输出 draft unavailable。验收结果为 attempt 2、points 8、approved，可用 112、冻结 0、消费 8。测试使用独立内存数据库。npm start 保持服务在 127.0.0.1:3030，Ctrl+C 停止，重启从初始状态开始。

| 角色 | 门店 A | 门店 B | 允许的操作 |
| --- | --- | --- | --- |
| 坐席 | alice | bob | 提交、查看自己的工单 |
| 主管 | ann | ben | 查看本店工单、审核、读取汇总 |

门店 A 的 T1 正常，T2 首次失败，T3 连续失败。门店 B 只有 T1。每张运行先冻结 12 点，生成草稿时实收 8 点，进入审核后驳回也不退生成成本。最终生成失败则退还全部预占。

## 2. 逐步阅读与实现

| 步骤 | 代码入口 | 需要验证的结果 |
| --- | --- | --- |
| 需求与契约 | [openapi.yaml](openapi.yaml) | 同一个租户内，幂等键就是运行号。同号不同输入返回 409。 |
| 数据层 | [schema.sql](schema.sql) 和 [db.ts](src/db.ts) | 八张表，组合外键，余额守恒。两种适配器都在同一事务上下文内执行回调。 |
| HTTP | [api.ts](src/api.ts) | 角色选择、DTO 白名单、错误码、健康端点。额外传入 tenant 返回 400。 |
| 领域 | [runs.ts](src/runs.ts) | 选择活动版本、受理与冻结、查看、审核、汇总。数据库操作是状态转换的依据。 |
| 消息 | [transport.ts](src/transport.ts) | 本地直接分派，外部使用 BullMQ。载荷只含 tenant 和 id。 |
| 执行 | [execution.ts](src/execution.ts) | 发件箱扫描、任务租约、缓存、固定生成器、结算及失败返还。 |
| 装配 | [app.ts](src/app.ts) 和 [main.ts](src/main.ts) | 用依赖注入切换角色与适配器，停止扫描后关闭资源。 |
| 联调 | [client.ts](src/client.ts)、[demo.ts](src/demo.ts) 和 [smoke.ts](src/smoke.ts) | 前者封装 HTTP 旅程，后两者分别验证临时服务和常驻服务。 |
| 故障练习 | [desk.test.ts](src/desk.test.ts) | 独立测试库里注入租约过期、传输失败、撤权与结算异常。 |
| 部署 | [Dockerfile](Dockerfile) 和 [compose.yaml](compose.yaml) | 一个镜像、两个入口，持久化数据与队列分开管理。 |

```mermaid
flowchart LR
  User[坐席与主管] -->|HTTP| API[NestJS API]
  API -->|受理 审核 查询| DB[(PostgreSQL)]
  DB -->|到期 outbox| Relay[Relay]
  Relay -->|tenant + id| Queue[BullMQ / Redis]
  Queue --> Worker[Processor]
  Worker -->|领取与结算| DB
  Worker -->|按租户与版本查手册| Cache[(Redis TTL)]
  Worker --> Agent[本地 DraftAgent]
```

## 3. 手动调用 HTTP

保持 npm start 运行，在另一个 PowerShell 窗口执行。每次新意图使用一个新键。查询到 review 后再批准。也可从本目录直接运行 npm run smoke，自动走 T2 的 r9 流程。

```powershell
$base = 'http://127.0.0.1:3030/v1'
$agent = @{ 'X-Demo-User' = 'alice'; 'Idempotency-Key' = 'manual-1' }
$reviewer = @{ 'X-Demo-User' = 'ann' }
Invoke-RestMethod -Method Post -Uri "$base/runs" -Headers $agent -ContentType 'application/json' -Body '{"ticket":"T1"}'
Invoke-RestMethod -Uri "$base/runs/manual-1" -Headers $agent
Invoke-RestMethod -Method Post -Uri "$base/runs/manual-1/decision" -Headers $reviewer -ContentType 'application/json' -Body '{"decision":"approved"}'
Invoke-RestMethod -Uri "$base/overview" -Headers $reviewer
```

同一主管重复相同决定返回原状态，反向决定返回 409。若 r9 已被用于其他输入，smoke 会按契约失败。不要在已有数据的环境把 smoke 当成只读探针，它会提交并批准教学工单。

## 4. 切换到 Compose

停止本地 npm start，确保端口 3030 空闲。在独立的 Docker Compose V2 练习环境中，保持当前目录为 examples/agent-desk。为这个项目准备独立的练习密码，初次创建后再次启动需沿用同一个值。以下命令不会把密码写入仓库。

```powershell
$env:DESK_DB_PASSWORD = Read-Host '输入独立练习库密码' -MaskInput
docker compose config --quiet
docker compose up --build -d
docker compose ps
npm run smoke
docker compose logs --tail=50 worker
docker compose down
```

示例输入命令使用 PowerShell 7。也可在当前终端预设同名环境变量。Compose 只将 API 发布到回环地址，PostgreSQL 和 Redis 只在练习网络内通信。首次空数据卷由 PostgreSQL 镜像执行 schema.sql。再次启动已有卷不会自动升级表结构。docker compose down 保留命名卷，不会重置余额。不要将真实凭据写入配置或提交到版本库。

## 5. 边界与生产改造

- 本地模式使用真实 NestJS、PGlite SQL 约束、进程内 Map 和串行分派。没有模拟多进程争用、Redis 持久化、网络分区或模型语义质量。
- 外部模式的 Worker 同时运行转发器和 BullMQ 消费者。Redis 共用一个实例承载队列和短期手册，配置 noeviction，生产应隔离容量与故障域。当前只读手册按租户和版本缓存 60 秒，已发布版本需保持不可变。
- 生产需要替换角色选择器、采用最小权限数据库账户、独立迁移流程、受管密钥、审计留存、资源限额和告警。接外部模型后要增加调用截止时间、续租和用量对账。假设本地计算失败没有外部费用，不可套用到结果未知的远程写操作。
