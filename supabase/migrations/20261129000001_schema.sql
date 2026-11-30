create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
alter default privileges in schema private revoke all on tables from anon, authenticated;
alter default privileges in schema private revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
-- Supabase grants EXECUTE to anon/authenticated explicitly, so revoke those too; global form covers private.
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public, anon, authenticated;

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color text not null,
  sort int not null default 0
);
create table public.players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  rsn text not null,
  is_captain boolean not null default false
);
create table public.tiles (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  r smallint not null,
  c smallint not null,
  label text not null,
  fill text not null,
  accent text not null,
  points int not null,
  fx boolean not null default false,
  task text not null,
  unlocked_at timestamptz not null,
  completed_at timestamptz,
  proof_url text,
  unique (team_id, r, c)
);

alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.tiles enable row level security;
create policy teams_read on public.teams for select to anon, authenticated using (true);
create policy players_read on public.players for select to anon, authenticated using (true);
create policy tiles_read on public.tiles for select to anon, authenticated using (unlocked_at <= now());

revoke all on public.teams, public.players, public.tiles from anon, authenticated;
grant select on public.teams, public.players, public.tiles to anon, authenticated;

create table private.event_config (
  id int primary key check (id = 1),
  start_at timestamptz not null,
  end_at timestamptz not null,
  center_task text not null,
  host_user_id uuid
);
create table private.tiers (
  tier smallint primary key,
  label text not null,
  points int not null,
  fill text not null,
  accent text not null,
  fx boolean not null default false
);
create table private.tasks (
  id bigserial primary key,
  tier smallint not null references private.tiers,
  text text not null
);
create table private.tile_tasks (
  tile_id uuid primary key references public.tiles on delete cascade,
  task_id bigint not null references private.tasks
);
create table private.action_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  action text not null,
  team_id uuid,
  tile_id uuid,
  detail jsonb
);
revoke all on all tables in schema private from anon, authenticated;
revoke all on all sequences in schema private from anon, authenticated;

insert into private.tiers (tier, label, points, fill, accent, fx) values
  (0, 'Center', 1, '#3b4a6b', '#9fb4e0', false),
  (1, 'Easy',   2, '#2f6b3a', '#a6e3a1', false),
  (2, 'Medium', 3, '#2d5f8a', '#8fd0ff', false),
  (3, 'Elite',  4, '#7a2e2e', '#ff9d8a', false),
  (4, 'Master', 5, '#f2b705', '#6a1fb0', true);

create function private.assert_host() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(auth.uid() = (select host_user_id from private.event_config where id = 1), false) then
    raise exception 'not allowed';
  end if;
end $$;
