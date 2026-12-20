const assert = require('node:assert/strict');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:4398/';
const shots = process.env.CREW_SHOTS;

async function test(engine, width) {
  const browser = await pw[engine].launch();
  try {
    const page = await browser.newPage({viewport:{width,height:605},isMobile:true,hasTouch:true,locale:'ru-RU'});
    page.setDefaultTimeout(base.startsWith('https:') ? 150000 : 60000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.log(e.message); });
    const frame = page.frameLocator('#crm-workspace');
    const el = selector => frame.locator(selector);
    const tap = selector => el(selector).tap();
    const tab = i => tap('.crm-nav [data-cr-tab="'+i+'"]');
    const role = async i => {
      await tap('[data-switch-role]');
      await tap('[data-cr-role="'+i+'"]');
    };
    const shot = async label => {
      assert.equal(await el('html').evaluate(node => node.scrollWidth-node.clientWidth),0);
      if (shots) await page.screenshot({path:shots+'/'+engine+'-'+label+'.png'});
    };
    await page.goto(base+'#works?crew=1',{waitUntil:'domcontentloaded'});
    const choose = async (field,name)=>{
      await tap('[name='+field+'] + .modern-select-trigger');
      await frame.getByRole('option',{name,exact:true}).tap();
    };
    const photo = async () => {
      await el('[name=photos]').setInputFiles('app/media/house.jpg');
      await el('.cr-previews img').waitFor();
      assert.equal(await el('.selected-photo-preview').count(),0);
    };
    const task = '[data-crew-task^="task-"]';
    await tab(2);
    await tap('[data-new-crew-task]');
    await el('[name=title]').fill('Подключить светильники');
    await choose('stage','Электромонтаж');
    await choose('owner','Муса Абаев · Электрик');
    await tap('[name=method] + .modern-select-trigger');
    await shot('methods');
    assert.doesNotMatch(await el('.modern-select-list').innerText(),/Количество/);
    for (const [query,label] of [['м3','Объём · м³'],['м2','Площадь · м²'],['плитка','Площадь · м²']]) {
      await el('.modern-select-search').fill(query);
      assert.equal(await el('.modern-select-option').getAttribute('aria-label'),label);
    }
    await frame.getByRole('option',{name:'Площадь · м²',exact:true}).tap();
    assert.equal(await el('[data-plan-caption]').innerText(),'План, м²');
    await choose('method','Штуки · шт.');
    assert.equal(await el('[data-plan-caption]').innerText(),'План, шт.');
    await el('[name=plan]').fill('10');
    await shot('pieces');
    await photo();
    await tap('[data-crew-save]');
    await el(task).waitFor();
    await role(3);
    await tap(task+' h3');
    await el('.cr-thumb img').waitFor();
    await tap('[data-report]');
    await el('[name=qty]').fill('3');
    await photo();
    await tap('form > button:not([type])');
    await el('.crew-feedback.sent').waitFor();
    await tap('[data-task-back]');
    await role(1);
    await el(task+' .cr-thumb').waitFor();
    await tap(task+' .cr-thumb');
    await tap('.cr-viewer button');
    await tap(task+' [data-accept]');
    await page.reload({waitUntil:'domcontentloaded'});
    await tab(2);
    assert.match(await el(task).innerText(),/3 из 10 шт/);
    await tap('[data-crew-task=sockets] h3');
    await tap('[data-crew-edit]');
    await choose('method','Фотоотчёт');
    await tap('[data-crew-save]');
    await el('[data-crew-edit]').waitFor();
    await tap('[data-task-back]');
    await role(3);
    await tap('[data-crew-task=sockets] [data-report]');
    await tap('form > button:not([type])');
    assert.match(await el('.cr-files [role=alert]').innerText(),/Приложите/);
    await photo();
    await shot('photo');
    await tap('form > button:not([type])');
    await role(1);
    await el('[data-crew-task=sockets] .cr-thumb').waitFor();
    await tap('[data-crew-task=sockets] [data-accept]');
    assert.match(await el('[data-crew-task=sockets]').innerText(),/Принято/);
    assert.deepEqual(errors,[]);
    console.log(engine,width,'PASS');
  } finally {await browser.close()}
}
Promise.all([test('webkit',341),test('chromium',319)]).catch(e=>{console.error(e);process.exitCode=1});
