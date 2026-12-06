const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const accountsFile = process.env.BELKHI_QA_ACCOUNTS || path.join(os.homedir(),'.local/share/belkhi-testing/2026-12-02/accounts.json');
const accounts = JSON.parse(fs.readFileSync(accountsFile,'utf8'));
const literal = value => "'" + String(value).replaceAll("'", "''") + "'";
const migration = 'supabase/migrations/20261206101537_belkhi_team_link_search.sql';
const start = process.env.BELKHI_TEAM_EXISTING === '0'
 ? fs.readFileSync(migration,'utf8').replace(/commit;\s*$/i,'') : 'begin;';
const sql = start + `
select set_config('qa.owner',(select user_id::text from public.belkhi_identities where username=${literal(accounts.customer.username)}),true);
select set_config('qa.manager',(select user_id::text from public.belkhi_identities where username=${literal(accounts.worker1.username)}),true);
select set_config('qa.worker',(select user_id::text from public.belkhi_identities where username=${literal(accounts.worker2.username)}),true);
select set_config('qa.project',gen_random_uuid()::text,true);
insert into public.belkhi_tenders(id,owner_id,details) values(current_setting('qa.project')::uuid,current_setting('qa.owner')::uuid,'{"title":"Объект проверки ссылок","kind":"Фундамент"}');
insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values(current_setting('qa.project')::uuid,current_setting('qa.manager')::uuid,'{}',100,'QA');
update public.belkhi_tenders set winner=current_setting('qa.manager')::uuid where id=current_setting('qa.project')::uuid;
create function pg_temp.check_result(ok boolean,description text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FAIL: %',description;end if;end;$$;
create function pg_temp.expect_denial(command text) returns void language plpgsql as $$begin begin execute command; exception when others then return;end;raise exception 'Expected rejection';end;$$;

select set_config('request.jwt.claim.sub',current_setting('qa.worker'),true);
set local role authenticated;
insert into public.belkhi_profiles(user_id,role,profile,avatar) values(auth.uid(),'worker',
 '{"name":"Искатель Тестов","about":"","city":"Грозный","areas":"Грозный","skills":["Отделка"],"years":0,"type":"Частный мастер"}',null)
 on conflict(user_id,role) do update set profile=excluded.profile,avatar=null;
select pg_temp.expect_denial('select public.belkhi_team_search(current_setting(''qa.project'')::uuid,''и'')');
select pg_temp.expect_denial('select public.belkhi_team_create_link(current_setting(''qa.project'')::uuid)');
select set_config('request.jwt.claim.sub',current_setting('qa.manager'),true);
select pg_temp.check_result(public.belkhi_team_search(current_setting('qa.project')::uuid,'ИСКАТЕЛЬ Тес')->0->>'id'=current_setting('qa.worker'),'search by name');
select pg_temp.check_result(public.belkhi_team_search(current_setting('qa.project')::uuid,${literal('@'+accounts.worker2.username.toUpperCase())})->0->>'id'=current_setting('qa.worker'),'search by handle');
select pg_temp.check_result(public.belkhi_team_search(current_setting('qa.project')::uuid,'%')='[]','literal matching');
select set_config('qa.token',public.belkhi_team_create_link(current_setting('qa.project')::uuid)->>'token',true);
select set_config('qa.expired',public.belkhi_team_create_link(current_setting('qa.project')::uuid)->>'token',true);
reset role;
update belkhi_private.team_links set expires_at=now()-interval '1 day' where token_hash=sha256(convert_to(current_setting('qa.expired'),'UTF8'));
select set_config('request.jwt.claim.sub','',true);
set local role anon;
select pg_temp.check_result(public.belkhi_team_preview_link(current_setting('qa.token'))-'expires_at'='{"title":"Объект проверки ссылок"}','guest preview only title and expiry');
select pg_temp.expect_denial('select public.belkhi_team_preview_link(current_setting(''qa.expired''))');
select pg_temp.expect_denial('select public.belkhi_team_preview_link(repeat(''0'',64))');
select pg_temp.expect_denial('select public.belkhi_team_join_link(current_setting(''qa.token''))');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.manager'),true);
select pg_temp.expect_denial('select public.belkhi_team_join_link(current_setting(''qa.token''))');
select set_config('request.jwt.claim.sub',current_setting('qa.worker'),true);
select pg_temp.expect_denial('select public.belkhi_team_join_link(current_setting(''qa.token''))');
update public.belkhi_profiles set avatar='data:image/jpeg;base64,/9j/2Q==' where user_id=auth.uid() and role='worker';
select pg_temp.check_result(public.belkhi_team_join_link(current_setting('qa.token'))->>'status'='accepted','first join');
select pg_temp.check_result(public.belkhi_team_join_link(current_setting('qa.token'))->>'status'='accepted','idempotent join');
select pg_temp.check_result(public.belkhi_team_preview_link(current_setting('qa.token'))->>'title'='Объект проверки ссылок','own retry');
select pg_temp.check_result((select count(*) from public.belkhi_notifications where tender_id=current_setting('qa.project')::uuid and type='team_joined' and read_at is null)=1,'one unread bell event');
select set_config('request.jwt.claim.sub',current_setting('qa.manager'),true);
select pg_temp.expect_denial('select public.belkhi_team_preview_link(current_setting(''qa.token''))');
select pg_temp.check_result(public.belkhi_team_search(current_setting('qa.project')::uuid,'Искатель Тес')='[]','already joined excluded');
select public.belkhi_team_revoke((select id from public.belkhi_project_members where tender_id=current_setting('qa.project')::uuid and member_id=current_setting('qa.worker')::uuid));
select set_config('request.jwt.claim.sub',current_setting('qa.worker'),true);
select pg_temp.expect_denial('select public.belkhi_team_join_link(current_setting(''qa.token''))');
reset role;
rollback;
select 'PASS team link rollback' as test;
`;
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'belkhi-link-sql-'));
try {
 const file = path.join(temp,'test.sql');
 fs.writeFileSync(file,sql,{mode:0o600});
 const result = execFileSync('supabase',['db','query','--linked','--file',file,'-o','json'],{encoding:'utf8',timeout:120000});
 assert.match(result,/PASS team link rollback/);
 console.log('PASS search, scoped guest preview, profile requirement, one-time link, replay, bell, revocation. Transaction rolled back.');
} finally {
 fs.rmSync(temp,{recursive:true,force:true});
}
