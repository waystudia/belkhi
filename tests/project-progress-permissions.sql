-- Run after belkhi_project_progress. Synthetic users, tenders, notifications and progress all roll back.
begin;
insert into auth.users(id) values
 ('d5100000-0000-4000-8000-000000000001'),
 ('d5100000-0000-4000-8000-000000000002'),
 ('d5100000-0000-4000-8000-000000000003');
insert into public.belkhi_tenders(id,owner_id,details) values
 ('d5200000-0000-4000-8000-000000000001','d5100000-0000-4000-8000-000000000001','{}'),
 ('d5200000-0000-4000-8000-000000000002','d5100000-0000-4000-8000-000000000001','{}');
insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values
 ('d5200000-0000-4000-8000-000000000001','d5100000-0000-4000-8000-000000000002','{}',100,'test'),
 ('d5200000-0000-4000-8000-000000000001','d5100000-0000-4000-8000-000000000003','{}',200,'test');
set local role authenticated;
select set_config('request.jwt.claim.sub','d5100000-0000-4000-8000-000000000001',true);
update public.belkhi_tenders set winner='d5100000-0000-4000-8000-000000000002'
 where id='d5200000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','d5100000-0000-4000-8000-000000000002',true);
insert into public.belkhi_project_progress(tender_id,plan,log) values
 ('d5200000-0000-4000-8000-000000000001','[{"id":"stage","name":"Foundation","tasks":[]}]',
 '[{"at":1796227200000,"text":"Stage created","photo":null}]');
do $$ declare n integer; begin
 if not exists(select 1 from public.belkhi_project_progress where tender_id='d5200000-0000-4000-8000-000000000001'
   and revision=1 and updated_by='d5100000-0000-4000-8000-000000000002' and updated_at is not null) then
  raise exception 'FAIL first revision or server audit not set'; end if;
 update public.belkhi_project_progress set plan='[{"id":"stage","name":"Changed foundation","tasks":[]}]'
  where tender_id='d5200000-0000-4000-8000-000000000001' and revision=1;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'FAIL winner cannot save current revision'; end if;
 update public.belkhi_project_progress set plan='[]'
  where tender_id='d5200000-0000-4000-8000-000000000001' and revision=1;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'FAIL stale revision overwrote plan'; end if;
 begin
  update public.belkhi_project_progress set revision=99;
  raise exception 'FAIL client can forge revision';
 exception when insufficient_privilege then null; end;
 begin
  update public.belkhi_project_progress set updated_by='d5100000-0000-4000-8000-000000000001';
  raise exception 'FAIL client can forge updater';
 exception when insufficient_privilege then null; end;
 begin
  update public.belkhi_project_progress set plan='[{"id":"stage","name":"Plan","tasks":[],"contacts":{"email":"not-progress@example.invalid"}}]';
  raise exception 'FAIL non-progress payload allowed';
 exception when check_violation then null; end;
 begin
  insert into public.belkhi_project_progress(tender_id,plan,log) values
   ('d5200000-0000-4000-8000-000000000002','[]','[]');
  raise exception 'FAIL open tender permits progress';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','d5100000-0000-4000-8000-000000000001',true);
do $$ declare n integer; begin
 select count(*) into n from public.belkhi_project_progress where tender_id='d5200000-0000-4000-8000-000000000001' and revision=2;
 if n<>1 then raise exception 'FAIL customer cannot read shared updated progress'; end if;
 update public.belkhi_project_progress set plan='[]' where tender_id='d5200000-0000-4000-8000-000000000001';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'FAIL customer can overwrite specialist progress'; end if;
end $$;
select set_config('request.jwt.claim.sub','d5100000-0000-4000-8000-000000000003',true);
do $$ declare n integer; begin
 select count(*) into n from public.belkhi_project_progress where tender_id='d5200000-0000-4000-8000-000000000001';
 if n<>0 then raise exception 'FAIL losing bidder sees project'; end if;
 update public.belkhi_project_progress set plan='[]' where tender_id='d5200000-0000-4000-8000-000000000001';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'FAIL losing bidder changes project'; end if;
end $$;
set local role anon;
do $$ begin
 begin
  perform 1 from public.belkhi_project_progress;
  raise exception 'FAIL anonymous progress readable';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: shared owner/winner progress, winner-only writes, server audit columns, revision conflicts, JSON whitelist, open-tender/losing-bidder/anonymous denial' as result;
