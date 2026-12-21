// Run only on a fresh isolated pilot host. Node 22+, no packages required.
// BELKHI_QA_ALLOW_WRITES=1 BELKHI_QA_API=http://127.0.0.1:8000
// BELKHI_QA_ACCOUNTS=/root/belkhi-qa/accounts.json SUPABASE_SERVICE_ROLE_KEY=…
// Supply secrets privately via the environment, never as command line arguments.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

async function provision() {
  const {BELKHI_QA_ALLOW_WRITES, BELKHI_QA_API, BELKHI_QA_ACCOUNTS: file, SUPABASE_SERVICE_ROLE_KEY: secret} = process.env;
  assert(BELKHI_QA_ALLOW_WRITES === '1' && secret && path.isAbsolute(file), 'Require explicit pilot write access and an absolute account file.');
  const endpoint = new URL(BELKHI_QA_API);
  assert(['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname) && !endpoint.username && !endpoint.password, 'Use only the local isolated Auth gateway.');
  const target = new URL('/admin/users', endpoint);
  if (!process.env.BELKHI_QA_DIRECT_AUTH) target.pathname = '/auth/v1/admin/users';
  process.umask(0o077);
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const parent = fs.realpathSync(path.dirname(file));
  const checkout = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(checkout, 'app', 'cloud.js'))) {
    assert(!parent.startsWith(checkout + '/') && parent !== checkout, 'Keep credentials outside the checkout.');
  }
  const run = crypto.randomBytes(5).toString('hex');
  const accounts = {};
  for (const [key, name] of Object.entries({
    customer: 'Заказчик Тест', manager: 'СК Тест', foreman: 'Бригадир Тест', worker: 'Бетонщик Тест'
  })) {
    const handle = 'qa_' + run + '_' + key;
    accounts[key] = {name, handle, email: handle + '@example.invalid', password: crypto.randomBytes(24).toString('base64url') + 'A9!a'};
  }
  // Atomic reservation prevents a retry overwriting the first set of credentials.
  fs.writeFileSync(file, JSON.stringify(accounts), {flag: 'wx', mode: 0o600});
  for (const [key, account] of Object.entries(accounts)) {
    const {email, name, password} = account;
    const user_metadata = {display_name: name, belkhi_starting_mode: key === 'customer' ? 'customer' : 'worker', belkhi_worker_enabled: key !== 'customer'};
    const res = await fetch(target, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json'},
      body: JSON.stringify({email, password, email_confirm: true, user_metadata})
    });
    assert(res.ok, 'Cannot create QA ' + key + ' (HTTP ' + res.status + ')');
    const user = await res.json();
    assert(user.id && user.email === email && !user.app_metadata?.belkhi_role, 'Expected ordinary test account');
    account.id = user.id;
    fs.writeFileSync(file, JSON.stringify(accounts), {mode: 0o600});
    console.log('Created QA', key);
  }
}
provision().catch(e => { console.error(e.message); process.exitCode = 1; });
