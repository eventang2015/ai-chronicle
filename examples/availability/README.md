# v2.8 · 跨区域容灾与调度练习

使用 Node.js 26，在仓库根目录运行。无需连接任何外部模型、发券平台或数据库。

```sh
npm run demo:availability
node examples/availability/server.ts
```

第一条命令运行后退出，第二条启动本地演练服务。访问 [本机测算结果](http://127.0.0.1:8080/plan)，按 Ctrl+C 触发排空。

可单独执行 `node examples/availability/smoke.mjs`，程序会在回环地址的临时端口验证三类探针、排空期间拒绝新工作、已接收请求正常完成和服务退出。

## 三个可复现的实验

1. [demo.ts](demo.ts) 假设主区写入已隔离且券中心已确认发券。SQLite 以一个权威数据库模拟租约和事务收件箱。在登记与写发件箱之间主动抛错，核对回滚。随后用同一操作号提交 8、8、9 点，分别得到成功、重复与冲突，账本最终为 8，待发事件为一条。
2. 同一程序生成 1,000,000 个到期任务编号，轮流从 64 个虚拟分片每次领取最多 250 个。使用位标记逐一核对唯一性，共 4,032 个非空批次。它验证的是单进程分配逻辑，没有实际发出一百万个请求。并发领取需要额外的租约和存储层条件更新。
3. [server.ts](server.ts) 复用[网页公式](../../src/availability.ts)。初始化仅加载本地模块，监听后即可响应 /startup 和 /live。/plan 延迟半秒模拟在途请求。收到 SIGTERM 或 SIGINT 后，/ready 和新工作返回 503，1.5 秒后停止监听，最多等待 20 秒再关闭存量连接。此服务只演示 HTTP 排空，队列 Worker 另需停止领取和保存检查点。

## 在独立的练习集群验证

示例为无状态测算服务。先检查当前 kubectl 上下文、选择独立练习命名空间并确认节点有 topology.kubernetes.io/zone 标签。若只有一个域，不会获得跨区容灾能力。没有合格节点时 Pod 可能一直 Pending。

```sh
docker build -f examples/availability/Dockerfile -t chronicle-drill:v2.8 .
kubectl get nodes -L topology.kubernetes.io/zone
```

将本地镜像导入每个练习节点的容器运行时，或改用自己可访问的完整镜像地址并同步修改 [k8s.yaml](k8s.yaml)。以下命令假设专用命名空间 chronicle-lab 已存在。

```sh
kubectl -n chronicle-lab apply --dry-run=server -f examples/availability/k8s.yaml
kubectl -n chronicle-lab apply -f examples/availability/k8s.yaml
kubectl -n chronicle-lab rollout status deployment/chronicle-drill
kubectl -n chronicle-lab get pods -l app=chronicle-drill -o wide
kubectl -n chronicle-lab get endpointslices -l kubernetes.io/service-name=chronicle-drill
kubectl -n chronicle-lab get pdb chronicle-drill
kubectl -n chronicle-lab port-forward service/chronicle-drill 8080:80
```

通过 /plan 检查返回值。端口转发只连接选定的 Pod，无法证明负载均衡。观察演练命名空间滚动更新时的副本和端点变化，核对旧实例的在途请求与新请求。PDB 约束自愿驱逐，滚动更新另由 Deployment 控制。清单不安装指标适配器或 HPA。

公式假设接管时已有一百万张待处理摘要，入口流量与服务能力保持稳定。95 秒接管与 1,000 秒清空是条件推算。真实区域隔离、数据恢复、外部操作确认、节点调度及端到端吞吐均需在独立环境演练。
