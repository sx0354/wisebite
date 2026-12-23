# 数据库初始化脚本（DBinit）

适用于「吃什么-知食AI管家」本期数据库：**CloudBase PostgreSQL 微型规格实例**（环境 `env-d2gnfannv88df6587`）。

> 目录定位：本目录位于项目总目录 `D:\TigPrograms\WiseBite\DBinit`，专门存放数据库初始化脚本（`init\*.sql`）与数据文件（`seeds\*.sql`）。

## 一、适用场景与重要约束

- 本期为**微型规格**：共享 0.5 核 1 GiB、存储上限 500 MB、按实际使用计量；控制台**不提供**内网/公网连接地址、安全组与 SSL。
- 因此本目录脚本**不依赖** `DATABASE_URL`、host/port、账号密码；DDL 由管理面执行，业务侧统一经服务端 API Key（`service_role`）通过 SDK / HTTP API 网关访问，不创建客户端 DML 权限。
- 存储达到 500 MB 会进入只读，需在接近上限前升级标准规格；升级后本目录脚本与网关地址均无需改动（见概要设计 9.14）。
- 本期自建 CloudBaseCheckpointer，状态写入 `agent_sessions.context_summary`（checkpoint / metadata / writes），不另建 `checkpoint` schema，不在本脚本链内。

## 二、目录结构

```
DBinit/
├── init/                          # 建表脚本，按编号顺序执行
│   ├── 001_extensions.sql         # pgcrypto、pg_trgm 扩展；本期不启用 RLS
│   ├── 002_families_members.sql   # 家庭、成员、加入申请
│   ├── 003_health.sql             # 健康事件/事实、测量、忌口约束、短期状态
│   ├── 004_rules_knowledge.sql    # 饮食规则快照、食物成分、地域画像
│   ├── 005_agent_sessions.sql     # Agent 会话、推荐日志、候选缓存、会话摘要
│   ├── 006_reminders_followup.sql # 提醒任务/记录、跟进任务
│   ├── 007_plans_menu.sql         # 计划、计划日志、预排、推送、菜品、菜单历史、反馈、外卖占位
│   ├── 008_points.sql             # 家庭积分账户、流水、邀请关系
│   ├── 009_admin_ops.sql          # 功能开关、管理员、审计日志、客服工单
│   └── 010_verify.sql             # 只读核验：表数量、字段、索引与种子数据
├── seeds/                         # 种子数据（仅公共字典，不含业务数据）
│   ├── 001_nutrition_foods.sql    # 食物成分字典
│   ├── 002_region_profiles.sql    # 地域饮食画像
│   └── 003_diet_templates.sql     # 饮食计划模板 + 功能开关
└── README.md
```

合计 **34 张物理表**（27 张核心业务表，含 `push_subscriptions` + 3 张积分记账表 + 4 张运营配置表）；本期**不启用数据库 RLS**，家庭隔离由服务端显式 `family_id` 过滤保证。

## 三、执行方式（二选一）

### 方式 A：控制台 SQL 编辑器（推荐，可整段执行）

1. 打开腾讯云侧云开发控制台：`https://tcb.cloud.tencent.com/dev` → 选择环境 → **PostgreSQL 数据库 → SQL 编辑器**。
   - 注意：微信开发者工具内置云开发控制台不展示 PG，必须用腾讯云侧控制台。
2. 按文件名顺序打开 `init/001` ~ `init/010`，将脚本整段粘贴执行；全部成功后执行 `seeds/` 下三个脚本。
3. 每次执行后确认返回成功；任一步失败立即停止，不要跳过。
4. 最后执行 `init/010_verify.sql`，确认：27 张业务表、3 张积分记账表、4 张运营配置表齐全，索引与种子数据符合预期；不要执行任何 `GRANT ... TO anon/authenticated` 或 RLS Policy 语句。

### 方式 B：云 API ExecutePGSql（适合自动化批量）

- 参数：`EnvId=env-d2gnfannv88df6587`、`Region=ap-shanghai`、`Sql=<单条 SQL>`。
- **一次只接受一条 SQL**：需将脚本按分号拆成单条逐条提交。
- DDL 失败时用 `DO LANGUAGE plpgsql $$ BEGIN EXECUTE '...'; END $$;` 包装重试。
- 全程不出现管理员密码；账号密码由平台托管。

## 四、脚本设计约定

- 幂等：建表 `create table if not exists`，索引 `create index if not exists`；本期不创建 RLS 策略。
- 事务：每个脚本以 `begin; ... commit;` 包裹，失败整体回滚。
- 主键：所有表 `id uuid primary key default gen_random_uuid()`；业务编号另设唯一列。
- 公共字段：`created_at`、`updated_at`、`deleted_at`（按表需要）。
- 权限分层（V3.0）：本期**没有直连数据库的客户端**，小程序与管理后台都经云函数 / Agent 用服务端 API Key（`service_role`）访问；本期不启用数据库 RLS。因此：
  - 不创建也不授权 `anon` / `authenticated` 客户端角色；不启用 RLS、不建 Policy。
  - 相关语句在 `init/001~009` 中已注释（以 `-- (本期不启用)` 开头），保留供未来开放客户端直连时启用。
  - 唯一访问身份 `service_role` 由服务端 `CLOUDBASE_APIKEY` 承载，**严禁下发前端**。
- 家庭隔离：本期由服务端代码在每条查询显式带 `family_id`，checkpointer 与业务写入使用同一 `family_id`；不依赖 RLS。
  - 未来开放客户端直连时，再启用 RLS 并以 `public.current_family_id()` 比对 `family_id`；本期 JWT 只含 `openid`，`family_id` 由服务端按 `openid` 查 `members` 得到，`current_family_id()` 仅保留兼容，不参与鉴权。

## 五、初始化后检查

1. 执行 `010_verify.sql`，确认业务表数量、辅助表数量、索引与种子数据齐全；RLS 保持关闭。
2. 经服务端 SDK 探测：`app.rdb().from('nutrition_foods').select('name').limit(1)` 能返回数据。
3. 家庭隔离：以 A 家庭身份查询 B 家庭 `family_id` 数据应为空。
4. 记录初始化结果到 `admin_audit_logs`，失败立即停止并回滚。

## 六、与三份方案的对应

- 本脚本对应《思想元素－知食AI管家_部署方案_V1.0》5.3「PG 初始化建表与权限」与《思想元素－知食AI管家_概要设计_V1.0》5.6「初始化建表组织」。
- 字段口径以《思想元素－知食AI管家_概要设计_V1.0》5.2「表设计」为准；逻辑实体说明见《思想元素－知食AI管家_PRD_V1.0》6.1。
