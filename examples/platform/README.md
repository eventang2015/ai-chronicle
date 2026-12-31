# 企业 Agent 平台 · 一张售后工单的执行与结算

在 [平台实验室](https://ai-chronicle-3tl.pages.dev/platform/) 逐步查看余额，在这里用一个真实 NestJS 应用上下文和一组 SQL 事务复现。练习只生成处理建议，不向客户发送消息。模型输出使用固定数据，不需要模型、密钥或 GPU。

## 本地复现

在仓库根目录使用 Node.js 26 运行。示例拥有独立的依赖和锁文件，静态站无需安装它们。

```sh
npm ci --prefix examples/platform
npm run demo:platform
npm test --prefix examples/platform
```

默认每次在内存中创建一个新的 PGlite 数据库和单消费者队列。门店 A 为 T1 提交两次同一个请求，转发器发布一次，再主动发布同一运行模拟重复消费。预期输出 `succeeded duplicate`，手册为 A7，可用 32、冻结 0、消费 8。测试另外验证同号工单跨租户隔离、版本切换、撤权、额度不足和账本约束失败后的重试。

## 读代码的顺序

| 位置 | 业务约束 |
| --- | --- |
| [schema.sql](schema.sql) | 运行号在租户内唯一。工单、版本和流水都包含租户键。每个钱包固定 40 点。 |
| [src/demo.ts](src/demo.ts) | 使用应用上下文模拟可信入口，组装数据库和队列，运行一次演练。 |
| [src/platform.ts](src/platform.ts) 中的 Runs | 先检查工单归属，再锁定版本。仅新请求预占 12 点。余额不足则运行和发件箱一起回滚。 |
| Relay 和 [src/queue.ts](src/queue.ts) | 发布后更新 sent。发送成功但标记丢失可能导致重复，消息只含租户和运行号。 |
| Processor 与 Worker | 用行锁读取运行，终态跳过执行。重新校验权限，在一个事务内提交用量、钱包及结果。提交成功后才确认。 |
| [src/db.ts](src/db.ts) | PGlite 事务或 pg 连接池中的同一连接。 |
| [src/platform.test.ts](src/platform.test.ts) | 通过 Nest 测试模块执行 SQL 并检查数据库状态。 |

## 可选的外部服务练习

仅在专用、全新的练习数据库和独立 Redis 实例上操作。需要 PostgreSQL、psql 和 Redis 6.2 以上版本。通过本地环境安全设置 PLATFORM_PG_URL 和 PLATFORM_REDIS_URL，不要提交连接串。下面以 PowerShell 为例，先执行一次建表脚本，确认成功后再执行演示。

```powershell
psql -X -v ON_ERROR_STOP=1 -d "$env:PLATFORM_PG_URL" -f examples/platform/schema.sql
npm run demo --prefix examples/platform -- --external
```

外部模式会保留表、样例数据、流 `chronicle:platform:v1` 与消费组 `workers`。同一请求号再次提交会命中旧记录。要从空状态开始，请换用新的练习环境。StreamQueue 优先尝试接管空闲至少 60 秒的未确认项，再领取新项。演示只调用两次消费，生产需要常驻循环、退避、超龄消息巡检、死信处理和保留策略。确认消息不会删除流条目。

## 如何扩展

- 入口从认证上下文构造 Actor，并在读取结果时重新鉴权。示例通过复合键和显式条件限定租户，未配置 PostgreSQL 行级安全。服务身份也需最小授权。
- 控制面发布不可变版本，示例预置一个助手、只读工具名和手册，未实现发布后台。实际系统需校验工具安装、版本兼容和知识访问权限。
- 将 API、转发调度和 Worker 分别部署。示例的顺序转发适合少量任务。高负载下按租户公平调度，监控最老等待时间并巡检已发送但未完成的任务。
- 示例在事务里仅执行确定性的本地操作。实际模型或工具网络调用要先在短事务登记尝试与租约，释放连接后再请求，最后复核租约并结算。结果未知时按尝试号核查，业务流水唯一不能保证外部动作只发生一次。
- 默认运行无法验证跨进程锁竞争、网络故障或 Redis 持久性。上线前需在独立服务上验证多消费者竞争、连接中断、提交后退出和积压恢复。
