-- Install only on the dedicated pilot instance, after the Belkhi migrations.
begin;
create or replace function belkhi_private.pilot_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare handle text := new.raw_app_meta_data->>'belkhi_pilot_handle';
begin
 if tg_op='UPDATE' and old.raw_app_meta_data->>'belkhi_pilot_handle' is not null
    and old.raw_app_meta_data->>'belkhi_pilot_handle' is distinct from handle then
   raise exception 'Логин пилота менять нельзя.';
 end if;
 if handle is null then return new; end if;
 if new.email is distinct from handle||'@pilot.invalid'
    or new.raw_user_meta_data ?| array['role','belkhi_role','app_metadata','belkhi_pilot_handle']
    or new.raw_app_meta_data ? 'belkhi_role' then
   raise exception 'Недопустимые права или логин тестового аккаунта.' using errcode='42501';
 end if;
 if tg_op='INSERT' or old.raw_app_meta_data->>'belkhi_pilot_handle' is null then
   insert into public.belkhi_identities(user_id,birth_date,username)
      values(new.id,date '1990-01-01',handle);
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.pilot_identity() from public,anon,authenticated,service_role;
create or replace trigger belkhi_pilot_identity after insert or update of email,raw_app_meta_data,raw_user_meta_data
 on auth.users for each row execute function belkhi_private.pilot_identity();
commit;
