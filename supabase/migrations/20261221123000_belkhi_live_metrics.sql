begin;
create table belkhi_private.visits (
 day date not null, section text not null, audience text not null, visitor uuid not null, views integer not null default 1,
 primary key(day,section,audience,visitor)
);
create table belkhi_private.mail_events (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), purpose text not null,
 state text not null, recipient text not null
);
create index mail_by_time on belkhi_private.mail_events(created_at);
alter table belkhi_private.visits enable row level security;
alter table belkhi_private.mail_events enable row level security;
revoke all on belkhi_private.visits,belkhi_private.mail_events from public,anon,authenticated;

-- Only the gateway can record mail. Reserve quota before handing a message to SMTP.
create function public.belkhi_mail_record(p_action text,p_email text,p_purpose text,p_id uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare address text:=lower(btrim(p_email)); confirmed boolean; item uuid;
begin
 if p_purpose not in ('signup','recovery') then raise exception 'purpose';end if;
 if p_action='reserve' then
   perform pg_advisory_xact_lock(96451130);
   select email_confirmed_at is not null into confirmed from auth.users where lower(email)=address;
   if (p_purpose='signup' and confirmed) or (p_purpose='recovery' and confirmed is not true) then return 'skip';end if;
   if (select count(*) from belkhi_private.mail_events where created_at>=date_trunc('month',now(),'Europe/Moscow') and state<>'verified')>=900 then return 'limit';end if;
   delete from belkhi_private.mail_events where created_at<now()-interval '90 days';
   insert into belkhi_private.mail_events(purpose,state,recipient) values(p_purpose,'queued',left(address,1)||'***@'||split_part(address,'@',2)) returning id into item;
   return item::text;
 elsif p_action='verified' then
   insert into belkhi_private.mail_events(purpose,state,recipient) values(p_purpose,'verified',left(address,1)||'***@'||split_part(address,'@',2));
 elsif p_action in ('sent','failed') then
   update belkhi_private.mail_events set state=p_action where id=p_id and state='queued';
 else raise exception 'action'; end if;
 return 'ok';
end;$$;
revoke all on function public.belkhi_mail_record(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.belkhi_mail_record(text,text,text,uuid) to service_role;

create function public.belkhi_count_visit(p_section text,p_guest uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); audience_key text:='guest'; today date:=(now() at time zone 'Europe/Moscow')::date;
begin
 if p_section is null or p_section not in ('login','signup','password','start','market','list','new','tender','offers','estimate','works','tasks','team','documents','notifications','account','specialists','resume','vacancies','vacancy','search','other') then return;end if;
 if actor is not null then
   select case when raw_app_meta_data->>'belkhi_role'='owner' then 'admin'
      when raw_user_meta_data->>'belkhi_starting_mode' in ('customer','worker') then raw_user_meta_data->>'belkhi_starting_mode'
      else 'new' end into audience_key from auth.users where id=actor;
   if audience_key is null or audience_key='admin' or exists(select from public.belkhi_account_blocks where user_id=actor) then return;end if;
 end if;
 if coalesce(actor,p_guest) is null then return;end if;
 delete from belkhi_private.visits where day<today-89;
 insert into belkhi_private.visits as v(day,section,audience,visitor) values(today,p_section,audience_key,coalesce(actor,p_guest))
 on conflict (day,section,audience,visitor) do update set views=least(v.views+1,10000);
end;$$;
revoke all on function public.belkhi_count_visit(text,uuid) from public,anon,authenticated;
grant execute on function public.belkhi_count_visit(text,uuid) to authenticated,service_role;

create function public.belkhi_metrics(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Moscow')::date; first_day date; since timestamptz;
begin
 if not exists(select from auth.users where id=auth.uid() and raw_app_meta_data->>'belkhi_role'='owner')
    or exists(select from public.belkhi_account_blocks where user_id=auth.uid()) then raise exception 'Нет доступа' using errcode='42501';end if;
 if p_days is null or p_days not in (1,7,30,90) then raise exception 'period';end if;
 first_day:=today-p_days+1;since:=first_day::timestamp at time zone 'Europe/Moscow';
 return (with v as (select * from belkhi_private.visits where day>=first_day),
 a as (select u.created_at,u.email_confirmed_at,u.raw_user_meta_data->>'belkhi_starting_mode' as mode,
 i.username, u.last_sign_in_at from auth.users u left join public.belkhi_identities i on i.user_id=u.id
 where u.raw_app_meta_data->>'belkhi_role' is distinct from 'owner' and u.deleted_at is null),
 m as (select * from belkhi_private.mail_events where created_at>=since)
 select jsonb_build_object(
 'views',(select coalesce(sum(views),0) from v),
 'active',(select count(distinct visitor) from v where audience<>'guest'),
 'guests',(select count(distinct visitor) from v where audience='guest'),
 'audience',(select jsonb_agg(r) from (select audience,sum(views) views,count(distinct visitor) people from v group by audience order by 2 desc) r),
 'pages',(select jsonb_agg(r) from (select section,sum(views) views from v group by section order by 2 desc) r),
 'trend',(select jsonb_agg(r) from (select today-n as day,coalesce(sum(views),0) views from generate_series(0,p_days-1) n left join v on v.day=today-n group by n order by n desc) r),
 'accounts',(select jsonb_build_object('total',count(*) filter(where email_confirmed_at is not null),
 'customers',count(*) filter(where mode='customer'),'workers',count(*) filter(where mode='worker'),
 'other',count(*) filter(where email_confirmed_at is not null and mode is null),
 'started',count(*) filter(where created_at>=since),'confirmed',count(*) filter(where created_at>=since and email_confirmed_at is not null),
 'complete',count(*) filter(where created_at>=since and username is not null and mode is not null),
 'signed',count(*) filter(where last_sign_in_at>=since)) from a),
 'mail',(select jsonb_agg(r) from (select purpose,state,count(*) total from m group by purpose,state) r),
 'recent',(select jsonb_agg(r) from (select purpose,state,recipient,created_at from m order by created_at desc limit 25) r),
 'monthUsed',(select count(*) from belkhi_private.mail_events where created_at>=date_trunc('month',now(),'Europe/Moscow') and state<>'verified'),
 'business',jsonb_build_object('tenders',(select count(*) from public.belkhi_tenders where created_at>=since),
 'bids',(select count(*) from public.belkhi_tender_bids where created_at>=since),
 'selected',(select count(*) from public.belkhi_deal_events where kind='winner' and created_at>=since),
 'closed',(select count(distinct tender_id) from public.belkhi_deal_events where kind='closed' and created_at>=since),
 'resumes',(select count(*) from belkhi_private.directory_resumes where published and created_at>=since),
 'vacancies',(select count(*) from belkhi_private.directory_vacancies where published and created_at>=since))));
end;$$;
revoke all on function public.belkhi_metrics(integer) from public,anon;
grant execute on function public.belkhi_metrics(integer) to authenticated;
commit;
