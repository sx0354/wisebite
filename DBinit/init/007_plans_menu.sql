-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 007 健康计划 / 计划日志 / 预排 / 推送 / 菜品 / 菜单历史 / 反馈 / 外卖占位
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.health_plans (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  plan_type text not null,
  template_id text,
  goal jsonb not null default '{}'::jsonb,
  start_date date,
  end_date date,
  status text not null default 'draft',
  adherence_days integer not null default 0,
  streak_days integer not null default 0,
  completion_rate numeric(5,2) not null default 0,
  terminated_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_health_plans_family on public.health_plans(family_id, member_id, status);

-- (本期不启用) alter table public.health_plans enable row level security;
-- (本期不启用) drop policy if exists health_plans_rls on public.health_plans;
-- (本期不启用) create policy health_plans_rls on public.health_plans for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.health_plans to authenticated;


create table if not exists public.plan_day_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  plan_id uuid not null references public.health_plans(id),
  member_id uuid references public.members(id),
  log_date date not null,
  planned_meals jsonb not null default '[]'::jsonb,
  completed_meals jsonb not null default '[]'::jsonb,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  unique(plan_id, log_date)
);

-- (本期不启用) alter table public.plan_day_logs enable row level security;
-- (本期不启用) drop policy if exists plan_day_logs_rls on public.plan_day_logs;
-- (本期不启用) create policy plan_day_logs_rls on public.plan_day_logs for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.plan_day_logs to authenticated;


create table if not exists public.menu_preschedules (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  serve_date date not null,
  meal_type text not null,
  dishes jsonb not null default '[]'::jsonb,
  profile_version integer,
  change_flag boolean not null default false,
  change_summary jsonb,
  status text not null default 'draft',
  generated_by text not null default 'langgraph',
  shopping_checks jsonb,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_menu_presched_family on public.menu_preschedules(family_id, serve_date desc);
create index if not exists idx_menu_presched_dishes on public.menu_preschedules using gin(dishes);

-- (本期不启用) alter table public.menu_preschedules enable row level security;
-- (本期不启用) drop policy if exists menu_preschedules_rls on public.menu_preschedules;
-- (本期不启用) create policy menu_preschedules_rls on public.menu_preschedules for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.menu_preschedules to authenticated;


create table if not exists public.push_tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  push_id text,
  serve_date date not null,
  scheduled_at timestamptz not null,
  content jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  retry_count integer not null default 0,
  fail_reason text,
  created_at timestamptz not null default now()
);
create index if not exists idx_push_tasks_family on public.push_tasks(family_id, serve_date, status);

-- (本期不启用) alter table public.push_tasks enable row level security;
-- (本期不启用) drop policy if exists push_tasks_rls on public.push_tasks;
-- (本期不启用) create policy push_tasks_rls on public.push_tasks for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.push_tasks to authenticated;


create table if not exists public.dishes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  dish_id text not null,
  name text,
  payload jsonb not null default '{}'::jsonb,
  source text,
  created_at timestamptz not null default now()
);
create index if not exists idx_dishes_family on public.dishes(family_id, dish_id);

-- (本期不启用) alter table public.dishes enable row level security;
-- (本期不启用) drop policy if exists dishes_rls on public.dishes;
-- (本期不启用) create policy dishes_rls on public.dishes for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.dishes to authenticated;


create table if not exists public.menu_history (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  served_at timestamptz not null,
  meal_type text not null,
  dishes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_menu_history_family on public.menu_history(family_id, served_at desc);

-- (本期不启用) alter table public.menu_history enable row level security;
-- (本期不启用) drop policy if exists menu_history_rls on public.menu_history;
-- (本期不启用) create policy menu_history_rls on public.menu_history for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.menu_history to authenticated;


create table if not exists public.dish_feedback (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  rec_id uuid references public.recommendation_logs(id),
  dish_id text,
  dish_instance_id text,
  feedback_type text not null,
  delta_weight numeric,
  context jsonb,
  matched_by text,
  created_at timestamptz not null default now()
);
create index if not exists idx_dish_feedback_family on public.dish_feedback(family_id, member_id, dish_id);

-- (本期不启用) alter table public.dish_feedback enable row level security;
-- (本期不启用) drop policy if exists dish_feedback_rls on public.dish_feedback;
-- (本期不启用) create policy dish_feedback_rls on public.dish_feedback for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.dish_feedback to authenticated;


create table if not exists public.takeout_recommendations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  items jsonb not null default '[]'::jsonb,
  status text not null default 'placeholder',
  created_at timestamptz not null default now()
);
create index if not exists idx_takeout_family on public.takeout_recommendations(family_id, created_at desc);

-- (本期不启用) alter table public.takeout_recommendations enable row level security;
-- (本期不启用) drop policy if exists takeout_recommendations_rls on public.takeout_recommendations;
-- (本期不启用) create policy takeout_recommendations_rls on public.takeout_recommendations for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.takeout_recommendations to authenticated;


commit;
