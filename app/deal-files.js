import { api, currentAuth } from './auth.js';
import * as cloud from './cloud.js';

const keyPattern = /^(agreement-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const dateNow = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
const displayDay = (date) => date.split('-').reverse().join('.');
const money = (n) => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
const esc = (s) => String(s ?? '').replace(/[<>"'&]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const types = ['image/jpeg', 'image/webp', 'image/png', 'application/pdf'];
const unavailable = 'Общие документы недоступны. Обновите страницу или повторите позже.';

async function server(id, action, payload = {}, account = currentAuth()?.user?.id) {
  if (!account || !keyPattern.test(id) || currentAuth()?.user?.id !== account)
    throw Error('Обновите страницу и войдите в аккаунт.');
  try {
    const external = cloud.pilotEnabled === true && action === 'file';
    const answer = await api(external ? '/belkhi-files/read' : '/rest/v1/rpc/belkhi_deal_files', {
      method: 'POST',
      body: external ? { project_id: id, file_id: payload.id } : { project_id: id, action, payload },
    });
    if (currentAuth()?.user?.id !== account) throw Error('Аккаунт изменился.');
    return answer;
  } catch (e) {
    if (['42501', 'P0001'].includes(e.code)) throw e;
    throw Error(unavailable);
  }
}

// The accounts module belongs to the outer page. The embedded CRM never receives a token.
export function installFilesBridge(frame, jobs) {
  const account = currentAuth()?.user?.id;
  const ids = new Set(jobs.filter((j) => j.cloud && !j.teamAccess).map((j) => j.id));
  const receive = async (event) => {
    const d = event.data;
    if (
      !frame.isConnected ||
      event.source !== frame.contentWindow ||
      event.origin !== location.origin ||
      d?.type !== 'belkhi-files' ||
      !ids.has(d.id) ||
      !account
    )
      return;
    const reply = (payload) => {
      if (frame.isConnected && account === currentAuth()?.user?.id)
        frame.contentWindow.postMessage({ type: 'belkhi-files-result', token: d.token, ...payload }, location.origin);
    };
    try {
      reply({ result: await server(d.id, d.action, d.payload, account) });
    } catch (e) {
      reply({ error: e.message });
    }
  };
  window.addEventListener('message', receive);
  return () => window.removeEventListener('message', receive);
}
function bridge(id, action, payload) {
  return new Promise((resolve, reject) => {
    const token = crypto.randomUUID();
    const finish = (data) => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      if (data.error) reject(Error(data.error));
      else resolve(data.result);
    };
    function receive(event) {
      if (
        event.source === parent &&
        event.origin === location.origin &&
        event.data?.type === 'belkhi-files-result' &&
        event.data.token === token
      )
        finish(event.data);
    }
    const timer = setTimeout(() => finish({ error: unavailable }), 20000);
    window.addEventListener('message', receive);
    parent.postMessage({ type: 'belkhi-files', token, id, action, payload }, location.origin);
  });
}

function upload(file) {
  if (!file?.size) throw Error('Выберите файл.');
  if (!types.includes(file.type) || file.size > 5242880) throw Error('Подойдёт PDF, JPG, PNG или WebP до 5 МБ.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error('Не удалось прочитать файл.'));
    reader.onload = () => resolve({ name: file.name, mime: file.type, data: reader.result.split(',')[1] });
    reader.readAsDataURL(file);
  });
}
export async function listFiles(id) {
  return (await server(id, 'list')).items.filter((row) => row.kind !== 'Оплата');
}
export async function addReceipt(id, file, title, date) {
  const account = currentAuth()?.user?.id;
  const payload = {
    kind: 'Чек',
    title: Array.from(title?.trim() || 'Чек')
      .slice(0, 120)
      .join(''),
    date: date || dateNow(),
    request: crypto.randomUUID(),
    ...(await upload(file)),
  };
  return (await server(id, 'document', payload, account)).saved;
}

function formHTML(payment, internal=false) {
  const action = payment ? 'payment' : 'document';
  return `<details class="df-compose"><summary>${payment ? 'Записать оплату' : 'Добавить документ'}</summary>
    <form data-files-action="${action}">
      ${
        payment
          ? `<small>Запишите уже полученные деньги. Перевод через Строй Болх не проводится.</small>
      <label>Получено, ₽<input name="amount" required inputmode="decimal" placeholder="0,00"></label>
      <label>Способ оплаты<select name="method"><option>Перевод</option><option>Наличные</option></select></label>`
          : '<label>Вид документа<select name="kind"><option>Договор</option><option>Смета</option><option>Акт</option><option>Чек</option></select></label>'
      }
      <label>${payment ? 'Комментарий · по желанию' : 'Название'}<input maxlength="120" name="title" ${payment ? '' : 'required'}></label>
      <label>Дата<input type="date" name="date" required value="${dateNow()}" max="${dateNow()}"></label>
      <label>${payment ? 'Квитанция · по желанию' : 'Файл'}<input type="file" name="file" accept="${types}" ${payment ? '' : 'required'}>
      <small>PDF, JPG, PNG или WebP до 5 МБ. ${internal?'Доступен руководителю.':'Виден обеим сторонам.'}</small></label>
      <p role="alert"></p><button class="primary" type="submit">${payment ? 'Записать поступление' : internal ? 'Сохранить документ' : 'Сохранить для обеих сторон'}</button>
    </form></details>`;
}

function itemHTML(item, internal) {
  const payment = item.kind === 'Оплата';
  const received = internal ? 'Сохранено' : item.received ? 'Получение подтверждено' : item.mine ? 'Ждёт подтверждения' : '';
  return `<article class="df-entry" data-row="${esc(item.id)}">
    <small>${esc(item.kind)} · ${esc(displayDay(item.date))} · ${item.mine ? 'Вы' : 'Другая сторона'}</small>
    <strong>${esc(item.title)}</strong>
    ${payment ? `<b>${money(item.amount)} · ${esc(item.method)}</b>` : `<small>${received}</small>`}
    <div class="df-actions">
      ${item.filename ? '<button type="button" class="secondary" data-files="file">Скачать файл</button>' : ''}
      ${!payment && !received ? '<button type="button" class="secondary" data-files="receive">Подтвердить получение</button>' : ''}
    </div><p role="alert"></p>
  </article>`;
}
function download(file) {
  if (!types.includes(file.mime)) throw Error('Файл недоступен.');
  const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
  const a = document.createElement('a');
  a.href = url;
  const ext = file.mime === 'application/pdf' ? 'pdf' : file.mime.split('/')[1];
  a.download = file.name.replace(/\.[^.]*$/, '') + '.' + ext;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function mountFiles(root, id, role, request = server, internal=false) {
  if (!root || !keyPattern.test(id)) return;
  if (request === server) {
    const account = currentAuth()?.user?.id;
    request = (project, action, payload) => server(project, action, payload, account);
  }
  const token = crypto.randomUUID();
  root.dataset.filesInstance = token;
  root.classList.add('deal-files');
  const current = () => root.isConnected && root.dataset.filesInstance === token;
  let revision = 0;
  let busy = false;
  async function run(action = 'list', data = {}, trigger = root) {
    if (busy || !current()) return;
    busy = true;
    const version = ++revision;
    const button = trigger.matches('form') ? trigger.querySelector('button[type=submit]') : trigger;
    if (button.tagName === 'BUTTON') button.disabled = true;
    try {
      const payload = await data;
      if (!current()) return;
      const result = await request(id, action, payload);
      if (!current() || version !== revision) return;
      if (action === 'file') {
        download(result);
        return;
      }
      const remaining = (Math.round(result.total * 100) - Math.round(result.paid * 100)) / 100;
      const showPayment = result.role === 'manager' && role !== 'customer' && remaining > 0;
      const drafts = Array.from(root.querySelectorAll('.df-compose form')).filter((form) => form !== trigger);
      root.innerHTML = `<div class="df-title"><strong>${internal?'Документы объекта':'Общие документы и оплаты'}</strong>
        <button type="button" data-files="list">Обновить</button></div>
        ${internal?'<small>Документы видны только руководителю.</small>':`<small>Видят заказчик и исполнитель. Подтверждение получения не заменяет подпись.</small>
        <dl><div><dt>Согласовано</dt><dd>${money(result.total)}</dd></div><div><dt>Получено</dt><dd>${money(result.paid)}</dd></div>
        <div><dt>${remaining < 0 ? 'Переплата' : 'Остаток'}</dt><dd>${money(Math.abs(remaining))}</dd></div></dl>`}
        <p role="alert"></p><div class="df-toolbar">${formHTML(false,internal)}${showPayment ? formHTML(true) : ''}</div>
        <p role="status">${action === 'list' ? '' : action === 'receive' ? 'Получение отмечено.' : internal ? 'Документ сохранён.' : 'Запись сохранена для обеих сторон.'}</p>
        ${result.items.map(item=>itemHTML(item, internal)).join('')}`;
      for (const form of drafts) {
        const fresh = root.querySelector('[data-files-action="' + form.dataset.filesAction + '"]');
        if (fresh) fresh.parentElement.replaceWith(form.parentElement);
      }
    } catch (error) {
      if (!current()) return;
      if (action === 'list' && !root.querySelector('.df-toolbar'))
        root.innerHTML =
          '<p role="alert"></p><button type="button" class="secondary" data-files="list">Повторить</button>';
      const label = (trigger.closest('form,.df-entry') || root).querySelector('[role=alert]');
      if (label) label.textContent = error.message || unavailable;
    } finally {
      busy = false;
      if (button.tagName === 'BUTTON') button.disabled = false;
    }
  }
  root.innerHTML = '<p role="status">Загружаем общие документы…</p>';
  root.onsubmit = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    const { file, ...payload } = values;
    payload.title = payload.title.trim();
    if (payload.amount) payload.amount = payload.amount.trim().replace(/\s/g, '').replace(',', '.');
    payload.request = form.dataset.request ||= crypto.randomUUID();
    const send = async () => (file.size ? { ...payload, ...(await upload(file)) } : payload);
    run(form.dataset.filesAction, send(), form);
  };
  root.onclick = (event) => {
    event.stopPropagation();
    const button = event.target.closest('button[data-files]');
    if (button) run(button.dataset.files, { id: button.closest('[data-row]')?.dataset.row }, button);
  };
  const refresh = () => {
    if (current()) run();
  };
  window.addEventListener('deal-files-changed', refresh);
  const observer = new MutationObserver(() => {
    if (!current()) {
      observer.disconnect();
      window.removeEventListener('deal-files-changed', refresh);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  await run();
}

export function bindFilesOverview(root, projects) {
  if (!root || parent === window) return;
  const rows = projects.filter((p) => p.cloud && !p.teamAccess && keyPattern.test(p.id));
  if (!rows.length) return;
  root.innerHTML = `<details class="df-overview"><summary>Общие документы и оплаты</summary>
   <label>Объект<select>${rows.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><div></div></details>`;
  const panel = root.firstElementChild,
    select = panel.querySelector('select'),
    target = panel.lastElementChild;
  const load = () => mountFiles(target, select.value, 'participant', bridge,rows.find(p=>p.id===select.value)?.internal);
  select.onchange = load;
  panel.ontoggle = () => {
    if (panel.open && !target.dataset.filesInstance) load();
  };
}
