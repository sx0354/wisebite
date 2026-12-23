-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 006 提醒任务 / 提醒记录 / 跟进任务
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  initiator_member_id uuid references public.members(id),
  guardian_member_id uuid references public.members(id),
  task_type text not null,
  title text,
  cycle text not null default 'daily',
  time_points jsonb not null default '[]'::jsonb,
  start_date date,
  end_date date,
  dose_note text,
  channel text,
  next_due_at timestamptz,
  escalation jsonb not null default '{}'::jsonb,
  escalation_sent_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_reminders_due on public.reminders(status, next_due_at);
create index if not exists idx_reminders_family on public.reminders(family_id, member_id);

-- (本期不启用) alter table public.reminders enable row level security;
-- (本期不启用) drop policy if exists reminders_rls on public.reminders;
-- (本期不启用) create policy reminders_rls on public.reminders for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.reminders to authenticated;


create table if not exists public.reminder_records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  reminder_id uuid references public.reminders(id),
  due_at timestamptz not null,
  status text not null default 'pending',
  completed_at timestamptz,
  completed_by uuid references public.members(id),
  fact_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_reminder_records_family on public.reminder_records(family_id, due_at desc);
create index if not exists idx_reminder_records_reminder on public.reminder_records(reminder_id, due_at desc);

-- (本期不启用) alter table public.reminder_records enable row level security;
-- (本期不启用) drop policy if exists reminder_records_rls on public.reminder_records;
-- (本期不启用) create policy reminder_records_rls on public.reminder_records for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.reminder_records to authenticated;


create table if not exists public.follow_up_tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  task_type text not null,
  health_fact_id uuid references public.health_facts(id),
  due_at timestamptz not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_follow_up_family on public.follow_up_tasks(family_id, status, due_at);

-- (本期不启用) alter table public.follow_up_tasks enable row level security;
-- (本期不启用) drop policy if exists follow_up_tasks_rls on public.follow_up_tasks;
-- (本期不启用) create policy follow_up_tasks_rls on public.follow_up_tasks for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.follow_up_tasks to authenticated;


-- 订阅消息授权记录（部署方案 10.5 / PRD 4.12：21:30 推送前读取订阅额度；未授权用户不进入推送名单）
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  openid text not null,
  template_id text not null,
  subscribed_count integer not null default 0,
  last_subscribed_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists uq_push_sub_openid_tpl
  on public.push_subscriptions(openid, template_id) where deleted_at is null;
create index if not exists idx_push_sub_family
  on public.push_subscriptions(family_id, status);

commit;
