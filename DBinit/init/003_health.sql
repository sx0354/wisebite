-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 003 健康事件 / 事实 / 测量 / 约束 / 短期状态
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.health_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  event_type text not null,
  raw_input_type text not null,
  raw_text text,
  image_file_id text,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  source text not null,
  evidence jsonb not null default '{}'::jsonb,
  confidence numeric(3,2) not null default 0,
  status text not null default 'recorded',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_health_events_family on public.health_events(family_id, member_id, occurred_at desc);
create index if not exists idx_health_events_evidence on public.health_events using gin(evidence);

-- (本期不启用) alter table public.health_events enable row level security;
-- (本期不启用) drop policy if exists health_events_rls on public.health_events;
-- (本期不启用) create policy health_events_rls on public.health_events for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.health_events to authenticated;


create table if not exists public.health_facts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  event_id uuid references public.health_events(id),
  occurred_at timestamptz,
  reported_at timestamptz not null default now(),
  fact_type text not null,
  fact_key text not null,
  fact_value jsonb not null default '{}'::jsonb,
  unit text,
  severity text,
  valid_from timestamptz,
  valid_to timestamptz,
  validity_source text,
  next_confirm_at timestamptz,
  lifecycle_state text not null default 'active',
  evidence jsonb not null default '{}'::jsonb,
  confidence numeric(3,2) not null default 0,
  confirmed_by_user boolean not null default false,
  supersedes_id uuid references public.health_facts(id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_health_facts_family on public.health_facts(family_id, member_id, lifecycle_state);
create index if not exists idx_health_facts_value on public.health_facts using gin(fact_value);
create index if not exists idx_health_facts_confirm on public.health_facts(next_confirm_at) where next_confirm_at is not null;

-- (本期不启用) alter table public.health_facts enable row level security;
-- (本期不启用) drop policy if exists health_facts_rls on public.health_facts;
-- (本期不启用) create policy health_facts_rls on public.health_facts for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.health_facts to authenticated;


create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  metric text not null,
  value numeric not null,
  unit text,
  measured_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_measurements_family on public.measurements(family_id, member_id, measured_at desc);

-- (本期不启用) alter table public.measurements enable row level security;
-- (本期不启用) drop policy if exists measurements_rls on public.measurements;
-- (本期不启用) create policy measurements_rls on public.measurements for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.measurements to authenticated;


create table if not exists public.restrictions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  restriction_type text not null,
  code text not null,
  severity text,
  valid_from timestamptz,
  valid_to timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now()
);
create index if not exists idx_restrictions_family on public.restrictions(family_id, member_id, status);

-- (本期不启用) alter table public.restrictions enable row level security;
-- (本期不启用) drop policy if exists restrictions_rls on public.restrictions;
-- (本期不启用) create policy restrictions_rls on public.restrictions for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.restrictions to authenticated;


create table if not exists public.short_states (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  state_code text not null,
  started_at timestamptz not null,
  expires_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now()
);
create index if not exists idx_short_states_family on public.short_states(family_id, member_id, expires_at);

-- (本期不启用) alter table public.short_states enable row level security;
-- (本期不启用) drop policy if exists short_states_rls on public.short_states;
-- (本期不启用) create policy short_states_rls on public.short_states for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.short_states to authenticated;


commit;
