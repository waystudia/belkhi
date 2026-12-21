begin;

-- Personal notes are never a source of team access, task approval or deal terms.
-- Keep JSON as text to allow exact comparisons after a lost response.
create table belkhi_private.personal_workspace (
  user_id uuid primary key references auth.users on delete cascade,
  revision bigint not null check (revision > 0),
  snapshot text not null check (octet_length(snapshot) <= 5*1024*1024),
  updated_at timestamptz not null default now()
);
alter table belkhi_private.personal_workspace enable row level security;
revoke all on belkhi_private.personal_workspace from public, anon, authenticated;

create function belkhi_private.sync_workspace(p_actor uuid, p_revision bigint, p_snapshot text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := belkhi_private.team_actor();
  stored belkhi_private.personal_workspace;
  body jsonb;
  stamp text;
  accepted boolean := false;
begin
  if actor is distinct from p_actor then
    raise exception 'Аккаунт изменился.' using errcode='42501';
  end if;
  if p_revision is null or p_revision < 0 then raise exception 'Проверьте версию.'; end if;
  if p_snapshot is not null then
    if octet_length(p_snapshot)>5*1024*1024 then raise exception 'Слишком большой объём данных.'; end if;
    body := p_snapshot::jsonb;
    if body->'version' is distinct from '1'::jsonb or
       jsonb_typeof(body->'locations') is distinct from 'object' or
       exists(select from unnest(array['projects','people','tasks','documents','journal']) k
              where jsonb_typeof(body->k) is distinct from 'array') or
       body - array['version','locations','projects','people','tasks','documents','journal'] <> '{}'::jsonb
    then raise exception 'Проверьте формат данных.'; end if;
    if p_revision = 0 then
      insert into belkhi_private.personal_workspace(user_id,revision,snapshot)
      values(actor,1,p_snapshot) on conflict do nothing returning * into stored;
    else
      update belkhi_private.personal_workspace set revision=revision+1, snapshot=p_snapshot, updated_at=now()
      where user_id=actor and revision=p_revision returning * into stored;
    end if;
    accepted := found;
  end if;
  if not accepted then
    select * into stored from belkhi_private.personal_workspace where user_id=actor;
    accepted := p_snapshot is not null and p_snapshot is not distinct from stored.snapshot;
  end if;
  -- A change marker for active work only. Never return another member's tasks,
  -- bid details, file IDs, payment data, or team roster via this RPC.
  select md5(coalesce(string_agg(s.value, ',' order by s.value),'')) into stamp from (
    select concat_ws('/', t.id,t.winner,p.revision,d.updated_at) as value
    from public.belkhi_tenders t
    left join public.belkhi_project_progress p on p.tender_id=t.id
    left join public.belkhi_deals d on d.tender_id=t.id
    where t.winner=actor or (t.owner_id=actor and t.winner is not null)
    union all
    select concat_ws('/', m.id,m.status,m.updated_at,case when m.status='accepted' then p.revision end)
    from public.belkhi_project_members m left join public.belkhi_project_progress p on p.tender_id=m.tender_id
    where m.member_id=actor or m.inviter_id=actor
  ) s;
  return jsonb_build_object('revision',coalesce(stored.revision,0), 'stamp',stamp, 'accepted',accepted,
    'snapshot',case when not accepted and p_revision<>stored.revision then stored.snapshot end);
end;
$$;
create function public.belkhi_sync_workspace(p_actor uuid, p_revision bigint, p_snapshot text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select belkhi_private.sync_workspace(p_actor,p_revision,p_snapshot)
$$;
revoke all on function public.belkhi_sync_workspace(uuid,bigint,text), belkhi_private.sync_workspace(uuid,bigint,text) from public, anon, authenticated;
grant execute on function public.belkhi_sync_workspace(uuid,bigint,text), belkhi_private.sync_workspace(uuid,bigint,text) to authenticated;
commit;
