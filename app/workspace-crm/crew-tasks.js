import {people} from './crew-people.js';

// The role preview never reads or writes real CRM projects, people or reports.
const key = 'belkhi-crew-tasks-v1';
const tasks = [
  { id: 'screed', title: 'Проверить стяжку', owner: 1, reviewer: 0, due: 'сегодня до 12:00' },
  { id: 'floor', title: 'Уложить пол', owner: 2, reviewer: 1, due: 'сегодня до 18:00', plan: 60, initial: 30 },
  { id: 'sockets', title: 'Установить розетки', owner: 3, reviewer: 1, due: 'завтра', tomorrow: true },
  { id: 'trim', title: 'Установить плинтусы', owner: 2, reviewer: 1, due: 'завтра', tomorrow: true, after: 'floor' },
];
const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const round = value => Math.round(value * 100) / 100;
const display = value => value.toLocaleString('ru-RU');

function load() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  const reports = {};
  for (const { id, plan = 1, initial = 0 } of tasks) {
    const row = saved?.[id];
    reports[id] = row && Number.isFinite(row.done) && row.done >= initial && row.done <= plan &&
      Number.isFinite(row.amount) && row.amount > 0 && row.amount <= plan &&
      ['sent', 'back', 'ok'].includes(row.state) &&
      (row.state === 'ok' || row.amount <= round(plan - row.done)) &&
      typeof row.memo === 'string' && typeof row.reply === 'string'
      ? row : { done: initial };
  }
  return reports;
}

