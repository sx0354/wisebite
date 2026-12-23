-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 001 扩展与 RLS 公共函数
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create extension if not exists pgcrypto;

-- 统一家庭身份函数（兼容保留）：本期不启用 RLS，不依赖 JWT claim；
-- family_id 由服务端按 openid 查 members 得到后显式写入 SQL 条件；本函数仅供历史 RLS 策略或手工排查，业务代码不调用
create or replace function public.current_family_id() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'family_id',
    nullif(current_setting('app.family_id', true), '')
  )::uuid;
$$;

-- 公共更新时间触发器函数
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

commit;
