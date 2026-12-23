drop function if exists public.bootstrap_family(text, text);
create function public.bootstrap_family(p_openid text, p_family_code text default null)
returns jsonb
language plpgsql
as $$
declare
  v_family_id uuid;
  v_code text := coalesce(nullif(p_family_code, ''), 'JT' || upper(substr(md5(random()::text), 1, 6)));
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

  insert into public.members (family_id, openid, role, status)
  values (v_family_id, p_openid, 'owner', 'active');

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
