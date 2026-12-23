-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 009 后台配置 / 管理员 / 审计 / 工单
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  gray_rule jsonb not null default '{}'::jsonb,
  description text,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- (本期不启用) alter table public.feature_flags enable row level security;
-- (本期不启用) drop policy if exists feature_flags_rls on public.feature_flags;
-- (本期不启用) create policy feature_flags_rls on public.feature_flags for select to anon, authenticated using (true);
-- (本期不启用) grant select on public.feature_flags to anon, authenticated;


create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  role text not null default 'support',
  status text not null default 'active',
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);

-- (本期不启用) alter table public.admin_users enable row level security;
-- 不向 anon/authenticated 授权；仅 service_role（CLOUDBASE_APIKEY）经网关绕过 RLS 访问
-- (本期不启用) revoke all on public.admin_users from anon, authenticated;


create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.admin_users(id),
  action text not null,
  target_type text,
  target_id text,
  before_data jsonb,
  after_data jsonb,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_created on public.admin_audit_logs(created_at desc);

-- (本期不启用) alter table public.admin_audit_logs enable row level security;
-- 不向 anon/authenticated 授权；仅 service_role（CLOUDBASE_APIKEY）经网关绕过 RLS 访问
-- (本期不启用) revoke all on public.admin_audit_logs from anon, authenticated;


create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  category text,
  priority text not null default 'normal',
  content text,
  status text not null default 'open',
  assignee_id uuid references public.admin_users(id),
  ref_type text,
  ref_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_support_family on public.support_tickets(family_id, created_at desc);

-- (本期不启用) alter table public.support_tickets enable row level security;
-- (本期不启用) drop policy if exists support_tickets_rls on public.support_tickets;
-- (本期不启用) create policy support_tickets_rls on public.support_tickets for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.support_tickets to authenticated;


commit;
