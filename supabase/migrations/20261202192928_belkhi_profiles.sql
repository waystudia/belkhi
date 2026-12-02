-- Own account profiles are synchronized between devices; they are not a public directory.
create table public.belkhi_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('customer', 'worker')),
  profile jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, role),
  constraint profile_object check (jsonb_typeof(profile) = 'object'),
  constraint profile_required_fields check (profile ?& array['name','type','city','about']),
  constraint profile_size check (octet_length(profile::text) <= 20000),
  constraint profile_allowed_fields check (
    profile - (case when role = 'customer' then array['name','type','city','about','handle']
      else array['name','type','city','about','handle','years','areas','skills'] end) = '{}'::jsonb
  ),
  constraint profile_name check (
    profile ? 'name' and jsonb_typeof(profile->'name') = 'string'
    and length(btrim(profile->>'name')) between 1 and 90
  ),
  constraint profile_type check (
    jsonb_typeof(profile->'type') = 'string' and
    ((role = 'customer' and profile->>'type' in ('Частный заказчик','Компания-заказчик')) or
     (role = 'worker' and profile->>'type' in ('Частный мастер','Строительная компания')))
  ),
  constraint profile_city check (
    jsonb_typeof(profile->'city') = 'string' and length(profile->>'city') <= 100
    and (role <> 'worker' or length(btrim(profile->>'city')) > 0)
  ),
  constraint profile_about check (
    jsonb_typeof(profile->'about') = 'string' and length(profile->>'about') <= case when role='customer' then 500 else 1500 end
  ),
  constraint profile_handle check (
    not profile ? 'handle' or (jsonb_typeof(profile->'handle') = 'string' and profile->>'handle' ~ '^[a-z0-9._]{3,30}$')
  ),
  constraint worker_profile_fields check (
    role <> 'worker' or (
      profile ?& array['years','areas','skills']
      and jsonb_typeof(profile->'areas') = 'string'
      and length(btrim(profile->>'areas')) between 1 and 2000
      and case when jsonb_typeof(profile->'skills') = 'array' then jsonb_array_length(profile->'skills') between 1 and 17 else false end
      and ((profile->'years' = '""'::jsonb) or
        (jsonb_typeof(profile->'years') = 'number' and profile->>'years' ~ '^(100|[0-9]{1,2})$'))
    )
  )
);
alter table public.belkhi_profiles enable row level security;
revoke all on public.belkhi_profiles from public, anon, authenticated;
grant select, insert on public.belkhi_profiles to authenticated;
-- Upsert updates its supplied conflict keys as well. RLS WITH CHECK prevents ownership changes.
grant update (user_id, role, profile) on public.belkhi_profiles to authenticated;
create policy profiles_own_read on public.belkhi_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_own_insert on public.belkhi_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profiles_own_update on public.belkhi_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy profiles_unblocked on public.belkhi_profiles as restrictive for all to authenticated
  using (not exists (select 1 from public.belkhi_account_blocks where user_id = (select auth.uid())))
  with check (not exists (select 1 from public.belkhi_account_blocks where user_id = (select auth.uid())));

create function belkhi_private.profile_timestamp() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function belkhi_private.profile_timestamp() from public, anon, authenticated;
create trigger profile_updated_at before insert or update on public.belkhi_profiles
  for each row execute function belkhi_private.profile_timestamp();
