# 换货工单工作流

在仓库根目录使用 Node.js 26 运行。独立安装依赖，无需模型账户或数据库。测试覆盖真实 LangChain 工具循环和 LangGraph 状态图。FakeToolCallingModel 按预设选择工具，Map 模拟订单服务。

```sh
npm ci --prefix examples/workflow
npm run demo:workflow
npm run restart --prefix examples/workflow
npm test --prefix examples/workflow
```

- [workflow.ts](workflow.ts) 实现七个场景。审批和审批期间变更各有批准、拒绝两条路径。演示只使用合成订单，每次运行新建线程存储和订单表。
- [run.ts](run.ts) 读取父图检查点，输出暂停和结束时刻的累计调用数。网页不加载框架，直接读取 [静态记录](../../src/workflow-traces.json)。逻辑改动后用 `npm run export --prefix examples/workflow` 更新记录，审查差异并重新运行两套测试。
- [restart.ts](restart.ts) 让一个简化图在审核点暂停，把 MemorySaver 内部结构保存到自建临时文件，交给第二个进程恢复。只适用于锁定版本的受信本地实验。不要使用外部文件或把此方案当作数据库存储。
- [workflow.test.ts](workflow.test.ts) 检查分流、审批、失败恢复、合并和写单去重。生产还需持久化检查点、并发控制、真实授权、幂等存储和回执核对。

[学习路线](https://ai-chronicle-3tl.pages.dev/paths/#workflow) · [工作流实验室](https://ai-chronicle-3tl.pages.dev/workflow/)
