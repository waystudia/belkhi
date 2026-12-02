-- Run after the belkhi_profiles migration. Everything, including synthetic Auth users, rolls back.
begin;
insert into auth.users(id) values
 ('d3100000-0000-4000-8000-000000000001'),
 ('d3100000-0000-4000-8000-000000000002'),
 ('d3100000-0000-4000-8000-000000000003');
set local role authenticated;
select set_config('request.jwt.claim.sub','d3100000-0000-4000-8000-000000000001',true);
insert into public.belkhi_profiles(user_id,role,profile,updated_at) values
 ('d3100000-0000-4000-8000-000000000001','customer',
 '{"name":"Profile test owner","type":"Частный заказчик","city":"Грозный","about":"Test own customer"}','2000-01-01');
-- This is the same column projection used by PostgREST merge-duplicate upsert.
insert into public.belkhi_profiles(user_id,role,profile) values
 ('d3100000-0000-4000-8000-000000000001','customer',
 '{"name":"Updated owner","type":"Частный заказчик","city":"Грозный","about":"Updated own customer"}')
on conflict(user_id,role) do update set user_id=excluded.user_id,role=excluded.role,profile=excluded.profile;
insert into public.belkhi_profiles(user_id,role,profile) values
 ('d3100000-0000-4000-8000-000000000001','worker',
 '{"name":"Profile test worker","type":"Частный мастер","city":"Грозный","about":"Test own specialist","years":5,"areas":"Грозный","skills":["Фундамент"]}');
do $$ declare n integer; begin
 select count(*) into n from public.belkhi_profiles;
 if n<>2 then raise exception 'FAIL own customer and specialist profiles not visible'; end if;
 if not exists(select 1 from public.belkhi_profiles where role='customer' and profile->>'name'='Updated owner' and updated_at>'2020-01-01') then
  raise exception 'FAIL upsert/timestamp not applied'; end if;
 begin
  insert into public.belkhi_profiles(user_id,role,profile) values
   ('d3100000-0000-4000-8000-000000000002','customer',
   '{"name":"Forged owner","type":"Частный заказчик","city":"Грозный","about":"Test"}');
  raise exception 'FAIL forged owner insert allowed';
 exception when insufficient_privilege then null; end;
 begin
  update public.belkhi_profiles set user_id='d3100000-0000-4000-8000-000000000003' where role='customer';
  raise exception 'FAIL ownership reassignment allowed';
 exception when insufficient_privilege then null; end;
 begin
  update public.belkhi_profiles set profile=profile||'{"email":"not-stored@example.invalid"}'::jsonb where role='customer';
  raise exception 'FAIL non-profile field accepted';
 exception when check_violation then null; end;
 begin
  update public.belkhi_profiles set profile='{"name":"Missing required fields"}' where role='customer';
  raise exception 'FAIL incomplete profile accepted';
 exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','d3100000-0000-4000-8000-000000000002',true);
do $$ declare n integer; begin
 select count(*) into n from public.belkhi_profiles;
 if n<>0 then raise exception 'FAIL foreign profiles exposed'; end if;
 update public.belkhi_profiles set profile='{"name":"Changed by outsider","type":"Частный заказчик","city":"Грозный","about":"Test"}'
 where user_id='d3100000-0000-4000-8000-000000000001';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'FAIL outsider can modify profile'; end if;
end $$;
insert into public.belkhi_profiles(user_id,role,profile) values
 ('d3100000-0000-4000-8000-000000000002','customer',
 '{"name":"Second own account","type":"Частный заказчик","city":"Грозный","about":"Second test"}');
reset role;
insert into public.belkhi_account_blocks(user_id) values ('d3100000-0000-4000-8000-000000000003');
set local role authenticated;
select set_config('request.jwt.claim.sub','d3100000-0000-4000-8000-000000000003',true);
do $$ begin
 begin
  insert into public.belkhi_profiles(user_id,role,profile) values
   ('d3100000-0000-4000-8000-000000000003','customer',
   '{"name":"Blocked profile","type":"Частный заказчик","city":"Грозный","about":"Blocked test"}');
  raise exception 'FAIL blocked account can save profiles';
 exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
 begin
  perform 1 from public.belkhi_profiles;
  raise exception 'FAIL anonymous profile read allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: own customer+worker upsert/read, server timestamp, other-account read/update denial, forged owner/reassignment denied, unknown/incomplete fields rejected, blocked and anonymous access denied' as result;
