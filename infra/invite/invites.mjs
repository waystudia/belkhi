import {randomBytes, createHash} from 'node:crypto';
import {writeFile, rename, readFile, unlink} from 'node:fs/promises';
import {join} from 'node:path';

const pathFor = (dir,code) => join(dir,createHash('sha256').update(code).digest('hex'));
const reject = (status,message) => Object.assign(Error(message), {status});
const invalid = () => reject(403,'Приглашение недействительно или уже использовано. Запросите новую ссылку.');
const unavailable = () => reject(503,'Регистрация прервана. Попробуйте войти с выбранным логином или обратитесь к организатору.');
const reserved = new Set(['admin','belkhi','belhi','support','moderator','profstroy','brigada_kovaleva','alexandr_petrov','domstroy']);

export async function create(dir, expires = Date.now()+7*86400000) {
  const code = randomBytes(24).toString('base64url');
  await writeFile(pathFor(dir,code),String(expires),{flag:'wx',mode:0o600});
  return code;
}

export async function redeem(dir, input, createUser) {
  const {code, password, mode} = input;
  if (typeof code !== 'string' || !/^[a-zA-Z0-9_-]{32}$/.test(code)) throw invalid();
  const login = typeof input.login==='string' ? input.login.trim().toLowerCase() : '';
  const name = typeof input.name==='string' ? input.name.trim() : '';
  if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(login) || reserved.has(login))
    throw reject(400,'Выберите другой логин. Используйте от 3 до 30 латинских букв, цифр или знаков подчёркивания.');
  if (!name || name.length>90 || /[\x00-\x1f<>]/.test(name)) throw reject(400,'Введите тестовое имя.');
  if (!['customer','worker'].includes(mode)) throw reject(400,'Выберите режим.');
  if (typeof password!=='string' || password.length<10 || Buffer.byteLength(password)>72 || !password.trim())
    throw reject(400,'Введите пароль от 10 символов, до 72 байт.');

  // A rename on the same filesystem claims the invite exactly once, even
  // across concurrent requests. Never reissue after ambiguous Auth errors.
  const source = pathFor(dir,code);
  const claimed = source + '.claimed';
  try { await rename(source,claimed); }
  catch(error) { if(error.code==='ENOENT') throw invalid(); throw error; }
  if (!(Number(await readFile(claimed,'utf8')) > Date.now())) {
    await unlink(claimed);
    throw invalid();
  }
  const email = login + '@pilot.invalid';
  const response = await createUser({
    email,password,email_confirm:true,
    app_metadata:{belkhi_pilot_handle:login},
    user_metadata:{display_name:name,belkhi_starting_mode:mode,belkhi_worker_enabled:mode==='worker',
      belkhi_registration:'email-first-v1',belkhi_password_set:true}
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok) {
    if ([400,422,429].includes(response.status)) {
      await rename(claimed,source);
      if (response.status===429) throw reject(429,'Попробуйте ещё раз через минуту.');
      throw reject(400,'Проверьте пароль или выберите другой логин.');
    }
    throw unavailable();
  }
  if (!result?.id || result.email!==email || result.app_metadata?.belkhi_pilot_handle!==login ||
      result.app_metadata.belkhi_role) throw unavailable();
  await unlink(claimed);
  return {email};
}
