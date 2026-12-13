const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const base=process.argv[2]||'http://127.0.0.1:4182/';
(async()=>{
 const browser=await chromium.launch();const errors=[];const output='/tmp/belkhi-task-form-mobile';await fs.mkdir(output,{recursive:true});
 try{for(const width of [319,344,390]){
  const context=await browser.newContext({viewport:{width,height:604},isMobile:true,hasTouch:true,locale:'ru-RU',timezoneId:'Europe/Moscow'});
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
  const scope='task-mobile-'+width+'-'+Date.now(),key='belkhi-unified-crm-v1/'+scope;
  const fixture={version:1,projects:[{id:'p',name:'Отделка квартиры',place:'Грозный',phase:'Чистовая отделка',stages:[{id:'s',name:'Чистовая отделка'}]},{id:'other',name:'Другой объект',stages:[]}],people:[{id:'m',name:'Тестовый отделочник'}],tasks:[{id:'q',project:'p',name:'Уложить пол',stage:'Чистовая отделка',assignee:'m',type:'Количество',target:60,amount:30,unit:'м²',status:'doing',due:'2026-12-20'}],documents:[],journal:[]};
  await page.addInitScript(({key,fixture})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));},{key,fixture});
  await page.goto(base+'workspace-crm/?scope='+scope);await page.locator('[data-view=tasks]').tap();await page.locator('[data-task-mode=list]').tap();
  const open=async()=>{await page.locator('.tasks-list [data-task=q]').tap();await page.locator('[data-edit-task]').last().tap();await page.locator('#task-form').waitFor();};
  await open();const form=page.locator('#task-form');assert.equal(await form.locator('select[name=project]').count(),0);assert.equal(await form.locator('[name=project]').inputValue(),'p');
  for(const pair of [['target','unit'],['stage','assignee'],['due','time']]){
   const first=await form.locator('[name='+pair[0]+']').locator('..').boundingBox();const second=await form.locator('[name='+pair[1]+']').locator('..').boundingBox();
   assert.ok(second.y>=first.y+first.height && Math.abs(first.x-second.x)<2 && Math.abs(first.width-second.width)<2 && first.width>width*0.8,'aligned full-width fields '+pair+' at '+width);
  }
  await page.screenshot({path:output+'/fields-'+width+'.png'});
  const upload=form.locator('[name=upload]');await upload.setInputFiles(path.join(__dirname,'../app/media/room.jpg'));
  await form.locator('[data-task-photo-preview] img[alt="Выбранное фото результата"]').waitFor();assert.ok(await form.locator('[data-task-photo-preview] img').evaluate(image=>image.complete&&image.naturalWidth>0));assert.ok((await form.locator('figcaption').textContent()).includes('room.jpg'));
  await form.locator('[data-task-photo-preview]').scrollIntoViewIfNeeded();await page.screenshot({path:output+'/photo-'+width+'.png'});
  await form.locator('[data-clear-task-photo]').tap();assert.equal(await upload.inputValue(),'');assert.equal(await form.locator('[data-task-photo-preview] img').count(),0);
  await upload.setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-invalid')});await form.locator('[data-task-photo-error]:not([hidden])').waitFor();assert.equal(await upload.inputValue(),'');
  await upload.setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('broken image')});await page.waitForFunction(()=>document.querySelector('[data-task-photo-error]')?.textContent.includes('Не удалось открыть фото'));assert.equal(await upload.inputValue(),'');
  await upload.setInputFiles(path.join(__dirname,'../app/media/room.jpg'));await form.locator('[data-clear-task-photo]').waitFor();await form.locator('[name=target]').fill('80');await form.locator('[name=unit]').fill('м²');await form.locator('button.primary').tap();await form.waitFor({state:'hidden'});
  let saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).tasks[0],key);assert.equal(saved.project,'p');assert.equal(saved.target,80);assert.equal(saved.amount,30);assert.equal(saved.upload.name,'room.jpg');
  await page.locator('[data-close-panel]').tap();await page.locator('dialog').waitFor({state:'hidden'});await page.reload();await open();assert.equal(await form.locator('[name=target]').inputValue(),'80');await form.locator('img[alt="Сохранённый фотоотчёт"]').waitFor();
  await upload.setInputFiles(path.join(__dirname,'../app/media/house.jpg'));await form.locator('[data-clear-task-photo]').waitFor();await form.locator('[data-clear-task-photo]').tap();assert.ok((await form.locator('[data-task-photo-preview] img').getAttribute('src')).startsWith('data:image/'));assert.equal(await form.locator('[data-task-photo-preview] figcaption').textContent(),'Сохранённое фото');
  if(await form.locator('.task-advanced:not([open])').count()) await form.locator('.task-advanced summary').tap();
  await form.locator('[name=note]').fill('Черновик перед возвратом');await page.locator('[data-close-panel]').tap();await form.waitFor({state:'hidden'});await page.goForward();await form.waitFor();assert.equal(await form.locator('[name=note]').inputValue(),'Черновик перед возвратом');assert.equal(await form.locator('select[name=project]').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal clipping at '+width);await context.close();
 }assert.deepEqual(errors,[]);console.log('PASS touch319/344/390: fixed object on edit, aligned full-width fields, decoded photo preview, cancel/reselect/invalid files, save/reload and Back/Forward draft; screenshots '+output);
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
