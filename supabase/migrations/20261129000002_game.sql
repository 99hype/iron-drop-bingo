-- Private helpers run as the definer of the host_* functions that call them; no grants.
create function private.unlock_tile(p_team uuid, p_r int, p_c int) returns void
language plpgsql set search_path = '' as $$
declare
  v_tier smallint := case when p_r between 0 and 6 and p_c between 0 and 6
                          then greatest(abs(p_r - 3), abs(p_c - 3)) else 4 end;
  v_task private.tasks;
  v_tile uuid;
begin
  select k.* into v_task from private.tasks k
  where k.tier = v_tier
    and k.id not in (select tt.task_id from private.tile_tasks tt
                     join public.tiles t on t.id = tt.tile_id where t.team_id = p_team)
  order by random() limit 1;
  if not found then raise exception 'task pool empty'; end if;

  insert into public.tiles (team_id, r, c, label, fill, accent, points, fx, task, unlocked_at)
  select p_team, p_r, p_c, s.label, s.fill, s.accent, s.points, s.fx, v_task.text, now()
  from private.tiers s where s.tier = v_tier
  returning id into v_tile;
  insert into private.tile_tasks (tile_id, task_id) values (v_tile, v_task.id);
end $$;

create function private.reachable(p_team uuid) returns setof uuid
language sql stable set search_path = '' as $$
  with recursive reach as (
    select t.id, t.r, t.c from public.tiles t
    where t.team_id = p_team and t.r = 3 and t.c = 3 and t.completed_at is not null
    union
    select t.id, t.r, t.c from public.tiles t
    join reach on abs(t.r - reach.r) + abs(t.c - reach.c) = 1
    where t.team_id = p_team and t.completed_at is not null
  )
  select id from reach
$$;

create function public.host_complete_tile(p_tile uuid, p_proof text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tiles;
  n record;
begin
  perform private.assert_host();
  if not exists (select 1 from private.event_config e
                 where e.id = 1 and e.start_at <= now() and now() < e.end_at) then
    raise exception 'event not running';
  end if;
  if p_proof is not null and p_proof !~ '^https?://' then
    raise exception 'invalid proof url';
  end if;
  -- Serialize all game writes per team (shared neighbors, no-duplicate task picks).
  perform 1 from public.teams where id = (select team_id from public.tiles where id = p_tile) for update;
  select * into t from public.tiles where id = p_tile and unlocked_at <= now() for update;
  if not found then raise exception 'tile not found'; end if;
  if t.completed_at is not null then raise exception 'already completed'; end if;

  update public.tiles set completed_at = now(), proof_url = p_proof where id = p_tile;

  for n in select t.r + d.dr as r, t.c + d.dc as c from (values (-1, 0), (1, 0), (0, -1), (0, 1)) d(dr, dc) loop
    if ((n.r between 0 and 6 and n.c between 0 and 6) or (t.r, t.c) in ((0, 0), (0, 6), (6, 0), (6, 6)))
       and not exists (select 1 from public.tiles x where x.team_id = t.team_id and x.r = n.r and x.c = n.c) then
      perform private.unlock_tile(t.team_id, n.r, n.c);
    end if;
  end loop;

  insert into private.action_log (action, team_id, tile_id, detail)
  values ('complete', t.team_id, p_tile, jsonb_build_object('proof_url', p_proof));
end $$;

create function public.host_undo_tile(p_tile uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tiles;
begin
  perform private.assert_host();
  perform 1 from public.teams where id = (select team_id from public.tiles where id = p_tile) for update;
  select * into t from public.tiles where id = p_tile for update;
  if not found then raise exception 'tile not found'; end if;
  if t.completed_at is null then raise exception 'not completed'; end if;

  update public.tiles set completed_at = null, proof_url = null where id = p_tile;
  if exists (select 1 from public.tiles x
             where x.team_id = t.team_id and x.completed_at is not null
               and x.id not in (select private.reachable(t.team_id))) then
    raise exception 'undo blocked: undo outer tiles first';
  end if;

  delete from public.tiles x
  where x.team_id = t.team_id and x.completed_at is null and not (x.r = 3 and x.c = 3)
    and not exists (select 1 from public.tiles y
                    where y.team_id = x.team_id and y.completed_at is not null
                      and abs(y.r - x.r) + abs(y.c - x.c) = 1);

  insert into private.action_log (action, team_id, tile_id, detail)
  values ('undo', t.team_id, p_tile, jsonb_build_object('proof_url', t.proof_url));
end $$;

create function public.host_reroll_tile(p_tile uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tiles;
  v_old bigint;
  v_task private.tasks;
begin
  perform private.assert_host();
  perform 1 from public.teams where id = (select team_id from public.tiles where id = p_tile) for update;
  select * into t from public.tiles where id = p_tile and unlocked_at <= now() for update;
  if not found then raise exception 'tile not found'; end if;
  if t.completed_at is not null then raise exception 'already completed'; end if;
  if t.r = 3 and t.c = 3 then raise exception 'cannot reroll center tile'; end if;

  select tt.task_id into v_old from private.tile_tasks tt where tt.tile_id = p_tile;
  -- The team's used tasks include the current one, so it is excluded too.
  select k.* into v_task from private.tasks k
  where k.tier = (select o.tier from private.tasks o where o.id = v_old)
    and k.id not in (select tt.task_id from private.tile_tasks tt
                     join public.tiles x on x.id = tt.tile_id where x.team_id = t.team_id)
  order by random() limit 1;
  if not found then raise exception 'task pool empty'; end if;

  update public.tiles set task = v_task.text where id = p_tile;
  update private.tile_tasks set task_id = v_task.id where tile_id = p_tile;

  insert into private.action_log (action, team_id, tile_id, detail)
  values ('reroll', t.team_id, p_tile, jsonb_build_object('from_task', v_old, 'to_task', v_task.id));
end $$;

create function public.event_times() returns table (start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.start_at, e.end_at from private.event_config e where e.id = 1
$$;

revoke all on function public.host_complete_tile(uuid, text), public.host_undo_tile(uuid),
  public.host_reroll_tile(uuid), public.event_times() from public, anon, authenticated;
grant execute on function public.host_complete_tile(uuid, text), public.host_undo_tile(uuid),
  public.host_reroll_tile(uuid) to authenticated;
grant execute on function public.event_times() to anon, authenticated;
