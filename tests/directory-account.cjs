// Exercise the signed-in client separately from the SQL authorization tests.
const {webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4500/';
(async()=>{
  const browser=await webkit.launch();
  try{
    const page=await browser.newPage({viewport:{width:319,height:611},isMobile:true,hasTouch:true,locale:'ru-RU',serviceWorkers:'block'});
    page.setDefaultTimeout(9500);
    const user={id:'af991234-0001-4ec1-a000-000000000001',user_metadata:{belkhi_starting_mode:'worker'}};
    const profile={name:'Мастер',city:'Грозный',areas:'Грозный',skills:['Кровля'],years:3,type:'Частный мастер',about:''};
    const other={...profile,id:'af991234-0002-4ec1-a000-000000000002',name:'Кровельщик',available:true,published:true,services:[]};
    let own,failOnce=true;
    const calls=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(user=>{
      localStorage.setItem('belkhi-auth-session',JSON.stringify({user,access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600}));
    },user);
    await page.route('https://*.supabase.co/**',async route=>{
      const req=route.request(),url=new URL(req.url());
      const send=json=>route.fulfill({json});
      if(url.pathname==='/auth/v1/user')return send(user);
      if(url.pathname==='/rest/v1/belkhi_profiles')return send([{user_id:user.id,role:'worker',profile}]);
      if(url.pathname!=='/rest/v1/rpc/belkhi_directory')return send([]);
      if(req.headers().authorization!=='Bearer fixture')errors.push('missing session');
      const {action,payload}=req.postDataJSON();
      calls.push(action);
      if(failOnce){failOnce=false;return route.fulfill({status:503,json:{message:'Временная ошибка поиска'}});}
      if(action==='list')return send({resumes:[other,...(own?[own]:[])],vacancies:[],applications:[],offers:[]});
      if(action==='resume'&&payload.id===other.id)return send({...other,photos:[],about:'Крыши и водостоки'});
      if(action==='save_resume'){
        own={...profile,id:user.id,...payload};
        return send(own);
      }
      return route.fulfill({status:400,json:{message:'Неизвестный запрос'}});
    });
    await page.goto(base+'#specialists');
    await page.locator('[data-directory-retry]').tap();
    await page.locator('.resume-card').tap();
    await page.getByText('Крыши и водостоки').waitFor();
    await page.locator('.screen-heading a').tap();
    await page.locator('.dir-more [href="#my-resume"]').tap();
    await page.locator('#resume-editor [name=about]').fill('Кровля и фасад');
    await page.locator('#resume-editor [value=publish]').tap();
    await page.getByText('Кровля и фасад').waitFor();
    assert.equal(own.published,true);
    assert.deepEqual(calls,['list','list','list','resume','list','list','save_resume','list']);
    assert.equal(await page.evaluate(()=>localStorage.getItem('belkhi-demo-directory-v1')),null);
    assert.deepEqual(errors,[]);
    console.log('PASS signed-in WebKit fixture: retry, detail, publishing, no demo writes');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
