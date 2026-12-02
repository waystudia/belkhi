const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
(async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create schema auth;grant usage on schema auth to anon,authenticated,service_role;
   create table auth.users(id uuid primary key,email text,phone text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}',created_at timestamptz default now(),last_sign_in_at timestamptz,confirmed_at timestamptz);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  `);
  for(const name of ['20261108171208_belkhi_account_moderation.sql','20261108210446_belkhi_registration_identity.sql','20261126210613_belkhi_tender_ownership.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'));
  const [owner,first,second,other]=Array.from({length:4},(_,i)=>'b3e10000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
  const tid='b3e20000-0000-4000-8000-000000000001',oldid='b3e20000-0000-4000-8000-000000000002';
  for(const id of [owner,first,second,other])await db.query('insert into auth.users(id) values($1)',[id]);
  await db.query('insert into public.belkhi_tenders(id,owner_id,details) values($1,$2,$3)',[oldid,owner,{title:'Existing tender'}]);
  await db.query('insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values($1,$2,$3,123456,$4)',[oldid,first,{name:'Existing bid'},'old']);
  await db.exec(fs.readFileSync('supabase/migrations/20261202192746_belkhi_notifications.sql','utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261202195541_belkhi_notification_context.sql','utf8'));
  assert.equal(Number((await db.query('select count(*) as n from public.belkhi_notifications')).rows[0].n),0,'no backfill');
  async function actor(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
  const notifications=async()=> (await db.query('select * from public.belkhi_notifications order by created_at,id')).rows;
  const unread=async()=>Number((await db.query('select public.belkhi_unread_notification_count() as n')).rows[0].n);
  await actor(owner);
  await db.query('insert into public.belkhi_tenders(id,owner_id,details) values($1,$2,$3)',[tid,owner,{title:'  New\n tender  '}]);
  assert.equal((await notifications()).length,0,'new tender does not broadcast');
  for(const id of [first,second]){
   await actor(id);
   await db.query('insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period,terms) values($1,$2,$3,987654,$4,$5)',[tid,id,{name:'PRIVATE_COMPETITOR_NAME'},'PRIVATE_PERIOD','PRIVATE_TERMS']);
   assert.equal((await notifications()).length,0,'performer does not get owner notification');
  }
  await actor(owner);let rows=await notifications();assert.equal(rows.length,2);assert.ok(rows.every(n=>n.type==='new_bid'&&n.recipient_id===owner&&n.tender_id===tid&&n.body.startsWith('«New tender»: ')));assert.equal(await unread(),2);
  await db.query('update public.belkhi_tenders set winner=$1 where id=$2',[first,tid]);
  assert.equal((await notifications()).length,2,'decision does not add owner notification');
  await actor(first);rows=await notifications();assert.equal(rows.length,1);assert.equal(rows[0].type,'bid_selected');assert.ok(rows[0].body.startsWith('«New tender»: '));assert.equal(await unread(),1);
  const ownid=rows[0].id;
  await db.query('update public.belkhi_notifications set read_at=now() where id=$1',[ownid]);assert.equal(await unread(),0);
  await assert.rejects(()=>db.query('update public.belkhi_notifications set read_at=null where id=$1',[ownid]),error=>error.code==='42501');
  for(const query of ["update public.belkhi_notifications set body='forged'",`update public.belkhi_notifications set recipient_id='${other}'`,"delete from public.belkhi_notifications",`insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id) values('${first}','forged','new_bid','test','test','${tid}')`])await assert.rejects(()=>db.query(query),error=>error.code==='42501');
  for(const fn of ['notify_new_bid','notify_tender_decision'])await assert.rejects(()=>db.query('select belkhi_private.'+fn+'()'),error=>error.code==='42501');
  await actor(second);rows=await notifications();assert.equal(rows.length,1);assert.equal(rows[0].type,'bid_declined');assert.ok(rows[0].body.startsWith('«New tender»: '));assert.ok(!JSON.stringify(rows).includes(first),'declined does not reveal winner id');
  assert.equal((await db.query('select * from public.belkhi_notifications where id=$1',[ownid])).rows.length,0);
  assert.equal((await db.query('update public.belkhi_notifications set read_at=now() where id=$1 returning id',[ownid])).rows.length,0);
  await actor(other);assert.equal((await notifications()).length,0);assert.equal(await unread(),0);
  await db.exec('reset role');let all=await notifications();assert.equal(all.length,4);assert.ok(!JSON.stringify(all).includes('987654'));assert.ok(!JSON.stringify(all).includes('PRIVATE_'));
  assert.equal(new Set(all.map(n=>n.event_key)).size,4);
  // A retried decision does not produce duplicate events even from a privileged maintenance transaction.
  await db.query('update public.belkhi_tenders set winner=null where id=$1',[tid]);await db.query('update public.belkhi_tenders set winner=$1 where id=$2',[first,tid]);assert.equal((await notifications()).length,4);
  // The trigger also rejects a privileged late bid instead of creating an unmatched owner event.
  await assert.rejects(()=>db.query('insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values($1,$2,$3,1,$4)',[tid,other,{},'late']),error=>error.code==='23514');
  for(const [n,details,context] of [
    [3,{title:'  \n ',kind:'  Фундамент\t участка  '},'Фундамент участка'],
    [4,{title:'X'.repeat(1000)},'X'.repeat(100)],
    [5,{},'Тендер']
  ]){
    const extra='b3e20000-0000-4000-8000-'+String(n).padStart(12,'0');
    await db.query('insert into public.belkhi_tenders(id,owner_id,details) values($1,$2,$3)',[extra,owner,details]);
    await db.query('insert into public.belkhi_tender_bids(tender_id,performer_id,profile,price,period) values($1,$2,$3,1,$4)',[extra,other,{},'test']);
    await db.query('update public.belkhi_tenders set winner=$1 where id=$2',[other,extra]);
    const contextual=(await db.query('select body from public.belkhi_notifications where tender_id=$1',[extra])).rows;
    assert.equal(contextual.length,2);assert.ok(contextual.every(row=>row.body.startsWith('«'+context+'»: ')&&row.body.length<=300));
  }
  await db.query('insert into public.belkhi_account_blocks(user_id) values($1)',[owner]);
  await actor(owner);assert.equal((await notifications()).length,0);assert.equal(await unread(),0);
  await db.exec('reset role;set role anon');
  await assert.rejects(()=>db.query('select * from public.belkhi_notifications'),error=>error.code==='42501');
  await assert.rejects(()=>db.query('select public.belkhi_unread_notification_count()'),error=>error.code==='42501');
  console.log('PASS local Postgres: no backfill/broadcast, new-bid owner events, accepted/declined recipients, privacy, unread counts, own read_at-only writes, blocked/anon isolation, private triggers, dedup, late-bid rejection and public tender context with fallback/length limits');
 }finally{await db.close()}
})().catch(error=>{console.error(error);process.exit(1)});
