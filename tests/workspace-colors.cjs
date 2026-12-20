const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.argv[2] || 'http://127.0.0.1:4182/';
const output = process.env.BELKHI_COLOR_OUTPUT || '/tmp/belkhi-mobile-color-audit';

// Measure rendered text against its composed ancestor backgrounds, not CSS tokens.
function measureTextContrast(rootSelector = '#app') {
  const root = document.querySelector(rootSelector);
  if (!root) return [];
  const parse = color => { const numbers = color.match(/[\d.]+/g)?.map(Number); return numbers?.length >= 3 ? [numbers[0], numbers[1], numbers[2], numbers.length > 3 ? numbers[3] : 1] : [0, 0, 0, 0]; };
  const blend = (front, back) => [0, 1, 2].map(i => front[i] * front[3] + back[i] * (1 - front[3]));
  const luminance = rgb => rgb.map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const values = [luminance(a), luminance(b)].sort((a, b) => b - a); return (values[0] + .05) / (values[1] + .05); };
  const bgFor = element => { const ancestors = []; for (let node = element; node; node = node.parentElement) ancestors.unshift(node); let bg = [255, 255, 255]; for (const node of ancestors) bg = blend(parse(getComputedStyle(node).backgroundColor), bg); return bg; };
  const visible = element => { if (!element.getClientRects().length || element.closest('[hidden],dialog:not([open]),:disabled,[aria-disabled="true"]')) return false; for (let node = element; node; node = node.parentElement) { const style = getComputedStyle(node); if (style.visibility !== 'visible' || Number(style.opacity) < .99) return false; } return true; };
  const results = [];
  const sample = (element, text, pseudo = null) => {
    if (!text.trim() || !visible(element)) return;
    const style = getComputedStyle(element, pseudo), bg = bgFor(element), fg = blend(parse(style.color), bg);
    const size = parseFloat(style.fontSize), bold = parseInt(style.fontWeight) >= 700;
    const minimum = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    results.push({ text: text.trim().replace(/\s+/g, ' ').slice(0, 90), element: element.tagName.toLowerCase() + (element.className ? '.' + String(element.className).trim().replace(/\s+/g, '.') : ''), foreground: style.color, background: bg.map(Math.round).join(','), ratio: Math.round(ratio(fg, bg) * 100) / 100, minimum });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!element || ['SCRIPT','STYLE','OPTION'].includes(element.tagName)) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    if (range.getBoundingClientRect().width) sample(element, node.textContent);
  }
  for (const input of root.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea')) {
    if (input.value) sample(input, input.value); else if (input.placeholder) sample(input, input.placeholder, '::placeholder');
  }
  return results;
}

