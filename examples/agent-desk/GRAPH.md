# Agent Desk v3.5 · LangGraph 的审批中断与跨进程恢复

[图实验室](https://ai-chronicle-3tl.pages.dev/graph-lab/) · [16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#desk-graph) · [OpenAPI](openapi.yaml)

## 1. 本地启动

使用 Node.js 26、WSL Ubuntu-24.04、Docker Engine 与 Compose v2 或更高版本。先停止占用 127.0.0.1:3131 的旧练习，按[知识库手册](KNOWLEDGE.md)准备两份 Qwen 和两份 BGE 权重。订单和制度均为教学样例。使用本地模型与本地工具，无需云端账号、GPU 或付费 API。首次安装依赖和拉取镜像需要网络。

在仓库根目录打开 Windows PowerShell，逐行运行并检查退出码。环境文件与密钥都留在工程的忽略列表里。保留已有配置，缺少配套密钥时先检查旧项目配置。Compose 使用独立的 chronicle-desk35 数据卷，005.sql 只在空数据库初始化时执行。不要直接挂载旧项目数据卷。

```powershell
cd examples/agent-desk
npm ci
npm test
if (!(Test-Path .env.desk31)) { npm run setup:secure }
npm run setup:rag
npm run setup:tools
npm run setup:graph
$dc = @("compose","--env-file",".env.desk31","--env-file",".env.rag33","--env-file",".env.tools34","--env-file",".env.graph35","-f","compose.secure.yaml","-f","compose.gateway.yaml","-f","compose.rag.yaml","-f","compose.tools.yaml","-f","compose.graph.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
wsl -d Ubuntu-24.04 -- docker @dc build api
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait db redis embed rerank small large
wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps indexer
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait --no-build --scale worker=2
npm run smoke:graph
```

确认两店已完成导入，模型均可用。若服务尚未就绪，先检查挂载与容器状态。对同一套发布配置，幂等导入可复用快照。也可在这一套环境运行旧版回归。

```powershell
npm run smoke:tools
npm run smoke:rag
wsl -d Ubuntu-24.04 -- docker @dc ps
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=20 worker gateway
```

## 2. 从请求追到业务回执

[check-graph.ts](src/check-graph.ts) 使用练习 JWT。服务端从已验证的成员身份确定门店，拒绝客户端提供 thread_id。不要把练习接口或数据库暴露到公网。

1. A 店坐席 alice 带 Bearer 和新的 Idempotency-Key 调用 POST /v1/flows，正文为 `{"orderId":"O100","goal":"damage","engine":"graph"}`。省略 engine 走原手写路径。同键改换引擎返回 409。对比时使用另一个键，业务唯一键仍然按店和订单生效。
2. GET /v1/flows/{id} 读取进度。等待 state 为 review 且 graph_pending 为 false。查看 facts、graph_snapshot、graph_detail.evidence、draft、events 和 checkpoint。审批前不会执行申请写入。
3. 独立主管 ann 用最近读到的 rev 向 POST /v1/flows/{id}/decision 提交 `{"decision":"approved","rev":1}`。rev 只是示例。重复决定和旧版决定返回 409，发起人审批返回 403。也可选 rejected。
4. 批准后等到 done 且 graph_pending 为 false，再确认 facts.return_apply.receipt。批准本身不证明登记成功。拒绝时也要等 pending 清除，确认图已结束。无证据与在途订单停在 blocked，物流查询直接完成，不产生申请。

## 3. 源码地图

| 文件 | 关键职责 |
|---|---|
| [graph.sql](graph.sql)、[flows.ts](src/flows.ts) | 任务创建时固定引擎和活动知识快照。审批与唤醒标记同事务提交。 |
| [desk-graph.ts](src/desk-graph.ts) | Annotation 状态、事件合并、条件边、interrupt、Command、检查点恢复和终态再发布。 |
| [graph-route.ts](src/graph-route.ts) | 静态网页与后端共用的读取分支和恢复判定。 |
| [graph-worker.ts](src/graph-worker.ts) | 真实节点依赖、PostgresSaver、会话锁、租约、有限退避、回执核查。 |
| [tool-client.ts](src/tool-client.ts)、[tool-server.ts](src/tool-server.ts) | MCP 目录、模型选择、参数绑定、工具结果校验及独立授权。 |
| [retrieval.ts](src/retrieval.ts)、[inference.ts](src/inference.ts) | 固定版本的 pgvector 混合检索、BGE 重排与 Qwen 内部草稿。 |
| [tool-worker.ts](src/tool-worker.ts) | 保留手写引擎。启用图时仅处理 manual。 |
| [graph.test.ts](src/graph.test.ts) | 用 MemorySaver 和替身验证节点次数、拒绝、无证据和丢失确认。 |

一次新图在 read 中调用 MCP 两次。先由网关根据任务目标让 Qwen 选择首个查询，再由规则补齐事实。只允许已签收的破损申请进入 retrieve 和 compose。审批材料准备完成才执行 human。interrupt 之前没有重复生成和申请写入。恢复值来自数据库记录的独立决定，工具服务落库前仍会检查审批、租约和订单。草稿只供内部参考。

业务数据库 desk 存放可见状态、审批与售后申请，独立数据库 desk_checkpoints 由 Worker 通过 desk_graph 角色读写。线程按图版本、门店和任务号构造。两库在同一个本地 PostgreSQL 实例，不能提供物理容灾。检查点角色可读全部教学线程，不能用线程名称替代权限隔离。旧草稿链仍走 BullMQ，图与手写工具任务各自轮询 PostgreSQL。图任务没有接入草稿计费。

## 4. 两次可重复的演练

### 重建两个 Worker

用新流程号暂停，在两个消费者都被替换后，以原流程号恢复。保留两个数据库以及签名密钥。只针对这套独立练习项目。

```powershell
$job = "lg-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
node dist/check-graph.js pause $job
if ($LASTEXITCODE -ne 0) { throw "pause failed" }
wsl -d Ubuntu-24.04 -- docker @dc up -d --no-deps --force-recreate --no-build --scale worker=2 --wait worker
if ($LASTEXITCODE -ne 0) { throw "worker restart failed" }
node dist/check-graph.js resume $job
```

预期 mode 从 start 变为 resume，checkpoint 改变，草稿与固定的知识版本保持一致。批准路径的成功事件为 read、read、retrieve、compose、human、apply。A 店和 B 店的相同任务号不会共用线程。另一次实测在暂停期间临时切换 A 店知识版本，恢复后仍引用旧版 returns.md 第 5 行。若自行更换语料，先恢复默认夹具才能使用固定标注的验收脚本。

### 工具写入成功，节点返回前失败

只在没有其他待处理任务的练习项目进行。脚本暂停轮询者并使用一次性 Worker。B 店 O100 的工具调用真实提交后，测试钩子抛出异常。等待首次退避后重新创建执行器，再次读取检查点。测试钩子仅在[演练脚本](src/recover-graph.ts)中传入，HTTP 接口没有故障开关。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc stop worker
if ($LASTEXITCODE -ne 0) { throw "stop failed" }
try {
  wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps worker node dist/recover-graph.js
  if ($LASTEXITCODE -ne 0) { throw "recovery check failed" }
} finally {
  wsl -d Ubuntu-24.04 -- docker @dc start worker
}
```

预期输出包含 `rows=1, mode=continue`。无待答中断时以 null 继续。写工具可能调用两次，已存回执保持不变。重复演练同一订单会复用已有申请。要观察首次真实插入，使用全新项目的默认夹具，并在对 B 店进行其他售后写入之前运行。

## 5. 判断应该从哪里恢复

| 已知事实 | 模式 | 动作 |
|---|---|---|
| 无历史且没有审批 | start | 以初始状态启动图 |
| 中断仍在，没有决定 | wait | 重新同步待审材料，停止轮询该任务 |
| 存在中断，主管已决定 | resume | 沿原线程发送 Command |
| 有下一节点，没有中断 | continue | 传 null 继续未完成任务 |
| 图已结束 | publish | 只发布已存结果 |
| 有审批却缺少检查点 | 错误 | 禁止从入口重跑，要求核查 |

PostgresSaver 使用同步检查点。图执行期间保持对应会话锁，业务领取租期为 120 秒。结果发布要核对版本、租约和到期时间。节点错误按两秒、四秒退避，最多三次尝试。耗尽后会按当前流程号核实已提交的本地售后回执。远程 ERP 要另行支持原业务号查单与幂等受理。

本次测试中，通过、拒绝与短路径分别留下 8、7、5 个检查点。这些数量依赖图定义和框架版本，不能直接换算成模型费用。测试在相同工程下也运行了手写流程，后者不额外做制度检索和草稿生成，不能把两者的耗时差直接算作图框架开销。

## 6. 停止

```powershell
wsl -d Ubuntu-24.04 -- docker @dc down
```

保留数据卷。检查点含订单信息与证据正文，请按业务资料管理。正式使用前补齐授权撤回、检查点清理、图结构升级、备份恢复、服务用量和审计策略。若迁移到托管模型，分别评估规划、生成、向量与重排的数据外发范围。

实现参考 [Graph API](https://docs.langchain.com/oss/javascript/langgraph/graph-api)、[持久化](https://docs.langchain.com/oss/javascript/langgraph/persistence)、[中断](https://docs.langchain.com/oss/javascript/langgraph/interrupts)、[容错](https://docs.langchain.com/oss/javascript/langgraph/fault-tolerance) 与 [PostgreSQL 锁](https://www.postgresql.org/docs/16/explicit-locking.html)。
