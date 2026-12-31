# AI演进志 · AI Chronicle

从 ELIZA 到托管智能体，沿着时间线追问一项技术为什么出现、解决了什么问题、还留下哪些局限。适合希望系统学习 AI 应用工程的开发者，也可以按问题做面试复习。

[56 天 AI 学习计划](https://ai-chronicle-3tl.pages.dev/plan/) · 从“我的学习”打开第一个未完成的任务或接着上一天。每天约一小时，另有 30–60 分钟可选练习。课程与实验记录会在任务中显示，打卡和短课掌握分开确认。按周跳读、补签、撤销和结课自评均在浏览器本地完成。切换设备请先导出 JSON，导入时已有记录以目标设备为准，复盘笔记也会包含在文件中。

[v4.5 八阶段主线](https://ai-chronicle-3tl.pages.dev/paths/) · [我的学习](https://ai-chronicle-3tl.pages.dev/me/) · [六个原理实验](https://ai-chronicle-3tl.pages.dev/principles/attention/)

主线以只读售后助手为例，支持按必学专题阅读、继续上次小节和错题回练。全站搜索覆盖课程、专题、路线与实验。核心实验均在浏览器运行，进度保存在本机。跨设备时先导出进度文件，在新设备上导入，已有标记以目标设备为准，收藏合并。浏览器清理站点数据会删除未备份记录。

[v4.1 大白话与学习路线](https://ai-chronicle-3tl.pages.dev/paths/)　369 篇技术专题都配有独立的生活情景和技术解释，73 篇另附随堂自测。34 条路线按 6 个学习方向分组。专题已读状态跨路线复用，基础课的掌握与复习标记独立保存。

[v4.0 基础与实验 46 课](https://ai-chronicle-3tl.pages.dev/course/) · [本地四模型与 MCP 实验](examples/agent-desk/COURSE.md) · 在仓库根目录使用 Node 26 执行 `npm run demo:course -- 08 2`，复现第 8 课第 2 组。

[Agent Desk 项目实战](https://ai-chronicle-3tl.pages.dev/project/) · [高并发性能实验室](https://ai-chronicle-3tl.pages.dev/performance/) · [跨区容灾实验室](https://ai-chronicle-3tl.pages.dev/availability/) · [企业 Agent 平台实验室](https://ai-chronicle-3tl.pages.dev/platform/) · [Coding Agent 实验室](https://ai-chronicle-3tl.pages.dev/coding/) · [记忆与长任务实验室](https://ai-chronicle-3tl.pages.dev/continuity/) · [多模态工程实验室](https://ai-chronicle-3tl.pages.dev/multimodal/) · [训练与微调实验室](https://ai-chronicle-3tl.pages.dev/training/) · [GPU 容量实验室](https://ai-chronicle-3tl.pages.dev/capacity/) · [AI 安全实验室](https://ai-chronicle-3tl.pages.dev/security/) · [LLMOps 发布实验室](https://ai-chronicle-3tl.pages.dev/llmops/) · [工作流实验室](https://ai-chronicle-3tl.pages.dev/workflow/) · [多智能体协作实验室](https://ai-chronicle-3tl.pages.dev/coordination/) · [提示词与 Harness 实验室](https://ai-chronicle-3tl.pages.dev/workbench/) · [企业知识库实验室](https://ai-chronicle-3tl.pages.dev/knowledge/) · [AI 高可用演练](https://ai-chronicle-3tl.pages.dev/reliability/) · [Agent 工程实战](https://ai-chronicle-3tl.pages.dev/agent/) · [推理实验室](https://ai-chronicle-3tl.pages.dev/lab/) · [在线阅读](https://ai-chronicle-3tl.pages.dev/) · [学习路线](https://ai-chronicle-3tl.pages.dev/paths/) · [技术图谱](https://ai-chronicle-3tl.pages.dev/graph/)

![AI演进志首页与交互时间线](docs/cover.png)

## 从哪里开始

- **时间线**　滑动或点击年份浏览里程碑，切换到「全部」查看 369 个技术节点。支持左右方向键和触屏滑动。
- **学习路线**　28 条路线按业务问题组织。点击步骤序号或文章末尾的「标为已读」保存进度。再次打开路线会提示第一篇未读文章，末尾有场景自测。
- **技术索引和图谱**　按 Ctrl + K 全文搜索，或围绕某个节点查看关联技术。图谱连线只表示关联阅读。
- **专题**　每篇包含背景、原理、业务场景、TypeScript 示例和输出、取舍、演进、思考题与原始资料。时间指所引用的代表事件，早期研究和首次产品发布分开标注。
- **Agent 工程实战**　用同一张订单演练正常改址、跨租户拒绝、物流超时、审批后封箱、回执丢失与双执行器接管。可以拒绝提案、回看步骤，比较原编号查询和同号重投。
- **推理实验室**　调整并发位置、输入预算、草稿长度和模型路由阈值。所有计算在浏览器中完成，数据只用于教学。
- **未来观察**　单列可检验的趋势假设，和时间线里的历史记录分开阅读。

Astro 生成静态页面，React 负责交互，Canvas 绘制原理示意。示例使用预设数据，无需模型服务、账号或 API 密钥。主题、收藏与学习进度仅保存在当前浏览器。

## 本地使用

开发环境使用 Node.js 26 和 npm 11。在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

默认地址是 http://127.0.0.1:4321/ 。可以直接打开 `/paths/#recovery` 阅读长任务恢复路线，或访问 `/technology/rag/` 和 `/graph/#rag` 对照专题与图谱。

| 命令 | 用途 |
| --- | --- |
| `npm run check` | 校验专题结构、链接、学习路线与自测，执行示例，生成索引并检查组件类型 |
| `npm run build` | 完成校验并输出静态站点到 `dist/` |
| `npm run preview` | 在本机预览构建结果 |

## Agent Desk 双模型网关

[v3.6 统一模型网关](https://ai-chronicle-3tl.pages.dev/unified/)用一张售后单回放 Token 预留、流中断和降级。[18 步路线](https://ai-chronicle-3tl.pages.dev/paths/#unified)串联生成、向量与重排的可替换适配器。[本地联调手册](examples/agent-desk/UNIFIED.md)提供四模型复现与并发演练，默认无需云端密钥。

[v3.5 LangGraph 实验室](https://ai-chronicle-3tl.pages.dev/graph-lab/)通过[16 步路线](https://ai-chronicle-3tl.pages.dev/paths/#desk-graph)比较手写状态机和图编排。按[本地复现手册](examples/agent-desk/GRAPH.md)运行 PostgreSQL 检查点、MCP、RAG、模型网关、审批中断与回执恢复。

[v3.4 工具实验室](https://ai-chronicle-3tl.pages.dev/tool-lab/)提供可操作的审批与恢复回放。按[18 步路线](https://ai-chronicle-3tl.pages.dev/paths/#tool-flow)和[本地联调手册](examples/agent-desk/TOOLS.md)运行真实 MCP 工具、双模型选路和故障演练。[模型接口对照](examples/model-ports.ts)与测试在离线环境比较三种模型布局。

[v3.3 企业知识库](https://ai-chronicle-3tl.pages.dev/enterprise-rag/)提供八组本地检索回放与[16 步路线](https://ai-chronicle-3tl.pages.dev/paths/#enterprise-rag)。按[联调手册](examples/agent-desk/KNOWLEDGE.md)在 WSL Docker 运行 pgvector、BGE 嵌入与重排、Qwen 双模型和 28 条评测。公开库只包含虚构售后制度和官方文档摘要，私有目录从工程外只读挂载。

[网关实验室](https://ai-chronicle-3tl.pages.dev/gateway/)与[学习路线](https://ai-chronicle-3tl.pages.dev/paths/#gateway)展示 Qwen2.5 双模型路由、并发控制、流式推理和故障恢复。[WSL Docker 手册](examples/agent-desk/GATEWAY.md)使用仓库外的本地 GGUF。静态页面不请求模型，不发布权重。

## Agent Desk 生产化改造

[生产化工作台](https://ai-chronicle-3tl.pages.dev/production/)与 [14 步路线](https://ai-chronicle-3tl.pages.dev/paths/#desk-live)串联 JWT、成员撤权、PostgreSQL 行安全、Redis、BullMQ 和多进程核账。[本地部署与验收手册](examples/agent-desk/PRODUCTION.md)使用独立 Compose 项目和 3131 端口。示例只在本机处理虚构数据。

## 企业级 AI Agent 平台项目实战

[22 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#project)沿一张售后工单讲解需求、架构、数据库、API、模块实现、故障测试和运维。[项目工作台](https://ai-chronicle-3tl.pages.dev/project/)提供交互架构图和源码。网页不请求后端。

[独立 NestJS 项目](examples/agent-desk)在 Node.js 26 下使用 `npm ci --prefix examples/agent-desk`、`npm run demo:project` 和 `npm test --prefix examples/agent-desk`。默认使用 PGlite 和进程内分派，另附 PostgreSQL、Redis、BullMQ 的 Compose 练习。仅限本地使用，内置的角色选择器没有真实认证。模型与发送均不调用外部系统。

## 高并发与性能优化

[22 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#performance)以午间客服高峰串起容量估算、开放式压测、Node.js 热点、多级缓存、PostgreSQL、异步背压和 Token 吞吐。[性能实验室](https://ai-chronicle-3tl.pages.dev/performance/)按虚拟时间模拟同一批工单的排队、拒绝和费用。

仓库根目录使用 Node.js 26 运行 `npm run demo:performance`，复算模拟结果并运行进程内计时实验。[本地示例](examples/performance)另有同键合并测试和可选的 PostgreSQL 游标分页练习。网站不访问模型或外部压测目标。

## 分布式架构与高可用

[22 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#availability)用发券和摘要任务讲解 2PC、Saga、事务收件箱、消息顺序、服务治理、Kubernetes 发布、百万任务调度与跨区域恢复。[跨区容灾实验室](https://ai-chronicle-3tl.pages.dev/availability/)演示写入隔离、恢复点与追平时间。

在仓库根目录使用 Node.js 26 运行 `npm run demo:availability`，验证本地 SQLite 事务及一百万个合成任务的分片领取。[示例目录](examples/availability)附带可运行的服务、镜像构建文件与 Kubernetes 清单。模拟不代表生产吞吐。

## 企业级 AI Agent 平台架构

[22 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#platform)从两家门店的售后工单讲解多租户、Agent 注册、工具市场、权限、模型网关、知识库、工作流、调度与计费。[平台实验室](https://ai-chronicle-3tl.pages.dev/platform/)逐步展示版本、授权和余额如何变化。

在仓库根目录使用 Node.js 26 运行 `npm ci --prefix examples/platform`、`npm run demo:platform` 和 `npm test --prefix examples/platform`。独立的 [NestJS 练习](examples/platform)默认使用 PGlite、单消费者内存队列和固定模型结果，另附 PostgreSQL 与 Redis Streams 适配器。静态站构建无需安装示例依赖。

## AI Coding Agent 与 Harness Engineering

[21 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#coding)覆盖仓库理解、AST、LSP、代码索引、上下文选择、补丁、沙箱、回归测试和长时编程。[在线实验室](https://ai-chronicle-3tl.pages.dev/coding/)按固定规则重放多个修复场景，比较局部测试与完整验收。

在仓库根目录用 Node.js 26 安装锁定依赖后运行 `npm run demo:coding`。[TypeScript 程序](examples/coding-agent/agent.ts)在本机创建独立的临时练习，使用编译器追踪别名、定位返回表达式，依据实际测试结果选择两轮修改。输出失败编号与差异后清理本次练习。仅运行内置受信样例，不支持任意项目或外部补丁。临时目录和子进程不构成安全沙箱。网页与终端共享[规则与断言数据](src/coding.ts)，均无需模型或 API 密钥。

## Agent 记忆系统与长期任务工程

[20 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#continuity)从工作区、情景、语义和程序性记忆，走到跨会话恢复、去重与持续学习。[交互实验室](https://ai-chronicle-3tl.pages.dev/continuity/)演算两种时间条件、撤回后的旧写入和回执丢失，不调用模型或预约服务。

使用 Node.js 26 在根目录运行 `npm run demo:continuity`。先运行[网页同款逻辑](src/continuity.ts)，再运行[本地 SQLite 跨进程演练](scripts/resume-sqlite.ts)。后者在临时目录用两个独立库模拟工作流和预约方。写入进程中断后，由新进程读取原意图并按原业务编号恢复。示例只使用虚构数据，结束后清理本次临时文件。用 `node --test scripts/continuity.test.mjs` 检查网页逻辑和文章示例。

## 多模态 AI 工程

[18 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#multimodal)串起视觉语言模型、OCR、单据理解、图像生成、视频、多模态检索和语音 Agent。[交互实验室](https://ai-chronicle-3tl.pages.dev/multimodal/)用一张虚构报修单演示短事件抽帧、证据冲突、手册筛选和打断恢复。识别结果和检索候选为教学数据，不采集音视频，不使用真实模型。

使用 Node.js 26 运行 `npm run demo:multimodal` 查看场景结果。网页和终端共用 [TypeScript 实现](src/multimodal.ts)，执行 `node --test scripts/multimodal.test.mjs` 可复核边界与示例。

## 大模型训练与微调工程

[16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#training)覆盖预训练、数据、SFT、LoRA、QLoRA、RLHF、DPO、蒸馏与微调验收。用 Node.js 26 运行 `npm run demo:training` 对照售后政策变化、错误示范和证据缺失。网页和终端使用同一份 [TypeScript 教学代码](src/training.ts)，[测试](scripts/training.test.mjs)会校验梯度、逐单输出和参数量。

实验对 3×8 的固定分类层做低秩更新，使用合成字段和规则查询模拟业务流程。没有语言模型训练、向量检索、真实订单或网络请求。样本与得分仅用于教学。

## AI 基础设施与推理工程

[16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#capacity)从矩阵计算讲到单卡预算、模型部署、压测和多模型架构。Node.js 26 执行 `npm run demo:capacity` 可查看五种教学配置、两组性能样本和离线流式解析。网页使用 [TypeScript 估算器](src/capacity.ts)，不访问本机服务。数据均为模拟，不能代替硬件实测。

[本地客户端](scripts/inference-client.ts) 不带参数时仅回放内置数据。若已自行启动示例服务，可从仓库根目录执行 `node scripts/inference-client.ts ollama` 或 `node scripts/inference-client.ts vllm`。两者分别访问本机 11434 和 8000 端口。具体模型和启动命令见 [Ollama](https://ai-chronicle-3tl.pages.dev/technology/ollama/) 与 [vLLM](https://ai-chronicle-3tl.pages.dev/technology/vllm/)。

## AI 应用安全工程

[16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#security)围绕企业报销助手串起数据隔离、提示词安全、工具授权、沙箱准入与审计治理。用 Node.js 26 运行 `npm run demo:security` 查看九种送审结果。网页和终端共用 [TypeScript 模拟器](src/security.ts)，[回归测试](scripts/security.test.mjs)覆盖 2048 种条件组合。示例使用合成数据，不调用模型、数据库、外部工具或真实沙箱。

## AI 应用工程化与 LLMOps

[16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#llmops)围绕开票助手讲解模型评估、Agent 轨迹、版本清单、可观测性、单位成功成本、灰度与反馈。Node.js 26 下运行 `npm run demo:llmops`，可查看七种发布判断与慢请求时间轴。网页与命令行共用 [TypeScript 逻辑](src/llmops.ts)，[回归测试](scripts/llmops.test.mjs)随站点构建执行。数据、计费与模型行为均为确定性教学模拟，不调用真实服务。

## LangChain、LangGraph 与 Agent 工作流

[16 步学习路线](https://ai-chronicle-3tl.pages.dev/paths/#workflow)围绕售后换货讲解工具循环、状态合并、条件路由、审批与故障恢复。网页只回放框架运行产生的静态记录。可在 Node.js 26 下从根目录运行 `npm ci --prefix examples/workflow` 和 `npm run demo:workflow`。详见[独立示例与重启实验](examples/workflow/README.md)。

## MCP、A2A 与多智能体协作

[学习路线](https://ai-chronicle-3tl.pages.dev/paths/#coordination)从协议报文讲到任务委派、并行汇合和补偿事务。在 Node.js 26 下运行 `npm run demo:coordination`，查看 8 种采购场景的状态、草稿数量和预算预留。网页和终端共用 [TypeScript 编排逻辑](src/coordination.ts)，[回归测试](scripts/coordination.test.mjs)随生产构建执行。

教学报文采用 MCP 2026-07-28 和 A2A 1.0 JSON-RPC 绑定。案例使用固定的本地数据，不连接模型、外部协议服务或真实采购系统。

## 提示词、上下文与 Harness Engineering

[学习路线](https://ai-chronicle-3tl.pages.dev/paths/#harness-lab)用会议室预约串联任务契约、提示优化、记忆管理、工具调用与执行验收。使用 Node.js 26 运行 `npm run demo:workbench`，对照五组配置和七个业务场景。网页和脚本共用 [TypeScript 运行器](src/workbench.ts)，[测试用例](scripts/workbench.test.mjs)随生产构建执行。

输入字段预先标注，模型提案由确定性分支模拟。上下文成本使用教学单位，没有连接模型或实际会议室服务。分数仅代表虚构样本的执行结果。

## RAG 工程与企业知识库

[学习路线](https://ai-chronicle-3tl.pages.dev/paths/#knowledge)从文档解析、分块和索引发布讲到混合检索、重排、引用及评估。用 Node.js 26 运行 `npm run demo:knowledge`，在终端比较七道题的候选、上下文和引用。网页与脚本共用 [TypeScript 检索实现](src/knowledge.ts)，[回归测试](scripts/knowledge.test.mjs)随构建执行。

示例使用虚构的差旅资料、本地词典、二值概念向量和确定性重排规则。全部语料随静态页面发布，角色过滤只用于教学。无真实模型或外部数据库，不能用来存放或保护企业数据。

## 生产架构与高可用

从 [AI 高可用路线](https://ai-chronicle-3tl.pages.dev/paths/#resilience) 阅读九篇专题。使用 Node.js 26 执行 `npm run demo:resilience`，在终端对比正常流量、瞬时洪峰、主模型故障、慢响应、主备共同故障与流式中断。网页和命令行共用 [TypeScript 离散事件模拟器](src/resilience.ts)。

`npm test` 包含[故障回归测试](scripts/resilience.test.mjs)，覆盖所有可选策略组合。模拟时间、限额与服务耗时只用于教学，没有连接真实模型、共享存储或监控后台。

## Agent 工程实战

在 Node.js 26 下运行 `npm run demo:agent`，查看六个场景的状态轨迹。用 `npm test` 运行回归测试。网页和命令行共用 [TypeScript 示例](src/agent-case.ts)，[测试用例](scripts/agent.test.mjs) 包括过期版本、载荷冲突、权限撤销、重复提交和旧执行器的迟到结果。可以在 `/paths/#desk-live` 逐篇学习。

示例在进程内按顺序模拟故障和恢复，不访问真实订单、模型或数据库。实际部署业务服务时需要独立的认证授权、持久化工作流、事务与唯一约束。

## 自动部署

Cloudflare Pages 已连接本仓库。推送到 `main` 后，Cloudflare 会在仓库根目录执行 `npm run build`，构建成功后自动将 `dist/` 发布到[正式站点](https://ai-chronicle-3tl.pages.dev/)。无需提交构建产物。可在 Pages 项目的 Deployments 页面按提交号查看构建日志。

推理实验的计算逻辑在 [inference.ts](src/inference.ts)，专题关联在 [experiments.ts](src/experiments.ts)。使用 Node.js 26 运行 `npm test` 检查模拟边界。

## 增加一个专题

1. 参考 [RAG](src/content/rag.mdx)，在 `src/content/` 新建与 id 同名的 MDX 文件。元数据每行一个 JSON 值。日期用 YYYY-MM，事件类型用 kind，source 指向第一手资料。可用 further 补充一组标题与网址。
2. 沿用六个二级标题，在「后续演进」中链接相关专题，末尾写一个可展开的「想一想」。将关联节点的 id 放入 related。
3. 首个 ts 代码块应自包含、确定且无外部依赖。用 console.log 输出可序列化的结果，并在代码块下方加入 `<ExampleOutput topic="专题id" />` 和结果解读。构建会执行这些代码，合并外部投稿前请审查 MDX、示例和脚本。
4. 将专题加入 [学习路线](src/paths.json)，给出在该步骤要解决的具体问题。自测题的 correct 从 0 开始计数。重复引用同一专题会共享已读状态。
5. 修改元数据后运行 `npm run check` 或重启开发服务，再运行 `npm run build`。自动生成的 `src/records.json`、`src/samples.json` 不提交。

精选里程碑由 [data.ts](src/data.ts) 维护，原理动画在 [Figure.tsx](src/components/Figure.tsx)，分步演示在 [Lab.tsx](src/components/Lab.tsx)，趋势假设在 [future.astro](src/pages/future.astro)。

## 维护大白话和学习路线

- 在 `src/plain.json` 以专题 id 为键，依序写生活例子、对应机制。可再补一对问题和答案。原专题正文保存在 `src/content/`。
- `src/study-plan.json` 维护路线的分组和阅读次序。每条路线引用一节先修课并给出可操作的学习目标。路线本身和自测仍由 `src/paths.json` 提供。
- `npm run check` 核对内容绑定、去重和先修课。`npm run build` 还会在静态输出中逐页查验例子、原理、自测与课程链接。
