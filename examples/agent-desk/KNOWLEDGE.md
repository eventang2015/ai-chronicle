# Agent Desk v3.3 · 在 WSL Docker 运行企业知识库

[八组检索回放](https://ai-chronicle-3tl.pages.dev/enterprise-rag/) · [16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#enterprise-rag) · [接口定义](openapi.yaml)

## 1. 本机准备

使用 Node.js 26、WSL Ubuntu-24.04、已启动的 Docker Engine 和 Docker Compose v2 或更高版本。预留宿主机 127.0.0.1:3131，先停止占用这个端口的旧练习。静态网站与模型服务彼此独立。

按[模型网关手册](GATEWAY.md)准备 Qwen2.5 Instruct 0.5B 和 1.5B 的 Q4_K_M 文件。在仓库的同级 models 目录再放入下列两个第三方 GGUF 转换文件，保持文件名不变。四个文件均为只读挂载，可在 WSL 中用 DESK_MODELS 指定其他绝对目录。对照下载版本使用 Get-FileHash 检查 SHA256。模型文件不在 Git 中。

- [bge-small-zh-v1.5-f16.gguf](https://huggingface.co/CompendiumLabs/bge-small-zh-v1.5-gguf/blob/5bf683e6a1bd454bbb60ba051088c50731d63fcb/bge-small-zh-v1.5-f16.gguf) · [原模型](https://huggingface.co/BAAI/bge-small-zh-v1.5) · `ab9b81d9cd329c712eee379cf0068eabe6a5e2a01d0def61535eba9384085e2c`
- [bge-reranker-base-Q4_K_M.gguf](https://huggingface.co/sinjab/bge-reranker-base-Q4_K_M-GGUF/blob/f32c8bf1390fddd7cf2dc1830c598dbc5700c8ea/bge-reranker-base-Q4_K_M.gguf) · [原模型](https://huggingface.co/BAAI/bge-reranker-base) · `954e09a08ae26f39497aad78ede79349dd2097cd7887dc68124df9dc6e8d1ac6`

## 2. 先用公开样例验收

从仓库根目录在 PowerShell 逐行运行，任何步骤失败先停下检查。复用已有的 .env.desk31 和 .env.desk31.key，setup:rag 单独创建 .env.rag33。配置、密钥和数据库卷只保留在本机。三个编排文件以最后一份的项目名 chronicle-desk33 建立独立环境，不能复用早期 PostgreSQL 数据卷。初始化 SQL 只在空卷执行。

```powershell
cd examples/agent-desk
npm ci
npm test
if (!(Test-Path .env.desk31)) { npm run setup:secure }
npm run setup:rag
$dc = @("compose","--env-file",".env.desk31","--env-file",".env.rag33","-f","compose.secure.yaml","-f","compose.gateway.yaml","-f","compose.rag.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
wsl -d Ubuntu-24.04 -- docker @dc build api
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait db redis embed rerank small large
wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps indexer
wsl -d Ubuntu-24.04 -- docker @dc up -d --wait --no-build --scale worker=2
npm run smoke:rag
wsl -d Ubuntu-24.04 -- docker @dc exec -T api node dist/evaluate.js
```

首次启动等模型装载完毕再运行 indexer。若嵌入调用失败，先检查文件名、挂载、容器日志和可用内存。重试相同导入可复用已发布快照。两个门店按顺序各自提交，启动全部服务前确认两店都已导入。更改 TypeScript 后重新 build api 并重建相关服务。

```powershell
wsl -d Ubuntu-24.04 -- docker @dc ps
wsl -d Ubuntu-24.04 -- docker @dc logs --tail=20 embed rerank gateway worker
```

### 从输入追到结算

1. [documents.ts](src/documents.ts) 提取文件、标题层级与段落首行，正文最多 140 个 Unicode 码点，长段回看句末并重叠 18 个码点。[import-kb.ts](src/import-kb.ts) 在事务外获取向量，以专用导入角色在事务内切换快照。[knowledge.sql](knowledge.sql) 提供 vector(512)、GIN、行级策略与固定工单版本的触发器。
2. [check-rag.ts](src/check-rag.ts) 展示本地签发测试 JWT 和三类 HTTP 请求。坐席或审核员以 Bearer 身份 POST /v1/knowledge/search，发送 `{"question":"破损退换"}`。门店从认证身份取得，额外 tenant 字段返回 400。核对响应的 version、evidence 和 abstained。A 店需要照片与购买凭证，B 店需要带商品和收货标签。B 店查询 Redis 时应拒答。
3. [retrieval.ts](src/retrieval.ts) 在同一版本内执行余弦距离精排与中文二元组全文检索，各取八条。按倒数排名融合取六条交给 [encoders.ts](src/encoders.ts) 的交叉编码器。[context.ts](src/context.ts) 与网页共用，按绝对分、相对分差或显式编号覆盖筛选完整段落。阈值 -2 与 220 个 UTF-16 码元是这套样例的默认参数。
4. POST /v1/preview 发送 `{"ticket":"T1","route":"fast"}`，再换 quality。按 X-Knowledge-Snapshot 与 X-Knowledge-Refs 核对版本和来源，后者需先 decodeURIComponent 再 JSON.parse。两次应分别读到 desk-0.5b、desk-1.5b 和流结束标志。证据不足时预览返回 422。
5. POST /v1/runs 用相同 Idempotency-Key 提交 T2 两次。GET /v1/runs/rag33-proof 应进入 review，扣 8 点一次，引用 returns.md#2。重跑脚本会复用已有工单。若验证新版本，换用新的业务键。Worker 从入队时固定的快照读取，草稿、引用和账本在同一事务落库。质量检查只覆盖样例中的有限规则，始终需要人工复核。

### 回归结果如何读

[evaluate.ts](src/evaluate.ts) 用 22 道可答题和 6 道无答案题逐层比较，标注绑定到公开快照。更换语料后必须重新标注。每题按前 3 条计算，最终组装最多两条。

| 阶段 | 宏平均 Recall@3 | MRR@3 | Hit@3 |
|---|---:|---:|---:|
| 关键词 | 0.8636 | 0.8409 | 0.8636 |
| 向量 | 1 | 1 | 1 |
| RRF 前三 | 1 | 1 | 1 |
| 重排前三 | 1 | 1 | 1 |
| 最终上下文 | 1 | 1 | 1 |

联调时最终选中 26 段，其中 24 段符合标注，微平均精度 92.31%。无答案题 6/6 拒答。双编号原先因分差大于 2 丢失第二段，保留显式编号并检查全覆盖后修复。样例参与过调参，既不能证明重排有额外收益，也不能推断生成准确率。硬件与推理版本变化可能影响临界分数。

## 3. 只读挂载自己的语料

先在独立测试项目使用获准的脱敏副本。将可见范围相同的文本放在仓库外，例如 /mnt/e/approved-kb/A/，只挂载专用导入根目录。选择 A 将全量替换 A 的活动语料，B 不变。下例第二条命令用于回退，验收完私有副本再执行。

```powershell
wsl -d Ubuntu-24.04 --exec env DESK_KB=/mnt/e/approved-kb docker @dc run --rm --no-deps indexer node dist/import-kb.js A
# 回到公开样例
wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps indexer node dist/import-kb.js A
```

- 直接放普通 UTF-8 .md 和 .txt。不要放子目录、链接、二进制文件或未闭合围栏。隐藏文件忽略。单文件至多 1 MiB，每店最多 2000 个片段。解析器只提取简单标题和文本段落，跳过 Markdown 围栏代码。PDF、Office 或扫描件须先转换并校对。
- 重导同一内容的 embedded 应为 0。为复现实验，可先暂停 worker、用新幂等键提交 T1、导入另一份 A 店资料、恢复 worker。比较旧工单 snapshot 与新搜索 version，旧工单仍应引用旧版。变更编码器、前缀或池化时同步修改 encoder 版本并重建索引，保留处理旧任务所需的兼容服务。
- 同店成员可查询整库。仅导入可信且可向全店公开的材料。导入器能访问两个租户，限定给管理员使用。旧版本、引用正文和草稿仍留在数据库，切回样例不会擦除。禁止把私有资料、日志、向量、快照或回放提交到公开仓库。正式使用前补齐文档级授权、删除与备份策略、提示注入防护及独立评测。

## 4. 停止并保留卷

```powershell
wsl -d Ubuntu-24.04 -- docker @dc down
```

## 公开夹具与出处

两店售后制度均为虚构练习。[operations.md](knowledge/A/operations.md) 为下列官方资料的中文摘要，按片段编号排列。

1. [Redis EXPIRE](https://redis.io/docs/latest/commands/expire/)
2. [Compose 启动顺序](https://docs.docker.com/compose/how-tos/startup-order/)
3. [PostgreSQL 行级安全](https://www.postgresql.org/docs/16/ddl-rowsecurity.html)
4. [pgvector 距离运算](https://github.com/pgvector/pgvector)
5. [PostgreSQL 全文索引](https://www.postgresql.org/docs/16/textsearch-indexes.html)
