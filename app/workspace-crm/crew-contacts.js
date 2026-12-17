import {people,avatar} from './crew-people.js';

// These are fictional participants in the role preview, independent of signed-in CRM users.
const key = 'belkhi-demo-crew-contacts-v1';
const paths = {
  phone: 'M5 3h3l2 5-2.5 2a15 15 0 0 0 6.5 6.5l2-2.5 5 2v3a2 2 0 0 1-2.3 2C10.8 20 4 13.2 3 5.3A2 2 0 0 1 5 3z',
  chat: 'M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H9l-5 3v-4a4 4 0 0 1-1-3V8a4 4 0 0 1 4-4Z',
  send: 'M12 19V5M5 12l7-7 7 7',
  close: 'M6 6l12 12M6 18L18 6',
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const closeButton = `<button type="button" class="cc-icon cc-close" aria-label="Закрыть">${icon('close')}</button>`;
const canCall = (role, i) => role !== i && (role < 2 || i === 1);
const empty = () => ({messages: [], drafts: {}});

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data?.messages) && data.drafts && !Array.isArray(data.drafts) && typeof data.drafts === 'object') {
      data.messages = data.messages.filter(m => m && typeof m.text === 'string' &&
        Number.isFinite(m.time) && Number.isInteger(m.from) && Number.isInteger(m.to) &&
        people[m.from] && people[m.to] && m.from !== m.to && (m.from < 2 || m.to < 2));
      return data;
    }
  } catch { /* The preview also works when storage is disabled. */ }
  return empty();
}

