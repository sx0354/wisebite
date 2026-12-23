-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 004 饮食规则快照 / 食物成分 / 地域画像
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.diet_rule_sets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  version integer not null,
  hard_check_items jsonb not null default '[]'::jsonb,
  directional_preferences jsonb not null default '[]'::jsonb,
  nutrition_targets jsonb not null default '{}'::jsonb,
  member_snapshot jsonb not null default '{}'::jsonb,
  completion_state text not null default 'shell',
  effective_from timestamptz not null default now(),
  review_status text not null default 'active',
  diff_summary text,
  created_at timestamptz not null default now(),
  updated_by text,
  unique(family_id, version)
);
create index if not exists idx_diet_rules_family on public.diet_rule_sets(family_id, version desc);
create index if not exists idx_diet_rules_items on public.diet_rule_sets using gin(hard_check_items);
create index if not exists idx_diet_rules_pref on public.diet_rule_sets using gin(directional_preferences);

-- (本期不启用) alter table public.diet_rule_sets enable row level security;
-- (本期不启用) drop policy if exists diet_rule_sets_rls on public.diet_rule_sets;
-- (本期不启用) create policy diet_rule_sets_rls on public.diet_rule_sets for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.diet_rule_sets to authenticated;


create table if not exists public.nutrition_foods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  aliases jsonb not null default '[]'::jsonb,
  nutrients jsonb not null default '{}'::jsonb,
  source text,
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists idx_nutrition_foods_aliases on public.nutrition_foods using gin(aliases);

-- (本期不启用) alter table public.nutrition_foods enable row level security;
-- (本期不启用) drop policy if exists nutrition_foods_rls on public.nutrition_foods;
-- (本期不启用) create policy nutrition_foods_rls on public.nutrition_foods for select to anon, authenticated using (true);
-- (本期不启用) grant select on public.nutrition_foods to anon, authenticated;


create table if not exists public.region_profiles (
  id uuid primary key default gen_random_uuid(),
  region_code text not null,
  payload jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  unique(region_code, version)
);

-- (本期不启用) alter table public.region_profiles enable row level security;
-- (本期不启用) drop policy if exists region_profiles_rls on public.region_profiles;
-- (本期不启用) create policy region_profiles_rls on public.region_profiles for select to anon, authenticated using (true);
-- (本期不启用) grant select on public.region_profiles to anon, authenticated;


commit;
