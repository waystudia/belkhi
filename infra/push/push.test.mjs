import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateVAPIDKeys, generateRequestDetails} from 'web-push';
import {randomBytes, randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import {pushService} from './push.mjs';

const subscription = {
  endpoint:'https://web.push.apple.com/' + randomBytes(64).toString('base64url'),
  keys:{auth:randomBytes(16).toString('base64url'), p256dh:generateVAPIDKeys().publicKey}
};
test('Only provider delivery URLs, validated browser keys, no arbitrary requests', async () => {
  const svc = pushService({key:randomBytes(32), rpc:async () => true});
  for (const endpoint of ['https://example.invalid/path','https://web.push.apple.com:444/abc',
    subscription.endpoint + '/something', subscription.endpoint + '?x',subscription.endpoint + '#x',
    subscription.endpoint.replace('https://','https://someone@'), subscription.endpoint.replace('https:','http:')]) {
    await assert.rejects(svc.manage('qa','subscribe',{...subscription, endpoint}), {status:400});
  }
  await assert.rejects(svc.manage('qa','subscribe',{...subscription,keys:{}}), {status:400});
  for (const base of ['web.push.apple.com','fcm.googleapis.com/fcm/send','updates.push.services.mozilla.com/wpush/v2']) {
    assert(await svc.manage('qa','subscribe',{...subscription, endpoint:'https://' + base + '/' + 'a'.repeat(160)}));
  }
});

test('Private queue, explicit opt-in, ownership and delivery without a network send', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated,anon,service_role;
    create table auth.users(id uuid primary key,email text,phone text,confirmed_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  `);
  const folder = new URL('../../supabase/migrations/', import.meta.url);
  for (const name of (await fs.readdir(folder)).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await fs.readFile(new URL(name,folder),'utf8'));
  }
  const [owner, other, tid] = [randomUUID(),randomUUID(),randomUUID()];
  await db.query('insert into auth.users(id) values($1),($2)',[owner,other]);
  await db.query("insert into public.belkhi_tenders(id,owner_id,details) values($1,$2,'{}')",[tid,owner]);
  const query = (role,sql,args=[]) => db.transaction(async tx => {
    await tx.exec('set local role ' + role);
    return (await tx.query(sql,args)).rows[0]?.result;
  });
  const sql = 'select public.belkhi_push_worker($1,$2) as result';
  const rpc = (op,args) => query('service_role',sql,[op,args]);
  for (const role of ['anon','authenticated']) {
    await assert.rejects(query(role,sql,['claim',{}]), {code:'42501'});
    await assert.rejects(query(role,'select * from belkhi_private.push_devices'), {code:'42501'});
  }
  const add = id => db.query("insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id) values($1,$2,'new_bid','PRIVATE','PRIVATE',$3)",[id,randomUUID(),tid]);
  const vapidDetails = {subject:'https://example.org', ...generateVAPIDKeys()};
  const records = [];
  let status = 200;
  const svc = pushService({key:randomBytes(32),rpc,send:async (sub,signal,options) => {
    records.push({sub,signal, request:generateRequestDetails(sub,signal,{...options,vapidDetails})});
    if (status !== 200) throw {statusCode:status};
  }});
  await add(owner);
  assert(await svc.manage(owner,'subscribe',subscription));
  assert.equal(await svc.deliverOne(),false);
  assert.equal(await svc.manage(other,'status',subscription),false);
  await assert.rejects(svc.manage(other,'subscribe',subscription), {code:'42501'});
  await svc.manage(other,'unsubscribe',subscription);
  assert(await svc.manage(owner,'status',subscription));
  assert(!JSON.stringify((await db.query('select * from belkhi_private.push_devices')).rows).includes(subscription.endpoint));
  await add(other);
  assert.equal(await svc.deliverOne(),false);
  await add(owner);
  await add(owner);
  assert(await svc.deliverOne());
  assert.equal(await svc.deliverOne(),false);
  assert.equal(records.length,1);
  assert.equal(records[0].signal,'inbox');
  assert.deepEqual(records[0].sub,subscription);
  assert.equal(records[0].request.headers['Content-Encoding'],'aes128gcm');
  await add(owner);
  await db.query('update public.belkhi_notifications set read_at=now() where recipient_id=$1',[owner]);
  assert.equal(await svc.deliverOne(),false);
  await add(owner);
  await db.query('insert into public.belkhi_account_blocks(user_id) values ($1)',[owner]);
  assert.equal(await svc.deliverOne(),false);
  await db.query('delete from public.belkhi_account_blocks where user_id=$1',[owner]);
  status = 410;
  assert(await svc.deliverOne());
  assert.equal(await svc.manage(owner,'status',subscription),false);
  await svc.manage(owner,'subscribe',subscription);
  await add(owner);
  await svc.manage(owner,'unsubscribe',subscription);
  assert.equal(await svc.deliverOne(),false);
});
