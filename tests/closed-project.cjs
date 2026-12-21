const assert = require('node:assert/strict');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:4182/';
async function check(engine, width) {
  const browser = await pw[engine].launch();
  const errors = [];
  try {
    const page = await browser.newPage({viewport:{width,height:610},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    page.on('pageerror', e => {console.error(e.message);errors.push(e.message)});
    page.setDefaultTimeout(12000);
    const frame = page.frameLocator('#crm-workspace');
    const find = selector => frame.locator(selector);
    const tap = selector => find(selector).first().tap();
    const back = async target => {
      await tap('[data-close-panel]');
      await find(target).first().waitFor();
    };
    await page.goto(base+'#example/sample-foreman');
    for (const role of ['foreman','customer','manager','member']) {
      const expected='sample-'+role;
      if (role!=='foreman') {
        await tap('.crm-heading .modern-select-trigger');
        const title={customer:'Тестовый заказчик',manager:'Тестовый специалист',member:'Тестовый рабочий'}[role];
        await frame.getByRole('option',{name:title,exact:true}).tap();
        await page.waitForURL(url=>url.hash==='#example/'+expected);
      }
      await find('#archive-role option[value="'+expected+'"][selected]').waitFor({state:'attached'});
      assert.equal(await find('.object-heading').count(),['member','customer'].includes(role)?2:1);
      await tap('.object-heading');
      assert.match(await find('.project-progress').innerText(),/100%/);
      assert.equal(await find('.project-task-row .status.done').count(),4);
      assert.equal(await find('#detail [data-action=new-task]').count(),0);
      await tap('.project-task-row');
      await find('.task-completed').waitFor();
      assert.equal(await find('[data-edit-task]').count(),0);
      await back('.project-tabs');
      await tap('[data-project-tab-choice=people]');
      assert.deepEqual(await find('.project-panel [data-person]').evaluateAll(nodes=>nodes.map(el=>el.dataset.person)),['sample-manager','sample-foreman','sample-member']);
      await tap('[data-person=sample-member]');
      assert.equal(await find('.completed-tasks [data-task]').count(),4);
      await back('.project-tabs');
      await tap('[data-project-tab-choice=photos]');
      await tap('.project-gallery [data-task]');
      await tap('[data-shot]');
      await find('.shot-viewer img').waitFor();
      await tap('.shot-viewer .primary');
      await back('.project-tabs');
      await tap('[data-project-tab-choice=documents]');
      assert.equal(await find('.project-document-row').count(),role==='member'?0:4);
      if(role!=='member'){
        assert.equal(await find('#detail .archive-cost').count(),6);
        assert.match((await find('#detail .expense-panel').innerText()).replace(/\s/g,''),/959250/);
        await tap('[data-expense-jump]');
        await tap('#detail .archive-cost summary');
        await find('#detail .archive-cost[open] p').first().waitFor();
        for(let i=0;i<4;i++){
          await find('.project-document-row').nth(i).tap();
          const href=await find('a.file-link').first().evaluate(a=>a.href);
          assert.match(href,/example\/\w+-test\.pdf$/);
          if(role==='foreman')assert((await page.request.get(href)).ok());
          await back('.project-document-row');
        }
      }
      await back('.crm-nav');
      await tap('[data-view=day]');
      await tap('[data-day-tab=journal]');
      await tap('[data-log-photo]');
      await find('.journal-detail img').waitFor();
      await back('.journal');
      await tap('[data-view=tasks]');
      assert.equal(await find('#group-done .kanban-task:visible').count(),4);
      await tap('[data-view=team]');
      await tap('[data-view=documents]');
      await tap('[data-view=projects]');
      assert(await find('body').evaluate(el=>el.scrollWidth<=innerWidth));
      console.log(engine,width,role,'OK');
    }
    await page.goto(base+'#works');
    await find('#archive-role option[value="sample-member"][selected]').waitFor({state:'attached'});
    await tap('.object-heading[data-project=garage]');
    assert.match(await find('.project-panel').innerText(),/Самостоятельный заказ/);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
Promise.all([check('webkit',319),check('chromium',390)]).catch(e=>{console.error(e);process.exitCode=1;});
