import {createContacts} from './crew-contacts.js';
import {createTasks} from './crew-tasks.js?v=20261218-methods';

import {people,avatar} from './crew-people.js';

// This view uses fictional participants only. Never change the signed-in
// identity, the regular CRM snapshot, or the server permissions for a preview.
export function createCrewPreview({root, nav, icon, calendar, restoreCRM}) {
  let role = 0, tab = 0;
  const sessionKey = 'belkhi-crew-view';
  function rememberRole(active) {
    try {
      if (active) sessionStorage.setItem(sessionKey, JSON.stringify({role,tab}));
      else sessionStorage.removeItem(sessionKey);
    } catch {}
  }
  function resume(params) {
    if (['notice','agreement','team'].some(key => params.has(key))) return false;
    let previous;
    try { previous = JSON.parse(sessionStorage.getItem(sessionKey)); } catch {}
    if (Number.isInteger(previous?.role) && people[previous.role]) enter(previous.role,previous.tab);
    else if (params.get('crew') === 'open') enter(0,0);
    else return false;
    return true;
  }
  function choose(initialTab) {
    const active = history.state?.crewDemo;
    const sheet = document.createElement('dialog');
    sheet.className = 'cr-picker';
    sheet.setAttribute('aria-labelledby','cr-picker-title');
    const actions = ['Управляет объектом и задачами, проверяет бригадира',
      'Ставит задачи бригаде, принимает работы и сдаёт свои',
      'Выполняет и сдаёт свои задачи', 'Выполняет и сдаёт свои задачи'];
    sheet.innerHTML = `<header><h2 id="cr-picker-title">Выберите роль</h2>
      <button aria-label="Закрыть" data-close-picker>${icon('close')}</button></header>
      ${people.map((p,i)=>{
        const count = contacts.unread(i) + tasks.pending(i);
        return `<button data-cr-role="${i}" aria-pressed="${!!active && role===i}">
          ${avatar(i)}<span><strong>${p.name}</strong><b>${p.role}${i>=2?' · '+p.job:''}</b>
          <small>${actions[i]}</small></span>
          ${count ? '<span class="cr-count">'+count+'</span>' : active && role===i ? icon('check') : icon('arrow')}
        </button>`;
      }).join('')}`;
    document.body.append(sheet);
    sheet.onclose = () => sheet.remove();
    sheet.querySelector('[data-close-picker]').onclick = () => sheet.close();
    sheet.querySelectorAll('[data-cr-role]').forEach((btn,i) => btn.onclick = () => {
      sheet.close();
      if (!active) enter(i,initialTab);
      else if (i !== role) select(i, contacts.unread(i) ? 3 : tasks.pending(i) ? 0 : tab);
    });
    sheet.showModal();
  }
  const tasks = createTasks({
    icon, calendar, onChange: draw,
    onOpen(id, editing = false) {
      const current = {...history.state, scroll:scrollY, focusTask:id};
      history.replaceState(current,'');
      history.pushState({...current, crewTask:id, editing, scroll:0},'');
      restore();
    }
  });
  const contacts = createContacts({
    onChange: refreshContacts,
    onOpen(peer, kind) {
      const current = {...history.state, scroll: history.state.contact ? history.state.scroll : scrollY};
      history.replaceState(current, '');
      history.pushState({...current, contact: {peer, kind}}, '');
    },
    onClose() {
      if (history.state?.crewDemo && history.state.contact) history.back();
    }
  });

  function person(i, caption = people[i].job) {
    const {name} = people[i];
    return `<div class="cr-person ${role === i ? 'cr-self' : ''}">
      ${avatar(i)}
      <div><strong>${name}${role === i ? ' · Вы' : ''}</strong><small>${caption}</small></div>
      <span data-cr-person="${i}">${contacts.buttons(role,i)}</span>
    </div>`;
  }

  function overview() {
    const caption = ['Вы руководите объектом','Вы руководите бригадой','Вы работаете отделочником','Вы работаете электриком'][role];
    return `<section class="cr-card">
      <div class="cr-object"><img src="../media/house.jpg" alt=""><div>
        <h2>Дом 120 м²</h2><small>Грозный · СК «Опора»</small><strong>${caption}</strong>
      </div></div>
      ${role === 1 ? person(0,'Руководитель · принял объект') : person(1, role ? 'Ваш бригадир · принимает отчёт' : 'Бригадир · 2 сотрудника')}
      <button class="cr-more" data-cr-tab="3">Кто за что отвечает ${icon('arrow')}</button>
    </section>`;
  }

  function team() {
    return `<h2 class="crew-task-heading">Команда объекта</h2>
      <section class="cr-card">
        <div class="cr-object"><div><h2>СК «Опора»</h2><small>Компания, которая взяла подряд</small></div></div>
        ${person(0, 'Руководитель · принял объект')}
        <div class="cr-connector">Назначил бригадира</div>
        ${person(1, 'Бригадир · принимает отчёты')}
        <div class="cr-connector">${role === 1 ? 'Моя бригада' : 'Бригада Исы'}</div>
        ${role === 3 ? '' : person(2)}${role === 2 ? '' : person(3)}
      </section>
      ${role >= 2 ? '<section class="cr-card"><h3>Кому сдавать работу</h3><small>Иса проверяет ваш отчёт. Если потребуется переделка, вы получите его замечание в задаче.</small><button class="cr-more" data-cr-tab="2">Мои задачи '+icon('arrow')+'</button></section>' : ''}`;
  }

  function documents() {
    return `<h2 class="crew-task-heading">Дом 120 м² · Документы</h2>
      <section class="cr-card"><h3>План помещений</h3><small>Схема укладки · доступна бригаде</small></section>
      ${role === 0 ? '<section class="cr-card"><h3>Договор и общая смета</h3><small>Доступны руководителю компании</small></section>' : ''}`;
  }

  function indicators() {
    const count = contacts.unread(role) + tasks.pending(role);
    root.querySelector('.cr-count').textContent = count || '';
    root.querySelector('.cr-inbox').hidden = !contacts.unread(role);
  }

  function refreshContacts() {
    if (!root.querySelector('[data-switch-role]')) return;
    indicators();
    root.querySelectorAll('[data-cr-person]').forEach(el => {
      el.innerHTML = contacts.buttons(role, Number(el.dataset.crPerson));
    });
    contacts.bind(root,role);
  }

  function select(nextRole, nextTab) {
    role = nextRole;
    tab = nextTab;
    history.replaceState({...history.state, role, tab, scroll: 0, focusTask:null}, '');
    draw();
    window.scrollTo(0,0);
  }

  function draw() {
    rememberRole(true);
    document.body.dataset.section = 'crew-preview';
    const {crewTask,editing} = history.state || {};
    if (crewTask && tasks.show(root,role,crewTask,editing)) return;
    root.innerHTML = `<div class="crm-shell cr-preview">
      <header class="crm-heading"><h1>Работы</h1><button data-exit-crew>${icon('back')} К моим работам</button></header>
      <nav class="crm-nav" aria-label="Разделы CRM">
        ${nav.map(([,label,symbol],i)=>`<button data-cr-tab="${i}" aria-current="${tab===i?'page':'false'}">
          ${icon(symbol)}<span>${label}</span>${i===3?'<i class="cr-inbox" hidden></i>':''}</button>`).join('')}
      </nav>
      <main class="crm-content"><div class="cr-inner">
        <button data-switch-role aria-label="Сменить роль, сейчас ${people[role].name}, ${people[role].role}">
          ${avatar(role)}<span>${people[role].name}<small>${people[role].role}${role>=2?' · '+people[role].job:''}</small></span>
          <span class="cr-count"></span><b>Сменить роль</b>
        </button>
        ${tab===0 ? overview() : tab===3 ? team() : tab===4 ? documents() : ''}
        ${tasks.render(role,tab)}
        <div class="cr-foot">Демо · Данные в этом браузере ${role===0?'<button data-cr-reset>Сбросить</button>':''}</div>
      </div></main></div>`;
    indicators();
    root.querySelectorAll('[data-cr-tab]').forEach(btn => btn.onclick = () => select(role, Number(btn.dataset.crTab)));
    root.querySelector('[data-switch-role]').onclick = () => choose(tab);
    root.querySelector('[data-exit-crew]').onclick = () => {
      if (history.state?.crewOrigin) history.back();
      else {
        history.replaceState(null, '', location.pathname + location.search);
        restoreCRM();
      }
    };
    if (role===0) root.querySelector('[data-cr-reset]').onclick = () => {
      if (!confirm('Удалить переписку и сбросить задачи и отчёты в демо ролей? Данные обычной CRM сохранятся.')) return;
      tasks.reset();
      contacts.destroy({reset:true});
      select(0,0);
    };
    tasks.bind(root,role);
    contacts.bind(root,role);
  }

  function enter(selected,section) {
    // Even a direct preview needs its own entry. WebKit may otherwise restore
    // the frame's initial URL instead of the task list after a page reload.
    history.pushState({crewDemo:true, crewOrigin:true, role:selected, tab:Number.isInteger(section) && nav[section] ? section : 0, scroll:0}, '', '#crew-demo');
    restore();
  }

  function restore() {
    const s = history.state;
    const visible = root.querySelector('.cr-preview');
    if (!s?.crewDemo || location.hash !== '#crew-demo') {
      if (visible) { contacts.destroy(); rememberRole(false); }
      return false;
    }
    if (!Number.isInteger(s.role) || !people[s.role]) {
      rememberRole(false);
      history.replaceState(null,'',location.pathname+location.search);
      return false;
    }
    // Forward can still point at an earlier participant's task or conversation.
    // Stay in the current role until the user explicitly switches again.
    if (visible && s.role !== role && (s.crewTask || s.contact)) {
      history.replaceState({crewDemo:true,crewOrigin:true,role,tab,scroll:0},'');
      contacts.destroy();
      draw();
      window.scrollTo(0,0);
      return true;
    }
    const contact = s.contact;
    if (visible && !contact) contacts.destroy();
    if (s.crewTask || visible?.matches('.cr-task-page') || !visible || s.role !== role || s.tab !== tab) {
      role = s.role;
      tab = Number.isInteger(s.tab) && nav[s.tab] ? s.tab : 0;
      draw();
    } else refreshContacts();
    window.scrollTo(0,s.scroll || 0);
    if (s.focusTask && !s.editing) {
      const selector = s.crewTask ? '[data-crew-edit]' : '[data-crew-task="'+CSS.escape(s.focusTask)+'"] .cr-task-open';
      root.querySelector(selector)?.focus({preventScroll:true});
    }
    if (contact) contacts.open(role,contact.peer,contact.kind);
    return true;
  }
  return {choose, resume, restore};
}
