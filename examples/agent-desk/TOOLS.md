# Agent Desk v3.4 · MCP 工具调用与可恢复的售后流程

[工具实验室](https://ai-chronicle-3tl.pages.dev/tool-lab/) · [18 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#tool-flow) · [OpenAPI](openapi.yaml)

## 1. 先跑通本地项目

使用 Node.js 26、WSL Ubuntu-24.04、Docker Engine 与 Compose v2 或更高版本，空出 127.0.0.1:3131。按[知识库手册](KNOWLEDGE.md)准备两份 Qwen 和两份 BGE GGUF。使用虚构的 A、B 店订单，售后申请写入本地 PostgreSQL。不会向客户发消息、请求物流商或执行退款。不要把练习服务暴露到公网。

PowerShell 在仓库根目录逐行执行。复用本地配置和签名密钥，保留 .env 文件，切勿提交。使用独立项目 chronicle-desk34 和新数据卷，004.sql 仅在空数据库初始化时运行。首次装载完成后才导入。每步成功后再继续。

```powershell
cd examples/agent-desk
npm ci
npm test
if (!(Test-Path .env.desk31)) { npm run setup:secure }
npm run setup:rag
npm run setup:tools
$dc = @("compose","--env-file",".env.desk31","--env-file",".env.rag33","--env-file",".env.tools34","-f","compose.secure.yaml","-f","compose.gateway.yaml","-f","compose.rag.yaml","-f","compose.tools.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
wsl -d Ubuntu-24.04 -- docker @dc build api
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait db redis embed rerank small large
wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps indexer
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait --no-build --scale worker=2
npm run smoke:tools
npm run smoke:rag
```

setup:tools 只生成本地工具角色的配置。indexer 仍按 v3.3 导入公开夹具。旧的知识问答经 BullMQ 处理，新工具任务使用 PostgreSQL 检查点与短租约，由相同 Worker 进程另行轮询。工具流程没有复用草稿的计费动作。两种任务可以独立运行。

## 2. 从真实 HTTP 请求开始阅读

[check-tools.ts](src/check-tools.ts) 用本地练习密钥生成短期令牌，复用 [JWT 与成员权限](src/access.ts)。用 npm run smoke:tools 可重复运行。每轮使用新流程编号，重复同一订单申请会读回第一次产生的业务回执。

| 请求 | 输入与预期 |
|---|---|
| POST /v1/flows | A 店坐席 alice 带 Bearer 和 Idempotency-Key，发送 `{"orderId":"O100","goal":"damage"}`。202 表示已受理。额外 tenant 被拒。同键异参返回 409。 |
| GET /v1/flows/{id} | 同店成员查看 facts、trace、state、rev。B 店查询 A 店任务不可见。 |
| POST /v1/flows/{id}/decision | 主管 ann 提交 `{"decision":"approved","rev":2}`，rev 必须使用实际读到的值。过期或重复决定返回 409，坐席审批返回 403。也可提交 rejected。 |

- A 店 O100 是已签收的便携音箱。实测 desk-1.5b 先选 order_get，策略补齐 shipping_get。审核后调用 return_apply，得到本地回执。
- B 店 O100 是保温杯。track 任务实测 desk-0.5b 先选 shipping_get，查完商品直接 done，没有申请。
- A 店 O101 是在途键盘。破损流程在两项读取后 blocked。主管拒绝的任务为 rejected。二者都不得触发售后写入。
- 测试要求两个端点都健康，单台故障即使成功切换也不算覆盖两台模型。工具次序由模型选择，另一个合法顺序也能完成流程。

## 3. 协议、权限与故障边界

1. [tool-worker.ts](src/tool-worker.ts) 以 FOR UPDATE SKIP LOCKED 领取到期任务，租约 45 秒。短事务提交后再做模型与工具调用。等待人工时不持有连接。
2. [tool-client.ts](src/tool-client.ts) 每步启动本地子进程，使用官方 SDK 的 Client、StdioClientTransport、listTools、callTool。封闭目录只接受三个已知工具和单页响应。[tool-contract.ts](src/tool-contract.ts) 校验候选、模型选择和结构化结果。
3. [router.ts](src/router.ts) 通过 llama.cpp 的 JSON 约束生成第一个只读工具名。网关收到任务说明与白名单名称，订单号由宿主填入。写操作不可由模型选择。
4. [tool-server.ts](src/tool-server.ts) 从独立进程的绑定信息定位任务，复核租约、门店、成员和审批。用 desk_tool 访问 [tools.sql](tools.sql) 中的业务表。成员锁定查询需具备相应策略，WITH CHECK(false) 仍阻止修改。此设计依赖受信任的本地宿主，不能直接作为跨公司远程授权方案。
5. [flows.ts](src/flows.ts) 用版本和当前状态条件提交审批。每次领取后按有效租约保存结果。可重试故障按 2 秒和 4 秒退避，单步最多调用三次，再按原流程号查本地已提交回执。failed 需核查，尤其是以后接入外部服务时。

### 丢失回执实验

仅限独立练习项目，确保没有其他待处理任务。以下命令暂停两个消费者，在一次性容器中通过服务层创建 B 店流程并复查授权。真实调用售后工具后故意跳过保存，提前到期租约，再用另一次领取重放。脚本没有杀死宿主机或修改系统时间。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc stop worker
if ($LASTEXITCODE -ne 0) { throw "stop failed" }
try {
  wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps worker node dist/recover-tools.js
  if ($LASTEXITCODE -ne 0) { throw "recovery check failed" }
} finally {
  wsl -d Ubuntu-24.04 -- docker @dc start worker
}
```

预期看到 MCP server refused unapproved write 和 stale finish refused, receipt reused, rows 1 attempt 2。数据库按门店和订单号只保留一条申请。真实平台支持多次售后时，唯一键应加入订单行、售后类型和业务轮次。远端系统需要幂等受理或按原业务键查单的契约。

### 排障与关闭

```powershell
wsl -d Ubuntu-24.04 -- docker @dc ps
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=20 gateway worker
wsl -d Ubuntu-24.04 -- docker @dc down
```

先看 trace 中的失败阶段，再区分模型、目录、工具和数据库。stdio 标准输出只走协议。不要把凭据、个人资料、真实订单或原始工具返回值提交到仓库。down 保留数据卷。

## 4. 免费对照云端架构

回到仓库根目录运行 `node --test scripts/tools.test.mjs`。独立教学示例 [model-ports.ts](../model-ports.ts) 定义生成、Embedding、重排三个接口。测试通过离线适配器断言各阶段数据范围、费用算例和模型版本。它不读取云端凭据，也不会改变 Docker 的本地配置。

| 方案 | 生成 | 嵌入和重排 | 需要核准的外发数据 |
|---|---|---|---|
| 本地 | Qwen | BGE | 本机处理 |
| 混合 | 云端私有端点或托管 API | 本地 | 去标识问题和入选证据 |
| 全云 | 云端 | 云端 | 还包含建库片段、检索问题和重排候选 |

上线前为各服务分别配置端点、权限、预算和故障切换白名单。更换向量模型需验证表示空间，即便维数相同仍可能需要重建。重排模型变更需重新标定拒答阈值。将模型组合、索引版本和评测结果一起发布。线上价格、延迟和数据政策需要按实际供应商核对。

协议参考包括 [MCP 生命周期](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)、[标准传输](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)、[工具规范](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)、[官方 TypeScript SDK v1](https://github.com/modelcontextprotocol/typescript-sdk/tree/v1.x) 和 [PostgreSQL 行锁](https://www.postgresql.org/docs/16/explicit-locking.html)。
