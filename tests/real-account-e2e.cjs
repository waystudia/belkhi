// Opt-in: creates clearly labelled QA tenders using three existing ordinary test accounts.
// Credentials stay outside the repository. No privileged API or mocked responses.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.BELKHI_QA_BASE||'http://127.0.0.1:4182/';
const out=process.env.BELKHI_QA_OUTPUT;
if(process.env.BELKHI_QA_ALLOW_WRITES!=='1'||!process.env.BELKHI_QA_ACCOUNTS||!out)throw Error('Use an explicit QA accounts file, output directory and BELKHI_QA_ALLOW_WRITES=1.');
const credentials=JSON.parse(fs.readFileSync(process.env.BELKHI_QA_ACCOUNTS));
fs.mkdirSync(out,{recursive:true,mode:0o700});
const checkpoint=path.join(out,'tenders.json');
const data=fs.existsSync(checkpoint)?JSON.parse(fs.readFileSync(checkpoint)):[];
const persist=()=>fs.writeFileSync(checkpoint,JSON.stringify(data,null,2),{mode:0o600});
const stage=process.env.BELKHI_QA_STAGE||'all';
const fixtures=[
 {key:'foundation',kind:'Фундамент',subtype:'Ленточный',title:'ТЕСТ · Ленточный фундамент 44 пог. м',budget:400000,period:'До 2 недель',params:{length:'44',width:'40',depth:'80',aboveGround:'40',rebar:'12'},photo:'site',width:319},
 {key:'roof',kind:'Кровля',subtype:'Новая кровля',title:'ТЕСТ · Двускатная кровля 180 м²',budget:350000,period:'До 1 месяца',params:{roofArea:'180',roofHeight:'4'},photo:'roof',width:390},
 {key:'electric',kind:'Электромонтаж',subtype:'Разводка с нуля',title:'ТЕСТ · Электрика квартиры 64 м²',budget:180000,period:'До 2 недель',params:{objectArea:'64',sockets:'24',switches:'8',lights:'12'},width:1440},
 {key:'finish',kind:'Отделочные работы',subtype:'Штукатурка',title:'ТЕСТ · Штукатурка стен 160 м²',budget:240000,period:'1–2 месяца',params:{surfaceArea:'160',wallHeight:'2.8'},photo:'room',width:390},
 {key:'house',kind:'Строительство дома',subtype:'Коробка дома',title:'ТЕСТ · Коробка дома из газоблока 120 м²',budget:3000000,period:'3–5 месяцев',params:{houseArea:'120',floors:'1'},photo:'house',width:1440}
];
(async()=>{
 const browser=await chromium.launch(),pages={},contexts={},errors=[];
 async function login(role,width=390){
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),p=await c.newPage();p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(e.message));contexts[role]=c;pages[role]=p;
  await p.goto(base+'#login');await p.locator('#account-auth [name=email]').fill(credentials[role].email);await p.locator('#account-auth [name=password]').fill(credentials[role].password);await p.locator('#account-auth button[type=submit]').click();
  await p.waitForURL(role==='customer'?/#list/:/#market/);await p.locator('h1').waitFor();return p;
 }
 const noOverflow=async(p,label)=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow: '+label);
 const shot=async(p,name)=>{await noOverflow(p,name);await p.screenshot({path:path.join(out,name+'.png'),fullPage:true});};
 async function choose(p,name,value){const f=p.locator(`details[data-choice="${name}"]`);await f.locator('summary').click();await f.locator('label').filter({has:p.getByRole('radio',{name:value,exact:true})}).click();}
 const next=p=>p.locator('#tender-wizard-form button[type=submit]').click();
 try{
  const customer=await login('customer');
  const workers=[await login('worker1'),await login('worker2',1440)];
  if(['all','profiles'].includes(stage)){
   await customer.goto(base+'#customer?edit=1');await customer.locator('#customer-name').fill('Тестовый заказчик Строй Болх');await customer.locator('#customer-city').fill('Грозный');await customer.locator('#customer-about').fill('Тестовый аккаунт для проверки тендеров. Реальные строительные работы не заказываются.');
   await shot(customer,'customer-profile-edit');await customer.locator('#customer-form button[type=submit],#customer-form button').last().click();await customer.waitForURL(/#customer$/);
   for(const [i,p]of workers.entries()){
    await p.goto(base+'#worker?edit=1');await p.locator('#work-name').fill(i?'Тестовая строительная команда':'Тестовый мастер Строй Болх');
    if(i)await p.locator('input[name=type][value="Строительная компания"]').check();
    await p.locator('#work-about').fill('Тестовый профиль. Проверяем предложения и выбор исполнителя без реального заказа работ.');
    await p.locator('#work-years').fill(i?'8':'5');await p.locator('#work-areas').fill('Грозный');await p.locator('#worker-area-results [data-place="Грозный"]').click();
    for(const box of await p.locator('input[name=skills]').all())await box.check();
    await shot(p,'worker'+(i+1)+'-profile-edit');await p.locator('#worker-profile button.primary').click();await p.waitForURL(/#worker$/);
   }
   // A genuinely new browser must recover its profile from the server after password login.
   const fresh=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'}),p=await fresh.newPage();
   await p.goto(base+'#login');await p.locator('[name=email]').fill(credentials.worker1.email);await p.locator('[name=password]').fill(credentials.worker1.password);await p.locator('#account-auth button[type=submit]').click();await p.waitForURL(/#market/);await p.goto(base+'#worker?edit=1');assert.equal(await p.locator('#work-name').inputValue(),'Тестовый мастер Строй Болх');await fresh.close();
   console.log('PASS ordinary login for three accounts, profile save and cross-browser profile recovery');
  }
  if(['all','publish'].includes(stage))for(const t of fixtures){
   if(data.some(row=>row.key===t.key))continue;
   await customer.setViewportSize({width:t.width,height:900});await customer.goto(base+'#new');await customer.locator('#tw-title').fill(t.title);await choose(customer,'kind',t.kind);await choose(customer,'subtype',t.subtype);
   await customer.locator('#tw-description').fill('Это тестовый тендер для проверки Строй Болх, реальные работы не заказываются. Нужны подробная смета, согласование материалов и поэтапная приёмка. Параметры указаны для проверки формы и передачи данных между аккаунтами.');await next(customer);
   for(const [key,value] of Object.entries(t.params)){
     const field=customer.locator(`[name="param:${key}"]`);
     if(!await field.isVisible())await customer.locator('.tw-extra > summary').click();
     await field.fill(value);
   }
   await shot(customer,t.key+'-parameters');await next(customer);await customer.locator('#tw-district').fill('Грозный');await customer.locator('#tw-budget').fill(String(t.budget));await choose(customer,'period',t.period);await choose(customer,'start','В течение месяца');await next(customer);
   if(t.photo)await customer.locator('#tw-upload').setInputFiles(path.join(__dirname,'../app/media/'+t.photo+'.jpg'));
   await next(customer);await shot(customer,t.key+'-review');await next(customer);await customer.waitForURL(/#offers\//);
   const id=customer.url().split('#offers/')[1].split('?')[0];data.push({...t,id});persist();await customer.locator('.responses-title').waitFor();assert.equal(await customer.locator('.offer-row').count(),0,'real tender must have no generated bids');await shot(customer,t.key+'-published');
   console.log('PASS published '+t.key+' using ordinary customer account');
  }
  if(['all','bids'].includes(stage))for(const t of data)for(const [i,p]of workers.entries()){
   await p.goto(base+'#apply/'+t.id);await p.waitForFunction(()=>document.querySelector('#bid-form')||/Отклик отправлен|Заказчик выбрал вас|Выбран другой исполнитель/.test(document.querySelector('#screen h1')?.textContent||''));
   if(await p.locator('#bid-form').count()){
    await p.locator('#bid-price').fill(String(Math.round(t.budget*(i?.98:.9))));await p.locator('#bid-period').fill(i?'В течение согласованного срока':'На неделю быстрее после согласования');await p.locator('#bid-comment').fill('Тестовое предложение №'+(i+1)+'. Работа и инструмент; материалы согласовываем отдельно. Проверка связи между тестовыми аккаунтами.');
    await shot(p,t.key+'-worker'+(i+1)+'-bid');await p.locator('#bid-form button[type=submit]').click();await p.waitForURL(/#sent\//);await p.getByRole('heading',{name:'Отклик отправлен',exact:true}).waitFor();
   }
   // Competing offers must be denied even with a hand-entered owner URL.
   await p.goto(base+'#offers/'+t.id);await p.getByRole('heading',{name:'Доступ ограничен',exact:true}).waitFor();assert.equal(await p.locator('.offer-row').count(),0);
  }
  if(['all','bids'].includes(stage)){
   for(const t of data){const closed=await customer.evaluate(async id=>{const {api}=await import('./auth.js');return(await api('/rest/v1/belkhi_tenders?id=eq.'+id+'&select=winner'))[0]?.winner;},t.id);if(closed){const count=await customer.evaluate(async id=>{const {api}=await import('./auth.js');return(await api('/rest/v1/belkhi_tender_bids?tender_id=eq.'+id+'&select=performer_id')).length;},t.id);assert.equal(count,2);continue;}await customer.goto(base+'#offers/'+t.id);await customer.locator('.offer-row').first().waitFor();assert.equal(await customer.locator('.offer-row').count(),2);await shot(customer,t.key+'-two-offers');}
   console.log('PASS ten real bids, customer sees two per tender, specialists cannot read competitors');
  }
  if(['all','decisions'].includes(stage)){
   await customer.goto(base+'#notifications');await customer.locator('.notification-list').waitFor().catch(()=>{});await shot(customer,'customer-notifications-before');
   for(const [i,t]of data.entries()){
    const closed=await customer.evaluate(async id=>{const {api}=await import('./auth.js');return(await api('/rest/v1/belkhi_tenders?id=eq.'+id+'&select=winner'))[0]?.winner;},t.id);if(closed)continue;
    await customer.goto(base+'#offers/'+t.id);
    if(customer.url().includes('#project/'))continue;
    await customer.locator('.offer-row').first().waitFor();const selected=i%2;
    await customer.locator('.offer-row a').nth(selected).click();await customer.locator('.bid-details summary').click();await customer.locator('[data-choose]').click();await customer.locator('[data-confirm]').click();await customer.waitForURL(/#project\//);await customer.getByRole('heading',{name:'Мой объект',exact:true}).waitFor();
    for(const tab of ['Этапы','Команда','Документы']){await customer.locator('[data-tab]').filter({hasText:tab}).click();await shot(customer,t.key+'-project-'+tab);}
    for(const p of workers){await p.goto(base+'#sent/'+t.id);await p.waitForFunction(()=>/Заказчик выбрал вас|Выбран другой исполнитель/.test(document.querySelector('#screen h1')?.textContent||''));}
   }
   for(const [i,p]of workers.entries()){await p.goto(base+'#notifications');await p.locator('.notification-list').waitFor().catch(()=>{});await shot(p,'worker'+(i+1)+'-notifications');await p.goto(base+'#works');await p.locator('#crm-workspace').waitFor();assert.doesNotMatch(await p.locator('#screen').textContent(),/Демо · Дом 120/);await shot(p,'worker'+(i+1)+'-works');}
   console.log('PASS five real choices, accepted/declined states, notifications and actual works lists');
  }
  if(['all','crm'].includes(stage)){
   const workerIds=await Promise.all(workers.map(p=>p.evaluate(async()=>{const {currentAuth}=await import('./auth.js');return currentAuth().user.id;})));
   const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ZkAAAAASUVORK5CYII=','base64');
   for(const t of data){
    if(t.crmChecked)continue;
    console.log('Checking project '+t.key);
    const remote=await customer.evaluate(async id=>{const {api}=await import('./auth.js');return(await api('/rest/v1/belkhi_tenders?id=eq.'+id+'&select=id,winner'))[0];},t.id);
    const wi=workerIds.indexOf(remote.winner);assert.ok(wi>=0);const p=workers[wi];
    await p.goto(base+'#crm/'+t.id);await p.getByRole('heading',{name:t.title,exact:true}).waitFor();await p.locator('#crm-stage').waitFor({state:'attached'});
    if(!await p.locator('.crm-plan>details').count()){await p.locator('#crm-next').click();await p.locator('#crm-stage [name=name]').fill('ТЕСТ · Подготовка и приёмка');await p.locator('#crm-stage button').click();await p.locator('.crm-plan>details').first().waitFor();}
    const types=t.key==='foundation'?['Галочка','Количество','Текст','Фото']:['Галочка'];
    for(const type of types){
     console.log('Checking task '+t.key+' / '+type);
     const shared=await p.evaluate(async id=>{const {loadProjectProgress}=await import('./project-cloud.js');return(await loadProjectProgress()).find(r=>r.tender_id===id);},t.id);
     const existing=shared?.plan.flatMap(stage=>stage.tasks).find(task=>task.name==='ТЕСТ · '+type);
     if(existing?.done)continue;
     const outer=p.locator('.crm-plan>details').first();if(await outer.getAttribute('open')===null)await outer.locator(':scope>summary').click();
     if(!existing){
     const addFold=outer.locator('details').filter({has:p.locator('form[data-stage]')}).last();if(await addFold.getAttribute('open')===null)await addFold.locator(':scope>summary').click();const add=p.locator('form[data-stage]').first();await add.locator('[name=name]').fill('ТЕСТ · '+type);await add.locator('[name=type]').selectOption(type);
     if(type==='Количество'){await add.locator('[name=target]').fill('10');await add.locator('[name=unit]').fill('м²');}
     await add.locator('button').click();await p.waitForFunction(name=>Array.from(document.querySelectorAll('.crm-task-title')).some(el=>el.textContent.includes(name)),'ТЕСТ · '+type);
     }
     const stageFold=p.locator('.crm-plan>details').first();if(await stageFold.getAttribute('open')===null)await stageFold.locator(':scope>summary').click();
     const taskFold=stageFold.locator('details').filter({has:p.locator('.crm-task-title').filter({hasText:'ТЕСТ · '+type})}).last();if(await taskFold.getAttribute('open')===null)await taskFold.locator(':scope>summary').click();const report=taskFold.locator('form[data-task]');
     if(type==='Количество')await report.locator('[name=amount]').fill('10');
     if(type==='Текст')await report.locator('[name=note]').fill('Тестовый отчёт: подготовка завершена, результат передан заказчику.');
     if(type==='Фото')await report.locator('[name=photo]').setInputFiles(path.join(__dirname,'../app/media/room.jpg'));
     await report.locator('button').click();await p.waitForFunction(name=>{const title=Array.from(document.querySelectorAll('.crm-task-title')).find(el=>el.textContent.includes(name));return title&&!title.closest('details').querySelector('form[data-task]');},'ТЕСТ · '+type);
    }
    await shot(p,t.key+'-crm-complete');await customer.goto(base+'#project/'+t.id);await customer.locator('.customer-project-stage').waitFor();assert.match(await customer.locator('.customer-project-stage summary').textContent(),new RegExp(types.length+' / '+types.length));
    await customer.locator('[data-tab]').filter({hasText:'Журнал'}).click();await customer.locator('.project-log-entry').first().waitFor();assert.match(await customer.locator('#screen').textContent(),/ТЕСТ ·/);if(t.key==='foundation')assert.equal(await customer.locator('.project-log-entry img').count(),1);
    await shot(customer,t.key+'-customer-shared-log');
    const outsider=workers[1-wi];const rows=await outsider.evaluate(async id=>{const {api}=await import('./auth.js');return api('/rest/v1/belkhi_project_progress?tender_id=eq.'+id);},t.id);assert.deepEqual(rows,[],'loser cannot access shared project progress');
    t.crmChecked=true;persist();
   }
   console.log('PASS shared progress on five projects, four report types, customer log/photo visibility and loser isolation');
  }
  if(['all','verify'].includes(stage)){
   const ids=await Promise.all([customer,...workers].map(p=>p.evaluate(async()=>{const {currentAuth}=await import('./auth.js');const u=currentAuth().user;if(u.app_metadata?.belkhi_role==='owner')throw Error('QA actors must remain ordinary accounts');return u.id;})));
   for(const [i,p]of workers.entries()){
    const result=await p.evaluate(async({customerId,selfId})=>{const {api}=await import('./auth.js');const bids=await api('/rest/v1/belkhi_tender_bids?select=performer_id');const profiles=await api('/rest/v1/belkhi_profiles?user_id=eq.'+customerId);const notices=await api('/rest/v1/belkhi_notifications?select=recipient_id');let adminStatus=0;try{await api('/rest/v1/rpc/belkhi_admin_overview',{method:'POST',body:{}})}catch(e){adminStatus=e.status}return {onlyOwnBids:bids.every(b=>b.performer_id===selfId),foreignProfiles:profiles.length,onlyOwnNotifications:notices.every(n=>n.recipient_id===selfId),adminStatus};},{customerId:ids[0],selfId:ids[i+1]});
    assert.equal(result.onlyOwnBids,true);assert.equal(result.foreignProfiles,0);assert.equal(result.onlyOwnNotifications,true);assert.ok([401,403].includes(result.adminStatus));
    await p.goto(base+'#admin');await p.getByText('У этого аккаунта нет прав администратора.',{exact:true}).waitFor();
   }
   await customer.goto(base+'#notifications');await customer.locator('.notification-list').waitFor();
   const before=await customer.locator('.notification-row[data-unread=true]').count();
   if(before){
    await customer.locator('.notification-row[data-unread=true] .notification-item').first().click();await customer.waitForURL(/#project\//);await customer.getByRole('heading',{name:'Мой объект',exact:true}).waitFor();
    await customer.goBack();await customer.locator('.notification-list').waitFor();assert.equal(await customer.locator('.notification-row[data-unread=true]').count(),before-1);
    await customer.locator('[data-action=mark-all]').click();await customer.getByText('Все уведомления отмечены прочитанными.',{exact:true}).waitFor();assert.equal(await customer.locator('.notification-row[data-unread=true]').count(),0);
   }
   await shot(customer,'customer-notifications-read');
   const untouched=await workers[1].evaluate(async()=>{const {unreadNotificationCount}=await import('./notifications-api.js');return unreadNotificationCount();});
   await workers[0].goto(base+'#notifications');await workers[0].locator('.notification-list').waitFor();
   if(await workers[0].locator('.notification-row[data-unread=true]').count()){await workers[0].locator('[data-action=mark-all]').click();await workers[0].getByText('Все уведомления отмечены прочитанными.',{exact:true}).waitFor();}
   await workers[1].goto(base+'#notifications');await workers[1].locator('.notification-list').waitFor();assert.equal(await workers[1].locator('.notification-row[data-unread=true]').count(),untouched,'reading another account must not mark these notifications');
   await shot(workers[1],'worker2-unread-isolated');
   const c=await browser.newContext({viewport:{width:319,height:850},serviceWorkers:'block'}),p=await c.newPage();await p.goto(base+'#login');await p.locator('[name=email]').fill(credentials.customer.email);await p.locator('[name=password]').fill('Wrong-password-for-negative-QA-only');await p.locator('#account-auth button[type=submit]').click();await p.getByText('Проверьте почту и пароль.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>localStorage.getItem('belkhi-auth-session')),null);await shot(p,'login-wrong-password');await c.close();
   console.log('PASS ordinary roles, API privacy and admin denial, notification mark-one/all isolation, wrong-password rejection');
  }
  if(stage==='smoke'){
   let totalTasks=0;
   for(const t of data){
    const result=await customer.evaluate(async id=>{const {api}=await import('./auth.js');const bids=await api('/rest/v1/belkhi_tender_bids?tender_id=eq.'+id+'&select=performer_id');const plans=await api('/rest/v1/belkhi_project_progress?tender_id=eq.'+id);return {bids:bids.length,plan:plans[0]?.plan||[]};},t.id);
    assert.equal(result.bids,2);const tasks=result.plan.flatMap(s=>s.tasks);assert.ok(tasks.length&&tasks.every(t=>t.done));totalTasks+=tasks.length;
   }
   assert.equal(totalTasks,8);
   for(const [role,p]of Object.entries(pages)){
    await p.setViewportSize({width:319,height:850});await p.goto(base+'#notifications');await p.locator('.notification-list').waitFor();await shot(p,role+'-notifications-319');assert.ok((await p.locator('.notification-body').first().textContent()).includes('ТЕСТ ·'));
   }
   for(const [i,p]of workers.entries()){
    await p.setViewportSize({width:i?1440:390,height:900});await p.goto(base+'#works');const f=p.frameLocator('#crm-workspace');await f.locator('button[data-project]').first().waitFor();assert.doesNotMatch(await f.locator('body').textContent(),/Демо · Дом 120/);assert.match(await f.locator('body').textContent(),/План выполнен/);await shot(p,'worker'+(i+1)+'-works-synced');
    await f.locator('button[data-project]').first().click();await p.waitForURL(/#crm\//);await p.locator('.crm-plan>details').first().waitFor();await shot(p,'worker'+(i+1)+'-shared-project-synced');
   }
   await customer.setViewportSize({width:390,height:900});await customer.goto(base+'#project/'+data[0].id+'?tab='+encodeURIComponent('Журнал'));await customer.locator('.project-log-entry img').waitFor();await shot(customer,'customer-shared-photo-report');
   console.log('PASS readonly smoke: five projects, ten bids, eight completed tasks, contextual notifications319, synced works thumbnails/status and shared photo');
  }
  assert.deepEqual(errors,[]);console.log('PASS stage '+stage+' without uncaught browser errors');
 }catch(error){for(const [role,p]of Object.entries(pages)){console.log(JSON.stringify({role,route:new URL(p.url()).hash,heading:await p.locator('#screen h1').first().textContent().catch(()=>''),message:await p.locator('#message').textContent().catch(()=>''),stageCount:await p.locator('.crm-plan>details').count()}));await p.screenshot({path:path.join(out,'failure-'+role+'.png'),fullPage:true}).catch(()=>{});}throw error;}finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)});
