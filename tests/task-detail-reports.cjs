const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4182/';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
(async()=>{
 const browser=await chromium.launch();const p=await browser.newPage({viewport:{width:319,height:604}});p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const scope='reports-'+Date.now(),key='belkhi-unified-crm-v1/'+scope;
 const fixture={version:1,projects:[{id:'p',name:'Отделка квартиры',place:'Грозный',phase:'Отделка',due:'2026-12-20',stages:[{id:'finish',name:'Отделка'}]}],people:[],documents:[],journal:[],tasks:[
  {id:'q',project:'p',name:'Уложить пол',stage:'Отделка',type:'Количество',target:60,amount:30,unit:'м²',status:'doing',due:'2026-12-20'},
  {id:'photo',project:'p',name:'Снять результат',type:'Фото',status:'planned'},
  {id:'text',project:'p',name:'Проверить качество',type:'Текст',status:'planned'},
  {id:'check',project:'p',name:'Убрать инструмент',type:'Галочка',status:'planned'},
  {id:'full',project:'p',name:'Подтвердить готовый объём',type:'Количество',target:10,amount:10,unit:'шт',status:'doing'}]};
 const read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 const task=id=>read().then(s=>s.tasks.find(t=>t.id===id));
 const submit=()=>p.locator('#task-report-form button.primary').click();
 const close=async()=>{await p.locator('[data-close-panel]').click();await p.locator('dialog').waitFor({state:'hidden'});};
 const open=async id=>{await p.locator('.tasks-list [data-task="'+id+'"]').click();await p.locator('.task-report-panel').waitFor();if(await p.locator('.task-report-panel:not([open]) summary').count())await p.locator('.task-report-panel summary').click();await p.locator('#task-report-form').waitFor();};
 try{
  await p.addInitScript(({key,fixture})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));},{key,fixture});
  await p.goto(base+'workspace-crm/?scope='+scope);await p.locator('.crm-heading').waitFor();await p.locator('[data-view=tasks]').click();await p.locator('[data-task-mode=list]').click();
  await open('q');assert.equal(await p.locator('.task-title').textContent(),'Уложить пол');assert.equal(await p.locator('#task-form').count(),0,'read view remains separate from editing');
  await p.locator('[name=reportAmount]').fill('31');await submit();assert.equal((await task('q')).amount,30,'native excess-amount validation blocks submission');
  await p.locator('.task-discussion summary').click();await p.locator('#comment-form [name=comment]').fill('Черновик комментария к работе');
  await p.locator('[name=reportAmount]').fill('12.5');
  await p.evaluate(key=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw Error('fixture quota');return window.originalSetItem.call(this,k,v)};},key);
  await submit();assert.equal((await task('q')).amount,30);assert.equal(await p.locator('[name=reportAmount]').inputValue(),'12.5','failed write retains draft');
  await p.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});await submit();await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).tasks.find(t=>t.id==='q').amount===42.5,key);
  assert.equal((await task('q')).status,'doing');assert.equal(await p.locator('#comment-form [name=comment]').inputValue(),'Черновик комментария к работе');assert.ok((await read()).journal.some(j=>j.text.includes('+12.5 м²')));
  await p.reload();await p.locator('.task-report-panel').waitFor();if(await p.locator('.task-report-panel:not([open]) summary').count())await p.locator('.task-report-panel summary').click();await p.locator('#task-report-form').waitFor();assert.equal((await task('q')).amount,42.5);assert.equal(await p.locator('[name=reportAmount]').inputValue(),'','successful report clears its draft');assert.equal(await p.locator('#comment-form [name=comment]').inputValue(),'Черновик комментария к работе');
  await p.evaluate(()=>{window.originalRAF=window.requestAnimationFrame;window.pendingRAF=[];window.requestAnimationFrame=callback=>window.pendingRAF.push(callback);});
  await p.locator('[data-edit-task]').last().click();await p.locator('#task-form').waitFor();assert.equal(await p.locator('[name=amount]').inputValue(),'42.5');assert.equal(await p.locator('[name=amount]').evaluate(e=>e.validity.stepMismatch),false);await p.locator('#task-form button.primary').click();await p.locator('#task-form').waitFor({state:'hidden'});
  await p.locator('[name=reportAmount]').fill('17.5');await p.evaluate(()=>{const pending=window.pendingRAF.splice(0);window.requestAnimationFrame=window.originalRAF;pending.forEach(callback=>callback(performance.now()));});assert.equal(await p.locator('[name=reportAmount]').inputValue(),'17.5','a deferred Back restoration must not overwrite fresh input');await submit();await p.locator('.task-completed').waitFor();await p.evaluate(()=>{window.requestAnimationFrame=window.originalRAF});assert.equal((await task('q')).status,'done');assert.equal((await task('q')).amount,60);await close();
  await open('photo');await p.locator('[name=reportPhoto]').setInputFiles({name:'wrong.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 fixture')});await submit();assert.equal((await task('photo')).status,'planned');
  await p.locator('[name=reportPhoto]').setInputFiles({name:'result.png',mimeType:'image/png',buffer:png});await submit();await p.locator('.task-completed').waitFor();assert.ok((await task('photo')).upload.url.startsWith('data:image/png'));assert.ok((await read()).journal.find(j=>j.text.includes('Снять результат')).photo);await close();
  await open('text');await p.locator('[name=reportText]').fill('   ');await submit();assert.equal((await task('text')).status,'planned');await p.locator('[name=reportText]').fill('Поверхность ровная, швы проверены.');await submit();await p.locator('.task-completed').waitFor();assert.equal((await task('text')).textReport,'Поверхность ровная, швы проверены.');await close();
  await open('check');await submit();await p.locator('.task-completed').waitFor();assert.equal((await task('check')).status,'done');await close();
  await open('full');assert.equal(await p.locator('[name=reportAmount]').count(),0);await submit();await p.locator('.task-completed').waitFor();assert.equal((await task('full')).status,'done');await close();
  await p.reload();await p.locator('.crm-heading').waitFor();assert.equal((await read()).tasks.filter(t=>t.status==='done').length,5);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  console.log('PASS task detail typed reports: quantity increment/remaining/completion, decimal input, quota rollback/retry and cleared draft/reload; required photo/image-only and text validation; checkbox completion; already-full quantity confirmation;319px');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
