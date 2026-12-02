const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
if (!vm.SourceTextModule) {
  const child = require('node:child_process').spawnSync(process.execPath, ['--experimental-vm-modules', __filename], {
    stdio: 'inherit', env: {...process.env, NODE_NO_WARNINGS: '1'}
  });
  process.exit(child.status ?? 1);
}
const owner = 'd3100000-0000-4000-8000-000000000001';
const other = 'd3100000-0000-4000-8000-000000000002';
const customer = {name: 'Тестовый заказчик', type: 'Частный заказчик', city: 'Грозный', about: 'Собственный профиль', handle: 'test_customer'};
const worker = {name: 'Тестовый специалист', type: 'Частный мастер', city: 'Грозный', about: 'Строительные работы',
  years: '5', areas: 'Грозный, Аргун', skills: ['Фундамент', 'Кровля']};
const clone = value => JSON.parse(JSON.stringify(value));
(async () => {
  let auth = {user: {id: owner}}, response = [], networkError, afterRequest;
  const calls = [];
  const context = vm.createContext({});
  const authModule = new vm.SyntheticModule(['api', 'currentAuth'], function () {
    this.setExport('currentAuth', () => auth);
    this.setExport('api', async (url, options) => {
      calls.push({url, options});
      if (networkError) throw networkError;
      if (afterRequest) afterRequest();
      return clone(response);
    });
  }, {context});
  const module = new vm.SourceTextModule(fs.readFileSync(path.resolve(__dirname, '../app/profile-cloud.js'), 'utf8'), {context});
  await module.link(specifier => {assert.equal(specifier, './auth.js'); return authModule;});
  await module.evaluate();
  const {saveAccountProfile, syncAccountProfiles} = module.namespace;
  const cache = new Map(), storage = {setItem: (key, value) => cache.set(key, value)};
  response = [{user_id: owner, role: 'customer', profile: customer}, {user_id: owner, role: 'worker', profile: worker}];
  const synced = await syncAccountProfiles(storage);
  assert.equal(synced.worker.id, owner);
  assert.equal(synced.worker.years, 5);
  assert.equal(JSON.parse(cache.get('belkhi-customer-profile')).name, customer.name);
  assert.equal(JSON.parse(cache.get('belkhi-specialist-v1')).id, owner);
  assert.equal(cache.get('belkhi-public-handle/customer'), customer.handle);
  assert.ok(calls[0].url.includes('user_id=eq.' + owner));
  assert.ok(calls[0].url.includes('limit=2'));

  response = [{user_id: owner, role: 'worker', profile: {...worker, type: 'Строительная компания', years: 5}}];
  const saved = await saveAccountProfile('worker', {...worker, type: 'Бригада', id: other,
    email: 'private@example.invalid', birth_date: '2000-01-01', access_token: 'do-not-copy', otherSecret: 'ignored'});
  assert.equal(saved.id, owner);
  assert.equal(saved.type, 'Строительная компания');
  const mutation = calls.at(-1);
  assert.equal(mutation.url, '/rest/v1/belkhi_profiles?on_conflict=user_id,role');
  assert.equal(mutation.options.method, 'POST');
  assert.equal(mutation.options.representation, true);assert.equal(mutation.options.merge, true);
  assert.equal(mutation.options.body.user_id, owner);
  assert.deepEqual(Object.keys(mutation.options.body.profile).sort(), ['about','areas','city','name','skills','type','years']);
  for (const key of ['id','email','birth_date','access_token','otherSecret']) assert.ok(!(key in mutation.options.body.profile));

  const before = calls.length;
  for (const invalid of [
    ['worker', {...worker, name: ''}], ['worker', {...worker, skills: []}],
    ['worker', {...worker, years: '5.5'}], ['worker', {...worker, years: '101'}],
    ['worker', {...worker, city: ''}], ['worker', {...worker, areas: ''}],
    ['customer', {...customer, handle: 'invalid handle'}], ['customer', {...customer, about: 'x'.repeat(501)}],
    ['specialist', worker]
  ]) await assert.rejects(saveAccountProfile(...invalid), error => error.status === 400);
  assert.equal(calls.length, before, 'invalid form values never reach the server');

  cache.clear();response = [{user_id: other, role: 'customer', profile: customer}];
  await assert.rejects(syncAccountProfiles(storage), error => error.status === 403);
  assert.equal(cache.size, 0, 'foreign response cannot contaminate the account cache');
  response = [{user_id: owner, role: 'customer', profile: customer}, {user_id: other, role: 'worker', profile: worker}];
  await assert.rejects(syncAccountProfiles(storage), error => error.status === 403);
  assert.equal(cache.size, 0, 'response validation completes before any local writes');

  response = [{user_id: owner, role: 'customer', profile: customer}];
  afterRequest = () => {auth = {user: {id: other}};};
  await assert.rejects(syncAccountProfiles(storage), error => error.status === 401);
  assert.equal(cache.size, 0, 'account switch during fetch discards the old response');
  auth = {user: {id: owner}};
  await assert.rejects(saveAccountProfile('customer', customer), error => error.status === 401);
  afterRequest = undefined;auth = {user: {id: owner}};
  networkError = new Error('test network error');
  await assert.rejects(syncAccountProfiles(storage), error => error === networkError);
  assert.equal(cache.size, 0);
  networkError = undefined;response = [];
  await assert.rejects(saveAccountProfile('customer', customer), error => error.status === 403);

  cache.set('belkhi-customer-profile', 'existing-local-profile');
  await syncAccountProfiles(storage);
  assert.equal(cache.get('belkhi-customer-profile'), 'existing-local-profile', 'absent remote rows do not delete legacy local profiles');
  auth = null;const guestCalls = calls.length;
  assert.deepEqual(clone(await syncAccountProfiles(storage)), {customer: null, worker: null});
  await assert.rejects(saveAccountProfile('customer', customer), error => error.status === 401);
  assert.equal(calls.length, guestCalls, 'guest profiles stay local');
  console.log('PASS profile cloud helper: own filters/upsert, whitelist, normalized worker identity, validation, atomic cache population, account-switch guards, network failure, legacy preservation and guest isolation');
})().catch(error => {console.error(error); process.exit(1);});
