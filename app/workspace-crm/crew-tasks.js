import {safePhotos, gallery, bindGallery, photoField, bindPhotos} from './crew-photos.js';
import {enhanceSelects} from './modern-select.js?v=20261215-crew';
import {people,avatar} from './crew-people.js';

// The role preview never reads or writes real CRM projects, people or reports.
const key = 'belkhi-crew-tasks-v1';
const defaults = [
  { id: 'screed', title: 'Проверить стяжку', stage: 'Черновая отделка', owner: 1, time: '12:00' },
  { id: 'floor', title: 'Уложить пол', stage: 'Чистовая отделка', owner: 2, time: '18:00', plan: 60, initial: 30 },
  { id: 'sockets', title: 'Установить розетки', stage: 'Электромонтаж', owner: 3, tomorrow: true },
  { id: 'trim', title: 'Установить плинтусы', stage: 'Чистовая отделка', owner: 2, tomorrow: true, after: 'floor' },
];

function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate()+offset);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}

function deadline(task) {
  if (!task.due) return 'Без срока';
  const date = task.due === day() ? 'сегодня' : task.due === day(1) ? 'завтра'
    : new Date(task.due+'T12:00').toLocaleDateString('ru-RU',{day:'numeric', month:'short', year:'numeric'});
  return date + (task.time ? ' до '+task.time : '');
}

const methods = {
  check: 'Отметить выполнение',
  photo: 'Фотоотчёт',
  'шт.': 'Штуки · шт.',
  'м²': 'Площадь · м²',
  'м': 'Длина · м',
  'м³': 'Объём · м³',
  'кг': 'Вес · кг',
  'т': 'Вес · т',
  'л': 'Литры · л',
  'ч': 'Время · ч',
};
const examples = {
  check: 'Без замеров и обязательного фото',
  photo: 'Приложить фото готовой работы',
  'шт.': 'Розетки, двери, светильники',
  'м²': 'Покраска стен, укладка плитки',
  'м': 'Плинтусы, трубы, кабель',
  'м³': 'Бетон, кладка, земляные работы',
  'кг': 'Арматура, сухие смеси',
  'т': 'Песок, щебень, вывоз грунта',
  'л': 'Краска, грунтовка',
  'ч': 'Работа бригады или техники',
};
const searchTerms = {
  check:'галочка готово', photo:'снимок', 'шт.':'штук количество розетка',
  'м²':'плитка м2 кв квадратные метры', 'м':'погонные метры плинтус',
  'м³':'м3 куб кубометры', 'кг':'килограммы', 'т':'тонны', 'л':'литр', 'ч':'часы',
};
const units = Object.keys(methods).filter(key => key !== 'check' && key !== 'photo');
function describeMethod(select, option, text, row) {
  if (select.name !== 'method' || row.getAttribute('role') !== 'option') return;
  const hint = document.createElement('small');
  hint.className = 'cr-method-example';
  hint.textContent = examples[option.value];
  row.setAttribute('aria-label',option.label);
  text.append(hint);
}
const stepFor = unit => unit === 'шт.' ? 1 : 0.01;
const canEdit = role => role === 0 || role === 1;
const canView = (role, task) => canEdit(role) || role === task.owner;
function settings(data) {
  if (!data || ![1,2,3].includes(data.owner) || typeof data.title !== 'string' || !data.title.trim() ||
      typeof data.stage !== 'string' || !data.stage.trim() || typeof data.description !== 'string' ||
      typeof data.due !== 'string' || typeof data.time !== 'string' ||
      (data.due && (!/^\d{4}-\d{2}-\d{2}$/.test(data.due) || !Number.isFinite(Date.parse(data.due)))) ||
      (data.time && (!data.due || !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)))) return null;
  const {title,stage,owner,description,due,time} = data;
  const method = data.method ?? (data.plan ? 'м²' : 'check');
  if (!Object.hasOwn(methods,method)) return null;
  const plan = units.includes(method) ? data.plan : null;
  if (units.includes(method) && (!Number.isFinite(plan) || plan <= 0 || plan > 1e9 ||
      (method==='шт.' ? !Number.isInteger(plan) : round(plan)!==plan))) return null;
  return {title,stage,owner,description,due,time,method,plan,photos:safePhotos(data.photos)};
}
const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"','&quot;');
const round = value => Math.round(value * 100) / 100;
const display = value => value.toLocaleString('ru-RU');

