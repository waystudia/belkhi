-- Real RPCs with isolated parties. Nothing is retained.
begin;
insert into auth.users(id) values ('af0088ee-0000-4000-8000-000000000001'),
 ('af0088ee-0000-4000-8000-000000000002'),('af0088ee-0000-4000-8000-000000000003');
insert into public.belkhi_identities(user_id,birth_date,username) values
 ('af0088ee-0000-4000-8000-000000000001','1990-01-01','files_case_owner'),
 ('af0088ee-0000-4000-8000-000000000002','1990-01-01','files_case_worker'),
 ('af0088ee-0000-4000-8000-000000000003','1990-01-01','files_case_other');
insert into public.belkhi_tenders(id,owner_id,details) values ('af0088ee-0000-4000-8000-000000000010','af0088ee-0000-4000-8000-000000000001','{}');
insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period)
 values ('af0088ee-0000-4000-8000-000000000010','af0088ee-0000-4000-8000-000000000002','{}',500000,'21 день');
update public.belkhi_tenders set winner='af0088ee-0000-4000-8000-000000000002' where id='af0088ee-0000-4000-8000-000000000010';
insert into public.belkhi_deal_expenses(tender_id,kind,purpose,amount,reason,status)
values ('af0088ee-0000-4000-8000-000000000010','extra','Откачка',12500,'Вода','approved'),
 ('af0088ee-0000-4000-8000-000000000010','materials','Песок',18000,'','recorded'),
 ('af0088ee-0000-4000-8000-000000000010','extra','Аренда',100,'Нужно','pending');
insert into belkhi_private.directory_messages(id,tender_id,sender,recipient,phone,status,details) values
 ('af0088ee-0000-4000-8000-000000000012','af0088ee-0000-4000-8000-000000000010','af0088ee-0000-4000-8000-000000000001','af0088ee-0000-4000-8000-000000000002','','accepted','{"quote":{"state":"approved","total":470000}}'),
 ('af0088ee-0000-4000-8000-000000000011',null,'af0088ee-0000-4000-8000-000000000001','af0088ee-0000-4000-8000-000000000002','','accepted','{"quote":{"state":"approved","total":400.25}}');
set local role authenticated;
do $$
declare
 buyer text:='af0088ee-0000-4000-8000-000000000001'; manager text:='af0088ee-0000-4000-8000-000000000002'; outsider text:='af0088ee-0000-4000-8000-000000000003';
 project text:='af0088ee-0000-4000-8000-000000000010'; agreement text:='agreement-af0088ee-0000-4000-8000-000000000011';
 linked text:='agreement-af0088ee-0000-4000-8000-000000000012';
 doc jsonb:='{"request":"aa000000-0000-4000-8000-000000000001","kind":"Акт","title":"Приёмка","date":"2020-12-01","data":"JVBERi0xLjU=","mime":"application/pdf","name":"act.pdf"}';
 pay jsonb:='{"request":"aa000000-0000-4000-8000-000000000002","amount":"150000","date":"2020-12-02","method":"Перевод"}';
 r jsonb; attachment jsonb;
begin
 perform set_config('request.jwt.claim.sub',manager,true);
 r:=public.belkhi_deal_files(project,'document',doc);
 assert (r->>'total')::numeric=482500 and r->>'role'='manager' and jsonb_array_length(r->'items')=1;
 attachment:=jsonb_build_object('id',r->>'saved');
 r:=public.belkhi_deal_files(linked,'payment',pay);
 r:=public.belkhi_deal_files(project,'payment',pay);
 assert (r->>'paid')::numeric=150000 and jsonb_array_length(r->'items')=2;
 begin perform public.belkhi_deal_files(project,'payment',pay||jsonb_build_object('request',gen_random_uuid(),'amount','332500.01'));assert false;
 exception when raise_exception then null;end;
 begin perform public.belkhi_deal_files(project,'receive',attachment);assert false;
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',buyer,true);
 r:=public.belkhi_deal_files(project,'receive',attachment);
 assert r->>'role'='customer' and (r->>'paid')::numeric=150000;
 assert public.belkhi_deal_files(project,'file',attachment)->>'data'=doc->>'data';
 begin perform public.belkhi_deal_files(project,'payment',pay);assert false;
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',outsider,true);
 begin perform public.belkhi_deal_files(project,'file',attachment);assert false;
 exception when insufficient_privilege then null;end;
 begin perform public.belkhi_deal_files(agreement,'list');assert false;
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',manager,true);
 r:=public.belkhi_deal_files(agreement,'payment',pay||jsonb_build_object('request',gen_random_uuid(),'amount','400.25'));
 assert (r->>'paid')::numeric=400.25 and jsonb_array_length(r->'items')=1;
end $$;
reset role;
rollback;
