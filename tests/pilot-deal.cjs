// End-to-end smoke for a fresh, isolated installation. No mocked requests or admin access.
// Requires four ordinary users created by pilot-accounts.cjs, BELKHI_QA_ALLOW_WRITES=1,
// BELKHI_QA_BASE, BELKHI_QA_API (= projectUrl), BELKHI_QA_ACCOUNTS and BELKHI_QA_OUTPUT.
// Optional PLAYWRIGHT_MODULE, BELKHI_QA_ENGINE=webkit|chromium, BELKHI_QA_CHECK_S3=1. Deliberately leaves
// a clearly marked, closed QA tender in the pilot for manual review.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const env = process.env;
const engine = env.BELKHI_QA_ENGINE || 'chromium';
const roles = {customer: 'Заказчик', manager: 'Руководитель', foreman: 'Бригадир', worker: 'Работник'};
const widths = {customer: 390, manager: 360, foreman: 341, worker: 319};
const out = env.BELKHI_QA_OUTPUT;
const submit = el => el.locator('button[type=submit]').tap();
const expand = async el => {
  if (!await el.evaluate(d => d.open)) await el.locator(':scope > summary').tap();
};
function isolated(url) {
  const u = new URL(url);
  assert(!u.username && !u.password && !u.search && !u.hash);
  assert(['127.0.0.1','localhost','[::1]'].includes(u.hostname) || u.protocol === 'https:');
  assert(!/(^|\.)(supabase\.co|github\.io)$/.test(u.hostname), 'Do not write to the shared sandbox or Pages.');
  return u;
}

