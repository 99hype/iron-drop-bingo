insert into private.event_config (id, start_at, end_at, center_task)
values (1, '2026-12-09 00:00+00', '2026-12-22 23:59+00', 'Placeholder center task')
on conflict (id) do update set start_at = excluded.start_at, end_at = excluded.end_at, center_task = excluded.center_task;

insert into private.tasks (tier, text)
select t.tier, t.label || ' placeholder #' || n
from (values (1, 'Easy', 12), (2, 'Medium', 24), (3, 'Elite', 36), (4, 'Master', 12)) t(tier, label, cnt),
     generate_series(1, t.cnt) n
where not exists (select 1 from private.tasks);
