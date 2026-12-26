import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import {randomBytes, randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {files, encryptedBlobs} from './files.mjs';

test('S3 permissions, isolated personal media and transactionally mirrored attachments', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated,anon,service_role;
    create table auth.users(id uuid primary key,email text,phone text,email_confirmed_at timestamptz,confirmed_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  `);
  const folder = new URL('../../supabase/migrations/', import.meta.url);
  for (const name of (await fs.readdir(folder)).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await fs.readFile(new URL(name,folder),'utf8'));
  }
  await db.exec(await fs.readFile(new URL('../../tests/deal-files.sql',import.meta.url),'utf8'));
  const [buyer, manager, other, project_id, id] = Array.from({length:5},()=>randomUUID());
  for (const user of [buyer,manager,other]) {
    await db.query('insert into auth.users(id) values($1)',[user]);
    await db.query("insert into public.belkhi_identities(user_id,birth_date,username) values($1,'1990-01-01',$2)",[user,'users_' + user.slice(0,8)]);
  }
  await db.query("insert into public.belkhi_tenders(id,owner_id,details) values($1,$2,'{}')",[project_id,buyer]);
  await db.query("insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values($1,$2,'{}',500000,'21 день')",[project_id,manager]);
  await db.query('update public.belkhi_tenders set winner=$2 where id=$1',[project_id,manager]);

  const query = (role,token,sql,params=[])=>db.transaction(async tx=>{
    await tx.exec('set local role '+role);
    if(token) await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[token]);
    return (await tx.query(sql,params)).rows[0]?.result;
  });
  const rpc = (name,args,token) => query('authenticated',token,'select public.'+name+'('+Object.keys(args).map((_,i)=>'$'+(i+1)).join(',')+') as result',Object.values(args));
  const worker = (op,args={})=>query('service_role',null,'select public.belkhi_file_worker($1,$2) as result',[op,args]);
  for (const role of ['anon','authenticated']) {
    await assert.rejects(query(role,buyer,"select public.belkhi_file_worker('next')"),{code:'42501'});
    await assert.rejects(query(role,buyer,"select * from belkhi_private.personal_files"),{code:'42501'});
  }
  let reads = 0;
  let offline = false;
  const bucket = new Map();
  const blobs = encryptedBlobs({
    async put(key,value){if(offline) throw Error('offline');bucket.set(key,value);},
    async get(key){reads++;return bucket.get(key);}
  },randomBytes(32));
  const api = files({rpc,worker,blobs});
  const data = Buffer.from('%PDF-1.6').toString('base64');
  const mime = 'application/pdf';
  const doc = {request:randomUUID(),kind:'Акт',title:'Приёмка',date:'2020-12-01',data,mime,name:'a.pdf'};
  const {saved:file_id} = await rpc('belkhi_deal_files',{project_id,action:'document',payload:doc},manager);
  const target = {project_id,file_id};
  assert.equal((await api.document(buyer,target)).data,data);
  assert.equal(reads,0);
  assert.ok(await api.mirrorOne());
  assert.equal((await api.document(buyer,target)).data,data);
  assert.equal(reads,1);
  await assert.rejects(api.document(other,target),{code:'42501'});
  assert.equal(reads,1);
  const first = bucket.values().next().value;
  assert.ok(!first.includes(Buffer.from('%PDF-1.6')));
  first[0]^=1;
  assert.equal((await api.document(manager,target)).data,data); // ledger fallback

  const one = {actorId:manager,id,action:'save',data,mime};
  await assert.rejects(api.personal(other,one),{status:403});
  await assert.rejects(api.personal(manager,{...one,mime:'image/png'}),{status:400});
  offline=true;
  await assert.rejects(api.personal(manager,one),/offline/);
  const lookup = {actorId:manager,action:'exists',ids:[id]};
  assert.deepEqual(await api.personal(manager,lookup),{ids:[]});
  offline=false;
  assert.deepEqual(await api.personal(manager,one),{id});
  assert.deepEqual(await api.personal(manager,one),{id,existing:true});
  assert.deepEqual(await api.personal(manager,lookup),{ids:[id]});
  await assert.rejects(api.personal(manager,{...one,data:Buffer.from('%PDF-1.7').toString('base64')}),{status:409});
  assert.deepEqual(await api.personal(manager,{actorId:manager,action:'read',id}),{data,mime});
  await assert.rejects(api.personal(other,{actorId:other,action:'read',id}),{status:404});
  assert.deepEqual(await api.personal(other,{...lookup,actorId:other}),{ids:[]});

  const entry = {at:Date.now(),text:'Фото',photo:'data:image/jpeg;base64,/9j/AA=='};
  await db.query("insert into belkhi_private.deal_reports(tender_id,actor_id,task_id,original,result,entry) values($1,$2,'task','{}','{}',$3)",[project_id,manager,entry]);
  assert.ok(await api.mirrorOne());
  await db.query("update belkhi_private.deal_reports set status='accepted' where tender_id=$1",[project_id]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[manager]);
  await db.query("insert into public.belkhi_project_progress(tender_id,log) values($1,$2)",[project_id,[entry]]);
  assert.equal(await api.mirrorOne(),false); // accepted photo deduplicated
  await db.query("update public.belkhi_project_progress set log=$1",[[entry,{...entry,photo:'data:image/jpeg;base64,/9j/AQ=='}]]);
  assert.ok(await api.mirrorOne());
  await db.query('insert into public.belkhi_account_blocks(user_id) values($1)',[manager]);
  await assert.rejects(api.personal(manager,lookup),{code:'42501'});
  await assert.rejects(api.document(buyer,target),{code:'42501'});
});