async function run() {
  assert(env.BELKHI_QA_ALLOW_WRITES === '1' && out && env.BELKHI_QA_ACCOUNTS, 'Specify pilot accounts, output and write access.');
  assert(!env.SUPABASE_SERVICE_ROLE_KEY, 'Run the browser separately from the service-role process.');
  assert(['chromium', 'webkit'].includes(engine));
  const app = isolated(env.BELKHI_QA_BASE);
  const api = isolated(env.BELKHI_QA_API);
  const base = app.href;
  const accounts = JSON.parse(fs.readFileSync(env.BELKHI_QA_ACCOUNTS, 'utf8'));
  const keys = Object.keys(roles);
  assert.equal(new Set(keys.map(k => accounts[k].id)).size, 4);
  for (const key of keys) {
    const a = accounts[key];
    assert(a.id && a.password && /^qa_[a-f0-9]{10}_(customer|manager|worker|foreman)$/.test(a.handle));
    assert.equal(a.email, a.handle + '@example.invalid');
  }
  process.umask(0o077);
  fs.mkdirSync(out, {recursive: true, mode: 0o700});
  const checkpoint = path.join(out, 'mobile-' + engine + '.json');
  const summary = {engine, widths, checks: [], passed: false};
  fs.writeFileSync(checkpoint, JSON.stringify(summary), {flag: 'wx'});
  const check = label => {
    summary.checks.push(label);
    fs.writeFileSync(checkpoint, JSON.stringify(summary, null, 2));
    console.log('PASS', label);
  };
  const pages = {}, errors = [];
  const browser = await require(env.PLAYWRIGHT_MODULE || 'playwright')[engine].launch();
  async function shot(key, name) {
    const p = pages[key];
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow on ' + name);
    await p.screenshot({path: path.join(out, [engine, key, name].join('-') + '.png'), fullPage: true});
  }
  async function login(key) {
    const {email, password, id, handle, name} = accounts[key];
    const ctx = await browser.newContext({viewport: {width: widths[key], height: 760}, isMobile: true,
      hasTouch: true, locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block'});
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      return [app.origin, api.origin].includes(url.origin) ? route.continue() : route.abort();
    });
    const p = pages[key] = await ctx.newPage();
    p.setDefaultTimeout(75000);
    p.on('pageerror', () => errors.push(key));
    await p.goto(base + '#login');
    await p.locator('#account-auth').waitFor();
    assert.equal(await p.evaluate(async () => (await import('./cloud.js')).projectUrl.replace(/\/$/, '')), api.href.replace(/\/$/, ''));
    await p.locator('#account-auth [name=email]').fill(email);
    await p.locator('#account-auth [name=password]').fill(password);
    // Login changes history before reloading. Wait for the new document, not only the URL.
    await Promise.all([
      p.waitForURL(key === 'customer' ? /#list/ : /#market/),
      p.locator('#account-auth button[type=submit]').tap(),
      p.locator('#account-auth').waitFor({state:'detached'})
    ]);
    await p.locator('h1').first().waitFor();
    await p.evaluate(async ({key, id, name, handle}) => {
      const {api, currentAuth, isOwner} = await import('./auth.js');
      const {saveAccountProfile} = await import('./profile-cloud.js');
      if (currentAuth()?.user?.id !== id || isOwner()) throw Error('Wrong QA account');
      const rows = await api('/rest/v1/belkhi_identities?user_id=eq.' + id + '&select=username');
      if (!rows.length) await api('/rest/v1/belkhi_identities', {method:'POST',
        body: {user_id:id, username:handle, birth_date:'1990-01-01'}});
      else if (rows[0].username !== handle) throw Error('Unexpected identity');
      const customer = key === 'customer';
      await saveAccountProfile(customer ? 'customer' : 'worker', {
        name, handle, city:'Грозный', about:'Учебный профиль Строй Болх. Реальных работ нет.',
        type:customer ? 'Частный заказчик' : key === 'manager' ? 'Строительная компания' : 'Частный мастер',
        skills:['Фундамент'], years:6, areas:'Грозный'
      });
    }, {key, id, name, handle});
    await p.reload();
    await p.locator('h1').first().waitFor();
    return p;
  }
  try {
    for (const key of keys) await login(key);
    check('Four independent authenticated mobile sessions');
    const {customer, manager, foreman, worker} = pages;
    if (env.BELKHI_QA_COMPANY === '1') {
      assert.equal(base, 'http://127.0.0.1:8201/');
      await require('./company-mobile.cjs')({pages, base, accounts, check, shot, submit, expand});
      assert.deepEqual(errors, []);
      summary.passed = true;
      check('Company project closed');
      return;
    }
    if (env.BELKHI_QA_CHECK_S3 === '1') {
      // Unlike shared project documents, personal media has no database fallback.
      const fileId = await manager.evaluate(async () => {
        const {api, currentAuth} = await import('./auth.js');
        const id = crypto.randomUUID();
        const actorId = currentAuth().user.id;
        const path = '/belkhi-files/personal';
        const request = body => api(path, {method:'POST', body:{actorId, id, ...body}});
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 8;
        const data = canvas.toDataURL('image/png').split(',')[1];
        await request({action:'save', mime:'image/png', data});
        const saved = await request({action:'read'});
        if (saved.mime !== 'image/png' || saved.data !== data) throw Error('Personal file mismatch');
        return id;
      });
      const status = await worker.evaluate(async id => {
        const {api, currentAuth} = await import('./auth.js');
        try {
          await api('/belkhi-files/personal', {method:'POST', body:{actorId:currentAuth().user.id, id, action:'read'}});
          return 200;
        } catch (e) { return e.status; }
      }, fileId);
      assert.equal(status, 404, 'Personal media must be isolated');
      check('Private media uploaded and read back, invisible to another account');
    }
    const title = 'ТЕСТ · Фундамент 120 м² · ' + Date.now().toString(36);
    const choose = async (name, value) => {
      const field = customer.locator('details[data-choice="' + name + '"]');
      await expand(field);
      await field.locator('label').filter({has: customer.getByRole('radio', {name:value, exact:true})}).tap();
    };
    const next = () => submit(customer.locator('#tender-wizard-form'));
    await customer.goto(base + '#new');
    await customer.fill('#tw-title', title);
    await choose('kind', 'Фундамент');
    await choose('subtype', 'Ленточный');
    await customer.fill('#tw-description', 'Проверка Строй Болх. Монтаж опалубки и армирование. Материалы отдельно. Работы заказывать не нужно.');
    await next();
    await customer.fill('[name="param:length"]', '50');
    await customer.fill('[name="param:width"]', '40');
    await next();
    await customer.fill('#tw-district', 'Грозный');
    await customer.fill('#tw-budget', '350000');
    await choose('period', 'До 2 недель');
    await next();
    await next();
    await next();
    await customer.waitForURL(/#offers\//);
    const id = summary.id = customer.url().split('#offers/')[1].split('?')[0];
    const deal = p => p.evaluate(async tid => (await import('./deal.js')).readDeal(tid), id);
    check('Customer published a QA tender');

    for (const p of [foreman, manager]) {
      await p.goto(base + '#market');
      await p.reload();
      await p.locator('a[href="#apply/' + id + '"]').first().waitFor();
      await p.goto(base + '#apply/' + id);
      await p.locator('[data-open-bid]').tap();
      for (const name of ['Опалубка', 'Армирование']) await p.locator('[name=stage][value="' + name + '"]').check();
      await p.fill('#bid-comment', 'Тестовое предложение. Материалы отдельно.');
      await p.fill('#bid-price', p === manager ? '310000' : '325000');
      await p.selectOption('#bid-duration', 'До 2 недель');
      await submit(p.locator('#bid-form'));
      await p.waitForURL(/#sent\//);
    }
    await customer.reload();
    await customer.locator('.offer-row').nth(1).waitFor();
    assert.equal(await customer.locator('.offer-row').count(), 2);
    await shot('customer', 'offers');
    await customer.locator('.offer-row').filter({hasText:accounts.manager.name}).locator('a').first().tap();
    await customer.locator('.bid-details summary').first().tap();
    await customer.locator('[data-choose]').first().tap();
    await customer.locator('[data-confirm]').first().tap();
    await customer.waitForURL(/#project\//);
    await customer.locator('.deal-bar').waitFor();
    assert.equal((await deal(customer)).owner, accounts.manager.id);
    const refused = await foreman.evaluate(async tid => {
      try { await (await import('./deal.js')).readDeal(tid); return false; }
      catch (e) { return e.code === '42501'; }
    }, id);
    assert(refused, 'Unselected bidder must not see the deal');
    check('Customer chose the company from two offers and the other bidder is excluded');

    const openFromWorks = async key => {
      const p = pages[key];
      await p.goto(base + '#works');
      const frame = p.frameLocator('#crm-workspace');
      await frame.locator('[data-view="projects"]').tap();
      const card = frame.locator('.object-card').filter({hasText:title});
      await card.waitFor();
      assert(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await card.locator('.object-heading').tap();
      await p.locator('.deal-bar').getByText(roles[key], {exact:true}).waitFor();
    };
    await manager.reload();
    await openFromWorks('manager');
    await manager.locator('.deal-panel a').tap();
    await manager.locator('#estimate-form').waitFor();
    const scope = [['Опалубка', 100, 'м²', 1600], ['Армирование', 3, 'т', 50000]];
    for (const [i, [work, qty, unit, rate]] of scope.entries()) {
      const row = manager.locator('.est-row').nth(i);
      assert.equal(await row.locator('[name=work]').inputValue(), work);
      await expand(row.locator('details'));
      for (const [key, value] of Object.entries({qty, unit, rate})) await row.locator('[name=' + key + ']').fill(String(value));
    }
    await manager.fill('[name=due]', new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    await manager.fill('[name=terms]', 'Расчёт после приёмки. Материалы оплачивает заказчик.');
    await submit(manager.locator('#estimate-form'));
    await manager.locator('.est-document').waitFor();
    await customer.locator('.deal-panel a').tap();
    await customer.locator('[data-approve]').tap();
    await customer.locator('[data-print]').waitFor();
    await shot('customer', 'contract');
    const approved = await deal(customer);
    assert.equal(approved.quote, 'approved');
    assert.equal(Number(approved.contract), 310000);
    assert.equal(approved.total, scope.length);
    check('Approved estimate and two contracted tasks');

    for (const key of ['foreman', 'worker']) {
      await manager.goto(base + '#works');
      const crm = manager.frameLocator('#crm-workspace');
      await crm.locator('[data-view="team"]').tap();
      await crm.locator('[data-action="invite-person"]').tap();
      const form = crm.locator('#team-invite-form');
      await form.locator('select[name=projectId]').selectOption(id);
      await form.locator('[name=search]').fill('@' + accounts[key].handle);
      await form.locator('.invite-candidate').filter({hasText:accounts[key].handle}).tap();
      await submit(form);
      await form.waitFor({state:'hidden'});
      const p = pages[key];
      await p.goto(base + '#notifications');
      await p.locator('[data-tab-inbox=requests]').tap();
      const accept = p.locator('.team-incoming-invitation').filter({hasText:title})
        .locator('[data-team-invitation][data-team-response=accept]');
      await accept.waitFor();
      await shot(key, 'invitation');
      await accept.tap();
      await accept.waitFor({state:'detached'});
    }
    await manager.reload();
    await openFromWorks('manager');
    await expand(manager.locator('[data-part=crew]'));
    await manager.selectOption('[data-do=foreman] select', accounts.foreman.id);
    await submit(manager.locator('[data-do=foreman]'));
    await manager.getByText(/Бригадир · Принимает/).waitFor();
    assert.equal((await deal(manager)).foreman, accounts.foreman.id);
    const assign = async (p, index) => {
      await expand(p.locator('[data-part=plan]'));
      const task = 'bid-' + index;
      await expand(p.locator('[data-part=edit-' + task + ']'));
      const form = p.locator('form[data-do=assign][data-id=' + task + ']');
      await form.locator('[name=member]').selectOption(accounts.worker.id);
      const old = await form.elementHandle();
      await submit(form);
      await p.waitForFunction(el => !el.isConnected, old);
      await p.locator('[data-part=plan]').waitFor();
      assert.equal((await deal(foreman)).plan[0].tasks[index].assignee, accounts.worker.id);
    };
    await assign(manager, 0);
    await openFromWorks('foreman');
    await assign(foreman, 1);
    await openFromWorks('worker');
    assert.equal(await worker.locator('[data-team-task]').count(), 2);
    for (const p of [foreman, worker]) {
      const view = await deal(p);
      for (const key of ['events', 'expenses', 'contract', 'price']) assert(!Object.hasOwn(view, key));
      assert.equal(await p.locator('.deal-files,[data-do=expense],[data-do=foreman]').count(), 0);
    }
    assert.equal(await worker.locator('[data-do=assign],[data-do=create]').count(), 0);
    await shot('worker', 'assigned');
    check('Invitations accepted, tasks assigned by both supervisors and finances hidden');

    const fixture = path.resolve(__dirname, '../app/media/site.jpg');
    const expense = async (kind, purpose, value) => {
      await expand(manager.locator('[data-part=budget]'));
      await expand(manager.locator('[data-part=expense]'));
      const form = manager.locator('form[data-do=expense]');
      await form.locator('[name=kind]').selectOption(kind);
      await form.locator('[name=purpose]').fill(purpose);
      await form.locator('[name=amount]').fill(String(value));
      await form.locator('[name=reason]').fill('Проверка расчётов на учебном объекте.');
      if (kind === 'materials') await form.locator('[name=upload]').setInputFiles(fixture);
      await submit(form);
      await manager.locator('[data-part=budget] article').filter({hasText:purpose}).waitFor();
    };
    await expense('materials', 'Арматура · 3 т', 138000);
    await expense('extra', 'Откачка воды', 12500);
    await customer.goto(base + '#project/' + id);
    await customer.locator('[data-do=approve]').tap();
    await customer.locator('[data-part=budget] article').filter({hasText:'Согласовано'}).waitFor();
    assert.deepEqual((await deal(customer)).expenses.map(x => Number(x.amount)).sort((a,b) => a-b), [12500,138000]);
    await shot('customer', 'approved-extra');
    check('Materials and customer-approved additional expense');

    const report = async (index, amount, photo = false) => {
      await worker.reload();
      const task = worker.locator('[data-team-task=bid-' + index + ']');
      await expand(task);
      const form = task.locator('form[data-team-report]');
      await form.locator('[name=amount]').fill(String(amount));
      await form.locator('textarea').fill(scope[index][0] + ' · выполнено ' + amount + ' ' + scope[index][2]);
      if (photo) await form.locator('[name=photo]').setInputFiles(fixture);
      await submit(form);
      await task.getByText(/На проверке/).waitFor();
      await foreman.reload();
      await foreman.locator('[data-do=accept]').waitFor();
      if (photo) {
        const image = foreman.locator('img[alt="Фото отчёта"]');
        await image.scrollIntoViewIfNeeded();
        await image.evaluate(el => el.decode());
        await shot('foreman', 'report');
      }
    };
    const accept = async () => {
      const control = foreman.locator('[data-do=accept]');
      await control.tap();
      await control.waitFor({state:'detached'});
      await foreman.locator('.deal-bar').waitFor();
    };
    await report(0, 100);
    await expand(foreman.locator('[data-part^=return-]'));
    await foreman.fill('[data-do=return] textarea', 'Приложите фотографию.');
    await submit(foreman.locator('[data-do=return]'));
    await foreman.locator('[data-do=accept]').waitFor({state:'detached'});
    await worker.reload();
    await worker.getByText(/Что исправить/).first().waitFor();
    await shot('worker', 'returned');
    await report(0, 40, true);
    await accept();
    await worker.reload();
    await worker.getByText('40 / 100 м²', {exact:true}).waitFor();
    await report(0, 60);
    await accept();
    await report(1, 3);
    await accept();
    assert.equal((await deal(manager)).done, 2);
    check('Return, photo report, partial quantity and early completion');

    await manager.reload();
    await manager.locator('[data-do=review]').waitFor();
    const record = async (action, label) => {
      const form = manager.locator('[data-files-action=' + action + ']');
      await expand(form.locator('..'));
      await form.locator('[name=title]').fill(label);
      if (action === 'document') {
        await form.locator('[name=kind]').selectOption('Акт');
        await form.locator('[name=file]').setInputFiles(fixture);
      } else await form.locator('[name=amount]').fill('322500');
      await submit(form);
      await manager.locator('.df-entry').filter({hasText:label}).first().waitFor({state:'attached'});
    };
    await record('document', 'Учебный акт');
    await manager.locator('[data-do=review]').tap();
    await manager.locator('.deal-bar').getByText('На приёмке').waitFor();
    await customer.reload();
    await customer.locator('[data-do=close]').waitFor();
    await customer.getByText('Документы', {exact:true}).first().tap();
    const doc = customer.locator('.df-entry').filter({hasText:'Учебный акт'}).first();
    const download = customer.waitForEvent('download');
    await doc.locator('[data-files=file]').tap();
    const saved = await (await download).path();
    assert(fs.readFileSync(saved).equals(fs.readFileSync(fixture)), 'Document content changed');
    await doc.locator('[data-files=receive]').tap();
    await customer.getByText('Получение отмечено.').first().waitFor();
    await customer.locator('[data-do=close]').tap();
    await customer.locator('.deal-bar').getByText('Объект закрыт').waitFor();
    await manager.reload();
    await record('payment', 'Учебная оплата');
    check('Act downloaded byte-for-byte, receipt confirmed and payment recorded');

    for (const key of keys) {
      const p = pages[key];
      await p.reload();
      await p.locator('.deal-bar').getByText('Объект закрыт').waitFor();
      const result = await deal(p);
      assert.equal(result.status, 'closed');
      assert.equal(result.role, key);
      assert.equal(await p.locator('[data-do=assign],[data-do=review],[data-team-report],[data-do=expense]').count(), 0);
      if (key === 'manager' || key === 'customer') {
        const totals = p.locator('.deal-files dl').first();
        await totals.waitFor({state:'attached'});
        assert.deepEqual(await totals.locator('dd').evaluateAll(nodes => nodes.map(n => n.innerText.replace(/\s/g,''))), ['322500₽','322500₽','0₽']);
      }
      await shot(key, 'closed');
    }
    assert.deepEqual(errors, [], 'Uncaught JavaScript error');
    summary.passed = true;
    check('Closed deal persists for every role');
  } catch (e) {
    for (const [key, p] of Object.entries(pages)) {
      if (!p.isClosed() && !p.url().includes('#login')) await shot(key, 'failure').catch(() => {});
    }
    throw e;
  } finally { await browser.close(); }
}

run().catch(e => {
  // Avoid printing credentials or Playwright locator logs containing form values.
  const source = e.stack?.split('\n').filter(line => /pilot-deal.cjs:|company-mobile.cjs:/.test(line)).join('\n');
  console.error('Pilot check failed:', e.name, e.message.split('\n')[0].replace(/[a-z_0-9]+@example\.invalid/g, 'QA'), source);
  process.exitCode = 1;
});
