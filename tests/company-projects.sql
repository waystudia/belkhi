-- On isolated QA only. No persisted accounts or projects.
begin;
insert into auth.users(id)
select ('cd720000-0000-4000-8000-00000000000'||i)::uuid from generate_series(1,3) i;
insert into public.belkhi_identities(user_id,birth_date,username)
select ('cd720000-0000-4000-8000-00000000000'||i)::uuid,'1990-01-01','company_qa_cd72_'||i from generate_series(1,3) i;
set local role authenticated;
do $$
declare
 boss uuid:='cd720000-0000-4000-8000-000000000001';
 staff uuid:='cd720000-0000-4000-8000-000000000002';
 stranger uuid:='cd720000-0000-4000-8000-000000000003';
 ordinary uuid:=gen_random_uuid(); invitation uuid; old_link text; project uuid; args jsonb; token text; data jsonb; task text; rev bigint;
begin
 perform set_config('request.jwt.claim.sub',boss::text,true);
 begin
   insert into public.belkhi_tenders(id,owner_id,details) values(ordinary,boss,'{"internal":true}');
   raise exception 'reserved project type accepted from direct insert';
 exception when insufficient_privilege then null;end;
 insert into public.belkhi_tenders(id,owner_id,details) values(ordinary,boss,'{}');
 begin
   update public.belkhi_tenders set winner=stranger where id=ordinary;
   raise exception 'ordinary tender selected a non-bidder';
 exception when foreign_key_violation then null;end;
 project:=public.belkhi_create_company_project('Частный объект','Грозный','Отделка',date '2027-06-05');
 args:=jsonb_build_object('tender_id',project);
 assert (select details->>'internal' from public.belkhi_tenders where id=project)='true';
 assert not exists(select from public.belkhi_tender_bids where tender_id=project);
 assert public.belkhi_deal('labels','{}')->project::text->>'due'='2027-06-05';
 data:=public.belkhi_deal('get',args);
 assert data->>'role'='manager' and data->>'internal'='true' and data->>'foreman'=boss::text;
 perform public.belkhi_deal_files(project::text,'list');
 token:=public.belkhi_team_create_link(project)->>'token';
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 assert not exists(select from public.belkhi_tenders where id=project);
 assert not (public.belkhi_deal('labels','{}') ? project::text);
 begin perform public.belkhi_deal('get',args);raise exception 'unrelated account accessed project';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 insert into public.belkhi_profiles(user_id,role,profile,avatar) values(staff,'worker',
 '{"name":"Искатель Тестов","about":"","city":"Грозный","areas":"Грозный","skills":["Отделка"],"years":0,"type":"Частный мастер"}',
 'data:image/jpeg;base64,/9j/2Q==');
 assert public.belkhi_team_join_link(token)->>'status'='accepted';
 assert exists(select from jsonb_array_elements(public.belkhi_team_assigned_projects()) item where item->>'id'=project::text);
 assert not exists(select from public.belkhi_tenders where id=project);
 begin perform public.belkhi_deal_files(project::text,'list');raise exception 'worker read manager files';
 exception when insufficient_privilege then null;end;
 assert public.belkhi_deal('get',args)->>'role'='worker';
 begin perform public.belkhi_deal('close',args);raise exception 'worker closed project';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.belkhi_deal('create',args||jsonb_build_object('name','Подготовить стены','stage','initial','member',staff,'revision',1));
 select plan#>>'{0,tasks,0,id}',revision into task,rev from public.belkhi_project_progress where tender_id=project;
 assert task is not null;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 perform public.belkhi_team_report(project,task,rev);
 perform set_config('request.jwt.claim.sub',boss::text,true);
 data:=public.belkhi_deal('get',args);
 assert data#>>'{reports,0,status}'='pending';
 perform public.belkhi_deal('accept',args||jsonb_build_object('id',data#>>'{reports,0,id}'));
 invitation:=(public.belkhi_team_invite(project,'company_qa_cd72_3')->>'id')::uuid;
 old_link:=public.belkhi_team_create_link(project)->>'token';
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 assert public.belkhi_team_preview_link(old_link)->>'title'='Частный объект';
 assert public.belkhi_team_invitations()#>>'{0,id}'=invitation::text;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.belkhi_deal('close',args);
 assert public.belkhi_deal('get',args)->>'status'='closed';
 begin perform public.belkhi_team_create_link(project);raise exception 'issued a new link';
 exception when insufficient_privilege then null;end;
 begin perform public.belkhi_team_invite(project,'company_qa_cd72_3');raise exception 'issued a new invitation';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 assert public.belkhi_team_invitations()='[]'::jsonb;
 begin perform public.belkhi_team_respond(invitation,true);raise exception 'accepted invitation';
 exception when insufficient_privilege then null;end;
 begin perform public.belkhi_team_join_link(old_link);raise exception 'joined closed project';
 exception when raise_exception then if sqlerrm not like 'Ссылка недействительна%' then raise;end if;end;
 assert public.belkhi_team_respond(invitation,false)->>'status'='declined';
 perform set_config('request.jwt.claim.sub',staff::text,true);
 assert public.belkhi_team_join_link(token)->>'status'='accepted';
 assert public.belkhi_deal('get',args)->>'status'='closed';
end;$$;
rollback;