export function createContacts({onChange, onOpen, onClose}) {
  let data = load();
  let activeRole, refreshChat;
  const sheet = document.createElement('dialog');
  sheet.className = 'crew-contact-sheet';
  sheet.setAttribute('aria-labelledby', 'crew-contact-name');
  sheet.onclick = e => {
    if (e.target !== sheet) return;
    const rect = sheet.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      sheet.close();
  };

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      const hint = sheet.querySelector('.cc-hint');
      if (hint) hint.textContent = 'Хранилище недоступно. Сообщения видны до перезагрузки.';
    }
  }

  function storageChanged(e) {
    if (e.key !== key && e.key !== null) return;
    const previous = data.messages;
    data = load();
    // Typing in another tab only updates its draft. Don't replace a report form on each keypress.
    if (JSON.stringify(previous) === JSON.stringify(data.messages)) return;
    if (sheet.open) refreshChat?.();
    onChange();
  }

  const unread = (role, peer) => data.messages.filter(m =>
    m.to === role && !m.read && (peer === undefined || m.from === peer)).length;
  const canChat = (role, i) => canCall(role, i) ||
    data.messages.some(m => m.to === role && m.from === i);

  function buttons(role, i) {
    if (!canChat(role, i)) return '';
    const count = unread(role, i);
    return `<span class="crew-contacts">
      ${canCall(role, i) ? `<button type="button" class="cc-icon" data-call="${i}" title="Позвонить"
        aria-label="Позвонить · ${people[i].name}">${icon('phone')}</button>` : ''}
      <button type="button" class="cc-icon" data-peer="${i}" title="Написать"
        aria-label="Написать · ${people[i].name}" ${count ? 'aria-description="Есть непрочитанные сообщения"' : ''}>
        ${icon('chat')}${count ? '<span class="cc-dot"></span>' : ''}
      </button></span>`;
  }

  function showSheet(html) {
    refreshChat = null;
    sheet.innerHTML = html;
    sheet.querySelector('.cc-close').onclick = () => sheet.close();
    if (!sheet.isConnected) document.body.append(sheet);
    if (!sheet.open) {
      sheet.onclose = () => {
        if (sheet.open) return;
        refreshChat = null;
        onClose?.();
      };
      sheet.showModal();
    }
  }

  function call(role, i, ringing = false) {
    if (!canCall(role, i)) return;
    showSheet(`<div class="cc-call">
      <div class="cc-head"><strong>Дом 120 м² · Демо</strong>${closeButton}</div>
      ${avatar(i)}<h2 id="crew-contact-name">${people[i].name}</h2><small>${people[i].job}</small>
      <p role="status">${ringing ? 'Идёт демо-вызов…' : 'В демо звонок только имитируется.'}</p>
      ${ringing ? '<button class="cc-stop">Завершить вызов</button>' :
        `<button class="cc-start">${icon('phone')} Позвонить</button>
         <button class="cc-write">${icon('chat')} Написать</button>`}
    </div>`);
    if (ringing) sheet.querySelector('.cc-stop').onclick = () => sheet.close();
    else {
      sheet.querySelector('.cc-start').onclick = () => call(role, i, true);
      sheet.querySelector('.cc-write').onclick = () => {onOpen?.(i,'chat'); chat(role, i)};
    }
  }

  function chat(role, i) {
    if (!canChat(role, i)) return;
    showSheet(`<div class="cc-head">
      ${avatar(i)}<div><strong id="crew-contact-name">${people[i].name}</strong><small>Дом 120 м² · Личный чат</small></div>
      ${canCall(role, i) ? `<button class="cc-icon cc-phone" aria-label="Позвонить">${icon('phone')}</button>` : ''}
      ${closeButton}</div>
      <div class="cc-log" role="log" aria-label="Переписка"></div>
      <form><textarea rows="1" aria-label="Сообщение" maxlength="800" placeholder="Написать сообщение"></textarea>
        <button class="cc-icon" aria-label="Отправить">${icon('send')}</button></form>
      <p class="cc-hint">Демо · Сообщения хранятся в этом браузере</p>`);
    const phone = sheet.querySelector('.cc-phone');
    if (phone) phone.onclick = () => {onOpen?.(i,'call'); call(role, i)};
    const list = sheet.querySelector('.cc-log');
    const input = sheet.querySelector('textarea');
    const draft = role + ':' + i;
    const resize = () => {
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 2 + 'px';
      input.form.querySelector('button').disabled = !input.value.trim();
    };
    refreshChat = () => {
      const count = unread(role, i);
      list.replaceChildren();
      for (const m of data.messages) {
        const mine = m.from === role && m.to === i;
        if (!mine && !(m.from === i && m.to === role)) continue;
        if (!mine) m.read = true;
        const bubble = document.createElement('div');
        bubble.className = mine ? 'cc-bubble cc-mine' : 'cc-bubble';
        bubble.textContent = m.text;
        const time = document.createElement('small');
        time.textContent = new Date(m.time).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'});
        bubble.append(time);
        list.append(bubble);
      }
      if (!list.childElementCount) list.innerHTML = '<p>Напишите первое сообщение по объекту</p>';
      list.scrollTop = list.scrollHeight;
      if (count) save();
    };
    input.value = typeof data.drafts[draft] === 'string' ? data.drafts[draft] : '';
    input.oninput = () => {
      data.drafts[draft] = input.value;
      resize();
      save();
    };
    input.form.onsubmit = e => {
      e.preventDefault();
      e.stopPropagation();
      if (!input.value.trim()) return;
      data.messages.push({from:role, to:i, text:input.value.trim(), time:Date.now(), read:false});
      delete data.drafts[draft];
      input.value = '';
      save();
      resize();
      refreshChat();
      onChange();
      input.focus();
    };
    const count = unread(role, i);
    resize();
    refreshChat();
    if (count) onChange();
  }

  function open(role, i, kind) {
    if (![role, i].every(id => Number.isInteger(id) && people[id]) || role === i) return;
    if (kind === 'call') call(role, i);
    if (kind === 'chat') chat(role, i);
  }

  function hide() {
    sheet.onclose = null;
    sheet.close();
    refreshChat = null;
  }

  function bind(root, role) {
    if (role !== activeRole && sheet.open) hide();
    activeRole = role;
    window.addEventListener('storage', storageChanged);
    root.querySelectorAll('.crew-contacts button').forEach(button => {
      button.onclick = event => {
        event.stopPropagation();
        const i = Number(button.dataset.call ?? button.dataset.peer);
        const kind = button.hasAttribute('data-call') ? 'call' : 'chat';
        const wasOpen = sheet.open;
        open(role, i, kind);
        if (!wasOpen && sheet.open) onOpen?.(i, kind);
      };
    });
  }

  function destroy({reset = false} = {}) {
    window.removeEventListener('storage', storageChanged);
    hide();
    sheet.remove();
    if (reset) {
      data = empty();
      try { localStorage.removeItem(key); } catch { /* In-memory preview. */ }
    }
  }

  return {buttons, unread, bind, destroy, open};
}
