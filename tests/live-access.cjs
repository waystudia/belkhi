// Fixed local-only mail sink. No external recipients or credential output.
const {webkit,chromium}=require('/qa/node_modules/playwright');
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const origin='http://127.0.0.1:8201/';
const engine=process.env.QA_ENGINE||'webkit', web=engine==='webkit';
const pass=()=>crypto.randomBytes(21).toString('hex')+'2!aa';
async function run(){
 const browser=await (web?webkit:chromium).launch();
 const chosen=web?'customer':'worker';
 const name='member_'+crypto.randomBytes(5).toString('hex');
 const email=name+'@example.invalid';
 const old=pass(),updated=pass();
 const page=await browser.newPage({viewport:{width:web?319:390,height:760},isMobile:true,hasTouch:true,colorScheme:web?'light':'dark',locale:'ru-RU'});
 page.setDefaultTimeout(9500);
 const goto=hash=>page.goto(origin+'#'+hash);
 const hit=selector=>page.locator(selector).first().tap();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.name));
 page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname)});
 const input=(key,val)=>page.locator('form:visible [name='+key+']').first().fill(val);
 const snap=async label=>{
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'width '+label);
  await page.screenshot({path:'/qa/out/live/'+engine+'-'+label+'.png',fullPage:true});
 };
 const getMail=async(addr,kind,old='')=>{
  const file='/inbox/'+addr+'-'+kind;
  for(let i=0;i<60;i++){
   try{const msg=JSON.parse(fs.readFileSync(file));if(msg.url!==old)return msg;}catch{}
   await new Promise(resolve=>setTimeout(resolve,150));
  }
  throw Error('mail not received');
 };
 const rejectProof=async (type,address,code)=>{
  const response=await fetch(origin+'belkhi-mail/verify',{method:'POST',
    headers:{origin:origin.slice(0,-1),'Content-Type':'application/json'},
    body:JSON.stringify({type,email:address,code})});
  assert.equal(response.status,403);
 };
 const update=async(address,value,link)=>{
  let oldUrl='';
  try{oldUrl=JSON.parse(fs.readFileSync('/inbox/'+address+'-recovery')).url}catch{}
  await goto('login');
  await hit('a[href="#forgot"]');
  await page.locator('#access-form [name=email]').fill(address);await hit('#access-form button');
  await page.waitForURL(/#recover-code/);
  const msg=await getMail(address,'recovery',oldUrl);
  if(link){await page.goto("about:blank");await page.goto(msg.url);}else await input('code',msg.code);
  await hit('#access-form button');
  await input('password',value);await input('again',value);
  await hit('#access-form button');
  await page.waitForURL(/#login/);
  if(address===email)await rejectProof('recovery',address,msg.code);
  console.log('password reset',link?'link':'code');
 };
 const login=async(address,value)=>{
  await page.locator('#account-auth [name=email]').fill(address);await page.locator('#account-auth [name=password]').fill(value);await hit('#account-auth button[type=submit]');
 };
 try{
  if(!process.env.ADMIN_ONLY){
  const visits=[];
  page.on('request',r=>{if(r.url().endsWith('/belkhi-mail/visit'))visits.push(r.postDataJSON().page);});
  await goto('login');
  await page.locator('#account-auth').waitFor();
  await snap('login');
  const guest=()=>page.evaluate(()=>!!sessionStorage.getItem('belkhi-visit'));
  assert.equal(await guest(),false);
  await hit('.privacy-open');
  assert.equal(await page.locator('.privacy-panel nav a').count(),6);
  await hit('.privacy-panel form button');
  const ownerEmail='admin@example.invalid',temporary=pass();
  await update(ownerEmail,temporary,web);
  await login(ownerEmail,temporary);await page.waitForURL(/#admin/);
  const invite=await page.evaluate(async()=>{
    const {api,signOut}=await import('./auth.js');
    const code=await api('/rest/v1/rpc/belkhi_company_invitation',{method:'POST',body:{p_ready:true}});
    await signOut();
    return code;
  });
  await goto('login');
  await page.reload();
  assert.equal(await guest(),false);
  await hit('a[href="#signup"]');
  await page.locator('#registration-form [name=email]').fill(email);
  await hit('#registration-form button[type=submit]');
  assert(await page.locator('[name=agreement]:invalid').count());
  await page.check('[name=agreement]');
  await page.check('[name=personal]');
  await page.check('[name=company]');
  await page.fill('#pilot-pass',invite);
  await hit('#registration-form button[type=submit]');
  await page.waitForURL(/#signup-confirm/);
  assert.deepEqual(visits,[]);
  const msg=await getMail(email,'signup');
  await rejectProof('signup',email,String((Number(msg.code)+1)%1000000).padStart(6,'0'));
  await page.locator('[name=code]').waitFor();await snap('code');
  if(web){
   await input('code',msg.code);await hit('#registration-form button[type=submit]');
  }else{
   await page.goto("about:blank");await page.goto(msg.url);
   await hit('#access-form button');
  }
  await input('password',old);await hit('#registration-form button[type=submit]');
  assert.equal(await page.locator('[name=birth_date]').count(),0);
  await input('username',name);await hit('#registration-form button[type=submit]');
  await hit('[value='+chosen+']');
  if(!web)await hit('#confirm-worker');
  await page.waitForURL(web?/#list/:/#market/);
  await page.locator('#screen[data-page='+(web?'list':'market')+']').waitFor();
  assert.equal(await page.locator('[href*="demo-"]').count(),0);
  await rejectProof('signup',email,msg.code);
  console.log('registration and invalid/reused code checks',chosen);
  const check=await page.evaluate(async()=>{
    const {api}=await import('./auth.js');
    try{await api('/rest/v1/rpc/belkhi_metrics',{method:'POST',body:{p_days:7}});return false;}catch(e){return e.status===403;}
  });
  assert(check,'owner permissions');
  await goto('account');await hit('#account-logout');
  await page.waitForURL(/#login/);
  await update(email,updated,web);
  await login(email,old);await page.locator('#auth-feedback:not(:empty)').waitFor();
  await login(email,updated);
  await page.waitForURL(web?/#list/:/#market/);
  console.log('previous password rejected, new accepted');
  await goto('account');
  await hit('#pilot-feedback summary');
  await page.locator('#pilot-feedback [name=area]').selectOption('team');
  await page.locator('#pilot-feedback [name=kind]').selectOption('unclear');
  const feedback=page.locator('#pilot-feedback');
  const message='Проверка <команда> '+name;
  await feedback.locator('[name=message]').fill(message);
  const shot=await page.screenshot({clip:{x:0,y:0,width:140,height:45}});
  const attach=()=>feedback.locator('[name=screenshot]').setInputFiles({name:'screen.png',mimeType:'image/png',buffer:shot});
  await attach();
  await feedback.locator('img').waitFor();
  await feedback.locator('[type=button]').tap();
  await feedback.locator('img').waitFor({state:'hidden'});
  await attach();
  await feedback.locator('img').waitFor();
  await snap('feedback');
  await hit('#pilot-feedback button[type=submit]');
  await page.getByText('Спасибо! Отзыв учтён.',{exact:true}).waitFor();
  await feedback.locator('img').waitFor({state:'hidden'});
  assert.equal(await feedback.locator('[name=message]').inputValue(),'');
  await page.evaluate(async()=>{
    const {api}=await import('./auth.js');
    for(const body of [{p_before:null},{p_image:1}]){
      try{await api('/rest/v1/rpc/belkhi_feedback_read',{method:'POST',body});}
      catch(e){if(e.code==='42501')continue;throw e;}
      throw Error('Feedback visible to ordinary account');
    }
  });
  await goto('account');await hit('#account-logout');
  await page.waitForURL(/#login/);
  }
  const owner='admin@example.invalid', adminPass=pass();
  await update(owner,adminPass,!web);
  await login(owner,adminPass);await page.waitForURL(/#admin/);
  if(!process.env.ADMIN_ONLY){
   await hit('#pilot-summary summary');
   await page.locator('#pilot-summary li').filter({hasText:'Команда и роли'}).filter({hasText:'Непонятно, что делать дальше'}).first().waitFor();
   const report=page.locator('#pilot-summary [data-reports] article').filter({hasText:'Проверка <команда> '+name});
   await report.locator('[data-open-shot]').tap();
   await report.locator('img').waitFor();
   assert.equal(await report.locator('img').evaluate(i=>i.naturalWidth),140);
   await snap('owner-feedback');
   console.log('team feedback and screenshot visible only to owner');
  }
  await hit('#ad-content a[href*="panel=metrics"]');
  await page.locator('.metrics-grid .metric-list,.ad-error').first().waitFor();assert(await page.locator('.metrics').count());
  await snap('metrics');
  await hit('.metrics [href*="days=30"]');
  await page.locator('.metrics-chart i:nth-child(30)').waitFor();
  await hit('.metric-nav [href*="tab=users"]');
  await page.getByText('Регистрация за период',{exact:true}).waitFor();
  await snap('users');
  await hit('.metric-nav [href*="tab=mail"]');
  await page.getByText('Последние события почты',{exact:true}).waitFor();
  await snap('mail');
  assert.equal(errors.length,0);
  console.log('admin metrics, privacy and period switch passed');
 }catch(e){
  console.log('admin diagnostic',await page.locator('#ad-content').innerText({timeout:500}).then(t=>t.slice(0,164)).catch(()=>'missing'));
  console.log('Failure',e.name,e.stack?.split('\n').filter(l=>l.includes('live-access.cjs')).slice(-3),new URL(page.url()).hash.split('?')[0],errors);
  const status=await page.locator('[role=status]').first().textContent({timeout:500}).catch(()=>'');
  if(status&&/^[а-яёА-ЯЁ ,.0-9…?!]+$/.test(status))console.log(status.slice(0,130));
  process.exitCode=1;
 }finally{await browser.close()}
}
run();
