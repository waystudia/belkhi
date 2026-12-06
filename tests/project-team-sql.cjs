const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
// Transaction-only integration test against the linked Belkhi database. Uses
// existing dedicated QA identities, never creates/changes Auth users or passwords.
const accounts=JSON.parse(fs.readFileSync(process.env.BELKHI_QA_ACCOUNTS||'/Users/abdulkadyrov2002/.local/share/belkhi-testing/2026-12-02/accounts.json','utf8'));
const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
const migration=process.env.BELKHI_TEAM_EXISTING==='0'?['20261206093409_belkhi_project_team.sql','20261206095811_belkhi_team_quantity_note.sql'].map((name,index)=>{let sql=fs.readFileSync('supabase/migrations/'+name,'utf8').replace(/commit;\s*$/i,'');return index?sql.replace(/^begin;\s*/i,''):sql;}).join('\n'):'begin;';
const sql=migration+`
select set_config('test.owner',(select user_id::text from public.belkhi_identities where username=${literal(accounts.customer.username)}),true);
select set_config('test.manager',(select user_id::text from public.belkhi_identities where username=${literal(accounts.worker1.username)}),true);
select set_config('test.member',(select user_id::text from public.belkhi_identities where username=${literal(accounts.worker2.username)}),true);
select set_config('test.project',gen_random_uuid()::text,true);
insert into public.belkhi_tenders(id,owner_id,details) values(current_setting('test.project')::uuid,current_setting('test.owner')::uuid,'{"title":"SQL team permission QA","kind":"Фундамент","privateMarker":"must-not-leak"}');
insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values(current_setting('test.project')::uuid,current_setting('test.manager')::uuid,'{}',100,'QA');
update public.belkhi_tenders set winner=current_setting('test.manager')::uuid where id=current_setting('test.project')::uuid;
select set_config('request.jwt.claim.sub',current_setting('test.manager'),true);
insert into public.belkhi_project_progress(tender_id,plan,log) values(current_setting('test.project')::uuid,jsonb_build_array(jsonb_build_object('id','stage','name','Работа','due','','tasks',jsonb_build_array(
 jsonb_build_object('id','mine','name','Работа сотрудника','type','Количество','target',10,'count',0,'unit','м²','done',false,'assignee',current_setting('test.member')),
 jsonb_build_object('id','other','name','Чужая задача','type','Галочка','done',false,'assignee',current_setting('test.owner')),
 jsonb_build_object('id','unassigned','name','Неназначенная задача','type','Галочка','done',false)
))),'[]');
create function pg_temp.must_fail(command text) returns void language plpgsql as $test$begin begin execute command;exception when others then return;end;raise exception 'SECURITY TEST unexpectedly succeeded: %',command;end;$test$;
set local role authenticated;
do $test$
declare invitation jsonb; duplicate jsonb; report jsonb; projects jsonb; target uuid:=current_setting('test.project')::uuid; member uuid:=current_setting('test.member')::uuid;
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.manager'),true);
 invitation:=public.belkhi_team_invite(target,${literal('@'+accounts.worker2.username.toUpperCase())});
 duplicate:=public.belkhi_team_invite(target,${literal(accounts.worker2.username)});
 if invitation->>'id'<>duplicate->>'id' then raise exception 'Duplicate invitation is not idempotent';end if;
 perform pg_temp.must_fail(format('select public.belkhi_team_invite(%L::uuid,%L)',target,${literal(accounts.worker1.username)}));
 perform set_config('request.jwt.claim.sub',member::text,true);
 if jsonb_array_length(public.belkhi_team_invitations())<1 then raise exception 'Invite not visible to recipient';end if;
 if exists(select 1 from jsonb_array_elements(public.belkhi_team_assigned_projects()) x where x->>'id'=target::text) then raise exception 'Pending invitation grants access';end if;
 perform pg_temp.must_fail(format('update public.belkhi_project_members set status=''accepted'' where id=%L::uuid',invitation->>'id'));
 perform pg_temp.must_fail(format('select public.belkhi_team_members(%L::uuid)',target));
 perform public.belkhi_team_respond((invitation->>'id')::uuid,false);
 perform set_config('request.jwt.claim.sub',current_setting('test.manager'),true);
 invitation:=public.belkhi_team_invite(target,${literal(accounts.worker2.username)});
 perform set_config('request.jwt.claim.sub',member::text,true);
 perform public.belkhi_team_respond((invitation->>'id')::uuid,true);
 select coalesce(jsonb_agg(x),'[]'::jsonb) into projects from jsonb_array_elements(public.belkhi_team_assigned_projects()) x where x->>'id'=target::text;
 if jsonb_array_length(projects)<>1 or jsonb_array_length(projects->0->'plan'->0->'tasks')<>1 then raise exception 'Assigned task projection leaks other tasks';end if;
 if projects::text like '%must-not-leak%' or projects::text like '%Чужая задача%' or projects::text like '%Неназначенная задача%' then raise exception 'Private task/project leak';end if;
 if exists(select 1 from public.belkhi_project_progress where tender_id=target) then raise exception 'Member can read complete project plan';end if;
 perform pg_temp.must_fail(format('select public.belkhi_team_report(%L::uuid,''other'',1,null,'''',null)',target));
 perform pg_temp.must_fail(format('select public.belkhi_team_report(%L::uuid,''unassigned'',1,null,'''',null)',target));
 report:=public.belkhi_team_report(target,'mine',1,3,'Комментарий количества'||repeat('я',1000-length('Комментарий количества')),null);
 if (report->'task'->>'count')::int<>3 or (report->>'revision')::int<>2 then raise exception 'Member report/revision failed';end if;
 perform pg_temp.must_fail(format('select public.belkhi_team_report(%L::uuid,''mine'',1,3,'''',null)',target));
 perform set_config('request.jwt.claim.sub',current_setting('test.manager'),true);
 perform public.belkhi_team_revoke((invitation->>'id')::uuid);
 perform set_config('request.jwt.claim.sub',member::text,true);
 if exists(select 1 from jsonb_array_elements(public.belkhi_team_assigned_projects()) x where x->>'id'=target::text) then raise exception 'Revoked member still reads tasks';end if;
 perform pg_temp.must_fail(format('select public.belkhi_team_report(%L::uuid,''mine'',2,1,'''',null)',target));
 perform set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
 if (select plan->0->'tasks'->0->>'count' from public.belkhi_project_progress where tender_id=target)<>'3' then raise exception 'Customer cannot see updated progress';end if;
 if (select log->0->>'text' from public.belkhi_project_progress where tender_id=target) not like '%Комментарий количества%' or (select length(log->0->>'text') from public.belkhi_project_progress where tender_id=target)>2000 then raise exception 'Quantity comment was lost';end if;
end;$test$;
reset role;
rollback;
select 'PASS transaction-only team RPC/RLS: casefold, duplicate invitation, reject/reinvite/accept, assigned-only projection, NULL assignee denial, revision, owner progress, revoke; no Auth changes' as result;
`;
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'belkhi-team-sql-'));try{const file=path.join(directory,'test.sql');fs.writeFileSync(file,sql);const result=execFileSync('supabase',['db','query','--linked','--file',file,'--output','json'],{encoding:'utf8',timeout:120000});if(!result.includes('PASS transaction-only'))throw Error('SQL test did not return PASS');console.log('PASS transaction-only live team invitation/report permissions; database changes rolled back (BELKHI_TEAM_EXISTING=0 also validates migration before application).');}finally{fs.rmSync(directory,{recursive:true,force:true});}
