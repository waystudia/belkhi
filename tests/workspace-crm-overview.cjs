const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4182/';
(async()=>{
 const browser=await chromium.launch();const errors=[];
 const fixture={version:1,projects:[{id:'p',name:'Ремонт квартиры',place:'Грозный',phase:'Отделка',due:'2026-12-20',stages:[]}],people:[],tasks:[{id:'t',project:'p',name:'Уложить пол',status:'doing',type:'Галочка',due:'2026-11-23',assignee:''}],documents:[{id:'d',project:'p',name:'Акт приёмки отделки',kind:'Акт',status:'waiting',date:'2026-12-01'}],journal:[]};
 async function open(state){const page=await browser.newPage({viewport:{width:319,height:604}});page.on('pageerror',e=>errors.push(e.message));const scope='overview-'+Date.now()+Math.random();await page.addInitScript(({key,state})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(state));},{key:'belkhi-unified-crm-v1/'+scope,state});await page.goto(base+'workspace-crm/?scope='+scope);await page.locator('.object-card').waitFor();return page;}
 try{
  const p=await open(fixture);
  assert.equal(await p.locator('.overview-next').count(),0,'avoid the duplicated unexplained task above objects');
  const task=p.locator('.object-card .object-next');
  assert.equal(await task.locator('small').textContent(),'Следующая задача');
  assert.equal(await task.locator('span').textContent(),'Уложить пол');
  assert.equal(await task.locator('.icon').count(),0);
  await task.click();await p.locator('.task-title').getByText('Уложить пол',{exact:true}).waitFor();
  await p.locator('[data-close-panel]').click();await p.locator('dialog').waitFor({state:'hidden'});
  const alert=p.locator('.attention-trigger');
  assert.ok((await alert.textContent()).includes('Ожидается документ'));
  assert.ok((await alert.textContent()).includes('Акт приёмки отделки'));
  assert.ok((await alert.textContent()).includes('Ремонт квартиры'));
  await alert.click();assert.equal(await p.locator('#detail-title').textContent(),'Акт приёмки отделки');
  await p.locator('[data-receive]').click();await p.locator('dialog').waitFor({state:'hidden'});
  assert.equal(await alert.count(),0,'received document no longer prompts action');
  await task.click();await p.locator('[data-status-task]').last().click();await p.locator('[name=status][value=review]').check();await p.locator('#status-form button.primary').click();await p.locator('#status-form').waitFor({state:'hidden'});await p.locator('[data-close-panel]').click();await p.locator('dialog').waitFor({state:'hidden'});
  assert.ok((await alert.textContent()).includes('Проверьте результат работы'));
  await alert.click();assert.equal(await p.locator('.task-title').textContent(),'Уложить пол');
  await p.locator('[data-status-task]').last().click();await p.locator('[name=status][value=done]').check();await p.locator('#status-form button.primary').click();await p.locator('#status-form').waitFor({state:'hidden'});await p.locator('[data-close-panel]').click();await p.locator('dialog').waitFor({state:'hidden'});
  assert.equal(await alert.count(),0);
  assert.ok((await task.textContent()).includes('План выполнен'));
  await task.click();await p.locator('.project-detail-intro').waitFor();
  await p.close();
  const empty=await open({...fixture,tasks:[],documents:[]});
  assert.ok((await empty.locator('.object-next').textContent()).includes('Добавить задачи'));
  assert.equal(await empty.locator('.attention-trigger').count(),0);
  await empty.locator('.object-next').click();await empty.locator('[data-action=new-task]').last().click();await empty.locator('#task-form').waitFor();
  assert.equal(await empty.locator('#task-form [name=project]').inputValue(),'p');
  assert.ok(await empty.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await empty.close();assert.deepEqual(errors,[]);
  console.log('PASS overview: task retained in object, clear document/review reasons and direct targets, resolved alerts disappear, completed/empty plan paths, no duplicate task banner;319px');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
