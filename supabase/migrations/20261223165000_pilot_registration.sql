begin;
alter table public.belkhi_identities alter column birth_date drop not null;
revoke insert,update on public.belkhi_identities from authenticated;
grant insert(user_id,username),update(username) on public.belkhi_identities to authenticated;

alter table belkhi_private.registration_consents add column company text, add column confirmed_at timestamptz;
drop trigger registration_consents on auth.users;
create or replace function belkhi_private.record_registration_consent()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into belkhi_private.registration_consents(account,agreement,personal,company,confirmed_at)
    values(new.id,new.raw_user_meta_data->>'terms_version',new.raw_user_meta_data->>'personal_version',
      new.raw_user_meta_data->>'company_version',new.email_confirmed_at);
  elsif new.email_confirmed_at is not null then
    update belkhi_private.registration_consents set confirmed_at=new.email_confirmed_at
    where account=new.id and confirmed_at is null;
  end if;
  return new;
end;$$;
create trigger registration_consents after insert on auth.users for each row
when (new.raw_user_meta_data->>'terms_version'='2026-12-23.2'
 and new.raw_user_meta_data->>'personal_version'='2026-12-23.2')
execute function belkhi_private.record_registration_consent();
create trigger registration_confirmation after update of email_confirmed_at on auth.users
for each row execute function belkhi_private.record_registration_consent();

-- Only the owner issues company invitations. The token is returned once.
create table belkhi_private.pilot_passes(
  fingerprint bytea primary key, company boolean not null,
  expires_at timestamptz not null, recipient bytea,
  issued_by uuid references auth.users(id) on delete cascade
);
alter table belkhi_private.pilot_passes enable row level security;
revoke all on belkhi_private.pilot_passes from public,anon,authenticated;
create function public.belkhi_company_invitation(p_ready boolean)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); code text:=replace(gen_random_uuid()::text,'-','');
begin
 if not exists(select from auth.users where id=actor and raw_app_meta_data->>'belkhi_role'='owner')
    or exists(select from public.belkhi_account_blocks where user_id=actor)
    then raise exception 'Только для владельца' using errcode='42501';end if;
 if p_ready is not true then
    update belkhi_private.pilot_passes set expires_at=now() where company and issued_by=actor and expires_at>now();
    return '';
 end if;
 insert into belkhi_private.pilot_passes values(sha256(convert_to(code,'UTF8')),true,now()+interval '48 hours',null,actor);
 return code;
end;$$;
revoke all on function public.belkhi_company_invitation(boolean) from public,anon;
grant execute on function public.belkhi_company_invitation(boolean) to authenticated;

-- Reserve one address per invitation, including retries, without storing the link.
create function public.belkhi_signup_invitation(p_code text,p_email text,p_company boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare fp bytea:=sha256(convert_to(p_code,'UTF8'));
 target bytea:=sha256(convert_to(p_code||lower(p_email),'UTF8'));
 expiry timestamptz;
begin
 if p_company is false then
   if p_code !~ '^[0-9a-f]{64}$' then return false;end if;
   begin
     expiry:=(belkhi_invites.preview(p_code)->>'expires_at')::timestamptz;
   exception when sqlstate 'P0001' then return false;end;
   if expiry is null or expiry<=now() then return false;end if;
   insert into belkhi_private.pilot_passes(fingerprint,company,expires_at)
     values(fp,false,expiry) on conflict do nothing;
 end if;
 update belkhi_private.pilot_passes set recipient=target where fingerprint=fp
   and expires_at>now() and company=p_company and (recipient is null or recipient=target);
 return found;
end;$$;
revoke all on function public.belkhi_signup_invitation(text,text,boolean) from public,anon,authenticated;
grant execute on function public.belkhi_signup_invitation(text,text,boolean) to service_role;

-- Block automatic statistics and push for old clients as well.
revoke execute on function public.belkhi_count_visit(text,uuid,text) from authenticated,service_role;
create or replace function public.belkhi_pilot_event(p_area text,p_kind text,p_consent text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_kind in ('runtime','promise') then return false; end if;
 return belkhi_private.pilot_event(p_area,p_kind);
end;$$;
create function belkhi_private.pilot_no_push() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Внешние уведомления отключены';end;$$;
create trigger pilot_no_push before insert or update on belkhi_private.push_devices
 for each row execute function belkhi_private.pilot_no_push();
create function belkhi_private.pilot_check_manager() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not exists(
   select from belkhi_private.registration_consents where account=auth.uid()
    and company='2026-12-23.2' and confirmed_at is not null
 ) and not exists(select from auth.users where id=auth.uid() and raw_app_meta_data->>'belkhi_role'='owner')
 then raise exception 'Создание объекта доступно руководителю компании.' using errcode='42501';end if;
 return new;
end;$$;
create trigger pilot_check_manager before insert on public.belkhi_tenders
 for each row execute function belkhi_private.pilot_check_manager();
notify pgrst,'reload schema';
commit;
