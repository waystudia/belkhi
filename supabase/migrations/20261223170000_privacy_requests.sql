begin;
-- Requests are authenticated instructions for an operator, not automatic deletion.
create table belkhi_private.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('access','withdraw','delete')),
  status text not null default 'new' check (status in ('new','review','answered')),
  created_at timestamptz not null default now(),
  review_at timestamptz,
  answered_at timestamptz,
  reply text check (length(reply) between 1 and 1500),
  check ((status='answered') = (reply is not null and answered_at is not null))
);
create unique index privacy_one_open on belkhi_private.privacy_requests(account,kind) where status<>'answered';
create index privacy_by_date on belkhi_private.privacy_requests(created_at desc);
alter table belkhi_private.privacy_requests enable row level security;
revoke all on belkhi_private.privacy_requests from public,anon,authenticated;

create function belkhi_private.privacy_owner()
returns boolean language plpgsql stable security definer set search_path='' as $$
declare admin boolean;
begin
  select coalesce(raw_app_meta_data->>'belkhi_role'='owner',false) into admin
    from auth.users where id=auth.uid() and deleted_at is null and email_confirmed_at is not null;
  if admin is null or exists(select from public.belkhi_account_blocks where user_id=auth.uid()) then
    raise exception 'Нет доступа.' using errcode='42501';
  end if;
  return admin;
end;$$;
revoke all on function belkhi_private.privacy_owner() from public,anon,authenticated;

create function public.belkhi_privacy_requests(p_offset int default 0,p_self boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=belkhi_private.privacy_owner() and not p_self;
begin
  if p_offset is null or p_offset<0 then raise exception 'Проверьте страницу.' using errcode='22023';end if;
  return jsonb_build_object(
    'requests',(select coalesce(jsonb_agg(r),'[]'::jsonb) from (
      select q.id,q.created_at,q.review_at,q.answered_at,q.status,q.reply,q.kind,
             case when admin then u.email end as email
      from belkhi_private.privacy_requests q join auth.users u on u.id=q.account
      where admin or q.account=auth.uid()
      order by (q.status='answered'),q.created_at desc,q.id limit 21 offset p_offset
    ) r),
    'consents',(select coalesce(jsonb_agg(c),'[]'::jsonb) from (
      select s.recorded_at,s.confirmed_at,s.agreement,s.personal,s.company,
             case when admin then u.email end as email
      from belkhi_private.registration_consents s join auth.users u on u.id=s.account
      where admin or s.account=auth.uid()
      order by s.recorded_at desc,s.account limit 21 offset p_offset
    ) c)
  );
end;$$;
create function public.belkhi_privacy_submit(p_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
declare ticket uuid;
begin
  perform belkhi_private.privacy_owner();
  if p_kind is null or p_kind not in ('access','withdraw','delete') then
    raise exception 'Проверьте вид обращения.' using errcode='22023';
  end if;
  insert into belkhi_private.privacy_requests(account,kind) values(auth.uid(),p_kind)
    on conflict(account,kind) where status<>'answered' do nothing returning id into ticket;
  return ticket;
end;$$;
create function public.belkhi_privacy_review(p_id uuid,p_status text,p_reply text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare msg text:=btrim(p_reply,E' \r\n\t');
begin
  if not belkhi_private.privacy_owner() then raise exception 'Нет доступа.' using errcode='42501';end if;
  if p_status='review' then
    update belkhi_private.privacy_requests set status='review',review_at=now() where id=p_id and status='new';
  elsif p_status='answered' and length(msg) between 1 and 1500 then
    update belkhi_private.privacy_requests set status='answered',answered_at=now(),reply=msg
      where id=p_id and status='review';
  else raise exception 'Проверьте ответ.' using errcode='22023';end if;
  return found;
end;$$;
revoke all on function public.belkhi_privacy_requests(int,boolean),public.belkhi_privacy_submit(text),
 public.belkhi_privacy_review(uuid,text,text) from public,anon,authenticated;
grant execute on function public.belkhi_privacy_requests(int,boolean),public.belkhi_privacy_submit(text),
 public.belkhi_privacy_review(uuid,text,text) to authenticated;

-- Daily with postgres only. Aggregate counts contain no account identifiers.
create function belkhi_private.privacy_cleanup()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Moscow')::date;
  visits_n bigint; mail_n bigint; errors_n bigint; notes_n bigint; stale_n bigint; passes_n bigint;
begin
  delete from belkhi_private.visits where day<today-89;
  get diagnostics visits_n=row_count;
  delete from belkhi_private.mail_events where created_at<now()-interval '90 days';
  get diagnostics mail_n=row_count;
  delete from belkhi_private.pilot_feedback where day<today-29;
  get diagnostics errors_n=row_count;
  delete from belkhi_private.feedback_details where sent_at<now()-interval '30 days';
  get diagnostics notes_n=row_count;
  delete from belkhi_private.pilot_throttle where minute<date_trunc('minute',now());
  delete from belkhi_private.pilot_passes where expires_at<=now();
  get diagnostics passes_n=row_count;
  delete from auth.users u using belkhi_private.registration_consents c
    where u.id=c.account and c.agreement='2026-12-23.2' and c.personal='2026-12-23.2'
    and c.confirmed_at is null and c.recorded_at<now()-interval '7 days'
    and u.created_at<now()-interval '7 days' and u.updated_at<now()-interval '7 days'
    and u.email_confirmed_at is null and u.last_sign_in_at is null and u.invited_at is null
    and u.deleted_at is null and u.phone is null and u.phone_confirmed_at is null
    and u.is_super_admin is not true and (u.raw_app_meta_data->>'belkhi_role') is null
    and not exists(select from public.belkhi_identities where user_id=u.id);
  get diagnostics stale_n=row_count;
  return jsonb_build_object('visits',visits_n,'mail',mail_n,'counters',errors_n,'feedback',notes_n,'unconfirmed',stale_n,'passes',passes_n);
end;$$;
revoke all on function belkhi_private.privacy_cleanup() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