function load() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  const reports = {}, edits = {};
  const added = Array.isArray(saved?.added) ? [...new Set(saved.added)]
    .filter(id => typeof id === 'string' && /^task-[a-f0-9-]{36}$/.test(id) && settings(saved.edits?.[id])) : [];
  for (const { id, plan:basePlan, initial = 0 } of [...defaults,...added.map(id=>({id}))]) {
    const savedEdit = saved?.edits?.[id];
    const edit = savedEdit && settings({plan:basePlan,...savedEdit});
    const plan = edit?.plan || basePlan || 1;
    if (edit) edits[id] = edit;
    const row = saved?.[id];
    reports[id] = row && Number.isFinite(row.done) && row.done >= initial && row.done <= plan &&
      Number.isFinite(row.amount) && row.amount > 0 && row.amount <= plan &&
      ['sent', 'back', 'ok'].includes(row.state) &&
      (row.state === 'ok' || row.amount <= round(plan - row.done)) &&
      typeof row.memo === 'string' && typeof row.reply === 'string'
      ? row : { done: initial, started: row?.started === true };
  }
  return {reports,edits,added};
}

export function createTasks({ onChange, onOpen, icon, calendar }) {
  let {reports, edits, added} = load();
  const selectedDay = () => history.state?.planDay || day();
  function taskList() {
    return [...added.map(id=>({id})),...defaults].map(base => {
      const t = {...base, due:day(base.tomorrow ? 1 : 0), time:base.time || '', description:'', ...edits[base.id]};
      t.method ??= t.plan ? 'м²' : 'check';
      t.reviewer = t.owner === 1 ? 0 : 1;
      t.tomorrow = t.due > day();
      return t;
    });
  }
  const taskFor = (role,id) => taskList().find(t=>t.id===id && canView(role,t));
  let temporary = false;
  const waiting = (task, role) => task.reviewer === role && reports[task.id].state === 'sent';
  const pending = role => taskList().filter(task => waiting(task, role)).length;
  function reset() {
    try { localStorage.removeItem(key); } catch {}
    added = [];
    edits = {};
    reports = Object.fromEntries(defaults.map(task => [task.id, { done: task.initial || 0 }]));
    temporary = false;
  }
  function save(redraw = true) {
    try {
      localStorage.setItem(key, JSON.stringify({...reports,edits,added}));
      temporary = false;
    } catch { temporary = true; }
    if (redraw) onChange();
  }

  function unfinishedPredecessor(task) {
    if (!task.after) return null;
    const previous = taskList().find(t=>t.id===task.after);
    return previous && reports[previous.id].done < previous.plan ? previous : null;
  }

  function canReport(task, role) {
    const row = reports[task.id];
    return role === task.owner && row.state !== 'sent' && row.done < (task.plan || 1);
  }

  // Demo dates are relative until work starts. Keep the agreed deadline afterwards.
  function pinDeadline(task) {
    if (!edits[task.id]) edits[task.id] = settings(task);
  }

  function card(task, role, full = false) {
    const { id, title, owner, reviewer, plan, stage, description } = task;
    const { done, state, memo, amount, reply } = reports[id];
    const complete = done === (plan || 1);
    const previous = unfinishedPredecessor(task);
    const planned = !reports[id].started && !done && (task.tomorrow || added.includes(id) || Boolean(edits[id]));
    const status = complete ? 'Принято' : state === 'sent' ? 'На проверке' :
      state === 'back' ? 'Доработка' : planned ? 'По плану' : 'В работе';
    const tone = complete ? 'done' : ['sent', 'back'].includes(state) ? 'review' :
      planned ? 'planned' : 'doing';
    const first = people[reviewer].name.split(' ')[0];
    const quantity = plan ? ' ' + display(amount || 0) + ' ' + task.method : '';
    let message = '';
    if (state === 'sent') {
      message = (waiting(task, role) ? people[owner].name.split(' ')[0] + ' сдал' : 'Отчёт отправлен ' + people[reviewer].to) +
        quantity + (memo ? '<br>' + esc(memo) : '');
    } else if (state === 'back') {
      message = first + ' вернул отчёт · ' + esc(reply);
    } else if (state === 'ok') {
      message = first + ' принял' + (plan ? ' ещё' + quantity : ' работу');
    }
    if (message && state !== 'back' && reports[id].early) message += '<br>Сдано досрочно';
    let actions = '';
    if (waiting(task, role)) {
      actions = `<button type="button" data-accept>Принять${quantity || ' работу'}</button>
        <button type="button" class="crew-alt" data-revise>Вернуть с замечанием</button>`;
    } else if (canReport(task,role)) {
      const start = planned && !state;
      const submit = state === 'back' ? 'Исправить отчёт' : task.tomorrow ? 'Сдать досрочно' : start && !full ? 'Сдать работу' : 'Сдать работу ' + people[reviewer].to;
      actions = `${start ? '<button type="button" data-start>Взять в работу</button>' : ''}
        <button type="button" data-report class="${start ? 'crew-alt' : ''}">${submit}</button>`;
    }
    return `<section class="crew-task" data-crew-task="${id}">
      <div class="crew-task-line">
        <h3>${full ? esc(title) : `<button class="cr-task-open" type="button">${esc(title)}</button>`}</h3>
        <span class="crew-status ${tone}">${status}</span>${full ? '' : icon('arrow')}
      </div>
      ${full ? `<p class="cr-task-project">${icon('home')} Дом 120 м² · Грозный</p>
        <dl class="cr-task-info">
          <div><dt>Этап</dt><dd>${esc(stage)}</dd></div>
          <div><dt>Сдача</dt><dd>${methods[task.method]}</dd></div>
          <div><dt>Срок</dt><dd>${deadline(task)}</dd></div>
          <div><dt>Исполнитель</dt><dd>${avatar(owner)}${people[owner].name}${role===owner?' · Вы':''}</dd></div>
          <div><dt>Проверяет</dt><dd>${avatar(reviewer)}${people[reviewer].name}</dd></div>
        </dl>
        ${description ? `<div class="cr-task-description">${esc(description)}</div>` : ''}`
        : `<p>${owner === role ? esc(stage) : people[owner].name} · ${deadline(task)}</p>`}
      ${previous ? '<small>'+(canView(role,previous) ? 'По плану после «'+esc(previous.title)+'»' : 'По плану после предыдущего этапа')+'</small>' : ''}
      ${id === 'screed' && !full ? '<small>Поставил Заур Ахмадов</small>' : ''}
      ${plan ? `<div class="crew-task-line"><span>Принято ${display(done)} из ${display(plan)} ${task.method}</span>
        <b>${Math.floor(done / plan * 100)}%</b></div>
        <progress aria-label="Принято, ${task.method}" max="${plan}" value="${done}"></progress>` : ''}
      ${full ? gallery(task.photos,'Фото к задаче') : ''}
      ${full || waiting(task,role) ? gallery(reports[id].photos,'Фотоотчёт') : ''}
      ${message ? `<div class="crew-feedback ${state}">${message}</div>` : ''}
      ${actions ? `<div class="crew-controls">${actions}</div>` : ''}
    </section>`;
  }

  function render(role, tab) {
    if (tab === 4 || (tab === 3 && role >= 2)) return '';
    const group = (title, items) => items.length
      ? `<h2 class="crew-task-heading">${title}</h2>` + items.map(t => card(t, role)).join('')
      : '';
    const allowed = taskList().filter(t => canView(role,t));
    const todayView = tab === 1 && selectedDay() === day();
    const future = todayView ? allowed.filter(t => t.due > day()).sort((a,b) => a.due.localeCompare(b.due)) : [];
    const visible = allowed.filter(t => tab !== 1 || t.due === selectedDay());
    const others = visible.filter(t => t.owner !== role && !waiting(t, role));
    let html = tab === 1 || tab === 2 ? '<h2 class="crew-task-heading">Дом 120 м² · Грозный</h2>' : '';
    if (tab === 1) html += `<section class="day-plan"><section class="day-card day-calendar">
      ${calendar(allowed,selectedDay())}
      ${visible.length ? '' : '<div class="day-empty" role="status">На этот день задач нет</div>'}
    </section></section>`;
    if (canEdit(role) && tab !== 3) html += `<button class="primary cr-create" data-new-crew-task>${icon('plus')} Добавить задачу</button>`;
    if (temporary) html += '<p role="status">Браузер не смог сохранить отчёт. Он виден до перезагрузки.</p>';
    html += group('Ждёт вашей проверки', [...visible,...future].filter(t => waiting(t, role)));
    if (tab !== 3 && role !== 0) {
      html += group(tab === 1 ? 'Мой план на день' : 'Мои задачи', visible.filter(t => t.owner === role));
      if (!visible.length && tab !== 1) html += '<section class="crew-task">У вас пока нет задач</section>';
    }
    html += group('Можно сдать досрочно', future.filter(t => canReport(t,role)));
    html += group('На проверке', future.filter(t => t.owner === role && reports[t.id].state === 'sent'));
    return html + group(role === 0 ? (tab === 3 ? 'Контроль по объекту' : 'Задачи на объекте')
      : (tab === 3 ? 'Задачи бригады' : 'Моя бригада'), others);
  }

  function bind(root, role) {
    const create = root.querySelector('[data-new-crew-task]');
    if (create && canEdit(role)) create.onclick = () => onOpen('new',true);
    const picker = root.querySelector('.day-calendar');
    if (picker) {
      function setDate(date) {
        if (!date || date.length!==10) return;
        history.replaceState({...history.state,planDay:date},'');
        onChange();
      }
      const input = picker.querySelector('input');
      input.onchange = event => { event.stopPropagation(); setDate(input.value); };
      picker.onclick = event => {
        event.stopPropagation();
        const button = event.target.closest('button');
        if (button?.dataset.date) setDate(button.dataset.date);
        if (button?.dataset.day) {
          const next = new Date(selectedDay()+'T12:00Z');
          next.setUTCDate(next.getUTCDate()+Number(button.dataset.day));
          setDate(next.toISOString().slice(0,10));
        }
        if (event.target===input) { try {input.showPicker?.();} catch {} }
      };
    }
    for (const container of root.querySelectorAll('[data-crew-task]')) {
      const task = taskFor(role,container.dataset.crewTask);
      if (!task) continue;
      bindGallery(container);
      const opener = container.querySelector('.cr-task-open');
      if (opener) opener.onclick = () => onOpen(task.id);
      const controls = container.querySelector('.crew-controls');
      if (!controls) continue;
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
          : `${plan ? `<label>Выполнено сейчас, ${task.method}<input type="number" inputmode="${task.method==='шт.'?'numeric':'decimal'}" step="${stepFor(task.method)}"
                min="${stepFor(task.method)}" name="qty" value="${redo ? row.amount : max}" max="${max}" required></label>` : ''}
             <label>Комментарий<textarea name="memo" rows="2" maxlength="160" placeholder="По желанию">${redo ? esc(row.memo) : ''}</textarea></label>
             ${photoField(task.method==='photo')}
             <button>Отправить ${people[reviewer].to}</button>`;
        form.insertAdjacentHTML('beforeend', '<button type="button" class="crew-alt">Отмена</button>');
        container.append(form);
        const getPhotos = !revise && bindPhotos(form,redo ? row.photos : [],task.method==='photo');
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
            if (!canReport(task,role)) return;
            const amount = plan ? round(form.elements.qty.valueAsNumber) : 1;
            if (!Number.isFinite(amount) || amount <= 0 || amount > max) return;
            const photos = getPhotos();
            if (!photos) return;
            pinDeadline(task);
            Object.assign(row, { amount, photos, early: task.due > day(), memo: form.elements.memo.value.trim(), reply: '', state: 'sent' });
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
        const start = controls.querySelector('[data-start]');
        if (start) start.onclick = () => {
          if (!container.isConnected || !canReport(task,role)) return;
          pinDeadline(task);
          row.started = true;
          save();
        };
        controls.querySelector('[data-report]').onclick = () => openForm(false);
      }
    }
  }

  function editForm(task) {
    const locked = Boolean(reports[task.id]?.state);
    const fixed = locked || reports[task.id]?.done > 0;
    const stages = new Set([...taskList().map(t=>t.stage),'Подготовка','Фундамент','Стены','Кровля','Сантехника','Монтаж','Отделка']);
    return `<form class="cr-task-edit">
      <div class="cr-task-context">${icon('home')} Дом 120 м² · Грозный</div>
      <label>Название<input name="title" value="${esc(task.title)}" maxlength="100" required></label>
      <label>Этап<select name="stage" required>
        <option value="">Выберите этап</option>
        ${[...stages].map(stage=>`<option value="${esc(stage)}" ${stage===task.stage?'selected':''}>${esc(stage)}</option>`).join('')}
        <option value="__custom">+ Свой этап</option>
      </select></label>
      <label hidden>Название этапа<input name="customStage" maxlength="70"></label>
      <label>Исполнитель<select name="owner" required ${locked?'disabled':''}>
        ${task.id==='new'?'<option value="">Выберите исполнителя</option>':''}
        ${people.slice(1).map((person,i)=>`<option value="${i+1}" ${task.owner===i+1?'selected':''}>${person.name} · ${person.job}</option>`).join('')}
      </select></label>
      ${locked ? '<small>По задаче уже есть отчёт. Исполнитель закреплён.</small>' : ''}
      <div class="cr-method">
        <label>Как сдавать<select name="method" data-search-placeholder="Например, плитка или м²" ${fixed?'disabled':''}>
          ${Object.entries(methods).map(([v,label])=>`<option value="${v}" data-search="${examples[v]} ${searchTerms[v]}" ${task.method===v?'selected':''}>${label}</option>`).join('')}
        </select></label>
        <label hidden><span data-plan-caption>План</span><input type="number" name="plan" max="1000000000" value="${task.plan||''}" ${fixed?'readonly':''}></label>
      </div>
      ${fixed ? '<small>Способ сдачи закреплён по первому отчёту.</small>' : ''}
      <div class="cr-task-date">
        <label>Срок<input type="date" name="due" max="9999-12-31" value="${task.due}"></label>
        <label>Время<input type="time" name="time" value="${task.time}"></label>
      </div>
      <label>Описание<textarea name="description" rows="3" maxlength="600" placeholder="Что нужно сделать">${esc(task.description)}</textarea></label>
      ${photoField(false)}
      <button class="primary" data-crew-save>${task.id==='new'?'Создать задачу':'Сохранить'}</button>
    </form>`;
  }

  function show(root, role, id, editing) {
    const creating = id === 'new' && canEdit(role) && editing;
    const task = creating ? {id,title:'',stage:'',description:'',time:'',due:history.state.tab===1 ? selectedDay() : day()} : taskFor(role,id);
    if (!task) return false;
    const edit = editing && canEdit(role);
    root.innerHTML = `<div class="cr-preview cr-task-page">
      <header><button type="button" aria-label="Назад" data-task-back>${icon('back')}</button>
      <h2>${creating?'Новая задача':edit?'Изменить задачу':'Задача'}</h2>
      ${canEdit(role) && !edit ? '<button data-crew-edit type="button">Изменить</button>' : ''}</header>
      <main>
        ${edit ? editForm(task) : card(task,role,true)}
        <p class="cr-task-note" role="status">${temporary?'Изменения видны до перезагрузки.':'Демо · '+people[role].name+' · '+people[role].role}</p>
      </main>
    </div>`;
    const back = () => {
      if (history.state?.crewDemo && history.state.crewTask === task.id) history.back();
    };
    root.querySelector('[data-task-back]').onclick = back;
    if (!edit) {
      const change = root.querySelector('[data-crew-edit]');
      if (change) change.onclick = () => onOpen(id,true);
      bind(root,role);
      return true;
    }
    const form = root.querySelector('.cr-task-edit');
    enhanceSelects(form,describeMethod);
    const fields = form.elements;
    const getPhotos = bindPhotos(form,task.photos);
    function syncFields() {
      const custom = fields.stage.value==='__custom';
      fields.customStage.closest('label').hidden = !custom;
      fields.customStage.required = custom;
      fields.customStage.disabled = !custom;
      const unit = fields.method.value;
      const numeric = units.includes(unit);
      fields.plan.closest('label').hidden = !numeric;
      form.querySelector('[data-plan-caption]').textContent = numeric ? 'План, '+unit : 'План';
      fields.plan.disabled = !numeric;
      fields.plan.required = numeric;
      fields.plan.min = fields.plan.step = String(stepFor(unit));
      fields.plan.inputMode = unit==='шт.'?'numeric':'decimal';
    }
    fields.stage.onchange = fields.method.onchange = syncFields;
    syncFields();
    fields.due.onchange = () => {if (!fields.due.value) fields.time.value = ''};
    form.oninput = () => {
      for (const field of [fields.title,fields.customStage,fields.due]) field.setCustomValidity('');
    };
    form.onsubmit = event => {
      event.preventDefault();
      event.stopPropagation();
      if (!form.isConnected || !canEdit(role)) return;
      for (const field of [fields.title,fields.customStage]) {
        if (!field.disabled && !field.value.trim()) field.setCustomValidity('Заполните поле.');
      }
      if (fields.time.value && !fields.due.value) fields.due.setCustomValidity('Выберите дату или уберите время.');
      if (!form.reportValidity()) return;
      const photos = getPhotos();
      if (!photos) return;
      const values = settings({
        photos,method:fields.method.value,plan:fields.plan.valueAsNumber,
        title:fields.title.value.trim(), stage:fields.customStage.disabled ? fields.stage.value : fields.customStage.value.trim(),
        owner:reports[id]?.state ? task.owner : Number(fields.owner.value),
        due:fields.due.value, time:fields.time.value, description:fields.description.value.trim()
      });
      if (!values) return;
      if (creating) {
        form.querySelector('[data-crew-save]').disabled = true;
        id = 'task-'+crypto.randomUUID();
        added.unshift(id);
        reports[id] = {done:0};
      } else if (task.owner !== values.owner) {
        reports[id].started = false;
      }
      edits[id] = values;
      save(false);
      back();
    };
    return true;
  }

  return { render, bind, pending, reset, show };
}
