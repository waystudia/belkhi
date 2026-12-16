const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4182/';
(async()=>{const browser=await chromium.launch(),errors=[];try{
 for(const width of [319,390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:width===319?619:800},serviceWorkers:'block'});
  await ctx.addInitScript(()=>{sessionStorage.setItem('belkhi-demo-session','1');localStorage.setItem('belkhi-demo-role','customer');localStorage.setItem('belkhi-demo-customer','maria');});
  await ctx.route('**/rest/v1/belkhi*',r=>r.abort());
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base+'#customer');await p.locator('.work-profile .identity').waitFor();
  assert.equal(await p.locator('.profile-settings').getAttribute('href'),'#customer?edit=1');
  assert.match(await p.locator('.profile-metrics').textContent(),/Объекты.*Публикации/);
  assert.doesNotMatch(await p.locator('.work-profile').textContent(),/Стаж|Команда ·|Работает в районах/);
  assert.equal(await p.locator('.profile-shortcuts a[href="#crew"]').count(),0);
  assert.equal(await p.locator('#customer-objects .tender-card').count(),2);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'profile overflow'+width);
  await p.screenshot({path:'/tmp/belkhi-customer-profile-'+width+'.png',fullPage:true});
  await p.locator('[data-section=works]').click();await p.locator('#new-work').click();
  await p.getByRole('heading',{name:'Новая публикация',exact:true}).waitFor();
  await p.locator('#add-photo input[name=photo]').setInputFiles(require('path').join(__dirname,'../app/media/site.jpg'));
  await p.locator('#add-photo [name=title]').fill('Тест · Фото участка');
  await p.locator('#add-photo [name=description]').fill('Тестовая публикация заказчика.');
  await p.locator('#add-photo .publish').click();await p.locator('.tiles .tile').waitFor();
  await p.locator('.tiles .tile').click();await p.locator('.work-publications').waitFor();assert.match(await p.locator('.work-publication-copy').textContent(),/Фото участка/);
  await p.goBack();await p.locator('.work-profile').waitFor();assert.match(p.url(),/section=works/);
  await p.reload();await p.locator('.tiles .tile').waitFor();assert.equal(await p.locator('.tiles .tile').count(),1);
  await p.locator('[data-section=reviews]').click();await p.getByText('Пока нет отзывов.',{exact:true}).waitFor();
  await p.locator('.profile-settings').click();await p.locator('#customer-form').waitFor();
  await p.goBack();await p.locator('.work-profile').waitFor();assert.match(p.url(),/section=reviews/);
  await p.locator('.portrait input').setInputFiles(require('path').join(__dirname,'../app/media/room.jpg'));
  // The immediate image is a local preview. Only the saved avatar has a remove control.
  await p.locator('[data-remove-avatar]').waitFor();
  await p.reload();await p.locator('.profile-avatar-actions .portrait img').waitFor();
  await ctx.close();
 }
 assert.deepEqual(errors,[]);console.log('PASS customer shares specialist profile shell; no worker-only details; own objects, publication+edit/avatar persistence, tabs and Back, 319/390/1440 without overflow');
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exit(1)});
