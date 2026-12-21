begin;

-- Never store a browser capability in clear text, never copy inbox content into this queue.
create table belkhi_private.push_devices (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  sealed text not null check (length(sealed) between 40 and 6000),
  pending uuid references public.belkhi_notifications(id) on delete set null,
  retry_at timestamptz not null default now(),
  lease uuid,
  attempts integer not null default 0
);
create index push_devices_owner on belkhi_private.push_devices(owner_id);
create index push_devices_due on belkhi_private.push_devices(retry_at) where pending is not null;
alter table belkhi_private.push_devices enable row level security;
revoke all on belkhi_private.push_devices from public, anon, authenticated, service_role;

-- Collapse a burst to one generic wake-up per registered device. No historical backfill.
create function belkhi_private.enqueue_push() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update belkhi_private.push_devices
  set pending=new.id, attempts=0, retry_at=now(), lease=null
  where owner_id=new.recipient_id;
  return new;
end $$;
revoke all on function belkhi_private.enqueue_push() from public, anon, authenticated;
create trigger belkhi_push_on_notification after insert on public.belkhi_notifications
  for each row when (new.read_at is null) execute function belkhi_private.enqueue_push();

-- The service supplies owner_id only after authenticating the bearer with GoTrue.
create function public.belkhi_push_worker(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (args->>'owner_id')::uuid;
  fp text := args->>'fingerprint';
  row_data belkhi_private.push_devices;
begin
  if op in ('subscribe','unsubscribe','status') then
    perform 1 from auth.users where id=actor for update;
    if not found or exists(select from public.belkhi_account_blocks where user_id=actor)
      then raise exception 'Account unavailable' using errcode='42501';end if;
    if op='unsubscribe' then
      delete from belkhi_private.push_devices where fingerprint=fp and owner_id=actor;
      return 'false'::jsonb;
    end if;
    if op='status' then
      return to_jsonb(exists(select from belkhi_private.push_devices where fingerprint=fp and owner_id=actor));
    end if;
    if (select count(*) from belkhi_private.push_devices where owner_id=actor and fingerprint<>fp)>=5
      then raise exception 'Device limit' using errcode='P0001';end if;
    insert into belkhi_private.push_devices as pd (fingerprint,owner_id,sealed)
      values(fp,actor,args->>'sealed')
      on conflict (fingerprint) do update set sealed=excluded.sealed
      where pd.owner_id=actor;
    if not found then raise exception 'Subscription unavailable' using errcode='42501';end if;
    return 'true'::jsonb;
  elsif op='claim' then
    update belkhi_private.push_devices as pd
    set retry_at=now()+interval '60 seconds',attempts=attempts+1,lease=gen_random_uuid()
    where pd.fingerprint=(
      select d.fingerprint from belkhi_private.push_devices d
      join public.belkhi_notifications n on n.id=d.pending and n.recipient_id=d.owner_id
      where d.retry_at<=now() and n.read_at is null and n.created_at>now()-interval '24 hours'
        and not exists(select from public.belkhi_account_blocks b where b.user_id=d.owner_id)
      order by d.retry_at limit 1 for update of d skip locked
    ) returning * into row_data;
    if not found then return null; end if;
    return jsonb_build_object('fingerprint',row_data.fingerprint,'sealed',row_data.sealed,
      'owner_id',row_data.owner_id,'lease',row_data.lease);
  elsif op='expired' then
    delete from belkhi_private.push_devices where fingerprint=fp and lease=(args->>'lease')::uuid;
  elsif op in ('sent','retry') then
    update belkhi_private.push_devices set lease=null,
      pending=case when op='sent' or attempts>=5 then null else pending end
      where fingerprint=fp and lease=(args->>'lease')::uuid;
  else
    raise exception 'Unknown push action';
  end if;
  return to_jsonb(found);
end $$;
revoke all on function public.belkhi_push_worker(text,jsonb) from public, anon, authenticated;
grant execute on function public.belkhi_push_worker(text,jsonb) to service_role;
commit;
