// Run against a temporary PGlite database only. No live credentials or external requests.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const migration=name=>fs.readFileSync(__dirname+'/../supabase/migrations/'+name+'.sql','utf8');
async function run(){
 const db=new PGlite();
 try{
  await db.exec(`
   create schema auth; create schema belkhi_private;
   create role anon; create role authenticated;
   grant usage on schema belkhi_private to authenticated;
   create function auth.uid() returns uuid language sql as $$select '11111111-1111-1111-1111-111111111111'::uuid$$;
   create table auth.users(id uuid primary key,raw_app_meta_data jsonb);
   insert into auth.users values(auth.uid(),'{}');
   create table public.belkhi_account_blocks(user_id uuid);
   create table public.belkhi_identities(user_id uuid,username text);
   insert into public.belkhi_identities values(auth.uid(),'test');
  `);
  const team=migration('20261206093409_belkhi_project_team');
  await db.exec(team.match(/create function belkhi_private\.team_actor[^]*?revoke all on function belkhi_private\.team_actor\(\)[^;]*;/)[0]);
  await db.exec(migration('20261221103000_belkhi_pilot_feedback'));
  await db.exec(migration('20261222153000_belkhi_feedback_details'));
  const read=(id=null)=>db.query('select public.belkhi_feedback_read(null,$1) as data',[id]).then(r=>r.rows[0].data);
  const post=(msg,image)=>db.query("select public.belkhi_feedback_submit('team','unclear',$1,$2) as ok",[msg,image]).then(r=>r.rows[0].ok);
  const denied={code:'42501'};
  await db.exec('set role anon');
  await assert.rejects(post('a',null),denied);
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from belkhi_private.feedback_details'),denied);
  const fixture=Buffer.from('ffd8ff00ffd9','hex').toString('base64');
  for(const [msg,img] of [['',null],['x'.repeat(1501),null],['','A'.repeat(800001)],['','AAAA']]){
    await assert.rejects(post(msg,img),{code:'22023'});
  }
  assert.equal(await post('Первый',fixture),true);
  await assert.rejects(read(),denied);
  await assert.rejects(read(1),denied);
  for(let i=0;i<11;i++)assert.equal(await post('Тест '+i,null),true);
  assert.equal(await post('Не сохранить',null),false);
  await db.exec(`reset role; update auth.users set raw_app_meta_data='{"belkhi_role":"owner"}'; set role authenticated`);
  const rows=await read();
  assert.equal(rows.length,10);
  const next=await db.query('select public.belkhi_feedback_read($1,null) as data',[rows.at(-1).id]);
  const first=next.rows[0].data.at(-1);
  assert.equal(first.message,'Первый');
  assert.equal(first.has_image,true);
  assert.equal(first.screenshot,undefined);
  assert.equal((await read(first.id)).jpeg,fixture);
  await db.exec('reset role; insert into public.belkhi_account_blocks values(auth.uid()); set role authenticated');
  await assert.rejects(read(),denied);
  await assert.rejects(post('test',null),denied);
  console.log('PASS feedback validation, access controls, counter throttle, pagination, image readback');
 }finally{await db.close();}
}
run().catch(e=>{console.error(e.message,e.code);process.exitCode=1;});
