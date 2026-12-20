const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

(async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to authenticated,anon,service_role;
      create table auth.users(id uuid primary key,email text,phone text,confirmed_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;`);
    for(const name of fs.readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'));
    }
    const [buyer,chosen,loser,id]=[1,2,3,4].map(n=>'dddd0000-0000-4000-8000-00000000000'+n);
    for(const u of [buyer,chosen,loser])await db.query('insert into auth.users(id) values($1)',[u]);
    await db.query('insert into belkhi_tenders(id,owner_id,details) values($1,$2,$3)',[id,buyer,{title:'Фундамент',budget:550000}]);
    for(const who of [chosen,loser])await db.query('insert into belkhi_tender_bids(tender_id,performer_id,profile,price,period,terms) values($1,$2,$3,$4,$5,$6)',
      [id,who,{name:who===chosen?'Бригада':'PRIVATE',phone:'PRIVATE'},who===chosen?500000:477711,'12 дней','PRIVATE']);
    const read=(sql,args=[])=>db.transaction(async tx=>{
      await tx.exec('set local role service_role');
      return (await tx.query(sql,args)).rows;
    });
    const data=async()=>(await read('select belkhi_admin_tender($1) as t',[id]))[0].t;
    const initial=await data();
    assert.equal(initial.deal,null);
    assert.equal(initial.bid_count,2);
    assert.ok(!JSON.stringify(initial).includes('Бригада'));
    await db.query('update belkhi_tenders set winner=$2 where id=$1',[id,chosen]);
    const selected=await data();
    assert.equal(selected.status,'selected');
    assert.equal(selected.deal.price,500000);
    assert.equal(selected.deal.name,'Бригада');
    assert.ok(selected.deal.selected_at);
    assert.equal(selected.events.filter(e=>e.kind==='selected').length,1);
    // Seed independent snapshots directly so this tests the read model, not the action endpoints.
    const plan=[{id:'one',name:'Фундамент',tasks:[{id:'t',name:'PRIVATE',type:'Галочка',done:true}]}];
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[chosen]);
    await db.query('insert into belkhi_project_progress(tender_id,plan,log) values($1,$2,$3)',[id,plan,[{at:Date.now(),text:'PRIVATE',photo:null}]]);
    assert.equal((await data()).status,'in_progress');
    await db.query("insert into belkhi_private.directory_messages(tender_id,sender,recipient,status,details,phone) values($1,$2,$3,'accepted',$4,'PRIVATE')",
      [id,buyer,chosen,{title:'Фундамент',quote:{state:'approved',total:490000,due:'2027-03-02',approved:new Date().toISOString(),items:[{name:'Основание',qty:1,unit:'шт.',cost:490000}],terms:'PRIVATE'}}]);
    for(const [status,amount] of [['approved',5000],['rejected',2000],['pending',9000],['recorded',60000]]) {
      await db.query("insert into belkhi_deal_expenses(tender_id,actor_id,kind,purpose,reason,status,amount) values($1,$2,$3,'PRIVATE','PRIVATE',$4,$5)",
        [id,chosen,status==='recorded'?'materials':'extra',status,amount]);
    }
    await db.query("update belkhi_deals set status='review' where tender_id=$1",[id]);
    assert.equal((await data()).status,'review');
    await db.query("update belkhi_deals set status='closed' where tender_id=$1",[id]);
    await db.query("insert into belkhi_deal_events(tender_id,actor_id,kind,note) values($1,$2,'closed','PRIVATE')",[id,buyer]);
    const result=await data();
    assert.equal(result.status,'closed');
    assert.equal(result.deal.contract.total,490000);
    assert.equal(result.deal.stages[0].done,1);
    assert.equal(result.deal.approved_extra,5000);
    assert.equal(result.deal.expenses.length,4);
    assert.ok(result.events.some(e=>e.kind==='closed'&&e.actor==='customer'));
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE|477711/);
    const list=await read("select * from belkhi_admin_tenders('','in_progress',null,0)");
    assert.equal(list[0].status,'closed');
    assert.deepEqual((await read('select belkhi_admin_overview() as stats'))[0].stats.tenders,{total:1,open:0,in_progress:0,closed:1});
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      for(const sql of ["select belkhi_admin_overview()", "select * from belkhi_admin_tenders('','',null,0)",`select belkhi_admin_tender('${id}')`]){
        await assert.rejects(db.query(sql),error=>error.code==='42501');
      }
      await db.exec('reset role');
    }
    console.log('PASS deal read model, selected bid only, totals, progress, closure, timeline and API isolation');
  } finally {await db.close()}
})().catch(err=>{console.error(err.stack?.slice(0,800));process.exit(1)});
