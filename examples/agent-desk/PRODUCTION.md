# Agent Desk v3.1 · 生产化练习

[工作台](https://ai-chronicle-3tl.pages.dev/production/) · [14 步路线](https://ai-chronicle-3tl.pages.dev/paths/#desk-live) · [接口](openapi.yaml) · [基础版](README.md)

给同一套售后业务增加签名身份、实时成员检查、数据库行安全、双 Worker 与周期对账。仍使用模拟生成器，审批不触发对外发送。仅用于受信本机。与轻量模式的 3030 分离。

## 1. 创建一次独立环境

使用 Node 26、Docker Compose V2 或更新版本。在 Windows PowerShell 中从仓库根目录开始，以下假设 Docker 已在 Ubuntu-24.04 中运行。

```powershell
cd examples/agent-desk
npm ci
npm test
npm run setup:secure
```

保留 `.env.desk31` 和 `.env.desk31.key`，不要上传、粘贴进日志或分享文件夹。前者存放本地服务口令与验证公钥，后者只由本机验收脚本使用。两者均已从 Git 和镜像构建上下文排除。setup 默认拒绝覆盖。Windows 主机需自行限制目录 ACL。不要把练习配置复制到其他环境。

```powershell
$dc = @("compose","--env-file",".env.desk31","-f","compose.secure.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
wsl -d Ubuntu-24.04 -- docker @dc build api
wsl -d Ubuntu-24.04 -- docker @dc up -d --no-build --wait --scale worker=2
npm run smoke:secure
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=12 worker
```

在同一个窗口保留 $dc 数组以执行下文命令。换窗口只需重新定义数组并进入工程目录。Linux 用户可以将 wsl 调用替换为 `docker compose --env-file .env.desk31 -f compose.secure.yaml` 后接同样的子命令。API 和 Worker 共用应用镜像，只需构建一次。默认项目 chronicle-desk31，宿主机只发布 127.0.0.1:3131。

## 2. 对照请求追踪源码

| 入口 | 要读的代码 | 验收条件 |
| --- | --- | --- |
| 凭证 | [签发](src/verify.ts) → [验证](src/access.ts) | 五分钟 RS256 令牌，受众 desk-api，签发方 desk-training。仅演示头返回 401 |
| 授权 | [路由](src/api.ts) → [事务](src/runs.ts) | 提交仅限坐席，审核与汇总仅限主管，读取另验归属。撤权影响后续请求 |
| 隔离 | [角色策略](isolate.sql) → [事务](src/db.ts) | 当前角色 desk_app，未设置租户时看不到数据。成员行上保留 FOR SHARE 所需的列权限，限制策略禁止实际修改 |
| 受理 | [发件箱](src/execution.ts) → [队列](src/transport.ts) | 消息只带 tenant 和 id，回写检查代次与有效期 |
| 对账 | [调度与锁](src/schedule.ts) | 每店一个计划，15 秒目标间隔，8 秒租约，核对只读快照 |
| 可观测性 | [日志和指标](src/monitor.ts) → [进程入口](src/secure.ts) | X-Request-Id 关联 HTTP 日志，运行事件用门店与编号查证 |

首次验收并发提交 A 店 T2 两次和 B 店 T1 一次，共享 accept31。预期 A 店 approved、尝试两次，B 店 review、尝试一次。每店消费 8，冻结 0。再次运行 smoke:secure 验证重放，查询结果应相同。GET /v1/metrics 返回当前门店的 Prometheus 文本指标，坐席被拒绝。主管授权的调用方式见 verify.ts。此处无自动抓取或外部告警服务。

## 3. 独立核查 PostgreSQL

练习环境由管理员用 psql 进入事务并切换到实际应用角色。以下只读核验不修改任何业务记录。

```powershell
@'
SELECT tenant,id,points FROM ledger ORDER BY tenant,id;
SELECT tenant,available,held,spent FROM tenants ORDER BY tenant;
BEGIN;
SET LOCAL ROLE desk_app;
SELECT current_user, row_security_active('tickets');
SELECT count(*) FROM tickets;
SELECT set_config('desk.tenant','A',true);
SELECT tenant,id FROM tickets ORDER BY id;
COMMIT;
BEGIN;
SET LOCAL ROLE desk_app;
SELECT count(*) FROM tickets;
ROLLBACK;
'@ | wsl -d Ubuntu-24.04 -- docker @dc exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d desk
```

两个 count 都应为零，中间仅见 A 店三张工单。切换 B 则只见一张。应用角色可以设置事务变量，所以仍需保护服务和数据库凭证。不要向终端用户开放 SQL。以下练习验证一次写入被拒绝，事务会回滚，预期出现行级安全错误。

```powershell
@'
BEGIN;
SET LOCAL ROLE desk_app;
SELECT set_config('desk.tenant','A',true);
UPDATE tenants SET available=available WHERE tenant='A';
UPDATE runs SET tenant='B' WHERE tenant='A' AND id='accept31';
ROLLBACK;
'@ | wsl -d Ubuntu-24.04 -- docker @dc exec -T db psql -X -U postgres -d desk
```

## 4. 暂停、恢复与退出

首次提交之前执行停机演练。已跑过 smoke 的项目需要新的空练习卷才能观察首次受理，可在 $dc 里增加独立的项目名参数并先停止原练习以释放端口。暂停两份 Worker 后，在一个窗口执行验收，另一个窗口查库并在 60 秒轮询期内启动 Worker。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc stop worker
# 窗口一
npm run smoke:secure
# 窗口二，先定义相同的 $dc
wsl -d Ubuntu-24.04 -- docker @dc exec -T db psql -U postgres -d desk -c "SELECT tenant,held FROM tenants; SELECT tenant,id,deliveries FROM outbox;"
wsl -d Ubuntu-24.04 -- docker @dc start worker
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=20 worker
```

暂停时每店冻结 12 点，运行处于 queued。恢复后观察到 retry、review 等执行结果，两个门店的 reconcile 应为 balanced=true。超时可重跑同一验收，无需换 id。若对账不平，保留流水与事件，停止新写入后核对，禁止直接覆盖余额。若对账消失，先查 Worker 和 Redis。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc down
```

上述命令保留卷。既有卷不重新执行初始化 SQL。重新启动使用原两份配置，升级先备份，规划向后兼容的迁移与回滚，核查旧消费者能识别在途消息。不要清卷排障。

## 5. 正式部署前

本例将两个租户固定在服务配置中，单机部署，未实现真实登录、服务端会话续期、跨区域容灾与模型调用。生产接入需要可信身份提供方、密钥轮换、TLS、最小化数据库角色、独立缓存和队列资源、告警采集、依赖容量限制与恢复演练。脚本中的离线签发者可签发所有练习身份，仅可保留在受信的本地测试环境。
