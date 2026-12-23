-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 010 初始化核验（只读）
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。
-- 说明：本脚本为只读核验，确认 34 张业务表均已建好。本期无直连客户端，不启用 RLS、不建策略。

-- 1) 统计 public schema 业务表数量（预期 34：27 业务 + 3 积分 + 4 运营）
select count(*) as table_count
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE';

-- 2) 本期不启用 RLS：以下两项检查已不适用，保留作未来开放客户端直连时参考
select tablename from pg_tables
where schemaname = 'public' and rowsecurity = false;

-- 3) 列出启用了 RLS 但没有策略的表（预期为空）
select t.tablename from pg_tables t
where t.schemaname = 'public' and t.rowsecurity = true
  and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t.tablename);

-- 4) 验证 family_id 身份函数可解析（未登录时返回空属正常）
select public.current_family_id() as current_family_id;
