const fs = require('fs'),
  pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright'),
  assert = require('node:assert/strict');
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const out = process.env.BELKHI_DOC_SCREENSHOTS;
const pdf = Buffer.from('%PDF-1.6\n% Test-only fixture\n%%EOF');
const base = process.argv[2] || 'http://127.0.0.1:4182/',
  uuid = 'af0088ee-0000-4000-8000-000000000010';
(async () => {
  // Authenticate two separate mobile contexts against a local, isolated PostgreSQL.
  for (const [engine, width] of [
    ['chromium', 319],
    ['webkit', 390],
  ]) {
    const db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to authenticated,anon,service_role;
      create table auth.users(id uuid primary key,email text,phone text,confirmed_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;`);
    for (const name of fs
      .readdirSync('supabase/migrations')
      .filter((x) => x.endsWith('.sql'))
      .sort()) {
      await db.exec(fs.readFileSync('supabase/migrations/' + name, 'utf8'));
    }
    const tests = fs.readFileSync('tests/deal-files.sql', 'utf8');
    await db.exec(tests);
    await db.exec(tests.split('set local role authenticated;')[0] + 'commit;');
    const browser = await pw[engine].launch();
    try {
      for (const role of ['manager', 'customer']) {
        const account = 'af0088ee-0000-4000-8000-0000000000' + (role === 'manager' ? '02' : '01');
        const page = await browser.newPage({
          viewport: { width, height: 665 },
          isMobile: true,
          hasTouch: true,
          locale: 'ru-RU',
        });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (e) => {
          if (e.type() === 'error') console.error(e.text().slice(0, 200));
        });
        page.setDefaultTimeout(12000);
        await page.route(base + 'auth.js', (r) =>
          r.fulfill({
            contentType: 'text/javascript',
            body:
              'export const currentAuth=()=>({user:{id:"' +
              account +
              '"}});export const api=(path,{body})=>window.rpc(body)',
          }),
        );
        await page.exposeFunction('rpc', async ({ project_id, action, payload }) =>
          db.transaction(async (tx) => {
            await tx.exec(
              "set local role authenticated;select set_config('request.jwt.claim.sub','" + account + "',true)",
            );
            return (
              await tx.query('select public.belkhi_deal_files($1,$2,$3) data', [
                project_id,
                action,
                JSON.stringify(payload),
              ])
            ).rows[0].data;
          }),
        );
        const script =
          role === 'manager'
            ? "import {mountFiles} from '/deal-files.js';mountFiles(document.querySelector('#files'),'" +
              uuid +
              "','manager');"
            : "import {initializeAccountStorage} from '/account-storage.js';initializeAccountStorage();import {mountUnifiedCRM} from '/unified-crm.js';mountUnifiedCRM(document.getElementById('files'),{jobs:[{id:'" +
              uuid +
              "',cloud:true,title:'Фундамент дома 120 м²',plan:[],kind:'Фундамент',city:'Грозный'}],offers:[],people:[]});";
        await page.route(base + '__files', (r) =>
          r.fulfill({
            contentType: 'text/html',
            body:
              '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/deal-files.css"><style>#crm-workspace{border:none;width:100%;height:100vh;display:block}</style><div id="files"></div><script type=module>' +
              script +
              '</script>',
          }),
        );
        try {
          await page.goto(base + '__files#works');
          const root = role === 'manager' ? page : page.frameLocator('#crm-workspace');
          if (role === 'manager') {
            for (const action of ['document', 'payment']) {
              const form = page.locator('form[data-files-action=' + action + ']');
              await form.locator('..').locator('summary').tap();
              if (action === 'document') {
                await form.locator('[name=kind]').selectOption({ label: 'Акт' });
                await form.locator('[name=title]').fill('Приёмка фундамента · тест');
                await form
                  .locator('[name=file]')
                  .setInputFiles({ name: 'act-test.pdf', mimeType: 'application/pdf', buffer: pdf });
              } else await form.locator('[name=amount]').fill('150 000');
              await form.locator('button').tap();
              await page
                .locator('.df-entry')
                .nth(action === 'document' ? 0 : 1)
                .waitFor();
            }
          } else {
            await root.locator('[data-view=documents]').tap();
            await root.locator('.df-overview>summary').tap();
            await root.locator('[data-files=receive]').tap();
            await root.getByText('Получение подтверждено', { exact: true }).waitFor();
            const [download] = await Promise.all([
              page.waitForEvent('download'),
              root.locator('[data-files=file]').tap(),
            ]);
            const bytes = fs.readFileSync(await download.path());
            assert(bytes.equals(pdf));
            assert.equal(await root.locator('[data-files-action=payment]').count(), 0);
          }
          assert.deepEqual(errors, []);
          assert.equal(await root.locator('.df-entry').count(), 2);
          assert.equal(
            await root
              .locator('.deal-files dd')
              .last()
              .innerText()
              .then((x) => x.replace(/\s/g, '')),
            '332500₽',
          );
          const overflow = await root.locator('.deal-files').evaluate((e) => e.scrollWidth - e.clientWidth);
          assert(overflow < 2, 'width exceeded by ' + overflow);
          if (out) {
            await root.locator('.deal-files').evaluate((e) => e.scrollIntoView({ block: 'center' }));
            await root.locator('.deal-files').screenshot({ path: out + '/' + engine + '-shared-' + role + '.png' });
          }
          if (role === 'customer') {
            // A private five-MiB attachment must survive a reload without being
            // sent to the shared ledger. This catches localStorage quota regressions.
            const form = root.locator('#document-form');
            await root.locator('[data-action=new-document]').first().tap();
            await form.locator('[name=name]').fill('Личный акт');
            const large = Buffer.alloc(5242880, 0x20);
            pdf.copy(large);
            await form.locator('[name=file]').setInputFiles({
              name: 'large.pdf',
              mimeType: 'application/pdf',
              buffer: large,
            });
            await form.locator('button.primary').tap();
            await form.waitFor({ state: 'hidden' });
            await page.reload();
            await root.locator('[data-view=documents]').tap();
            await root.locator('.document-record').filter({ hasText: 'Личный акт' }).tap();
            const [file] = await Promise.all([
              page.waitForEvent('download'),
              root.locator('.document-file-section a[download]').tap(),
            ]);
            assert(fs.readFileSync(await file.path()).equals(large));
            const count = await db.query('select count(*)::int as n from belkhi_private.deal_files');
            assert.equal(count.rows[0].n, 2);
            assert.deepEqual(errors, []);
          }
          console.log(engine, role, 'passed');
          await page.close();
        } catch (e) {
          console.error(errors);
          throw e;
        }
      }
    } finally {
      await browser.close();
      await db.close();
    }
  }
})().catch((e) => {
  console.error(e.message.slice(0, 500));
  process.exit(1);
});
