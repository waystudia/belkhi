import {createContacts} from './crew-contacts.js';
import {createTasks} from './crew-tasks.js?v=20261217-edit';

import {people,avatar} from './crew-people.js';

// This view uses fictional participants only. Never change the signed-in
// identity, the regular CRM snapshot, or the server permissions for a preview.
export function createCrewPreview({root, nav, icon, restoreCRM}) {
  let role = 0, tab = 0;
  const tasks = createTasks({
    icon, onChange: draw,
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
    root.querySelectorAll('[data-cr-role]').forEach((btn, i) => {
      const messages = contacts.unread(i), reports = tasks.pending(i);
      btn.querySelector('.cr-count').textContent = messages + reports || '';
      btn.setAttribute('aria-description', `${people[i].job}. Новых сообщений — ${messages}. Отчётов на проверке — ${reports}.`);
    });
    root.querySelector('.cr-inbox').hidden = !contacts.unread(role);
  }

  function refreshContacts() {
    if (!root.querySelector('.cr-picker')) return;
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
        <div class="cr-picker">
          <div class="cr-label"><b>Демо</b> · ${people[role].name} · ${role<2 ? people[role].role : people[role].job}</div>
          <div role="group" aria-label="Посмотреть глазами участника">
            ${people.map((person,i)=>`<button data-cr-role="${i}" aria-pressed="${role===i}">${person.name.split(' ')[0]}<small>${person.role}</small><span class="cr-count"></span></button>`).join('')}
          </div>
        </div>
        ${tab===0 ? overview() : tab===3 ? team() : tab===4 ? documents() : ''}
        ${tasks.render(role,tab)}
        <div class="cr-foot">Демо · Данные в этом браузере <button data-cr-reset>Сбросить</button></div>
      </div></main></div>`;
    indicators();
    root.querySelectorAll('[data-cr-tab]').forEach(btn => btn.onclick = () => select(role, Number(btn.dataset.crTab)));
    root.querySelectorAll('[data-cr-role]').forEach((btn,i) => btn.onclick = () => {
      if (i !== role) select(i, contacts.unread(i) ? 3 : tasks.pending(i) ? 0 : tab);
    });
    root.querySelector('[data-exit-crew]').onclick = () => {
      if (history.state?.crewOrigin) history.back();
      else {
        history.replaceState(null, '', location.pathname + location.search);
        restoreCRM();
      }
    };
    root.querySelector('[data-cr-reset]').onclick = () => {
      if (!confirm('Удалить переписку и сбросить задачи и отчёты в демо ролей? Данные обычной CRM сохранятся.')) return;
      tasks.reset();
      contacts.destroy({reset:true});
      select(0,0);
    };
    tasks.bind(root,role);
    contacts.bind(root,role);
  }

  function enter() {
    // Even a direct preview needs its own entry. WebKit may otherwise restore
    // the frame's initial URL instead of the task list after a page reload.
    history.pushState({crewDemo:true, crewOrigin:true, role:0, tab:0, scroll:0}, '', '#crew-demo');
    restore();
  }

  function restore() {
    const s = history.state;
    const visible = root.querySelector('.cr-preview');
    if (!s?.crewDemo || location.hash !== '#crew-demo') {
      if (visible) contacts.destroy();
      return false;
    }
    const contact = s.contact;
    if (visible && !contact) contacts.destroy();
    if (s.crewTask || visible?.matches('.cr-task-page') || !visible || s.role !== role || s.tab !== tab) {
      role = Number.isInteger(s.role) && people[s.role] ? s.role : 0;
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
  return {enter, restore};
}
