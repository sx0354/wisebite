-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 008 家庭积分账户 / 流水 / 邀请关系（纯激励，只增不减）
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.points_accounts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null unique references public.families(id),
  balance integer not null default 0 check (balance >= 0),
  version integer not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- (本期不启用) alter table public.points_accounts enable row level security;
-- (本期不启用) drop policy if exists points_accounts_rls on public.points_accounts;
-- (本期不启用) create policy points_accounts_rls on public.points_accounts for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.points_accounts to authenticated;


create table if not exists public.points_transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  account_id uuid not null references public.points_accounts(id),
  type text not null,
  amount integer not null,
  balance_after integer not null,
  source text,
  ref_type text,
  ref_id text,
  idempotency_key text not null unique,
  remark text,
  created_at timestamptz not null default now()
);
create index if not exists idx_points_tx_family on public.points_transactions(family_id, created_at desc);
create index if not exists idx_points_tx_type on public.points_transactions(type, created_at);

-- (本期不启用) alter table public.points_transactions enable row level security;
-- (本期不启用) drop policy if exists points_transactions_rls on public.points_transactions;
-- (本期不启用) create policy points_transactions_rls on public.points_transactions for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.points_transactions to authenticated;


create table if not exists public.invite_relations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  inviter_family_id uuid not null references public.families(id),
  inviter_openid text not null,
  invitee_openid text not null unique,
  invitee_family_id uuid references public.families(id),
  relation_type text not null default 'register',
  status text not null default 'pending',
  reward_amount integer not null default 0,
  rewarded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_invite_family on public.invite_relations(family_id, created_at desc);

-- (本期不启用) alter table public.invite_relations enable row level security;
-- (本期不启用) drop policy if exists invite_relations_rls on public.invite_relations;
-- (本期不启用) create policy invite_relations_rls on public.invite_relations for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.invite_relations to authenticated;


commit;