function measureFocusContrast(element) {
  const parse = color => { const values = color.match(/[\d.]+/g).map(Number); return [values[0],values[1],values[2],values.length>3?values[3]:1]; };
  const blend = (front, back) => [0,1,2].map(i=>front[i]*front[3]+back[i]*(1-front[3]));
  const chain=[];for(let node=element.parentElement;node;node=node.parentElement)chain.unshift(node);
  let bg=[255,255,255];for(const node of chain)bg=blend(parse(getComputedStyle(node).backgroundColor),bg);
  const style=getComputedStyle(element),fg=blend(parse(style.outlineColor),bg);
  const luminance = rgb => rgb.map(value=>{value/=255;return value<=.04045?value/12.92:((value+.055)/1.055)**2.4}).reduce((sum,value,i)=>sum+value*[.2126,.7152,.0722][i],0);
  const light=[luminance(fg),luminance(bg)].sort((a,b)=>b-a);
  return {element:element.className,outline:style.outlineColor,width:parseFloat(style.outlineWidth),style:style.outlineStyle,ratio:Math.round((light[0]+.05)/(light[1]+.05)*100)/100};
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch();
  const records = [], errors = [];
  try {
    for (const width of [319, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: width === 319 ? 604 : 844 }, isMobile: width < 800, hasTouch: width < 800, deviceScaleFactor: width < 800 ? 2 : 1, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
      page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.message));
      const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
      const old = '2026-01-01';
      const scope = 'color-audit-' + width + '-' + Date.now();
      const fixture = { version: 1, projects: [{ id:'p', name:'Ремонт квартиры', place:'Грозный', phase:'Отделка', due:today, stages:[{id:'s',name:'Отделка'}] }], people:[{id:'m1',name:'Тестовый мастер',role:'Отделочник',phone:'+79991234567',initials:'ТМ',color:'green'},{id:'m2',name:'Второй мастер',role:'Маляр',initials:'ВМ',color:'sand'}], tasks:[{id:'planned',name:'Уточнить материалы',project:'p',assignee:'m2',due:'',type:'Текст',status:'planned',stage:'Отделка'},{id:'doing',name:'Уложить пол',project:'p',assignee:'m1',due:today,time:'10:00',type:'Количество',target:60,amount:30,unit:'м²',status:'doing',stage:'Отделка'},{id:'review',name:'Проверить отделку',project:'p',assignee:'m1',due:old,type:'Фото',status:'review',stage:'Отделка'},{id:'done',name:'Убрать инструмент',project:'p',assignee:'m2',due:today,type:'Галочка',status:'done',stage:'Отделка'}], documents:[{id:'contract',project:'p',name:'Договор на отделку',kind:'Договор',amount:100000,paid:25000,payments:[],status:'received',date:today},{id:'act',project:'p',name:'Акт приёмки',kind:'Акт',status:'waiting',date:today}], journal:[{id:'entry',project:'p',text:'Этап проверен',at:'Сегодня',atMs:Date.now()}] };
      await page.addInitScript(({key,fixture}) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(fixture)); }, {key:'belkhi-unified-crm-v1/'+scope,fixture});
      await page.goto(base + 'workspace-crm/?scope=' + scope);
      await page.locator('.crm-heading').waitFor();
      const collect = async (state,selector = '#app') => {
        const actualSelector = selector === '#app' && await page.locator('#detail').isVisible() ? '#detail' : selector;
        const samples = await page.evaluate(measureTextContrast,actualSelector);
        records.push({width,state,samples});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow ' + width + ' ' + state);
      };
      await page.locator('.object-heading[data-project=p]').click();await page.locator('[data-delete-stage]').first().click();await collect('delete-stage');await page.locator('[data-delete-cancel]').click();await page.locator('.project-workspace').waitFor();await page.locator('[popovertarget=project-options]').click();await page.locator('[data-delete-project]').click();await collect('delete-project');await page.locator('[data-delete-cancel]').click();await page.locator('.project-workspace').waitFor();await page.locator('[data-close-panel]').click();await page.locator('dialog').waitFor({state:'hidden'});
      for (const view of ['day','tasks','team','documents']) {
        await page.locator('.crm-nav [data-view='+view+']').click();
        await collect(view);
        if(await page.locator('#notice').isVisible())await page.locator('#notice').waitFor({state:'hidden'});
        await page.screenshot({path:path.join(output,view+'-'+width+'.png')});
        if (view === 'day') {
          await page.locator('.day-switch [data-day-tab=journal]').click(); await collect('day-journal');
          await page.locator('[data-action=new-journal]:visible').first().click(); await collect('journal-form'); await page.locator('[data-close-panel]').click(); await page.locator('dialog').waitFor({state:'hidden'});
        }
        if (view === 'tasks') {
          await page.locator('[data-task-mode=board]').click();await collect('tasks-board');
          if (width < 800) for (const status of ['planned','doing','review','done']) { await page.locator('[data-board='+status+']').click(); await collect('tasks-'+status); }
          await page.locator('[data-task-mode=list]').click(); await collect('tasks-list');
          for (const filter of ['all','active','done']) { if(!await page.locator('.list-summary[open]').count())await page.locator('.list-summary summary').click();await page.locator('[data-task-filter='+filter+']').click();await collect('tasks-list-'+filter); }
          if(!await page.locator('.list-summary[open]').count())await page.locator('.list-summary summary').click();await page.locator('[data-task-filter=all]').click();
          await page.locator('.tasks-list [data-task=doing]').click(); await collect('task-report','#detail'); await page.locator('[data-delete-task]').click();await collect('delete-task');await page.locator('[data-delete-cancel]').click();await page.locator('.task-detail').waitFor(); await page.locator('[data-close-panel]').click(); await page.locator('dialog').waitFor({state:'hidden'});
          await page.locator('[data-action=new-task]:visible').first().click(); await collect('task-form','#detail'); const trigger=page.locator('#detail .modern-select-trigger:visible').first();await page.keyboard.press('Tab');await trigger.focus();const focus=await trigger.evaluate(measureFocusContrast);records.push({width,state:'picker-focus',samples:[],focus});assert.ok(focus.style!=='none'&&focus.width>0&&focus.ratio>=3,'picker keyboard focus contrast '+JSON.stringify(focus)); await page.locator('[data-close-panel]').click(); await page.locator('dialog').waitFor({state:'hidden'});
        }
        if (view === 'team') {
          for (const filter of ['busy','free','all']) { await page.locator('[data-people='+filter+']').click(); await collect('team-'+filter); }
          await page.locator('[data-person=m1]').first().click(); await collect('worker-detail','#detail');
          if (await page.locator('[data-edit-person=m1]').count()) { await page.locator('[data-edit-person=m1]').click(); await collect('worker-edit','#detail'); await page.locator('#person-form [name=phone]').fill('123');await page.locator('#person-form button.primary').click();if(await page.locator('#notice').isVisible())await collect('worker-validation','#notice');await page.locator('[data-close-panel]').click();await page.locator('#person-form').waitFor({state:'hidden'}); }
          await page.locator('[data-close-panel]').click();await page.locator('dialog').waitFor({state:'hidden'});
          await page.locator('[data-action=new-person]:visible').first().click(); await collect('person-form','#detail'); await page.locator('[data-close-panel]').click(); await page.locator('dialog').waitFor({state:'hidden'});
        }
        if (view === 'documents') {
          for (const kind of ['Акт','Смета','Договор','all']) { await page.locator('[data-document-kind="'+kind+'"]').click(); await collect('documents-'+kind); }
          const finance=page.locator('.document-finances');if(await finance.count()){if(await finance.getAttribute('open')===null)await finance.locator('summary').click();await collect('documents-finance-expanded');await finance.locator('summary').click();await collect('documents-finance-collapsed');}
          await page.locator('[data-document=contract]').first().click(); await collect('document-detail','#detail');
          await page.locator('[data-payment]').click(); await collect('payment-form','#detail');
        }
      }
      await page.close();
    }
    fs.writeFileSync(path.join(output,'contrast.json'),JSON.stringify(records,null,2));
    const failures = records.flatMap(record => record.samples.filter(sample => sample.ratio + .01 < sample.minimum).map(sample => ({width:record.width,state:record.state,...sample})));
    fs.writeFileSync(path.join(output,'failures.json'),JSON.stringify(failures,null,2));
    const unique = [...new Map(failures.map(item => [item.element+'|'+item.foreground+'|'+item.background,item])).values()];
    if (unique.length) console.log(JSON.stringify(unique,null,2));
    assert.deepEqual(errors,[]);
    assert.equal(unique.length,0,'text contrast below WCAG minimum; see '+path.join(output,'failures.json'));
    console.log('PASS rendered text contrast across four CRM sections, filters, lists and forms at touch319/390 and desktop1440; '+records.length+' states; screenshots and ratios: '+output);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
