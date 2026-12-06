import {api, currentAuth} from './auth.js';

const table = '/rest/v1/belkhi_profiles';
const storageKeys = {customer: 'belkhi-customer-profile', worker: 'belkhi-specialist-v1'};
const customerTypes = ['Частный заказчик', 'Компания-заказчик'];
const workerTypes = ['Частный мастер', 'Строительная компания'];

function error(message, status = 400) {
  return Object.assign(new Error(message), {status});
}
function validRole(role) {
  if (!Object.hasOwn(storageKeys, role)) throw error('Выберите профиль заказчика или специалиста.');
  return role;
}
function string(value, label, maximum, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw error('Проверьте поле «' + label + '».');
  value = value.trim();
  if ((required && !value) || value.length > maximum) throw error('Проверьте поле «' + label + '».');
  return value;
}
function normalize(role, source) {
  validRole(role);
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw error('Проверьте данные профиля.');
  const profile = {
    name: string(source.name, 'Имя или название', 90, true),
    type: string(source.type, 'Тип профиля', 40) || (role === 'customer' ? customerTypes[0] : workerTypes[0]),
    city: string(source.city, 'Город', 100, role === 'worker'),
    about: string(source.about, 'О себе', role === 'customer' ? 500 : 1500)
  };
  if (role === 'worker' && ['Бригада', 'Компания'].includes(profile.type)) profile.type = 'Строительная компания';
  if (!(role === 'customer' ? customerTypes : workerTypes).includes(profile.type)) throw error('Выберите существующий тип профиля.');
  if (source.handle !== undefined && source.handle !== null && source.handle !== '') {
    const handle = string(source.handle, 'Ник профиля', 30).toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(handle)) throw error('Проверьте ник профиля: используйте латиницу, цифры, точку или подчёркивание.');
    profile.handle = handle;
  }
  if (role === 'worker') {
    const years = source.years === '' || source.years === undefined || source.years === null ? '' : Number(source.years);
    if (years !== '' && (!Number.isInteger(years) || years < 0 || years > 100)) throw error('Укажите стаж от 0 до 100 лет.');
    profile.years = years;
    profile.areas = string(source.areas, 'Города и районы работы', 2000, true);
    if (!Array.isArray(source.skills) || !source.skills.length || source.skills.length > 17) {
      throw error('Укажите от 1 до 17 специализаций.');
    }
    profile.skills = [...new Set(source.skills.map(skill => string(skill, 'Специализация', 60, true)))];
  }
  return profile;
}
function localProfile(role, profile, accountId, avatar) {
  return role === 'worker' ? {...profile, id: accountId, ...(avatar ? {avatar} : {})} : profile;
}
function sameAccount(accountId) {
  if (currentAuth()?.user?.id !== accountId) throw error('Аккаунт изменился. Откройте профиль ещё раз.', 401);
}

/** Save only the authenticated account's own profile. The caller caches the returned profile after success. */
export async function saveAccountProfile(role, source) {
  validRole(role);
  const accountId = currentAuth()?.user?.id;
  if (!accountId) throw error('Войдите в аккаунт, чтобы сохранить профиль.', 401);
  const profile = normalize(role, source);
  const rows = await api(table + '?on_conflict=user_id,role', {
    method: 'POST', body: {user_id: accountId, role, profile, ...(role === 'worker' && source.avatar !== undefined ? {avatar: source.avatar} : {})}, representation: true, merge: true
  });
  sameAccount(accountId);
  const saved = Array.isArray(rows) ? rows[0] : null;
  if (!saved || saved.user_id !== accountId || saved.role !== role) {
    throw error('Не удалось подтвердить сохранение профиля. Обновите страницу и попробуйте ещё раз.', 403);
  }
  return localProfile(role, normalize(role, saved.profile), accountId, saved.avatar);
}

/** Fetch own profiles into the already initialized, account-scoped browser storage. Guests remain local. */
export async function syncAccountProfiles(accountStorage) {
  const accountId = currentAuth()?.user?.id;
  const result = {customer: null, worker: null};
  if (!accountId) return result;
  if (!accountStorage || typeof accountStorage.setItem !== 'function') throw error('Хранилище профиля недоступно.');
  const rows = await api(table + '?user_id=eq.' + encodeURIComponent(accountId) + '&select=user_id,role,profile,avatar&limit=2');
  sameAccount(accountId);
  if (!Array.isArray(rows)) throw error('Не удалось загрузить профили. Попробуйте ещё раз.');
  // Validate the entire response before changing any local cache.
  for (const row of rows) {
    if (row.user_id !== accountId) throw error('Профиль другого аккаунта недоступен.', 403);
    const role = validRole(row.role);
    result[role] = localProfile(role, normalize(role, row.profile), accountId, row.avatar);
  }
  for (const role of Object.keys(storageKeys)) {
    const profile = result[role];
    if (!profile) continue;
    accountStorage.setItem(storageKeys[role], JSON.stringify(profile));
    if (role === 'customer' && profile.handle) accountStorage.setItem('belkhi-public-handle/customer', profile.handle);
  }
  return result;
}


export async function makeProfileAvatar(file) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) throw Error('Выберите JPG, PNG или WebP до 10 МБ.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    throw Error('Не удалось открыть фото. Выберите другой файл.');
  } finally { URL.revokeObjectURL(url); }
}

export async function updateWorkerAvatar(avatar, expectedAvatar) {
  const accountId = currentAuth()?.user?.id;
  if (!accountId) throw Error('Войдите заново.');
  let path = table + '?user_id=eq.' + accountId + '&role=eq.worker';
  if (avatar === null) {
    const [existing] = await api(path + '&select=avatar,updated_at');
    if (!existing || existing.avatar !== expectedAvatar) throw Error('Фото изменилось. Обновите страницу и попробуйте снова.');
    path += '&updated_at=eq.' + encodeURIComponent(existing.updated_at);
  }
  const rows = await api(path, {method: 'PATCH', body: {avatar}, representation: true});
  sameAccount(accountId);
  if (!rows?.length) throw Error('Профиль изменился. Обновите страницу и попробуйте снова.');
  return localProfile('worker', normalize('worker', rows[0].profile), accountId, rows[0].avatar);
}
