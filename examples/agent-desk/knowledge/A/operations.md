# 内部技术支持笔记

## Redis EXPIRE

Redis 的 EXPIRE 命令按秒为键设置过期时间。对已有超时的键再次调用可以更新剩余寿命。PERSIST 用于移除过期设置。

## Docker Compose 启动顺序

服务启动不代表数据库已可接受连接。在 depends_on 中声明 service_healthy 并给数据库配置 healthcheck，可以让依赖方等到健康检查通过再启动。

## PostgreSQL 行级安全

PostgreSQL 启用行级安全 RLS 后，普通角色需要匹配策略才能访问数据行。表所有者通常可以绕过行策略，业务查询应使用受限账号。

## pgvector 余弦距离

pgvector 的向量运算符 <=> 表示余弦距离。按距离升序选择最近邻，余弦相似度等于一减去该距离。

## PostgreSQL 全文搜索

PostgreSQL 全文检索常用 GIN 倒排索引。索引记录词项对应的数据行，查询用词项定位候选，再由排名函数打分。
