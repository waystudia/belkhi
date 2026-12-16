const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{for(const engine of [chromium,webkit]){let b=await engine.launch();try{for(let width of [319,390]){
let p=await b.newPage({colorScheme:width===390?'dark':'light',viewport:{width,height:604},isMobile:true,hasTouch:true,locale:'ru-RU'});p.setDefaultTimeout(20000);
await p.addInitScript(()=>location.protocol.startsWith("http")&&localStorage.setItem("belkhi-specialist-v1",JSON.stringify({id:"demo-map",name:"Мастер",skills:["Кровля"],city:"Грозный"})));
await p.goto((process.argv[2]||'http://127.0.0.1:4397/')+'#market',{waitUntil:'domcontentloaded'});
p.on('pageerror',e=>console.log(e.message))
await p.locator('#bottom-nav a').nth(3).tap();let f=p.frameLocator('#crm-workspace'),el=s=>f.locator(s);
const assert=require('node:assert/strict')
const tab=async t=>el('[data-project-tab-choice='+t+']').tap()
await el('.object-heading').last().tap()
await tab('people')
await el('.person-detail-row').filter({hasText:'Иса'}).tap()
p.setDefaultTimeout(15000)
await el('.specialty-box summary').tap()
await el('.specialty-form label').filter({hasText:'Маляр'}).tap()
await el('.specialty-form button').tap()
await el('.specialty-box p').waitFor()
await p.evaluate(()=>location.hash='notifications')
await p.locator('[data-notification-id]').filter({hasText:'Смена специальности'}).first().tap()
await p.locator('[data-team-response='+ (width===319?'accept':'decline')+']').first().tap()
if(width===319){
  await el('[data-project-tab-choice=people][aria-pressed=true]').waitFor()
  assert.match(await el('.role-confirmed').innerText(),/Иса Исаев · Вы[\s\S]*Маляр/)
  await el('[data-close-panel]').first().tap()
  await p.locator('.notification-item').first().waitFor()
}else await p.getByText('Запрос отклонён.',{exact:true}).waitFor()
await p.evaluate(()=>location.hash='works')
await el('[data-view=team]').tap()
await el('.person-identity').filter({hasText:'Иса'}).first().tap()
assert.match(await el('.specialty-box').innerText(),width===319?/Сейчас · Маляр/:/Сейчас · Бетонщик/)
console.log(engine.name(),width,'PASS')
await p.close()
}}finally{await b.close()}}})()
