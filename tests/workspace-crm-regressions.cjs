const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4182/';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
(async()=>{
 const browser=await chromium.launch();const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const scope='regressions-'+Date.now(),key='belkhi-unified-crm-v1/'+scope;
 const today=new Date().toLocaleDateString('en-CA');
 const seed={version:1,projects:[{id:'p1',name:'Объект один',place:'Грозный',phase:'Фундамент',due:today,image:'site',stages:[{id:'s1',name:'Фундамент'}]},{id:'p2',name:'Объект два',place:'Москва',phase:'Отделка',due:today,image:'room',stages:[]}],people:[{id:'m1',name:'Работник',role:'Бетонщик',initials:'Р',color:'green'}],tasks:[{id:'q',name:'Количество',project:'p1',assignee:'m1',due:today,type:'Количество',target:10,amount:2,unit:'м',status:'doing',stage:'Фундамент',checklist:[],comments:[]},{id:'t',name:'Текст',project:'p1',assignee:'m1',due:today,type:'Текст',status:'doing',note:'Инструкция, не результат',checklist:[],comments:[]}],documents:[{id:'d',name:'Акт теста',kind:'Акт',project:'p1',date:today,status:'waiting',amount:0,paid:0}],journal:[]};
 await p.addInitScript(({key,seed})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));},{key,seed});
 const goto=hash=>p.goto(base+'workspace-crm/?scope='+scope+(hash||''));
 const read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 const close=()=>p.locator('[data-close-panel]').first().click();
 const view=async id=>{await p.locator('.crm-nav [data-view='+id+']').click();};
 try{
  await goto();await p.locator('.object-heading[data-project=p1]').click();
  await p.locator('#detail .project-actions [data-action=new-task]').click();assert.equal(await p.locator('#task-form [name=project]').inputValue(),'p1');
  await close();await p.locator('#detail [data-project-tab-choice]').first().waitFor();await close();await p.locator('dialog').waitFor({state:'hidden'});assert.equal(await p.locator('#project-filter,[data-menu],.workspace-purpose').count(),0);
  await view('documents');await p.locator('[data-document-kind="Акт"]').click();await p.reload();await p.locator('[data-document-kind="Акт"][aria-pressed=true]').waitFor();
  await view('day');await p.locator('[data-day="7"]').click();const selected=await p.locator('#plan-date').inputValue();await p.reload();assert.equal(await p.locator('#plan-date').inputValue(),selected);
  await view('tasks');assert.equal(await p.locator('[data-board=doing]').getAttribute('aria-expanded'),'true');await p.locator('[data-task=t]').first().click();
  await p.locator('.task-discussion summary').click();await p.locator('#comment-form [name=comment]').fill('Черновик комментария');await p.locator('[data-status-task]').last().click();await close();await p.waitForFunction(()=>document.querySelector('#comment-form [name=comment]')?.value==='Черновик комментария');assert.equal(await p.locator('#comment-form [name=comment]').inputValue(),'Черновик комментария');
  await p.locator('[data-status-task]').last().click();await p.locator('[name=status][value=done]').check();await p.locator('#status-form button.primary').click();assert.equal((await read()).tasks.find(t=>t.id==='t').status,'doing');
  await p.locator('[name=textReport]').fill('Поверхность проверена');await p.locator('#status-form button.primary').click();await p.locator('#status-form').waitFor({state:'hidden'});assert.equal((await read()).tasks.find(t=>t.id==='t').textReport,'Поверхность проверена');await close();
  await p.locator('[data-task=q]').first().click();await p.locator('[data-edit-task]').last().click();await p.locator('[name=target]').fill('20');await p.locator('[name=amount]').fill('15');assert.equal(await p.locator('[name=amount]').getAttribute('max'),'20');await p.locator('#task-form button.primary').click();await p.locator('#task-form').waitFor({state:'hidden'});assert.equal((await read()).tasks.find(t=>t.id==='q').amount,15);await close();
  await view('projects');await p.locator('.object-manager[data-project=p1]').click();await close();await p.waitForFunction(()=>document.activeElement?.classList.contains('object-manager'));
  await p.locator('.object-heading[data-project=p1]').click();await p.locator('.stage-add summary').click();await p.locator('#stage-form [name=name]').fill('Этап с повтором');
  await p.evaluate(key=>{window.__setItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw Error('fixture quota');return window.__setItem.call(this,k,v);};},key);
  await p.locator('#stage-form button').click();assert.equal((await read()).projects[0].stages.length,1);
  await p.evaluate(()=>{Storage.prototype.setItem=window.__setItem;});await p.locator('#stage-form button').click();assert.equal((await read()).projects[0].stages.filter(s=>s.name==='Этап с повтором').length,1);await close();
  // Slow file reads must neither duplicate submits nor save a form the user left.
  await p.evaluate(()=>{const Reader=FileReader;window.FileReader=class extends Reader{readAsDataURL(file){setTimeout(()=>super.readAsDataURL(file),250);}};});
  await view('team');await p.locator('[data-action=new-person]').first().click();await p.locator('[name=name]').fill('Не сохранять');await p.locator('[name=role]').fill('Мастер');await p.locator('[name=photo]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:png});await p.locator('#person-form button.primary').click();await close();await p.waitForTimeout(450);assert.equal((await read()).people.length,1);
  await p.locator('[data-action=new-person]').first().click();await p.locator('[name=name]').fill('Один работник');await p.locator('[name=role]').fill('Мастер');await p.locator('[name=photo]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:png});await p.evaluate(()=>{const f=document.querySelector('#person-form');f.requestSubmit();f.requestSubmit();});await p.locator('dialog').waitFor({state:'hidden'});assert.equal((await read()).people.filter(p=>p.name==='Один работник').length,1);
  await goto('#document=missing');await p.getByRole('heading',{name:'Запись не найдена'}).waitFor();await close();await goto('#task=%');assert.equal(await p.locator('.crm-heading').count(),1);
  assert.deepEqual(errors,[]);
  console.log('PASS CRM regressions: nested task object context/Back, document/week filters reload, comment draft Back, text report required, quantity dynamic limits, exact manager focus, quota rollback/retry, slow file cancellation, duplicate-submit guard and missing/malformed routes');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
