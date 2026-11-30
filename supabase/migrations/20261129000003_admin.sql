create function public.host_save_team(p_id uuid, p_name text, p_color text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(p_name);
  v_id uuid;
begin
  perform private.assert_host();
  if v_name is null or char_length(v_name) not between 1 and 32 then raise exception 'invalid name'; end if;
  if p_color is null or p_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'invalid color'; end if;

  if p_id is null then
    perform pg_advisory_xact_lock(hashtext('host_save_team'));
    if not exists (select 1 from private.event_config e where e.id = 1 and now() < e.start_at) then
      raise exception 'event already started';
    end if;
    if (select count(*) from public.teams) >= 4 then raise exception 'max 4 teams'; end if;
    insert into public.teams (name, color, sort)
    values (v_name, p_color, coalesce((select max(sort) from public.teams), 0) + 1)
    returning id into v_id;
    insert into public.tiles (team_id, r, c, label, fill, accent, points, fx, task, unlocked_at)
    select v_id, 3, 3, s.label, s.fill, s.accent, s.points, s.fx, e.center_task, e.start_at
    from private.tiers s, private.event_config e where s.tier = 0 and e.id = 1;
    insert into private.action_log (action, team_id, detail)
    values ('team_create', v_id, jsonb_build_object('name', v_name));
  else
    perform 1 from public.teams where id = p_id for update;
    update public.teams set name = v_name, color = p_color where id = p_id;
    if not found then raise exception 'team not found'; end if;
    v_id := p_id;
    insert into private.action_log (action, team_id, detail)
    values ('team_update', v_id, jsonb_build_object('name', v_name));
  end if;
  return v_id;
end $$;

create function public.host_delete_team(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  perform private.assert_host();
  if not exists (select 1 from private.event_config e where e.id = 1 and now() < e.start_at) then
    raise exception 'event already started';
  end if;
  perform 1 from public.teams where id = p_id for update;
  delete from public.teams where id = p_id returning name into v_name;
  if not found then raise exception 'team not found'; end if;
  insert into private.action_log (action, team_id, detail)
  values ('team_delete', p_id, jsonb_build_object('name', v_name));
end $$;

create function public.host_save_roster(p_team uuid, p_players jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p jsonb;
begin
  perform private.assert_host();
  if p_players is null or jsonb_typeof(p_players) <> 'array' then raise exception 'invalid rsn'; end if;
  perform 1 from public.teams where id = p_team for update;
  if not found then raise exception 'team not found'; end if;
  for p in select * from jsonb_array_elements(p_players) loop
    if jsonb_typeof(p -> 'rsn') <> 'string' or char_length(p ->> 'rsn') not between 1 and 12 then
      raise exception 'invalid rsn';
    end if;
  end loop;
  delete from public.players where team_id = p_team;
  insert into public.players (team_id, rsn, is_captain)
  select p_team, e ->> 'rsn', coalesce((e ->> 'is_captain')::boolean, false)
  from jsonb_array_elements(p_players) e;
  insert into private.action_log (action, team_id, detail)
  values ('roster', p_team, jsonb_build_object('count', jsonb_array_length(p_players)));
end $$;

create function public.host_get_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_host();
  return (select jsonb_build_object('start_at', e.start_at, 'end_at', e.end_at, 'center_task', e.center_task)
          from private.event_config e where e.id = 1);
end $$;

create function public.host_set_config(p_start timestamptz, p_end timestamptz, p_center_task text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_host();
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'invalid times'; end if;
  if p_center_task is null or btrim(p_center_task) = '' then raise exception 'invalid task'; end if;
  update private.event_config set start_at = p_start, end_at = p_end, center_task = p_center_task where id = 1;
  if not exists (select 1 from public.tiles where completed_at is not null) then
    update public.tiles set unlocked_at = p_start, task = p_center_task where r = 3 and c = 3;
  end if;
  insert into private.action_log (action, detail)
  values ('config', jsonb_build_object('start_at', p_start, 'end_at', p_end));
end $$;

create function public.host_get_log(p_limit int default 200)
returns table (at timestamptz, action text, team_name text, task text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_host();
  return query
  select l.at, l.action, coalesce(t.name, l.detail ->> 'name'), x.task
  from private.action_log l
  left join public.teams t on t.id = l.team_id
  left join public.tiles x on x.id = l.tile_id
  order by l.at desc, l.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end $$;

revoke all on function public.host_save_team(uuid, text, text), public.host_delete_team(uuid),
  public.host_save_roster(uuid, jsonb), public.host_get_config(),
  public.host_set_config(timestamptz, timestamptz, text), public.host_get_log(int)
  from public, anon, authenticated;
grant execute on function public.host_save_team(uuid, text, text), public.host_delete_team(uuid),
  public.host_save_roster(uuid, jsonb), public.host_get_config(),
  public.host_set_config(timestamptz, timestamptz, text), public.host_get_log(int)
  to authenticated;
