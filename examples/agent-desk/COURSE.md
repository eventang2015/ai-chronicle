# AI 演进志 · 46 节基础课

[打开课程](https://ai-chronicle-3tl.pages.dev/course/)　[手写实验](https://ai-chronicle-3tl.pages.dev/course/#v38)　[口述自测](https://ai-chronicle-3tl.pages.dev/course/interviews/)

按难度选择一条路径。网页使用固定样本和纯函数，所有交互均在浏览器内完成。需要真实模型时运行下方独立实验。示例用公开虚构工单，不连接云端 API。

## 路径一 · 只运行一个算法

从仓库根目录操作，使用 Node.js 26。两个参数分别为课程号、实验组号，均从 1 开始。

```powershell
npm run demo:course -- 08 1
npm run demo:course -- 08 2
npm run demo:course -- 08 3
npm run demo:course -- 12 4
npm run demo:course -- 46 1
```

对照 [play.ts](../../src/lessons/play.ts) 和每个课程页的源码。函数内部的下标从 0 开始。第 8 课第一、二组仅改 V，权重相同但混合值变化。第三组改 Q，权重才交换。第 12 课只保留累计概率达到 0.8 所需的候选。第 46 课第一组有一次越权，即使答对 19 条也不能通过。

## 路径二 · 在本机连接 MCP

从仓库根目录进入示例目录。安装依赖需要访问 npm，已装好对应版本可以跳过 npm ci。

```powershell
cd examples/agent-desk
npm ci
node course-mcp.mts
```

[完整源文件](course-mcp.mts) 用真实 SDK 的内存传输连接两端，走初始化、列出工具、校验输入和调用，期望 track 返回 T1 已签收。这里的订单是固定样本。练习时把调用参数改成 T2，观察输入结构不匹配时的错误。模拟实验与真实协议握手的分界见[第 24 课](https://ai-chronicle-3tl.pages.dev/course/mcp-pair/)。

## 路径三 · 四个本地模型

在 examples/agent-desk 目录运行。需要 WSL Docker、支持 Compose 的命令行与四份 GGUF，准备方式见 [GATEWAY.md](GATEWAY.md) 和 [KNOWLEDGE.md](KNOWLEDGE.md)。默认模型目录是仓库同级的 models，也可以通过 WSL 环境中的 DESK_MODELS 指定。文件名以 [compose.course.yaml](compose.course.yaml) 为准。模型以只读方式加载。第一次使用需要本地有 Node 26 和指定版本 llama.cpp 的镜像，或能正常从对应镜像库拉取。

```powershell
$dc = @("compose","-f","compose.course.yaml")
wsl -d Ubuntu-24.04 -- docker @dc config --quiet
try {
  wsl -d Ubuntu-24.04 -- docker @dc up -d small large embed rerank
  if ($LASTEXITCODE -ne 0) { throw "模型未能启动" }
  wsl -d Ubuntu-24.04 -- docker @dc run --rm --no-deps practice
  if ($LASTEXITCODE -ne 0) { throw "实验未通过，请检查模型和响应" }
} finally {
  wsl -d Ubuntu-24.04 -- docker @dc down
}
```

该项目独立于 Agent Desk 主栈，不需要数据库、JWT 配置或供应商密钥，不发布宿主端口。脚本等待健康检查，未就绪时检查 Docker 内存和权重文件名。可在停止服务前执行 `wsl -d Ubuntu-24.04 -- docker @dc logs --tail 20 embed` 查看加载信息。

逐行阅读 [course-models.mts](course-models.mts)。先看 0.5B 的两轮消息，再看查询前缀、512 维编码与余弦，最后把文档的关键词排名和向量排名融合，取前二交给重排，按原始下标取回文段，再用 1.5B 生成答案。样例只覆盖已知正例，程序断言来源必须是第 0 条。换问题时同步调整期待来源。若改成无答案样本，先添加拒答分支并跳过生成，别把“第一名”自动当成“有答案”。

一次本地实测，音箱换货页向量相似度约 0.748，重排第一名得分约 7.149。这两个数的量纲不同。1.5B 输出“需要提供外包装照片和购买凭证。”。0.5B 的第二轮没有遵守十字约束。练习时用 Array.from(answer).length 验证码点数，再设计一次有上限的修改或拒收。模型和运行环境变化可能影响结果。

## 结课练习

准备 10 条常见问题、5 条超出知识范围的问题、5 条需要拒绝访问的问题。冻结测试集，逐次只改变一个条件，记录候选、最终证据、回复、失败阶段和耗时。先比较无检索、自动检索和直接提供正确原文三组，再处理主要失败原因。第 46 课的示例门槛要求普通题至少 9 条正确、未知题至少 4 条正确拒答，隔离测试全部通过。小样本只供学习，不能代表生产质量。
