import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {create, redeem} from './invites.mjs';

test('single-use pilot invite, isolation and expiry', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'bel-invite-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const code=await create(dir);
  const input={name:'Мастер Тест',login:'test_17',password:'Example-only-12!',mode:'worker',code,app_metadata:{belkhi_role:'owner'}};
  let calls=0;
  async function createUser(body) {
    calls++;
    assert.deepEqual(body.app_metadata,{belkhi_pilot_handle:input.login});
    assert.equal(body.user_metadata.belkhi_starting_mode,'worker');
    return Response.json({id:'uid',email:body.email,app_metadata:body.app_metadata});
  }
  for(const bad of [{mode:'owner'},{password:'123'},{login:'admin'},{code:'../'},{code:await create(dir,0)}]){
    await assert.rejects(redeem(dir,{...input,...bad},createUser));
  }
  assert.equal(calls,0);
  await assert.rejects(redeem(dir,input,async()=>Response.json({}, {status:422})),{status:400});
  const result=await Promise.allSettled(Array.from({length:10},()=>redeem(dir,input,createUser)));
  assert.equal(calls,1);
  assert.equal(result.filter(item=>item.status==='fulfilled').length,1);
  await assert.rejects(redeem(dir,input,createUser),{status:403});
  assert.equal(calls,1);
});

test('pilot identity and account fields',async t=>{
  const {PGlite}=createRequire(new URL('../files/package.json',import.meta.url))(process.env.PGLITE_MODULE || '@electric-sql/pglite');
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated,anon,service_role;
    create table auth.users(id uuid primary key,email text,phone text,confirmed_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  `);
  for(const name of ['20261108171208_belkhi_account_moderation.sql','20261108210446_belkhi_registration_identity.sql']) {
    await db.exec(await readFile(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8'));
  }
  await db.exec(await readFile(new URL('identity.sql',import.meta.url),'utf8'));
  const id='00000000-0000-4000-8000-000000000001';
  // GoTrue creates the auth row first, then merges admin-only app metadata.
  await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,$3)",[id,'test_17@pilot.invalid',{provider:'email'}]);
  await db.query('update auth.users set raw_app_meta_data=raw_app_meta_data||$1::jsonb where id=$2',[{belkhi_pilot_handle:'test_17'},id]);
  const result=(await db.query('select user_id,username,birth_date::text from public.belkhi_identities')).rows;
  assert.deepEqual(result,[{user_id:id,username:'test_17',birth_date:'1990-01-01'}]);
  await assert.rejects(db.query('update auth.users set raw_user_meta_data=$1',[{belkhi_role:'owner'}]),{code:'42501'});
  await assert.rejects(db.query("update auth.users set email='user@pilot.invalid'"),{code:'42501'});
  await db.query("update auth.users set raw_user_meta_data=$1",[{display_name:'Тест'}]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await db.exec('set role authenticated');
  assert.equal((await db.query("update public.belkhi_identities set username='wrong_name' returning *")).rows.length,0);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",['00000000-0000-4000-8000-000000000002']);
  assert.equal((await db.query("update public.belkhi_identities set username='another' returning *")).rows.length,0);
});