export function createTasks({ onChange }) {
  let reports = load();
  let temporary = false;
  const waiting = (task, role) => task.reviewer === role && reports[task.id].state === 'sent';
  const pending = role => tasks.filter(task => waiting(task, role)).length;
  function reset() {
    try { localStorage.removeItem(key); } catch {}
    reports = Object.fromEntries(tasks.map(task => [task.id, { done: task.initial || 0 }]));
    temporary = false;
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(reports));
      temporary = false;
    } catch { temporary = true; }
    onChange();
  }

  function card(task, role) {
    const { id, title, owner, reviewer, due, plan } = task;
    const { done, state, memo, amount, reply } = reports[id];
    const complete = done === (plan || 1);
    const blocked = task.after && reports[task.after].done < 60;
    const status = complete ? 'Принято' : state === 'sent' ? 'На проверке' :
      state === 'back' ? 'Доработка' : task.tomorrow ? 'По плану' : 'В работе';
    const tone = complete ? 'done' : ['sent', 'back'].includes(state) ? 'review' :
      task.tomorrow ? 'planned' : 'doing';
    const first = people[reviewer].name.split(' ')[0];
    const quantity = plan ? ' ' + display(amount || 0) + ' м²' : '';
    let message = '';
    if (state === 'sent') {
      message = (waiting(task, role) ? people[owner].name.split(' ')[0] + ' сдал' : 'Отчёт отправлен ' + people[reviewer].to) +
        quantity + (memo ? '<br>' + esc(memo) : '');
    } else if (state === 'back') {
      message = first + ' вернул отчёт · ' + esc(reply);
    } else if (state === 'ok') {
      message = first + ' принял' + (plan ? ' ещё' + quantity : ' работу');
    }
    let actions = '';
    if (waiting(task, role)) {
      actions = `<button type="button" data-accept>Принять${quantity || ' работу'}</button>
        <button type="button" class="crew-alt" data-revise>Вернуть с замечанием</button>`;
    } else if (role === owner && !blocked && !complete && state !== 'sent') {
      actions = `<button type="button" data-report>${state === 'back' ? 'Исправить отчёт' : 'Сдать работу ' + people[reviewer].to}</button>`;
    }
    return `<section class="crew-task" data-crew-task="${id}">
      <div class="crew-task-line"><h3>${title}</h3><span class="crew-status ${tone}">${status}</span></div>
      <p>${owner === role && id === 'floor' ? 'Чистовая отделка' : people[owner].name} · ${due}</p>
      ${blocked ? '<small>После укладки пола</small>' : ''}
      ${id === 'screed' ? '<small>Поставил Заур Ахмадов</small>' : ''}
      ${plan ? `<div class="crew-task-line"><span>Принято ${display(done)} из ${plan} м²</span>
        <b>${Math.floor(done / plan * 100)}%</b></div>
        <progress aria-label="Принято, м²" max="${plan}" value="${done}"></progress>` : ''}
      ${message ? `<div class="crew-feedback ${state}">${message}</div>` : ''}
      ${actions ? `<div class="crew-controls">${actions}</div>` : ''}
    </section>`;
  }

  function render(role, tab) {
    if (tab === 4 || (tab === 3 && role >= 2)) return '';
    const group = (title, items) => items.length
      ? `<h2 class="crew-task-heading">${title}</h2>` + items.map(t => card(t, role)).join('')
      : '';
    const visible = tasks.filter(t => (role < 2 || t.owner === role) &&
      (tab !== 1 || !t.tomorrow || waiting(t, role)));
    const others = visible.filter(t => t.owner !== role && !waiting(t, role));
    let html = tab === 1 || tab === 2 ? '<h2 class="crew-task-heading">Дом 120 м² · Грозный</h2>' : '';
    if (temporary) html += '<p role="status">Браузер не смог сохранить отчёт. Он виден до перезагрузки.</p>';
    html += group('Ждёт вашей проверки', visible.filter(t => waiting(t, role)));
    if (tab !== 3 && role !== 0) {
      html += group(tab === 1 ? 'Мой план на сегодня' : 'Мои задачи', visible.filter(t => t.owner === role));
      if (!visible.length) html += '<section class="crew-task">На сегодня задач нет</section>';
    }
    return html + group(role === 0 ? (tab === 3 ? 'Контроль по объекту' : 'Задачи на объекте')
      : (tab === 3 ? 'Задачи бригады' : 'Моя бригада'), others);
  }

  function bind(root, role) {
    for (const container of root.querySelectorAll('[data-crew-task]')) {
      const task = tasks.find(t => t.id === container.dataset.crewTask);
      const controls = container.querySelector('.crew-controls');
      if (!controls || !task) continue;
      const { id, owner, reviewer, plan } = task;
      const row = reports[id];
      function openForm(revise) {
        const max = round((plan || 1) - row.done);
        const redo = row.state === 'back';
        controls.hidden = true;
        const form = document.createElement('form');
        form.innerHTML = revise
          ? `<label>Что исправить<textarea name="remark" rows="2" required maxlength="160"></textarea></label>
             <button>Отправить ${people[owner].to}</button>`
          : `${plan ? `<label>Сколько уложили сейчас, м²<input type="number" inputmode="decimal" step="0.01"
                min="0.01" name="qty" value="${redo ? row.amount : max}" max="${max}" required></label>` : ''}
             <label>Комментарий<textarea name="memo" rows="2" maxlength="160" placeholder="По желанию">${redo ? esc(row.memo) : ''}</textarea></label>
             <button>Отправить ${people[reviewer].to}</button>`;
        form.insertAdjacentHTML('beforeend', '<button type="button" class="crew-alt">Отмена</button>');
        container.append(form);
        form.querySelector('.crew-alt').onclick = () => {
          form.remove();
          controls.hidden = false;
          controls.querySelector(revise ? '[data-revise]' : '[data-report]').focus();
        };
        form.oninput = e => e.target.setCustomValidity('');
        form.onsubmit = event => {
          event.preventDefault();
          event.stopPropagation();
          if (!container.isConnected || !form.reportValidity()) return;
          if (revise) {
            if (!waiting(task, role)) return;
            const input = form.elements.remark;
            if (!input.value.trim()) {
              input.setCustomValidity('Напишите, что нужно исправить.');
              input.reportValidity();
              return;
            }
            row.reply = input.value.trim();
            row.state = 'back';
          } else {
            if (owner !== role || row.state === 'sent') return;
            const amount = plan ? round(form.elements.qty.valueAsNumber) : 1;
            if (!Number.isFinite(amount) || amount <= 0 || amount > max) return;
            Object.assign(row, { amount, memo: form.elements.memo.value.trim(), reply: '', state: 'sent' });
          }
          save();
        };
        form.querySelector('input, textarea').focus();
      }
      if (waiting(task, role)) {
        controls.querySelector('[data-revise]').onclick = () => openForm(true);
        controls.querySelector('[data-accept]').onclick = () => {
          if (!waiting(task, role) || !container.isConnected) return;
          row.done = round(row.done + row.amount);
          row.state = 'ok';
          save();
        };
      } else if (owner === role) {
        controls.querySelector('[data-report]').onclick = () => openForm(false);
      }
    }
  }

  return { render, bind, pending, reset };
}
