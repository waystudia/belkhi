-- Disposable participants, no persistent changes. Run after the project migrations.
begin;
insert into auth.users(id) values ('b1280000-0000-4000-8000-000000000001'),
 ('b1280000-0000-4000-8000-000000000002'),('b1280000-0000-4000-8000-000000000003');
insert into public.belkhi_identities(user_id,birth_date,username) values
 ('b1280000-0000-4000-8000-000000000001','1990-01-01','quote_test_1_b128'),
 ('b1280000-0000-4000-8000-000000000002','1990-01-01','quote_test_2_b128'),
 ('b1280000-0000-4000-8000-000000000003','1990-01-01','quote_test_3_b128');
set local role authenticated;
do $$
declare
 buyer uuid:='b1280000-0000-4000-8000-000000000001';
 builder uuid:='b1280000-0000-4000-8000-000000000002';
 other_user uuid:='b1280000-0000-4000-8000-000000000003';
 project uuid:=gen_random_uuid(); second_project uuid:=gen_random_uuid();
 info jsonb:='{"title":"Дом 120 м²","kind":"Фундамент","district":"Грозный"}';
 args jsonb:=jsonb_build_object('tender_id',project,'sender_id',other_user,'recipient_id',buyer,'pay',5);
 msg jsonb; q jsonb; tasks jsonb;
 quote jsonb:='{"terms":"После приёмки","address":"Грозный","revision":0,"due":"2099-12-20","items":[
   {"name":"Опалубка","qty":50,"unit":"м","rate":2000,"discount":0,"stage":"Основание"},
   {"name":"Армирование","qty":3,"unit":"т","rate":50000,"discount":0,"stage":"Основание"},
   {"name":"Бетонирование","qty":50,"unit":"м³","rate":5000,"discount":0,"stage":"Заливка"},
   {"name":"Доски","qty":1,"unit":"м³","rate":10000,"discount":0,"category":"Материалы"}]}';
begin
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 insert into public.belkhi_tenders(id,owner_id,details) values(project,buyer,info),(second_project,buyer,info);
 begin perform public.belkhi_estimate('tender',args);raise exception 'FAIL open tender';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',builder::text,true);
 insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period,terms) values
   (project,builder,'{}',510000,'2 недели',E'Беру на себя: Опалубка, Армирование\n\nДоп. работа: Бетонирование'),
   (second_project,builder,'{}',510000,'2 недели','');
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values
   (project,other_user,'{}',535000,'3 недели');
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 update public.belkhi_tenders set winner=builder where id in (project,second_project);
 msg:=public.belkhi_estimate('tender',args);
 assert msg->>'sender_id'=buyer::text and msg->>'recipient_id'=builder::text and msg->>'pay'='510000';
 assert public.belkhi_estimate('tender',jsonb_build_object('tender_id',second_project))->>'id'<>msg->>'id';
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 begin perform public.belkhi_estimate('tender',args);raise exception 'FAIL losing bidder';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',builder::text,true);
 assert public.belkhi_estimate('tender',args)=msg;
 select plan->0->'tasks' into tasks from public.belkhi_project_progress where tender_id=project;
 assert jsonb_array_length(tasks)=3 and tasks->2->>'name'='Бетонирование';
 quote:=quote||jsonb_build_object('id',msg->>'id');
 q:=public.belkhi_estimate('submit',quote);
 assert q->>'state'='review' and (q->>'total')::numeric=510000;
 quote:=quote||'{"revision":1}';
 begin perform public.belkhi_estimate('approve',quote);raise exception 'FAIL self approval';
 exception when insufficient_privilege then null;end;
 update public.belkhi_project_progress set plan=jsonb_set(plan,'{0,tasks,0}',
   (plan#>'{0,tasks,0}')||'{"type":"Количество","unit":"м","target":60,"count":5}')
   where tender_id=project;
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 begin perform public.belkhi_estimate('approve',quote);
   raise exception 'FAIL replacing started work with a mismatched quantity';
 exception when raise_exception then if sqlerrm not like 'Смета расходится с планом%' then raise;end if;end;
 assert public.belkhi_estimate('contracts')='[]';
 perform public.belkhi_estimate('revise',quote||'{"comment":"Нужно 60 м"}');
 perform set_config('request.jwt.claim.sub',builder::text,true);
 quote:=jsonb_set(quote,'{items,0,qty}','60');
 q:=public.belkhi_estimate('submit',quote);
 quote:=quote||'{"revision":2}';
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 q:=public.belkhi_estimate('approve',quote);
 assert q->>'state'='approved' and q->>'number'=msg->>'id';
 assert jsonb_array_length(public.belkhi_estimate('contracts'))=1;
 perform set_config('request.jwt.claim.sub',builder::text,true);
 select plan into tasks from public.belkhi_project_progress where tender_id=project;
 assert jsonb_array_length(tasks)=2 and tasks->0->>'name'='Основание' and tasks->1->>'name'='Заливка';
 assert jsonb_array_length(tasks->0->'tasks')=2 and jsonb_array_length(tasks->1->'tasks')=1;
 assert tasks->0->'tasks'->0->>'id'='bid-0' and tasks->0->'tasks'->0->>'target'='60';
 assert tasks->0->'tasks'->0->>'count'='5';
 update public.belkhi_project_progress set plan=jsonb_set(plan,'{0,tasks,0,count}','10') where tender_id=project;
 begin update public.belkhi_project_progress set plan=tasks where tender_id=project;
   raise exception 'FAIL decreasing progress';
 exception when raise_exception then if sqlerrm not like 'Нельзя удалить работу по договору%' then raise;end if;end;
 begin update public.belkhi_project_progress set plan='[]' where tender_id=project;
   raise exception 'FAIL deleting tasks';
 exception when raise_exception then if sqlerrm not like 'Нельзя удалить работу по договору%' then raise;end if;end;
end $$;
rollback;
