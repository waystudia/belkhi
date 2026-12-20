-- Full customer / manager / foreman / worker / outsider exercise.
-- Run only against an isolated database after applying all migrations.
begin;
insert into auth.users(id)
select ('ea720000-0000-4000-8000-00000000000'||i)::uuid from generate_series(1,6) i;
insert into public.belkhi_identities(user_id,birth_date,username)
select ('ea720000-0000-4000-8000-00000000000'||i)::uuid,'1990-01-01','deal_qa_ea72_'||i from generate_series(1,6) i;

-- Transaction-local helpers leave no new database objects on rollback.
create function pg_temp.deal_as(actor uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub',actor::text,true); end $$;
create function pg_temp.deal_refused(action text,args jsonb,expected text default '42501',message text default '%')
returns void language plpgsql as $$
begin
 begin perform public.belkhi_deal(action,args);
 exception when others then
   if sqlstate<>expected or sqlerrm not like message then raise;end if;
   return;
 end;
 raise exception 'FAIL forbidden operation % by % succeeded',action,auth.uid();
end $$;
set local role anon;
do $$ begin
  begin perform public.belkhi_deal('get','{}');raise exception 'FAIL anonymous access';
  exception when insufficient_privilege then null;end;
end $$;

set local role authenticated;
do $$
declare
 buyer uuid:='ea720000-0000-4000-8000-000000000001';
 manager uuid:='ea720000-0000-4000-8000-000000000002';
 foreman uuid:='ea720000-0000-4000-8000-000000000003';
 worker uuid:='ea720000-0000-4000-8000-000000000004';
 outsider uuid:='ea720000-0000-4000-8000-000000000005';
 colleague uuid:='ea720000-0000-4000-8000-000000000006';
 tid uuid:='ea720000-0000-4000-8000-000000000010';
 second_id uuid:='ea720000-0000-4000-8000-000000000011';
 args jsonb:=jsonb_build_object('tender_id',tid);
 other_args jsonb:=jsonb_build_object('tender_id',second_id);
 materials jsonb:=args||'{"kind":"materials","purpose":"PRIVATE","amount":32123}';
 extra jsonb:=args||'{"kind":"extra","purpose":"Усиление","reason":"PRIVATE","amount":6000}';
 assignment jsonb:=args||jsonb_build_object('stage','bid-scope','task','bid-0','member',worker,
   'name','Опалубка','type','Количество','unit','м²','target',10,'due','2099-12-10');
 lead jsonb:=args||jsonb_build_object('member',foreman);
 data jsonb; rev bigint; result jsonb; rid jsonb; added text; expected_id uuid; denied_relation text;
begin
 perform pg_temp.deal_as(buyer);
 insert into public.belkhi_tenders(id,owner_id,details) values(tid,buyer,'{"title":"Фундамент","budget":550000}'),(second_id,buyer,'{"title":"Другой объект"}');
 perform pg_temp.deal_refused('get',args);
 perform pg_temp.deal_as(manager);
 insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period,terms) values
   (tid,manager,'{"name":"СК"}',500000,'2 недели','Беру на себя: Опалубка');
 perform pg_temp.deal_as(worker);
 insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period)
   values(second_id,worker,'{}',180000,'5 дней');
 perform pg_temp.deal_as(outsider);
 insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values(tid,outsider,'{}',520000,'1 месяц');
 perform pg_temp.deal_as(buyer);
 update public.belkhi_tenders set winner=manager where id=tid;
 update public.belkhi_tenders set winner=worker where id=second_id;
 data:=public.belkhi_deal('get',args);
 assert data->>'role'='customer' and data->>'status'='active' and data->>'total'='1','customer or bid scope';
 perform pg_temp.deal_refused('foreman',lead);
 assert data->>'foreman'=manager::text,'winner should review the scoped work by default';
 perform pg_temp.deal_refused('expense',extra,'P0001','Допработы%');
 perform public.belkhi_deal('expense',materials);
 perform pg_temp.deal_as(outsider);
 perform pg_temp.deal_refused('get',args);
 perform pg_temp.deal_as(manager);
 assert public.belkhi_deal('get',args)->>'role'='manager';
 perform pg_temp.deal_refused('review',args,'P0001','Завершите задачи%');
 perform pg_temp.deal_refused('foreman',lead,'P0001','Выберите сотрудника%');
 -- Seed accepted memberships outside the participant-facing API.
 execute 'reset role';
 insert into public.belkhi_project_members(tender_id,inviter_id,member_id,status)
   values(tid,manager,foreman,'accepted'),(tid,manager,worker,'accepted'),(tid,manager,colleague,'accepted'),(tid,manager,outsider,'pending');
 execute 'set local role authenticated';
 perform public.belkhi_deal('foreman',lead);
 perform pg_temp.deal_as(outsider);
 perform pg_temp.deal_refused('get',args);
 assert public.belkhi_deal('labels','{}')='{}','pending membership exposed';
 perform pg_temp.deal_as(manager);
 perform pg_temp.deal_refused('get',other_args);
 assert not (public.belkhi_deal('labels','{}') ? second_id::text),'employer sees personal project';
 perform pg_temp.deal_as(worker);
 data:=public.belkhi_deal('labels','{}');
 assert data->tid::text->>'role'='worker' and data->second_id::text->>'role'='manager','mixed roles';
 assert public.belkhi_deal('get',other_args)->>'role'='manager';
 perform public.belkhi_deal('expense',materials||other_args);
 data:=public.belkhi_deal('get',args);
 assert data->>'role'='worker' and jsonb_array_length(data->'team')=2;
 assert not (data ?| array['events','expenses','contract','price','plan']) and data::text not like '%PRIVATE%';
 foreach denied_relation in array array['belkhi_deals','belkhi_deal_events','belkhi_deal_expenses'] loop
   begin execute format('select * from public.%I',denied_relation);raise exception 'FAIL direct access to %',denied_relation;
   exception when insufficient_privilege then null;end;
 end loop;
 perform pg_temp.deal_refused('create',assignment);
 perform pg_temp.deal_refused('assign',assignment);
 perform pg_temp.deal_refused('foreman',lead);
 perform pg_temp.deal_refused('expense',materials);
 perform pg_temp.deal_refused('review',args);
 perform pg_temp.deal_as(foreman);
 data:=public.belkhi_deal('get',args);
 assert data->>'role'='foreman' and data?'plan' and jsonb_array_length(data->'team')=3;
 assert not (data ?| array['events','expenses','contract','price']) and data::text not like '%PRIVATE%';
 perform pg_temp.deal_refused('expense',materials);
 perform pg_temp.deal_refused('foreman',lead);
 perform pg_temp.deal_refused('review',args);
 assignment:=assignment||jsonb_build_object('revision',data->'revision');
 perform pg_temp.deal_refused('assign',assignment||jsonb_build_object('member',outsider),'P0001','Выберите сотрудника%');
 perform public.belkhi_deal('assign',assignment);
 perform pg_temp.deal_refused('assign',assignment,'P0001','Обновите план%');
 data:=public.belkhi_deal('get',args);
 perform public.belkhi_deal('create',args||jsonb_build_object('revision',data->'revision','stage','bid-scope','member',foreman,'name','Проверить качество'));
 data:=public.belkhi_deal('get',args);
 added:=data#>>'{plan,0,tasks,1,id}';
 assert added is not null;
 rev:=(data->>'revision')::bigint;
 perform pg_temp.deal_as(colleague);
 begin perform public.belkhi_team_report(tid,'bid-0',rev,10);raise exception 'FAIL report on another person task';
 exception when insufficient_privilege then null;end;
 perform pg_temp.deal_as(worker);
 begin perform public.belkhi_team_report(tid,'bid-0',rev-1,10);raise exception 'FAIL stale report';
 exception when serialization_failure then null;end;
 begin perform public.belkhi_team_report(tid,'bid-0',rev,11);raise exception 'FAIL overdelivery';
 exception when raise_exception then if sqlerrm not like 'Объём превышает%' then raise;end if;end;
 result:=public.belkhi_team_report(tid,'bid-0',rev,10,'Исправить крепление','data:image/png;base64,QQ==');
 assert result->>'pending'='true' and result#>>'{task,count}'='0','pending work must not increase progress';
 begin perform public.belkhi_team_report(tid,'bid-0',(result->>'revision')::bigint,10);raise exception 'FAIL duplicate report';
 exception when raise_exception then if sqlerrm not like 'Отчёт уже%' then raise;end if;end;
 data:=public.belkhi_deal('get',args);
 rid:=jsonb_build_object('id',data#>>'{reports,0,id}');
 perform pg_temp.deal_refused('accept',args||rid);
 perform pg_temp.deal_as(colleague);
 assert public.belkhi_deal('get',args)->'reports'='[]','other worker report visible';
 perform pg_temp.deal_as(buyer);
 assert public.belkhi_deal('get',args)->>'done'='0';
 perform pg_temp.deal_refused('accept',args||rid);
 perform pg_temp.deal_as(manager);
 begin update public.belkhi_project_progress set plan='[]' where tender_id=tid;raise exception 'FAIL editing pending work';
 exception when raise_exception then if sqlerrm not like 'Сначала примите отчёт%' then raise;end if;end;
 perform pg_temp.deal_as(foreman);
 data:=public.belkhi_deal('get',args);
 assert data#>>'{reports,0,canReview}'='true' and data#>>'{reports,0,photo}' is not null;
 perform pg_temp.deal_refused('return',args||rid,'P0001','Укажите%');
 perform public.belkhi_deal('return',args||rid||'{"reason":"Исправить"}');
 perform pg_temp.deal_refused('accept',args||rid,'P0001','Этот отчёт%');
 perform pg_temp.deal_as(worker);
 data:=public.belkhi_deal('get',args);
 assert data#>>'{reports,0,status}'='returned' and data#>>'{reports,0,reply}'='Исправить';
 result:=public.belkhi_team_report(tid,'bid-0',(data->>'revision')::bigint,10,'Исправлено');
 perform pg_temp.deal_as(foreman);
 data:=public.belkhi_deal('get',args);
 assert data#>>'{reports,0,status}'='pending','replacement report hidden by old report';
 rid:=jsonb_build_object('id',data#>>'{reports,0,id}');
 perform public.belkhi_deal('accept',args||rid);
 data:=public.belkhi_deal('get',args);
 assert data#>>'{plan,0,tasks,0,done}'='true' and data#>>'{plan,0,tasks,0,count}'='10';
 result:=public.belkhi_team_report(tid,added,(data->>'revision')::bigint);
 select jsonb_build_object('id',r->>'id') into rid from jsonb_array_elements(public.belkhi_deal('get',args)->'reports') r where r->>'task'=added;
 perform pg_temp.deal_refused('accept',args||rid,'P0001','Этот отчёт%');
 perform pg_temp.deal_as(manager);
 perform public.belkhi_deal('accept',args||rid);
 assert public.belkhi_deal('get',args)->>'done'='2';
 perform public.belkhi_deal('expense',extra);
 select (e->>'id')::uuid into expected_id from jsonb_array_elements(public.belkhi_deal('get',args)->'expenses') e where e->>'status'='pending';
 rid:=jsonb_build_object('id',expected_id);
 perform pg_temp.deal_refused('approve',args||rid);
 perform pg_temp.deal_refused('review',args,'P0001','Завершите задачи%');
 perform pg_temp.deal_as(buyer);
 perform pg_temp.deal_refused('approve',other_args||rid,'P0001','Запрос уже%');
 perform public.belkhi_deal('reject',args||rid);
 perform pg_temp.deal_refused('approve',args||rid,'P0001','Запрос уже%');
 perform pg_temp.deal_as(manager);
 perform public.belkhi_deal('expense',extra||'{"amount":4000}');
 select jsonb_build_object('id',e->>'id') into rid from jsonb_array_elements(public.belkhi_deal('get',args)->'expenses') e where e->>'status'='pending';
 perform pg_temp.deal_as(buyer);
 perform public.belkhi_deal('approve',args||rid);
 perform pg_temp.deal_refused('reject',args||rid,'P0001','Запрос уже%');
 data:=public.belkhi_deal('get',args);
 assert jsonb_array_length(data->'expenses')=3,'cross-project expenses leaked';
 assert (select sum((e->>'amount')::numeric) from jsonb_array_elements(data->'expenses') e where e->>'status'='approved')=4000;
 assert (select sum((e->>'amount')::numeric) from jsonb_array_elements(data->'expenses') e where e->>'status'='rejected')=6000;
 assert (select sum((e->>'amount')::numeric) from jsonb_array_elements(data->'expenses') e where e->>'status'='recorded')=32123;
 perform pg_temp.deal_refused('close',args);
 perform pg_temp.deal_as(manager);
 perform public.belkhi_deal('review',args);
 perform pg_temp.deal_refused('expense',materials,'P0001','Объект передан%');
 perform pg_temp.deal_refused('close',args);
 perform pg_temp.deal_as(buyer);
 perform pg_temp.deal_refused('reopen',args,'P0001','Укажите причину%');
 perform public.belkhi_deal('reopen',args||'{"reason":"Обновить отчёт"}');
 perform pg_temp.deal_as(manager);
 perform public.belkhi_deal('review',args);
 perform pg_temp.deal_as(buyer);
 perform public.belkhi_deal('close',args);
 data:=public.belkhi_deal('get',args);
 assert data->>'status'='closed' and data->>'done'='2';
 perform pg_temp.deal_refused('reopen',args||'{"reason":"Снова"}','P0001','Объект передан%');
 perform pg_temp.deal_refused('expense',materials,'P0001','Объект передан%');
 perform pg_temp.deal_as(worker);
 assert public.belkhi_deal('labels','{}')->tid::text->>'status'='closed';
 assert public.belkhi_deal('labels','{}')->second_id::text->>'status'='active';
 assert not (public.belkhi_deal('get',args) ?| array['events','expenses','contract','price','plan']);
 perform pg_temp.deal_as(manager);
 perform pg_temp.deal_refused('expense',materials,'P0001','Объект передан%');
 begin update public.belkhi_project_progress set plan=plan where tender_id=tid;raise exception 'FAIL editing closed plan';
 exception when raise_exception then if sqlerrm not like 'Объект передан%' then raise;end if;end;
 execute 'reset role';
 update public.belkhi_project_members set status='revoked' where tender_id=tid and member_id=foreman;
 execute 'set local role authenticated';
 perform pg_temp.deal_as(foreman);
 perform pg_temp.deal_refused('get',args);
 assert not (public.belkhi_deal('labels','{}') ? tid::text),'revoked membership retained';
 execute 'reset role';
 insert into public.belkhi_account_blocks(user_id) values(worker);
 execute 'set local role authenticated';
 perform pg_temp.deal_as(worker);
 perform pg_temp.deal_refused('get',args);
 perform pg_temp.deal_refused('labels','{}');
end $$;
reset role;
rollback;
