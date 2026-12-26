-- V3.0 口径：本期无直连数据库的客户端，全部访问经服务端 API Key（service_role），
-- service_role 默认可访问全部表并绕过 RLS。因此下方 RLS / anon / authenticated
-- 相关语句已注释（保留供未来开放客户端直连时启用），执行时不会触发控制台
-- "检测到 Supabase 内置角色"提示。建表、索引、函数与触发器正常执行。

-- 002 家庭 / 成员 / 加入申请
-- 环境：CloudBase PostgreSQL 微型规格（env-d2gnfannv88df6587）
-- 执行方式：腾讯云控制台「PostgreSQL -> SQL 编辑器」整段执行；
--           若用云 API ExecutePGSql，则按分号拆成单条逐条提交（一次一条 SQL）。
-- 口径：不依赖数据库连接地址/账号密码；DDL 由管理面执行，业务侧仅 DML。
-- 幂等：create table if not exists / create index if not exists / drop policy if exists。
-- checkpointer 状态写入 agent_sessions.context_summary，不另建 checkpoint schema，不在本脚本链内。

begin;

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  family_code text not null unique,
  creator_openid text not null,
  family_name text not null default '我的家',
  invite_qr_token text,
  qr_expire_at timestamptz,
  member_limit integer not null default 8,
  status text not null default 'active',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_families_creator on public.families(creator_openid);

-- (本期不启用) alter table public.families enable row level security;
-- (本期不启用) drop policy if exists families_rls on public.families;
-- (本期不启用) create policy families_rls on public.families for all to authenticated
--   using (id = public.current_family_id())
--   with check (id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.families to authenticated;


create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  openid text not null,
  phone text,
  nickname text,
  alias jsonb not null default '""'::jsonb,
  gender text not null default 'unknown',
  birth_year integer,
  height_cm numeric,
  weight_kg numeric,
  birth_place text,
  native_place text,
  residence_city text,
  region_code text,
  staple_pref text not null default 'mixed',
  region_source text not null default 'default',
  profile_visible boolean not null default true,
  guardian_relations jsonb not null default '[]'::jsonb,
  profile jsonb not null default '{}'::jsonb,
  role text not null default 'member',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique(family_id, openid)
);
create index if not exists idx_members_family on public.members(family_id);
create index if not exists idx_members_guardian on public.members using gin(guardian_relations);
create index if not exists idx_members_profile on public.members using gin(profile);

-- (本期不启用) alter table public.members enable row level security;
-- (本期不启用) drop policy if exists members_rls on public.members;
-- (本期不启用) create policy members_rls on public.members for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.members to authenticated;


create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  applicant_openid text not null,
  applicant_name text,
  join_method text not null default 'qr',
  status text not null default 'pending',
  approver_member_id uuid references public.members(id),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists idx_join_requests_family on public.join_requests(family_id, status);

-- (本期不启用) alter table public.join_requests enable row level security;
-- (本期不启用) drop policy if exists join_requests_rls on public.join_requests;
-- (本期不启用) create policy join_requests_rls on public.join_requests for all to authenticated
--   using (family_id = public.current_family_id())
--   with check (family_id = public.current_family_id());
-- (本期不启用) grant select, insert, update, delete on public.join_requests to authenticated;


-- 首启 bootstrap：单函数事务内建 家庭 + owner 成员 + 规则壳；openid 已存在则直接返回其 family_id
-- 返回 jsonb（{"family_id": "..."}）：CloudBase PostgreSQL 网关 rpc 对 uuid 标量返回无法解析，统一用 jsonb 对象
drop function if exists public.bootstrap_family(text, text);
create function public.bootstrap_family(p_openid text, p_family_code text default null)
returns jsonb
language plpgsql
as $$
declare
  v_family_id uuid;
  v_code text := coalesce(nullif(p_family_code, ''), 'JT-' || upper(substr(md5(random()::text), 1, 6)));
begin
  select m.family_id into v_family_id
  from public.members m
  where m.openid = p_openid and m.deleted_at is null
  order by m.created_at
  limit 1;
  if v_family_id is not null then
    return jsonb_build_object('family_id', v_family_id);
  end if;

  insert into public.families (family_code, creator_openid, family_name)
  values (v_code, p_openid, '我的家')
  returning id into v_family_id;

  insert into public.members (family_id, openid, role, status, alias)
  values (v_family_id, p_openid, 'owner', 'active', '""'::jsonb);

  insert into public.diet_rule_sets (family_id, member_id, version, hard_check_items, directional_preferences, nutrition_targets, member_snapshot, completion_state)
  values (v_family_id, null, 1, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '{}'::jsonb, 'shell')
  on conflict (family_id, version) do nothing;

  return jsonb_build_object('family_id', v_family_id);
exception when unique_violation then
  select m.family_id into v_family_id from public.members m
  where m.openid = p_openid and m.deleted_at is null limit 1;
  return jsonb_build_object('family_id', v_family_id);
end;
$$;

commit;
