begin;
-- Only join information for projects already visible to this actor. A foreman
-- sees aggregate crew progress, without adding others' tasks to their day.
create function belkhi_private.project_cards() returns jsonb
language sql security definer set search_path='' as $$
  with visible as materialized (
    select key::uuid as id,value as label from jsonb_each(belkhi_private.deal('labels','{}'::jsonb))
  )
  select coalesce(jsonb_object_agg(v.id::text, v.label
    || case when d.status='closed' then jsonb_build_object('closedOn', (d.updated_at at time zone 'Europe/Moscow')::date) else '{}'::jsonb end
    || case when v.label->>'role'='foreman' then (
       select jsonb_build_object('tasks',count(*),'completed',count(*) filter (where q->>'done'='true'))
       from jsonb_array_elements(p.plan) s, jsonb_array_elements(s->'tasks') q
    ) else '{}'::jsonb end), '{}'::jsonb)
  from visible v join public.belkhi_deals d on d.tender_id=v.id
  left join public.belkhi_project_progress p on p.tender_id=v.id
$$;
revoke all on function belkhi_private.project_cards() from public,anon,authenticated;
grant execute on function belkhi_private.project_cards() to authenticated;
create or replace function public.belkhi_deal(action text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select case when action='labels' then belkhi_private.project_cards() else belkhi_private.deal(action,payload) end
$$;
notify pgrst,'reload schema';
commit;
