// A single form-backed picker: the select remains the source of truth.
const instances = new WeakMap();
let active = null;
let sequence = 0;
let installed = false;
const chevron = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg>';
const check = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4.5 10 3.5 3.5 7.5-7.5"/></svg>';
const normalized = value => String(value).toLocaleLowerCase('ru').replace(/ё/g, 'е');

function nameOf(select) {
  const explicit = select.getAttribute('aria-label');
  if (explicit) return explicit;
  const label = select.labels?.[0];
  if (label) {
    const clone = label.cloneNode(true);
    clone.querySelectorAll('select,button,input,textarea,.modern-select').forEach(node => node.remove());
    const text = clone.textContent.trim().replace(/\s+/g, ' ');
    if (text) return text;
  }
  return select.name || 'Выберите вариант';
}
function visibleOptions(state) {
  const query = normalized(state.query || '').trim();
  return [...state.select.options].map((option, index) => ({ option, index }))
    .filter(({ option }) => !option.hidden && (!query || normalized(option.label+' '+(option.dataset.note||'')).includes(query)));
}
function closePicker(restoreFocus = false) {
  const state = active;
  if (!state) return;
  active = null;
  state.trigger.setAttribute('aria-expanded', 'false');
  state.trigger.removeAttribute('aria-activedescendant');
  if (state.popup?.isConnected) {
    if (state.usesPopover) {
      try { state.popup.hidePopover(); } catch {}
    } else if (state.popup.open) state.popup.close();
    state.popup.remove();
  }
  state.popup = null;
  state.list = null;
  state.search = null;
  if (restoreFocus && state.trigger.isConnected && !state.trigger.disabled) state.trigger.focus({ preventScroll: true });
}
function sync(state) {
  const { select, trigger, value } = state;
  const name = nameOf(select);
  state.label = name;
  const selectionChanged = state.lastSelectedIndex !== select.selectedIndex;
  state.lastSelectedIndex = select.selectedIndex;
  value.textContent = select.selectedOptions[0]?.label || 'Выберите вариант';
  trigger.disabled = select.disabled || !!select.closest('fieldset[disabled]');
  trigger.setAttribute('aria-label', name + ': ' + value.textContent);
  trigger.setAttribute('aria-required', String(select.required));
  if (select.validity.valid) trigger.removeAttribute('aria-invalid');
  if (trigger.disabled && active === state) closePicker(false);
  else if (active === state) {
    const selected = select.selectedIndex;
    if (selectionChanged || !state.matches?.some(item => item.index === state.activeIndex && !item.option.disabled)) state.activeIndex = selected;
    drawOptions(state);
    position(state);
  }
}
function choose(state, index) {
  const option = state.select.options[index];
  if (!option || option.disabled || option.parentElement?.disabled) return;
  state.select.selectedIndex = index;
  closePicker(false);
  sync(state);
  state.select.dispatchEvent(new Event('input', { bubbles: true }));
  state.select.dispatchEvent(new Event('change', { bubbles: true }));
  if (state.trigger.isConnected && !state.trigger.disabled) state.trigger.focus({ preventScroll: true });
}
function move(state, direction) {
  const available = state.matches.filter(({ option }) => !option.disabled && !option.parentElement?.disabled);
  if (!available.length) return;
  const current = available.findIndex(item => item.index === state.activeIndex);
  const next = direction === 'first' ? 0 : direction === 'last' ? available.length - 1 : Math.max(0, Math.min(available.length - 1, (current < 0 ? direction > 0 ? -1 : available.length : current) + direction));
  state.activeIndex = available[next].index;
  markActive(state);
}
function markActive(state) {
  if (!state.list) return;
  for (const option of state.list.querySelectorAll('[role=option]')) option.dataset.active = String(Number(option.dataset.index) === state.activeIndex);
  const option = state.list.querySelector('[data-index="' + state.activeIndex + '"]');
  if (option) {
    state.list.setAttribute('aria-activedescendant', option.id);
    state.search?.setAttribute('aria-activedescendant', option.id);
    state.trigger.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  } else {
    state.list.removeAttribute('aria-activedescendant');
    state.search?.removeAttribute('aria-activedescendant');
  }
}
function drawOptions(state) {
  if (!state.list) return;
  state.matches = visibleOptions(state);
  if (!state.matches.some(item => item.index === state.activeIndex && !item.option.disabled)) {
    state.activeIndex = state.matches.find(item => !item.option.disabled && !item.option.parentElement?.disabled)?.index ?? -1;
  }
  state.list.replaceChildren();
  if (!state.matches.length) {
    const empty = document.createElement('p');
    empty.className = 'modern-select-empty';
    empty.setAttribute('role', 'status');
    empty.textContent = 'Ничего не найдено. Измените поиск.';
    state.list.append(empty);
  }
  for (const { option, index } of state.matches) {
    const row = document.createElement('button');
    row.type = 'button'; row.tabIndex = -1;
    row.id = state.id + '-option-' + index;
    row.className = 'modern-select-option';
    row.dataset.index = String(index);
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(index === state.select.selectedIndex));
    row.disabled = option.disabled || !!option.parentElement?.disabled;
    const text = document.createElement('span');
    text.textContent = option.label;
    if(option.dataset.note){
      const icon=state.select.renderOptionIcon?.(option);
      if(icon)row.append(icon);
      const note=document.createElement('small');
      note.textContent=option.dataset.note;
      text.append(note);
      row.classList.add("modern-select-person");
      row.setAttribute('aria-label',option.label+' · '+option.dataset.note);
    }
    row.append(text);
    if (index === state.select.selectedIndex) row.insertAdjacentHTML('beforeend', check);
    row.addEventListener('pointermove', () => { if (!row.disabled && active === state) {state.activeIndex = index; markActive(state);} });
    row.addEventListener('click', event => {event.preventDefault(); event.stopPropagation(); choose(state, index);});
    state.list.append(row);
  }
  markActive(state);
}
function position(state) {
  if (!state.popup || !state.trigger.isConnected) { if (active === state) closePicker(false); return; }
  const viewport = window.visualViewport;
  const leftEdge = viewport?.offsetLeft || 0, topEdge = viewport?.offsetTop || 0;
  const width = Math.min(innerWidth, viewport?.width || innerWidth), height = viewport?.height || innerHeight;
  const rect = state.trigger.getBoundingClientRect();
  const pad = 8, maxWidth = Math.max(1, width - pad * 2);
  state.popup.style.width = Math.min(maxWidth, Math.max(rect.width, Math.min(240, maxWidth))) + 'px';
  const below = topEdge + height - rect.bottom - pad;
  const above = rect.top - topEdge - pad;
  const useBelow = below >= Math.min(220, height / 2) || below >= above;
  const room = Math.max(80, useBelow ? below : above);
  const maxHeight = Math.max(1, Math.min(360, height - pad * 2, room));
  state.popup.style.maxHeight = maxHeight + 'px';
  const popupHeight = Math.min(state.popup.scrollHeight, maxHeight);
  const popupWidth = state.popup.getBoundingClientRect().width;
  const left = Math.max(leftEdge + pad, Math.min(rect.left, leftEdge + width - popupWidth - pad));
  const top = Math.max(topEdge + pad, Math.min(useBelow ? rect.bottom + 5 : rect.top - popupHeight - 5, topEdge + height - popupHeight - pad));
  state.popup.style.left = left + 'px';
  state.popup.style.top = top + 'px';
}
function focusAfterTab(state, backwards) {
  const scope = state.select.closest('dialog[open]') || document.body;
  const elements = [...scope.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')].filter(node =>
    node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[hidden],[inert]') && !state.popup?.contains(node) && node.getClientRects().length > 0);
  const index = elements.indexOf(state.trigger);
  let next = index + (backwards ? -1 : 1);
  if (scope.matches('dialog')) next = (next + elements.length) % elements.length;
  const target = elements[next];
  closePicker(!target);
  target?.focus({ preventScroll: true });
  return !!target;
}
function onKey(state, event) {
  if (active !== state) return;
  if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); closePicker(true);}
  else if (event.key === 'Tab') {if (focusAfterTab(state, event.shiftKey)) event.preventDefault(); event.stopPropagation();}
  else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {event.preventDefault(); event.stopPropagation(); move(state, event.key === 'ArrowDown' ? 1 : -1);}
  else if (event.key === 'Home' || event.key === 'End') {
    if (event.target === state.search) return;
    event.preventDefault(); event.stopPropagation(); move(state, event.key === 'Home' ? 'first' : 'last');
  } else if (event.key === 'Enter' || (event.key === ' ' && event.target !== state.search)) {
    event.preventDefault(); event.stopPropagation(); choose(state, state.activeIndex);
  } else if (!state.search && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    state.typeahead = (state.typeahead || '') + normalized(event.key);
    clearTimeout(state.typeTimer); state.typeTimer = setTimeout(() => {state.typeahead = '';}, 600);
    const match = state.matches.find(item => !item.option.disabled && normalized(item.option.label).startsWith(state.typeahead));
    if (match) {state.activeIndex = match.index; markActive(state);}
  }
}
function openPicker(state) {
  sync(state);
  if (state.trigger.disabled) return;
  if (active === state) {closePicker(true); return;}
  closePicker(false); active = state;
  state.query = ''; state.activeIndex = state.select.selectedIndex;
  const usesPopover = typeof HTMLElement.prototype.showPopover === 'function';
  state.usesPopover = usesPopover;
  const popup = document.createElement(usesPopover ? 'div' : 'dialog');
  popup.className = 'modern-select-menu'; popup.id = state.id;
  if (usesPopover) popup.setAttribute('popover', 'manual');
  popup.setAttribute('aria-label', state.label);
  const heading = document.createElement('div'); heading.className = 'modern-select-menu-title'; heading.textContent = state.label; popup.append(heading);
  if (state.select.options.length > 6 || state.select.dataset.searchPrompt) {
    const search = document.createElement('input'); search.type = 'search'; search.className = 'modern-select-search';
    search.placeholder = state.select.dataset.searchPrompt || 'Найти вариант'; search.setAttribute('aria-label', 'Поиск: ' + state.label);
    search.setAttribute('aria-controls', state.id + '-list'); search.setAttribute('autocomplete', 'off');
    search.setAttribute('role', 'combobox'); search.setAttribute('aria-expanded', 'true'); search.setAttribute('aria-autocomplete', 'list');
    search.addEventListener('input', () => {state.query = search.value; drawOptions(state); position(state);});
    popup.append(search); state.search = search;
  }
  const list = document.createElement('div'); list.className = 'modern-select-list'; list.id = state.id + '-list'; list.tabIndex = state.search ? -1 : 0;
  list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', state.label); popup.append(list);
  state.popup = popup; state.list = list;
  popup.addEventListener('click', event => {event.stopPropagation();});
  popup.addEventListener('keydown', event => onKey(state, event));
  popup.addEventListener('cancel', event => {event.preventDefault(); event.stopPropagation(); closePicker(true);});
  popup.addEventListener('pointerdown', event => {
    if (event.target !== popup) return;
    const bounds = popup.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {event.preventDefault(); closePicker(true);}
  });
  (state.select.closest('dialog') || document.body).append(popup);
  drawOptions(state);
  state.trigger.setAttribute('aria-expanded', 'true');
  try {if (usesPopover) popup.showPopover(); else popup.showModal();}
  catch {closePicker(true); return;}
  position(state);
  (state.search || state.list).focus({ preventScroll: true });
  markActive(state);
}
function install() {
  if (installed) return; installed = true;
  document.addEventListener('pointerdown', event => {
    if (active && !active.popup?.contains(event.target) && !active.wrapper.contains(event.target)) closePicker(false);
  }, true);
  document.addEventListener('scroll', event => {if (active && !active.popup?.contains(event.target)) position(active);}, true);
  window.addEventListener('resize', () => {if (active) position(active);});
  window.visualViewport?.addEventListener('resize', () => {if (active) position(active);});
  window.visualViewport?.addEventListener('scroll', () => {if (active) position(active);});
  new MutationObserver(() => {if (active && (!active.select.isConnected || !active.popup?.isConnected || !active.trigger.getClientRects().length)) closePicker(false);}).observe(document.body, {subtree:true,childList:true});
  document.addEventListener('reset', event => requestAnimationFrame(() => {for (const select of event.target.querySelectorAll('select')) {const state=instances.get(select);if(state)sync(state);}}));
}
export function enhanceSelects(container = document) {
  install();
  const selects = [...container.querySelectorAll('select')];
  if (container.matches?.('select')) selects.unshift(container);
  for (const select of selects) {
    const existing = instances.get(select);
    if (existing) {sync(existing); continue;}
    if (select.multiple || select.size > 1 || select.dataset.nativeSelect !== undefined) continue;
    const wrapper = document.createElement('span'); wrapper.className = 'modern-select';
    select.before(wrapper); wrapper.append(select);
    const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'modern-select-trigger';
    trigger.setAttribute('role', 'combobox'); trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'false');
    const value = document.createElement('span'); value.className = 'modern-select-value'; trigger.append(value); trigger.insertAdjacentHTML('beforeend', chevron); wrapper.append(trigger);
    const state = {select,wrapper,trigger,value,id:'modern-select-'+(++sequence),activeIndex:-1};
    instances.set(select,state); select.classList.add('modern-select-native'); select.tabIndex=-1; select.setAttribute('aria-hidden','true');
    trigger.setAttribute('aria-controls',state.id+'-list');
    trigger.addEventListener('click', event => {event.preventDefault();event.stopPropagation();openPicker(state);});
    trigger.addEventListener('keydown', event => {
      if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        event.preventDefault();event.stopPropagation();if(active!==state)openPicker(state);
        if(event.key==='Home'||event.key==='End')move(state,event.key==='Home'?'first':'last');
        else if(event.key==='ArrowUp')move(state,-1);
      }
    });
    select.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();trigger.focus({preventScroll:true});});
    select.addEventListener('change',()=>sync(state));
    select.addEventListener('input',()=>sync(state));
    select.addEventListener('focus',()=>{if(select.isConnected&&!trigger.disabled)trigger.focus({preventScroll:true});});
    select.addEventListener('invalid',event=>{event.preventDefault();trigger.setAttribute('aria-invalid','true');trigger.focus({preventScroll:true});});
    new MutationObserver(()=>sync(state)).observe(select,{attributes:true,childList:true,subtree:true,characterData:true});
    for (let ancestor=select.parentElement;ancestor;ancestor=ancestor.parentElement) if(ancestor.tagName==='FIELDSET')new MutationObserver(()=>sync(state)).observe(ancestor,{attributes:true,attributeFilter:['disabled']});
    sync(state);
  }
}
