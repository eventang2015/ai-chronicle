# Agent Desk 运维演练

在独立 Compose 练习目录执行。只使用虚构数据，演练前记录当前钱包与未决数。不要把本地 HTTP 身份选择器接入公共网络。

## 三个信号

1. GET /live 检查进程响应，GET /ready 只检查 API 能否读取 tenants 表。二者都不保证队列在前进。
2. 用主管读取 GET /v1/overview。区分 pending、oldest_seconds、max_deliveries 和各状态数量。max_deliveries 统计转发器领取次数，不能证明发布成功。工单进入 review 后已生成并收费，等待人工的时间不再计入发件箱。
3. GET /v1/runs/r9 给出该运行的状态、尝试次数和事件。T2 的预期顺序为 queued → started → retry → started → review → approved。每次状态变化与事件同事务提交。

## 暂停执行与恢复

保持 API、数据库和 Redis 在线。仅对本练习服务暂停 Worker。在同一个 PowerShell 会话执行。选一个从未使用过的编号，保证初始可用点数足够。

```powershell
$base = 'http://127.0.0.1:3030/v1'
$id = 'drill-' + [guid]::NewGuid().ToString('N')
$actor = @{ 'X-Demo-User' = 'alice'; 'Idempotency-Key' = $id }
$reviewer = @{ 'X-Demo-User' = 'ann' }
docker compose stop worker
try {
  Invoke-RestMethod -Method Post -Uri "$base/runs" -Headers $actor -ContentType 'application/json' -Body '{"ticket":"T1"}'
  Invoke-RestMethod -Uri "$base/overview" -Headers $reviewer
} finally {
  docker compose start worker
}
Invoke-RestMethod -Uri "$base/runs/$id" -Headers $actor
```

停机期间应看到 queued、冻结增加 12。重启后轮询同一编号，应进入 review、消费增加 8、冻结恢复原值。若仍未完成，先检查 docker compose ps、worker 日志和下方只读核对。不要用新编号重复提交。

## 核账与定位

```sh
docker compose exec db psql -U desk -d desk
```

```sql
SELECT t.tenant, t.available, t.held, t.spent,
 (SELECT count(*)*12 FROM runs r WHERE r.tenant=t.tenant
  AND r.state IN ('queued','running')) AS expected_held,
 (SELECT coalesce(sum(points),0) FROM ledger l
  WHERE l.tenant=t.tenant) AS expected_spent
FROM tenants t;

SELECT r.tenant,r.id,r.state,r.attempt,r.lease_until,o.next_at,o.deliveries
FROM runs r LEFT JOIN outbox o USING(tenant,id)
WHERE r.state IN ('queued','running') ORDER BY r.created_at;
```

- 队列没有进展时先看 worker 和 redis 是否就绪。每 250 毫秒尝试领最多 16 个到期引用，发布前把下次可领取时间后移 10 秒。若中途退出，仍可再次发现。活跃任务要等 30 秒租约到期且 next_at 已到，才会重新派发。
- pending 不降且 deliveries 上升时查消费者错误与锁等待。BullMQ 对抛出的基础设施错误最多尝试两次，业务尝试次数由数据库控制。重复消息碰到有效租约就跳过。未能完成的运行仍有 outbox 引用。
- 缺少待发记录、余额不符或出现无流水的待审核工单时，暂停相关写入并保存证据。先核对原运行和账本，在隔离副本验证修复，禁止手工反复扣款。对真实外部副作用先按操作号对账。

## 发布与回退

先备份并试恢复数据库，保留旧镜像标识。对表和消息使用兼容的增量迁移，在练习租户执行 smoke。先观察 API 的受理错误，再看提交至 review 的耗时、超龄冻结和幂等冲突。回退前确认旧镜像能读当前数据和队列格式。停止新增消费后等待在途完成，必要时由新进程按租约接管。仅回退二进制不会撤销已批准工单或业务流水。
