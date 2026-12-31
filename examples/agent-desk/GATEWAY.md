# Agent Desk v3.2 · 在 WSL Docker 中运行两台本地模型

[交互实验室](https://ai-chronicle-3tl.pages.dev/gateway/) · [14 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#gateway) · [OpenAPI](openapi.yaml)

## 1. 环境准备

使用 Node.js 26，WSL 的 Ubuntu-24.04，运行中的 Docker 和 Compose V2 或更高版本。示例只绑定宿主机 127.0.0.1:3131。请先停止占用此端口的旧版练习。网页只提供静态回放，不连接本机服务。

将以下文件放在仓库同级的 models 目录，或在 WSL 设置 DESK_MODELS 为模型所在 Linux 目录的绝对路径。相对路径从基础 Compose 文件目录解析。两个文件只读挂载，不需要把权重复制进仓库，也不用启动独立模型目录中的服务。

- [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/main/qwen2.5-0.5b-instruct-q4_k_m.gguf) 保存为 `qwen2.5-0.5b-instruct-q4_k_m.gguf`
- [Qwen2.5 1.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/qwen2.5-1.5b-instruct-q4_k_m.gguf) 保存为 `qwen2.5-1.5b-instruct-q4_k_m.gguf`

Windows PowerShell 在仓库根目录执行。已配置 v3.1 的机器复用原来的 .env.desk31 和 .env.desk31.key，不要覆盖或分享它们。新项目 chronicle-desk32 使用独立的数据库和 Redis 卷。仅在本机练习使用离线签发器。

```powershell
cd examples/agent-desk
npm ci
npm test
if (!(Test-Path .env.desk31)) { npm run setup:secure }
$dc = @("compose","--env-file",".env.desk31","-f","compose.secure.yaml","-f","compose.gateway.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
wsl -d Ubuntu-24.04 -- docker @dc build api
wsl -d Ubuntu-24.04 -- docker @dc up -d --no-build --wait --scale worker=2
npm run smoke:gateway
```

如果在 WSL 终端运行，把命令前缀换成 `docker compose --env-file .env.desk31 -f compose.secure.yaml -f compose.gateway.yaml`。其中 api 负责构建，三个应用角色共用镜像。只有同时使用两个 Compose 文件才启用真实模型。单独使用 compose.secure.yaml 配合 smoke:secure 仍验证模拟故障。

## 2. 沿一条请求读 TypeScript

| 路径 | 重点 |
| --- | --- |
| [外部 API](src/api.ts) → [应用装配](src/app.ts) | 只允许 agent 请求本店工单，预览从当前生效手册取数，不接收模型地址和任意原始 prompt |
| [网关](src/gateway.ts) → [路由](src/router.ts) | 一个网关进程管理全部模型请求。fast 优先小模型，quality 优先大模型，balanced 轮换，繁忙时可直接溢出 |
| [调度池](src/pool.ts) | 每台 1 个槽，最多等 4 项。每轮等 3 秒，队列满返回 429，候选都冷却返回 503 |
| [流协议](src/frames.ts) → [内部客户端](src/inference.ts) | UTF-8 流解码，空行分隔 SSE，消费者等待 drain。预览逐片显示，业务草稿只收完整正文 |
| [Worker](src/execution.ts) → [质量门槛](src/quality.ts) | T1 优先小模型，其余优先大模型，使用运行绑定的手册版本，未通过规则时直接释放预占 |
| [测试](src/router.test.ts) → [双模型验收](src/check-models.ts) | 模拟流覆盖边界，实机脚本校验授权、模型、分片、重放与结算 |

客户端使用 [issue](src/verify.ts) 创建五分钟凭证，之后用 POST 和 fetch 读取 SSE，完整调用参考 check-models.ts。每个 data 事件是 JSON，最后成功事件为 [DONE]。若正文后遇到 interrupted 或没有结束标记，丢弃本次预览，不申请自动续写。别把 HTTP 200 当成完整成功。

```text
POST /v1/preview
Authorization: Bearer <short-lived local token>
Content-Type: application/json

{"ticket":"T1","route":"fast"}

data: {"model":"desk-0.5b","attempt":1,"delta":"您好"}

data: [DONE]

```

预览只读，未持久化、不结算，也无法在首片前完成全篇质量检查。正式运行使用 POST /v1/runs。脚本两次提交 A 店 T2，共用 desk32-live。预期一份 review 草稿、一条 8 点流水。重复验收将复用这笔业务，模型输出文本无逐字保证。若出现 failed，先查 quality_rejected、执行代次与模型状态，修复后换一个新的验收编号测试，保留旧记录。

## 3. 故障演练

保持上一节 PowerShell 窗口与 $dc 数组。仅对自己的练习项目注入故障。优先让两个服务都健康后再开始。若中途关闭终端，先手动恢复暂停或停止的服务。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc stop small
try { node dist/check-models.js down }
finally { wsl -d Ubuntu-24.04 -- docker @dc start small }
Start-Sleep -Seconds 8
node dist/check-models.js recovered

wsl -d Ubuntu-24.04 -- docker @dc pause small
try { node dist/check-models.js timeout }
finally { wsl -d Ubuntu-24.04 -- docker @dc unpause small }
Start-Sleep -Seconds 8
node dist/check-models.js recovered
node dist/check-models.js cancel
Start-Sleep -Seconds 2
node dist/check-models.js busy
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=18 gateway worker
```

| 操作 | 验收证据 |
| --- | --- |
| 停止 small | 同一网关 id 的第一轮 unavailable，第二轮 desk-1.5b 成功 |
| 暂停 small | 仍有连接但持续没有正文，约 5 秒后转到大模型 |
| 恢复并等冷却 | fast 回到 desk-0.5b，尝试序号为 1 |
| 取消 | 客户端首片后断开，观察 cancelled 和槽释放。生成结束特别快时也可能先完成 |
| 突发 10 请求 | 观察成功、429 和等待超时的分布。六个名额并不保证全都按时完成 |

首片期限 5 秒，单次调用 9 秒，两轮共用 22 秒，外侧客户端 24 秒。失败先释放许可，再退避 60 至 149 毫秒，失败别名冷却 6 秒。已收到首片时只能报中断。要复现中途断流，可在另一窗口对正在流式输出的 large 执行 pause 并在超过单次截止后 unpause，或运行 router.test.ts 的分片中断用例。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc exec -T db psql -U postgres -d desk -c "SELECT tenant,id,points FROM ledger WHERE tenant='A' AND id='desk32-live';"
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=20 worker
wsl -d Ubuntu-24.04 -- docker @dc down
```

停止后保留卷。脚本只操作虚构工单，不向客户发消息。检查分片时不要把真实用户数据、令牌、提示内容或草稿写到共享日志。

## 4. 适用边界

当前两个 CPU 服务均使用 2048 上下文、一个并行槽和四线程。单机争用会影响首片耗时。单网关内存调度不能横跨多个网关副本；增加副本需拆分模型所有权或引入共享准入。内部服务间信任 Docker 网络。正式上线需要服务身份、TLS、每租户配额、严格的能力筛选、全链路超时和内容评估。模板与规则只为练习手册设计，人工审核不能省略。
