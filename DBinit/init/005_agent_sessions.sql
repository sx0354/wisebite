-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 005 Agent 会话 / 推荐日志 / 候选缓存 / 会话摘要
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.agent_sessions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  conversation_id text not null,
  state text not null default 'idle',
  step_count integer not null default 0,
  revision_count integer not null default 0,
  tool_calls jsonb not null default '[]'::jsonb,
  token_usage jsonb not null default '{}'::jsonb,
  trace_id text not null,
  context_summary jsonb not null default '{}'::jsonb,
  profile_version integer,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists idx_agent_sessions_family on public.agent_sessions(family_id, started_at desc);
create index if not exists idx_agent_sessions_conv on public.agent_sessions(conversation_id);

-- (本期不启用) alter table public.agent_sessions enable row level security;
-- (本期不启用) drop policy if exists agent_sessions_rls on public.agent_sessions;
-- (本期不启用) create policy agent_sessions_rls on public.agent_sessions for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.agent_sessions to authenticated;


create table if not exists public.recommendation_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid references public.members(id),
  session_id uuid references public.agent_sessions(id),
  served_date date not null,
  meal_type text not null,
  request jsonb not null default '{}'::jsonb,
  present_member_ids jsonb not null default '[]'::jsonb,
  dishes jsonb not null default '[]'::jsonb,
  validation_report jsonb not null default '{}'::jsonb,
  nutrition_report jsonb,
  evidence_chain jsonb,
  menu_skeleton jsonb,
  candidate_snapshot jsonb,
  profile_version integer not null default 1,
  knowledge_version text,
  model_versions jsonb not null default '{}'::jsonb,
  shopping_checks jsonb,
  output_hash text,
  latency_ms integer,
  user_action text,
  feedback_state text,
  trace_id text,
  created_at timestamptz not null default now()
);
create index if not exists idx_reco_logs_family on public.recommendation_logs(family_id, served_date desc);
create index if not exists idx_reco_logs_dishes on public.recommendation_logs using gin(dishes);

-- (本期不启用) alter table public.recommendation_logs enable row level security;
-- (本期不启用) drop policy if exists recommendation_logs_rls on public.recommendation_logs;
-- (本期不启用) create policy recommendation_logs_rls on public.recommendation_logs for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.recommendation_logs to authenticated;


create table if not exists public.candidate_cache (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  cache_key text not null unique,
  constraint_text text,
  constraint_fingerprint text not null,
  candidates jsonb not null default '[]'::jsonb,
  model_version text not null default 'deepseek-v4.1-flash',
  quality_score numeric,
  fetched_at timestamptz not null default now(),
  ttl_seconds integer not null default 86400,
  hit_count integer not null default 0,
  expires_at timestamptz
);
create index if not exists idx_candidate_cache_exp on public.candidate_cache(expires_at);

-- (本期不启用) alter table public.candidate_cache enable row level security;
-- (本期不启用) drop policy if exists candidate_cache_rls on public.candidate_cache;
-- (本期不启用) create policy candidate_cache_rls on public.candidate_cache for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.candidate_cache to authenticated;


create table if not exists public.session_summaries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  member_id uuid not null references public.members(id),
  summary jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique(family_id, member_id)
);

-- (本期不启用) alter table public.session_summaries enable row level security;
-- (本期不启用) drop policy if exists session_summaries_rls on public.session_summaries;
-- (本期不启用) create policy session_summaries_rls on public.session_summaries for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.session_summaries to authenticated;


commit;
