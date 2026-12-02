const assert = require('node:assert/strict');
const fs = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;grant usage on schema auth to anon,authenticated,service_role;
      create table auth.users(id uuid primary key,email text,phone text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}',created_at timestamptz default now(),last_sign_in_at timestamptz,confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;`);
    for (const migration of ['20261108171208_belkhi_account_moderation.sql','20261108210446_belkhi_registration_identity.sql','20261126210613_belkhi_tender_ownership.sql','20261202193934_belkhi_project_progress.sql']) {
      await db.exec(fs.readFileSync('supabase/migrations/' + migration, 'utf8'));
    }
    const [owner,winner,loser,outsider] = Array.from({length:4}, (_,i) => 'd4100000-0000-4000-8000-' + String(i+1).padStart(12,'0'));
    const tid = 'd4200000-0000-4000-8000-000000000001', open = 'd4200000-0000-4000-8000-000000000002';
    for (const id of [owner,winner,loser,outsider]) await db.query('insert into auth.users(id) values($1)', [id]);
    await db.query('insert into public.belkhi_tenders(id,owner_id,details) values($1,$2,$3),($4,$2,$3)', [tid,owner,{},open]);
    for (const id of [winner,loser]) await db.query('insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values($1,$2,$3,100,$4)', [tid,id,{},'1 месяц']);
    async function actor(id, app_metadata = {}) {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [id, JSON.stringify({sub:id,app_metadata})]);
      await db.exec('set role authenticated');
    }
    await actor(owner);await db.query('update public.belkhi_tenders set winner=$1 where id=$2', [winner,tid]);
    const plan = [{id:'foundation',name:'Фундамент',due:'2026-12-10',tasks:[{id:'concrete',name:'Заливка бетона',type:'Количество',target:100,count:0,unit:'м³',done:false}]}];
    const log = [{at:1796227200000,text:'Создан первый этап',photo:null}];
    await actor(winner);
    let rows = (await db.query('insert into public.belkhi_project_progress(tender_id,plan,log) values($1,$2,$3) returning *', [tid,plan,log])).rows;
    assert.equal(Number(rows[0].revision),1);assert.equal(rows[0].updated_by,winner);assert.ok(rows[0].updated_at);
    const changed = structuredClone(plan);changed[0].tasks[0].count=40;
    rows = (await db.query('update public.belkhi_project_progress set plan=$1 where tender_id=$2 and revision=1 returning *', [changed,tid])).rows;
    assert.equal(Number(rows[0].revision),2);assert.equal(rows[0].plan[0].tasks[0].count,40);
    assert.equal((await db.query('update public.belkhi_project_progress set plan=$1 where tender_id=$2 and revision=1 returning *', [plan,tid])).rows.length,0,'stale revision cannot overwrite');
    await assert.rejects(() => db.query('insert into public.belkhi_project_progress(tender_id,plan,log) values($1,$2,$3)', [tid,plan,log]), error => error.code==='23505');
    for (const query of [
      "update public.belkhi_project_progress set revision=99",
      `update public.belkhi_project_progress set updated_by='${owner}'`,
      "update public.belkhi_project_progress set updated_at='2000-01-01'",
      `update public.belkhi_project_progress set tender_id='${open}'`,
      `insert into public.belkhi_project_progress(tender_id,plan,log,revision) values('${open}','[]','[]',9)`,
      'delete from public.belkhi_project_progress'
    ]) await assert.rejects(() => db.query(query), error => error.code==='42501');
    await assert.rejects(() => db.query('insert into public.belkhi_project_progress(tender_id,plan,log) values($1,$2,$3)',[open,[],[]]), error=>error.code==='42501','open tender cannot have a winner-owned plan');
    for (const bad of [
      {plan:{not:'array'},log:[]}, {plan:[{id:'s',name:'Stage',tasks:[],email:'private@example.invalid'}],log:[]},
      {plan:[{id:'s',name:'Stage',tasks:[{id:'t',name:'Task',type:'Количество',target:10,count:11,unit:'м',done:false}]}],log:[]},
      {plan:[],log:[{at:1,text:'Unsafe photo',photo:'data:text/html;base64,PHNjcmlwdD4='}]},
      {plan:[],log:[{at:1,text:'Private payload',profile:{name:'not-progress'}}]}
    ]) await assert.rejects(() => db.query('update public.belkhi_project_progress set plan=$1,log=$2 where tender_id=$3',[bad.plan,bad.log,tid]),error=>error.code==='23514');
    const photo='data:image/jpeg;base64,'+Buffer.alloc(5*1024*1024,1).toString('base64');
    const photoLog=[{at:1796227200001,text:'Фотоотчёт',photo}];
    await db.query('update public.belkhi_project_progress set log=$1 where tender_id=$2',[photoLog,tid]);
    await assert.rejects(() => db.query('update public.belkhi_project_progress set log=$1 where tender_id=$2',[[...photoLog,...photoLog],tid]),error=>error.code==='23514');
    // Put the small shared journal back before the participant assertions.
    await db.query('update public.belkhi_project_progress set log=$1 where tender_id=$2',[log,tid]);
    await actor(owner);rows=(await db.query('select * from public.belkhi_project_progress')).rows;
    assert.equal(rows.length,1);assert.equal(rows[0].plan[0].tasks[0].count,40);
    assert.equal((await db.query('update public.belkhi_project_progress set plan=$1 returning *',[plan])).rows.length,0,'customer reads but cannot change specialist progress');
    await assert.rejects(()=>db.query('insert into public.belkhi_project_progress(tender_id,plan,log) values($1,$2,$3)',[open,[],[]]),error=>error.code==='42501');
    for (const id of [loser,outsider]) {
      await actor(id,{belkhi_role:'owner'});assert.equal((await db.query('select * from public.belkhi_project_progress')).rows.length,0,'no losing bidder or admin bypass');
      assert.equal((await db.query('update public.belkhi_project_progress set plan=$1 returning *',[plan])).rows.length,0);
    }
    await db.exec('reset role');await db.query('insert into public.belkhi_account_blocks(user_id) values($1)',[winner]);
    await actor(winner);assert.equal((await db.query('select * from public.belkhi_project_progress')).rows.length,0);
    await db.exec('reset role;set role anon');await assert.rejects(()=>db.query('select * from public.belkhi_project_progress'),error=>error.code==='42501');
    await db.exec('reset role');
    await db.exec(fs.readFileSync('tests/project-progress-permissions.sql','utf8'));
    console.log('PASS local Postgres project progress: closed-tender winner-only writes, shared owner+winner read, stale-revision/duplicate protection, server audit columns, no owner/loser/admin/anon/blocked bypass, JSON whitelist/bounds, 5MB photo accepted and >12MB aggregate rejected');
  } finally {await db.close();}
})().catch(error=>{console.error(error);process.exit(1);});
