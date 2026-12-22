begin;
-- Only deliberate user submissions. Automatic errors remain aggregate counters.
create table belkhi_private.feedback_details (
  id bigint generated always as identity primary key,
  sent_at timestamptz not null default now(),
  sender uuid not null references auth.users(id) on delete cascade,
  area text not null, kind text not null,
  message text not null check(length(message)<=1500),
  screenshot bytea check(octet_length(screenshot)<=600000)
);
create index feedback_user_time on belkhi_private.feedback_details(sender,sent_at);
create index feedback_time on belkhi_private.feedback_details(sent_at);
alter table belkhi_private.feedback_details enable row level security;
revoke all on belkhi_private.feedback_details from public,anon,authenticated;

create function belkhi_private.feedback_submit(p_area text,p_kind text,p_message text,p_image text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid := belkhi_private.team_actor();
  msg text := btrim(coalesce(p_message,''));
  picture bytea;
begin
  if p_kind in ('runtime','promise') or length(msg)>1500 or octet_length(p_image)>800000
    or (msg='' and p_image is null) then
    raise exception 'Проверьте отзыв.' using errcode='22023';
  end if;
  if p_image is not null then
    picture:=decode(p_image,'base64');
    if substring(picture from 1 for 3)<>decode('ffd8ff','hex')
       or substring(picture from octet_length(picture)-1)<>decode('ffd9','hex') then
      raise exception 'Нужен снимок JPEG.' using errcode='22023';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,221530));
  delete from belkhi_private.feedback_details where sent_at<now()-interval '30 days';
  if (select count(*) from belkhi_private.feedback_details
      where sender=actor and sent_at>now()-interval '24 hours')>=20 then
    return false;
  end if;
  -- Same category validation and throttle, counter and message committed together.
  if not belkhi_private.pilot_event(p_area,p_kind) then return false; end if;
  insert into belkhi_private.feedback_details(sender,area,kind,message,screenshot)
    values(actor,p_area,p_kind,msg,picture);
  return true;
end;$$;

create function belkhi_private.feedback_read(p_before bigint,p_image bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not exists (select from auth.users where id=actor and raw_app_meta_data->>'belkhi_role'='owner')
     or exists (select from public.belkhi_account_blocks where user_id=actor)
  then raise exception 'Нет доступа.' using errcode='42501'; end if;
  if p_image is not null then
    return (select jsonb_build_object('jpeg',replace(encode(screenshot,'base64'),chr(10),''))
      from belkhi_private.feedback_details where id=p_image and sent_at>=now()-interval '30 days');
  end if;
  return (select coalesce(jsonb_agg(r order by r.id desc),'[]'::jsonb) from (
    select id,sent_at,area,kind,message,screenshot is not null as has_image
    from belkhi_private.feedback_details where sent_at>=now()-interval '30 days'
      and (p_before is null or id<p_before) order by id desc limit 10
  ) r);
end;$$;

create function public.belkhi_feedback_submit(p_area text,p_kind text,p_message text,p_image text)
returns boolean language sql security invoker set search_path='' as $$
 select belkhi_private.feedback_submit(p_area,p_kind,p_message,p_image)
$$;
create function public.belkhi_feedback_read(p_before bigint default null,p_image bigint default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select belkhi_private.feedback_read(p_before,p_image)
$$;
revoke all on function public.belkhi_feedback_submit(text,text,text,text),public.belkhi_feedback_read(bigint,bigint),
 belkhi_private.feedback_submit(text,text,text,text),belkhi_private.feedback_read(bigint,bigint) from public,anon,authenticated;
grant execute on function public.belkhi_feedback_submit(text,text,text,text),public.belkhi_feedback_read(bigint,bigint),
 belkhi_private.feedback_submit(text,text,text,text),belkhi_private.feedback_read(bigint,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
