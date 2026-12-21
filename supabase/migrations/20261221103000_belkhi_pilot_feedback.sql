begin;
-- Only counters, never submissions or account IDs. Validation precedes all writes.
create table belkhi_private.pilot_feedback (
  day date not null, area text not null, kind text not null,
  total integer not null check (total > 0),
  primary key (day,area,kind)
);
-- Throttle independently of the counters, with rotating one-minute tokens.
-- The bucket contains no route, feedback category, account ID or event payload.
create table belkhi_private.pilot_throttle (
  minute timestamptz primary key,
  salt uuid not null default gen_random_uuid(),
  hits jsonb not null default '{}'
);
alter table belkhi_private.pilot_feedback enable row level security;
alter table belkhi_private.pilot_throttle enable row level security;
revoke all on belkhi_private.pilot_feedback,belkhi_private.pilot_throttle from public,anon,authenticated;

create function belkhi_private.pilot_event(p_area text,p_kind text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid := belkhi_private.team_actor();
  today date := (now() at time zone 'Europe/Moscow')::date;
  bucket timestamptz := date_trunc('minute',now());
  token text;
begin
  if p_area is null or p_area not in (
       'search','tender','offers','estimate','works','tasks','team','documents','notifications','account','other'
     ) or p_kind is null or p_kind not in (
       'blocked','unclear','useless','missing','display','slow','wrong','permissions','runtime','promise'
     ) then raise exception 'Выберите раздел и вид отзыва.' using errcode='22023'; end if;
  delete from belkhi_private.pilot_throttle where minute<bucket;
  insert into belkhi_private.pilot_throttle(minute) values(bucket) on conflict do nothing;
  select encode(sha256(convert_to(salt::text||actor::text,'UTF8')),'hex') into token
  from belkhi_private.pilot_throttle where minute=bucket;
  update belkhi_private.pilot_throttle
    set hits=jsonb_set(hits,array[token],to_jsonb(coalesce((hits->>token)::integer,0)+1))
    where minute=bucket and coalesce((hits->>token)::integer,0)<12;
  if not found then return false; end if;
  delete from belkhi_private.pilot_feedback where day<today-29;
  insert into belkhi_private.pilot_feedback as f (day,area,kind,total)
    values (today,p_area,p_kind,1)
    on conflict (day,area,kind) do update set total=f.total+1;
  return true;
end;$$;

create function belkhi_private.pilot_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  -- Check the current server-side owner role, even for an older valid JWT.
  if not exists (select from auth.users where id=actor and raw_app_meta_data->>'belkhi_role'='owner')
     or exists (select from public.belkhi_account_blocks where user_id=actor)
  then raise exception 'Нет доступа.' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(r order by r.total desc,r.area,r.kind),'[]'::jsonb) from (
    select area,kind,sum(total) as total,max(day) as last_day
    from belkhi_private.pilot_feedback where day >= (now() at time zone 'Europe/Moscow')::date-29
    group by area,kind
  ) r);
end;$$;

create function public.belkhi_pilot_event(p_area text,p_kind text)
returns boolean language sql security invoker set search_path='' as $$
 select belkhi_private.pilot_event(p_area,p_kind)
$$;
create function public.belkhi_pilot_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
 select belkhi_private.pilot_summary()
$$;
revoke all on function public.belkhi_pilot_event(text,text),public.belkhi_pilot_summary(),
 belkhi_private.pilot_event(text,text),belkhi_private.pilot_summary() from public,anon,authenticated;
grant execute on function public.belkhi_pilot_event(text,text),public.belkhi_pilot_summary(),
 belkhi_private.pilot_event(text,text),belkhi_private.pilot_summary() to authenticated;
commit;
