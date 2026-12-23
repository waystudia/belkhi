begin;
-- Keep an immutable server-side snapshot, independent of subsequent profile edits.
create table belkhi_private.registration_consents (
  account uuid primary key references auth.users(id) on delete cascade,
  agreement text not null,
  personal text not null,
  recorded_at timestamptz not null default now()
);
alter table belkhi_private.registration_consents enable row level security;
revoke all on belkhi_private.registration_consents from public,anon,authenticated;
create function belkhi_private.record_registration_consent()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into belkhi_private.registration_consents(account,agreement,personal)
    values(new.id,new.raw_user_meta_data->>'terms_version',new.raw_user_meta_data->>'personal_version');
  return new;
end;$$;
revoke all on function belkhi_private.record_registration_consent() from public,anon,authenticated;
create trigger registration_consents after insert on auth.users for each row
when (new.raw_user_meta_data->>'terms_version'='2026-12-23.1'
 and new.raw_user_meta_data->>'personal_version'='2026-12-23.1')
execute function belkhi_private.record_registration_consent();

-- Older clients have no analytics choice. Discard their automatic events.
alter function public.belkhi_count_visit(text,uuid) set schema belkhi_private;
revoke all on function belkhi_private.belkhi_count_visit(text,uuid) from public,anon,authenticated,service_role;
create function public.belkhi_count_visit(p_section text,p_guest uuid,p_consent text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_consent='2026-12-23.1' then
    perform belkhi_private.belkhi_count_visit(p_section,p_guest);
  end if;
end;$$;
revoke all on function public.belkhi_count_visit(text,uuid,text) from public,anon;
grant execute on function public.belkhi_count_visit(text,uuid,text) to authenticated,service_role;
drop function public.belkhi_pilot_event(text,text);
create function public.belkhi_pilot_event(p_area text,p_kind text,p_consent text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_kind in ('runtime','promise') and p_consent is distinct from '2026-12-23.1' then return false; end if;
  return belkhi_private.pilot_event(p_area,p_kind);
end;$$;
revoke all on function public.belkhi_pilot_event(text,text,text) from public,anon;
revoke execute on function belkhi_private.pilot_event(text,text) from authenticated;
grant execute on function public.belkhi_pilot_event(text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
