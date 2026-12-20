const assert = require('node:assert/strict');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:4522/';
async function test(engine, width) {
  const browser = await pw[engine].launch();
  try {
    const page = await browser.newPage({viewport:{width,height:610},isMobile:true,hasTouch:true,locale:'ru-RU'});
    page.setDefaultTimeout(base.startsWith('https:') ? 120000 : 15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base+'#works?crew=1',{waitUntil:'domcontentloaded'});
    const frame = page.frameLocator('#crm-workspace');
    const el = selector => frame.locator(selector);
    const tap = selector => el(selector).first().tap();
    const shot = async name => {
      assert.equal(await el('html').evaluate(node=>node.scrollWidth-node.clientWidth),0);
      if(process.env.CREW_SHOTS) await page.screenshot({path:process.env.CREW_SHOTS+'/'+engine+'-'+name+'.png'});
    };
    const owner = 'Я — руководитель';
    const choose = name => frame.getByRole('option',{name,exact:true}).tap();
    await tap('[data-exit-crew]');
    await tap('[data-action=new-project]');
    await el('#project-form [name=name]').fill('Дом у парка');
    await el('#project-form [name=place]').fill('Грозный');
    await tap('#project-form [name=manager] + button');
    await shot('menu');
    await choose(owner);
    await tap('#project-form button.primary');
    const card = el('.object-card').filter({hasText:'Дом у парка'}).locator('.object-manager');
    await card.waitFor();
    assert.match(await card.innerText(),/руководитель/);
    await page.reload();
    if (await el('[data-exit-crew],.object-card').first().evaluate(n=>n.hasAttribute('data-exit-crew'))) await tap('[data-exit-crew]');
    await card.tap();
    const lead = el('.project-lead');
    assert.match(await lead.innerText(),/Я — руководитель/);
    await shot('team');
    for (const name of ['Руслан Алиев',owner]) {
      await tap('.project-lead summary');
      await tap('#project-manager-form [name=manager] + button');
      await choose(name);
      await tap('#project-manager-form button.primary');
      await lead.locator('.person-detail-row').filter({hasText:name}).waitFor();
    }
    assert.deepEqual(errors,[]);
    console.log(engine,width,'PASS');
  } finally {await browser.close()}
}
Promise.all([test('webkit',341),test('chromium',319)]).catch(e=>{console.error(e);process.exitCode=1});
