import {api, currentAuth} from './auth.js';

const table = '/rest/v1/belkhi_notifications';
const projection = 'id,type,title,body,tender_id,created_at,read_at';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export async function listNotifications({limit = 30, before} = {}) {
  if (!currentAuth()) return [];
  const count = Math.max(1, Math.min(100, Math.trunc(Number(limit)) || 30));
  const query = new URLSearchParams({select: projection, order: 'created_at.desc,id.desc', limit: String(count)});
  // The cursor contains both values so equal timestamps never skip events.
  if (before) {
    const at = String(before.created_at);
    const timestamp = new Date(at);
    if (!uuid.test(String(before.id)) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(at) || !Number.isFinite(timestamp.getTime())) throw Error('Не удалось загрузить следующие уведомления. Обновите страницу.');
    query.set('or', `(created_at.lt.${at},and(created_at.eq.${at},id.lt.${before.id}))`);
  }
  return await api(table + '?' + query) || [];
}

export async function unreadNotificationCount() {
  if (!currentAuth()) return 0;
  const count = Number(await api('/rest/v1/rpc/belkhi_unread_notification_count', {method: 'POST', body: {}}));
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

export async function markNotificationRead(id) {
  if (!currentAuth()) return;
  if (!uuid.test(String(id))) throw Error('Уведомление не найдено.');
  await api(table + '?id=eq.' + encodeURIComponent(id) + '&read_at=is.null', {
    method: 'PATCH', body: {read_at: new Date().toISOString()}
  });
}

export async function markAllNotificationsRead() {
  if (!currentAuth()) return;
  await api(table + '?read_at=is.null', {method: 'PATCH', body: {read_at: new Date().toISOString()}});
}
