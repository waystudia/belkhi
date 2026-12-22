import * as cloud from './cloud.js';
import {api as cloudAPI,currentAuth,restoreAuth,signIn,signOut} from './auth.js';
import {catalog} from './catalog.js';
import {renderAdminAccounts,restoreAdminAccountsNavigation} from './admin-accounts.js';
import {createAdminPreviewAPI,resetAdminPreview,previewAdminId} from './admin-preview-data.js';
import {icon} from './icons.js';
import {tenderParameters} from './tender-wizard.js';

const previewAPI=createAdminPreviewAPI();
const sections=[
 ['overview','Обзор','grid'],['users','Пользователи','person'],['customers','Заказчики','home'],
 ['specialists','Специалисты','helmet'],['tenders','Тендеры','folder'],['objects','Объекты','tools'],
 ['responses','Отклики','bookmark'],['moderation','Модерация','filter'],['journal','Журнал действий','edit'],
 ['demo','Демоданные','grid'],['settings','Настройки','more']
];
if(cloud.liveEnabled){
 sections.splice(1,0,['metrics','Аналитика и почта','grid']);
 sections.splice(sections.findIndex(([id])=>id==='demo'),1);
}
const events={block_requested:'Блокировка аккаунта',unblock_requested:'Восстановление доступа',read_messages:'Просмотр переписки'};
const date=value=>value?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)):'—';
const money=value=>new Intl.NumberFormat('ru-RU').format(Number(value)||0)+' ₽';
const badge=(value,kind='muted')=>`<span class="ad-badge ad-badge-${kind}">${value}</span>`;
const projectStates = {
 open:'Приём откликов', selected:'Исполнитель выбран', in_progress:'В работе',
 review:'На приёмке', returned:'На доработке', closed:'Закрыт'
};
function statusBadge(status) {
 return badge(projectStates[status] || 'Статус уточняется',
  ['closed','open'].includes(status) ? 'success' : status==='returned' ? 'danger' : 'muted');
}
function selectedOffer(t,esc) {
 const d=t.deal;
 if(!d)return '';
 const contract=d.contract;
 const extra=Number(d.approved_extra||0);
 const total=Number(contract?.total??d.price)+extra;
 return `<section class="ad-deal-summary">
   <h3>Выбор заказчика</h3>
   <p><strong>${esc(d.name||'Исполнитель')}</strong>${d.selected_at?' · '+esc(date(d.selected_at)):''}</p>
   <dl class="ad-info-grid">
    <div><dt>Цена предложения</dt><dd>${money(d.price)}</dd></div>
    <div><dt>Предложенный срок</dt><dd>${esc(d.period)}</dd></div>
    ${!contract&&d.quote_state?`<div><dt>Смета</dt><dd>${d.quote_state==='changes'?'На доработке':'На согласовании'}</dd></div>`:''}
    ${contract?`<div><dt>Смета утверждена</dt><dd>${esc(date(contract.approved))}</dd></div>
    <div><dt>По договору</dt><dd>${money(contract.total)}</dd></div>`:''}
    ${extra?`<div><dt>Доплаты</dt><dd>+ ${money(extra)}</dd></div>
    <div><dt>Итого с доплатами</dt><dd>${money(total)}</dd></div>`:''}
   </dl>
  </section>`;
}
export const eventKinds={
 payment:'Оплата записана',document:'Документ добавлен',receipt:'Получение документа подтверждено',
 published:'Тендер опубликован',bid:'Получен отклик',bid_changed:'Отклик обновлён',
 selected:'Исполнитель выбран',assign:'Назначен исполнитель задачи',create:'Создана задача',foreman:'Изменено назначение бригадира',
 submitted:'Работа сдана',accepted:'Работа принята',returned:'Работа возвращена на доработку',
 expense:'Добавлен расход',approved:'Доплата согласована',rejected:'Доплата отклонена',
 review:'Объект передан на приёмку',closed:'Объект закрыт',reopened:'Объект возвращён в работу',estimate:'Смета обновлена',
 estimate_review:'Смета передана на согласование',estimate_changes:'Запрошены изменения сметы',
 estimate_approved:'Смета согласована',extra:'Запрошена доплата'
};
export const eventActors={customer:'Заказчик',specialist:'Специалист',winner:'Исполнитель',foreman:'Бригадир',member:'Участник команды'};
const expenseKinds={materials:'Материалы',delivery:'Доставка',other:'Прочие расходы',extra:'Доплата'};
const expenseStates={recorded:'Учтено',pending:'На согласовании',approved:'Согласовано',rejected:'Отклонено'};
function projectProgress(d,esc) {
 const done=d.stages.reduce((n,s)=>n+s.done,0);
 const spent=d.expenses.filter(x=>x.state==='recorded').reduce((n,x)=>n+Number(x.amount),0);
 const count=d.stages.reduce((n,s)=>n+s.total,0);
 return `<section class="ad-deal-panel">
  <div class="ad-section-heading"><h3>Выполнение задач</h3><b>${done} из ${count}</b></div>
  ${count?`<progress value="${done}" max="${count}" aria-label="Выполнено задач"></progress>`:''}
  ${d.stages.length?`<ul class="ad-deal-rows">${d.stages.map(s=>`<li><span>${esc(s.name)}</span><b>${s.done} из ${s.total}</b></li>`).join('')}</ul>`:'<p class="ad-muted">Этапы ещё не добавлены.</p>'}
  ${d.contract?`<details class="ad-estimate"><summary>Согласованная смета · ${money(d.contract.total)}</summary>
    <p>Срок по договору · ${esc(d.contract.due.split('-').reverse().join('.'))}</p>
    <ul class="ad-deal-rows">${d.contract.items.map(x=>`<li><span>${esc(x.name)}<small>${esc(x.qty)} ${esc(x.unit)}</small></span><b>${money(x.cost)}</b></li>`).join('')}</ul></details>`:
    `<p class="ad-muted">${d.quote_state==='review'?'Смета на согласовании':d.quote_state==='changes'?'Смета на доработке':'Смета ещё не согласована'}</p>`}
  <div class="ad-section-heading"><h3>Расходы</h3><b>${money(spent)}</b></div>
  ${d.expenses.some(x=>x.kind==='extra')?'<p class="ad-muted">К цене заказа прибавляются только согласованные доплаты. В сумму расходов они не входят.</p>':''}
  ${d.expenses.length?`<ul class="ad-deal-rows">${d.expenses.map(x=>`<li><span>${esc(expenseKinds[x.kind]||'Расход')}<small>${esc(expenseStates[x.state]||'Статус уточняется')} · ${esc(date(x.at))}</small></span><b>${money(x.amount)}</b></li>`).join('')}</ul>`:'<p class="ad-muted">Расходов пока нет.</p>'}
 </section>`;
}
function tenderEvents(t,esc) {
 const events=t.events||[{title:'Тендер опубликован',at:t.created_at},
  ...(t.status==='open'?[]:[{title:'Исполнитель выбран',at:t.deal?.selected_at}])];
 return `<ol class="ad-timeline">${events.map(e=>`<li><strong>${esc(eventKinds[e.kind]||e.title||'Изменение на объекте')}${e.revision?' · версия '+esc(e.revision):''}</strong>
  ${e.at?`<time>${esc(date(e.at))}</time>`:'<span>Дата не указана</span>'}
  ${e.actor?`<span> · ${esc(eventActors[e.actor]||'Участник')}</span>`:''}</li>`).join('')}</ol>`;
}
const scope=()=>currentAuth()?.user?.id||'admin-preview';
const routeKey=hash=>hash.split('?')[0]+'|'+(new URLSearchParams(hash.split('?')[1]).get('record')||'');

const previewProfileKey='belkhi-admin-preview-profile-v1';
const preferenceDefaults={density:'comfortable',start:'overview'};
const preferenceSections=['overview','users','customers','specialists','tenders','objects','responses','moderation','journal'];
function profileStorage(preview){return preview?sessionStorage:localStorage;}
function preferenceKey(preview){return preview?previewProfileKey:'belkhi-admin-preferences/'+scope();}
function readAdminPreferences(preview){
 try{
  const saved=JSON.parse(profileStorage(preview).getItem(preferenceKey(preview))||'{}');
  return {...preferenceDefaults,density:saved.density==='compact'?'compact':'comfortable',
   start:preferenceSections.includes(saved.start)?saved.start:'overview',
   ...(preview&&typeof saved.display_name==='string'?{display_name:saved.display_name.slice(0,90)}:{})};
 }catch{return {...preferenceDefaults};}
}
function saveAdminPreferences(preview,values){
 const value={...readAdminPreferences(preview),...values};
 profileStorage(preview).setItem(preferenceKey(preview),JSON.stringify(value));
 return value;
}
function adminName(preview,preferences){return preview?preferences.display_name||'Администратор Строй Болх':currentAuth()?.user?.user_metadata?.display_name||'Администратор Строй Болх';}
function readableBrowser(){
 const ua=navigator.userAgent;
 return /Edg\//.test(ua)?'Microsoft Edge':/Firefox\//.test(ua)?'Firefox':/Chrome\//.test(ua)?'Google Chrome':/Safari\//.test(ua)?'Safari':'Этот браузер';
}

export function restoreAdminNavigation(){
 if(restoreAdminAccountsNavigation?.())return true;
 const snapshot=history.state?.adminView;
 if(!snapshot||snapshot.hash!==location.hash||snapshot.scope!==scope())return false;
 const root=document.querySelector('#ad-content');
 if(cloud.liveEnabled)document.querySelector('.ad-preview-link')?.remove();
 for(const [name,value] of snapshot.draft||[]){const field=root?.querySelector(`[name="${CSS.escape(name)}"]`);if(field&&!field.readOnly)field.value=value;}
 const focus=[...root?.querySelectorAll('a,button,input,select')||[]].find(el=>(el.getAttribute('href')||el.name)===snapshot.focus);
 focus?.focus({preventScroll:true});window.scrollTo(0,snapshot.scroll);return true;
}
function bindAdminNavigation(root,prefix,rerender){
 root.addEventListener('click',event=>{
  const a=event.target.closest('a');
  if(!a||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  if(a.hasAttribute('data-ad-back')||a.hasAttribute('data-ad-account-back')){
   event.preventDefault();
   const origin=history.state?.adminOrigin;
   if(origin?.scope===scope()&&origin.target===routeKey(location.hash)&&origin.source.startsWith(prefix))history.back();
   else location.hash=a.hash;
  }else if(a.hasAttribute('data-ad-tab')){
   event.preventDefault();history.replaceState({...history.state},'',a.hash);void rerender();
  }else if(a.hasAttribute('data-ad-detail')){
   event.preventDefault();
   const form=root.querySelector('form');
   history.replaceState({...history.state,adminView:{hash:location.hash,scope:scope(),scroll:window.scrollY,
     focus:a.getAttribute('href'),draft:form?[...new FormData(form)]:[]}},'');
   const source=location.hash;location.hash=a.hash;
   history.replaceState({...history.state,adminOrigin:{scope:scope(),source,target:routeKey(a.hash)}},'');
  }
 });
}
export async function adminPanel({id,params,show,notice,esc,isCurrent,preview=false,render}){
 const prefix=preview?'#admin-preview':'#admin';
 const preferences=readAdminPreferences(preview);
 const displayName=adminName(preview,preferences);
 const legacySection=params.get('section');
 const panel=sections.some(([key])=>key===params.get('panel'))?params.get('panel'):legacySection?(legacySection==='Пароль'?'settings':cloud.liveEnabled?'overview':'demo'):params.get('view')==='journal'?'journal':id?'users':preferences.start;
 const tab=params.get('tab')||(legacySection==='Пароль'?'security':'');
 const title=sections.find(([key])=>key===panel)[1];
 const href=(page,extra={})=>prefix+'?'+new URLSearchParams({panel:page,...extra});
 const request=preview?previewAPI:(action,fields={})=>cloudAPI('/functions/v1/belkhi-moderation',{method:'POST',body:{...fields,action}});
 show(null,title,`<div class="admin-workspace" data-ad-density="${preferences.density}"><nav class="ad-sidebar" aria-label="Панель администратора"><strong class="ad-sidebar-title">Управление Строй Болх</strong>${sections.map(([key,label,symbol])=>`<a href="${href(key)}" ${panel===key?'aria-current="page"':''}>${icon(symbol)}<span>${label}</span></a>`).join('')}<div class="ad-sidebar-bottom"><a class="ad-admin-identity" href="${href('settings',{tab:'profile'})}"><span class="ad-admin-avatar" aria-hidden="true">${esc(displayName.slice(0,1).toUpperCase())}</span><span><strong>${esc(displayName)}</strong><small>Профиль администратора</small></span></a><a href="#market">${icon('arrow')}<span>Открыть сайт</span></a><a href="${preview?'#admin':href('settings',{tab:'access'})}">${preview?'Войти как администратор':'Мой доступ'}</a></div></nav><section class="ad-main"><div class="ad-page-header"><div><h1>${esc(title)}</h1><p>${preview?'Демонстрационная панель':'Рабочая панель администратора'}</p></div><button class="ad-button ad-mobile-menu" type="button" aria-expanded="false" aria-controls="ad-mobile-nav">Разделы ${icon('filter')}</button><a class="ad-button ad-button-ghost ad-preview-link" href="${preview?'#admin': '#admin-preview'}">${preview?'Рабочая панель':'Посмотреть демо'}</a></div><nav id="ad-mobile-nav" class="ad-mobile-nav" aria-label="Разделы панели" hidden>${sections.map(([key,label])=>`<a href="${href(key)}" ${panel===key?'aria-current="page"':''}>${label}</a>`).join('')}</nav>${preview?'<div class="ad-preview-note"><strong>Тестовые данные.</strong> Изменения доступны только в этой вкладке и не затрагивают пользователей. <button class="ad-inline-button" id="ad-reset-preview" type="button">Сбросить</button></div>':''}<div id="ad-content"><div class="ad-loading" role="status">Загружаем ${esc(title.toLowerCase())}…</div></div></section></div>`);
 const root=document.querySelector('#ad-content');
 if(cloud.liveEnabled)document.querySelector('.ad-preview-link')?.remove();
 const mobile=document.querySelector('.ad-mobile-menu');
 mobile.onclick=()=>{const nav=document.querySelector('#ad-mobile-nav');nav.hidden=!nav.hidden;mobile.setAttribute('aria-expanded',String(!nav.hidden));};
 document.querySelector('#ad-reset-preview')?.addEventListener('click',()=>{resetAdminPreview();try{sessionStorage.removeItem(previewProfileKey);}catch{}notice('Тестовые данные сброшены.');void render();});
 bindAdminNavigation(root,prefix,render);
 const tabs=(items,current,section=panel)=>`<nav class="ad-tabs" aria-label="Вкладки ${esc(title)}">${items.map(([key,label])=>`<a class="ad-tab" href="${href(section,{tab:key})}" ${current===key?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
 const empty=(heading,copy)=>`<div class="ad-empty"><h2>${heading}</h2><p>${copy}</p></div>`;
 const logRows=rows=>rows.map(row=>`<li class="ad-log-item"><div><strong>${esc(events[row.action]||row.action)}</strong><time>${esc(date(row.at))}</time></div><p>${esc(row.reason)}</p><a data-ad-detail href="${prefix}/${encodeURIComponent(row.target)}?panel=users&returnTo=${encodeURIComponent(location.hash)}">Аккаунт ${esc(row.target.slice(0,4)+'…'+row.target.slice(-4))}</a></li>`).join('');
 const page=Math.max(0,Math.min(10000,Math.trunc(Number(params.get('p')))||0));
 function paging(rows){const to=p=>{const next=new URLSearchParams(params);next.set('panel',panel);if(p)next.set('p',p);else next.delete('p');return prefix+'?'+next;};return `<div class="ad-pagination">${page?`<a class="ad-button" href="${to(page-1)}">Предыдущая</a>`:''}<span>Страница ${page+1}</span>${rows.length>30?`<a class="ad-button" href="${to(page+1)}">Следующая</a>`:''}</div>`;}
 try{
 if(['users','customers','specialists'].includes(panel)){
  const accountParams=new URLSearchParams(params);if(panel==='moderation')accountParams.set('tab','blocked');
  await renderAdminAccounts({root,api:request,route:{id,params:accountParams},esc,notify:notice,isCurrent,preview,currentUserId:preview?previewAdminId:currentAuth()?.user.id,rerender:render});return;
 }
 if(panel==='metrics'){
   const {showMetrics}=await import('./metrics.js');
   await showMetrics(root,params,esc,isCurrent);return;
 }
 if(panel==='overview'){
  const [stats,logs,tenders]=await Promise.all([request('overview'),request('journal',{page:0}),request('tenders',{page:0,status:'open'})]);
  if(!isCurrent())return;
  root.innerHTML=`${cloud.liveEnabled?'<a class="ad-button ad-button-primary" style="margin-bottom:14px" href="#admin?panel=metrics">Аналитика и почта</a>':''}<section class="ad-overview-summary"><div><h2>Состояние площадки</h2><p class="ad-muted">${preview?'Пример сводки на тестовых записях':'Актуальные данные аккаунтов и опубликованных тендеров'}</p></div><dl><div><dt>Пользователи</dt><dd>${stats.accounts.total}</dd><small>${stats.accounts.customers} заказчика · ${stats.accounts.specialists} специалиста</small></div><div><dt>Тендеры</dt><dd>${stats.tenders.total}</dd><small>${stats.tenders.open} принимают отклики</small></div><div><dt>В работе</dt><dd>${stats.tenders.in_progress}</dd><small>${stats.tenders.closed==null?"Исполнитель выбран заказчиком":"Закрыто · "+stats.tenders.closed}</small></div><div><dt>Отклики</dt><dd>${stats.bids.total}</dd><small>Все предложения по тендерам</small></div></dl></section><div class="ad-overview-columns"><section><div class="ad-section-heading"><h2>Открытые тендеры</h2><a href="${href('tenders',{status:'open'})}">Все тендеры ${icon('arrow')}</a></div>${tenders.length?`<div class="ad-compact-list">${tenders.slice(0,5).map(t=>`<a data-ad-detail href="${href('tenders',{record:t.id,returnTo:location.hash})}"><span><strong>${esc(t.title||t.kind)}</strong><small>${esc(t.district)} · ${t.bid_count} отклика</small></span><b>${money(t.budget)}</b></a>`).join('')}</div>`:empty('Пока нет открытых тендеров','Здесь появятся опубликованные заказчиками работы.')}</section><section><div class="ad-section-heading"><h2>Действия модераторов</h2><a href="${href('journal')}">Весь журнал ${icon('arrow')}</a></div>${logs.length?'<ul class="ad-log-list">'+logRows(logs.slice(0,4))+'</ul>':empty('Действий пока нет','Блокировки и просмотры переписки записываются автоматически.')}</section></div><section class="ad-attention"><h2>Контроль доступа</h2><p>${stats.accounts.blocked?`${stats.accounts.blocked} аккаунт(а) заблокировано в Строй Болх.`:'Заблокированных аккаунтов нет.'} Администратор не выбирает исполнителя вместо заказчика.</p><a class="ad-button" href="${href('moderation')}">Открыть модерацию</a></section>`;return;
 }
 if(['tenders','objects','responses'].includes(panel)){
  const record=params.get('record');
  if(record){
   const t=await request('tender',{id:record});if(!isCurrent())return;
   const detailTabs=[['details','Описание'],...(t.deal?[['work','Ход работ']]:[]),['responses','Отклики'],['files','Материалы'],['history','События']];
   const current=detailTabs.some(([key])=>key===tab)?tab:'details';
   const returnTo=params.get('returnTo');const back=returnTo?.startsWith(prefix+'?')?returnTo:href(panel);
   const nav=`<nav class="ad-tabs ad-tender-tabs" aria-label="Карточка тендера">${detailTabs.map(([key,label])=>{const next=new URLSearchParams(params);next.set('tab',key);return `<a class="ad-tab" data-ad-tab href="${prefix}?${next}" ${current===key?'aria-current="page"':''}>${label}${key==='files'?' · '+t.files.length:key==='responses'?' · '+t.bid_count:''}</a>`;}).join('')}</nav>`;
   root.innerHTML=`<a class="ad-back" data-ad-back href="${esc(back)}">${icon('arrow')} Назад</a><div class="ad-detail-header"><div><h2>${esc(t.details.title||t.details.kind)}</h2><p>${esc(t.details.district)} · ${esc(t.details.kind)}</p></div>${statusBadge(t.status)}</div>${nav}`+
    (current==='work'?projectProgress(t.deal,esc):current==='details'?selectedOffer(t,esc)+`<dl class="ad-info-grid"><div><dt>Бюджет заказчика</dt><dd>${money(t.details.budget)}</dd></div><div><dt>Срок выполнения</dt><dd>${esc(t.details.period)}</dd></div><div><dt>Опубликован</dt><dd>${esc(date(t.created_at))}</dd></div><div><dt>Заказчик</dt><dd><a data-ad-detail href="${prefix}/${t.owner_id}?panel=users&returnTo=${encodeURIComponent(location.hash)}">Открыть аккаунт ${esc(t.owner_id.slice(0,4)+'…'+t.owner_id.slice(-4))}</a></dd></div></dl><section class="ad-prose"><h3>Описание работ</h3><p>${esc(t.details.description||'Заказчик не добавил описание.')}</p>${tenderParameters(t.details,esc)}</section>`:
     current==='files'?(t.files.length?`<p class="ad-muted">Сведения о приложенных материалах. Исходные файлы открываются в пользовательском тендере.</p><ul class="ad-file-list">${t.files.map(file=>`<li>${icon('folder')}<div><strong>${esc(file.name)}</strong><small>${esc(file.type||'Файл')} · ${file.size==null?'Размер не указан':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(file.size/1024)+' КБ'}</small></div></li>`).join('')}</ul>`:empty('Материалы не прикреплены','Заказчик сможет приложить проект, фотографии и схемы при публикации.')):
     current==='responses'?selectedOffer(t,esc)+`<section class="ad-prose"><h3>Получено откликов · ${t.bid_count}</h3><p>Заказчик выбирает исполнителя. В панели видны только условия выбранного предложения.</p></section>`:
     tenderEvents(t,esc));return;
  }
  const status=panel==='objects'?'in_progress':params.get('status')||(['open','in_progress'].includes(tab)?tab:'');
  const rows=await request('tenders',{search:params.get('q')||'',status,page});if(!isCurrent())return;
  root.innerHTML=(panel==='objects'?'<p class="ad-muted">Откройте объект, чтобы проверить ход работ, расходы и решения заказчика.</p>':panel==='responses'?'<p class="ad-muted">Сводка по тендерам. После выбора исполнителя в карточке появятся цена и срок его предложения.</p>':tabs([['all','Все тендеры'],['open','Принимают отклики'],['in_progress','Исполнитель выбран']],status||'all'))+
   `<form class="ad-search-form" id="ad-tender-search"><label class="ad-field">Поиск тендера<input class="ad-input" name="q" type="search" maxlength="150" placeholder="Название, город или ID" value="${esc(params.get('q')||'')}"></label><button class="ad-button ad-button-primary" type="submit">Найти</button></form>`+
   (rows.length?`<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Тендер</th><th>Бюджет</th><th>Отклики</th><th>Статус</th><th>Опубликован</th></tr></thead><tbody>${rows.slice(0,30).map(t=>`<tr><td data-label="Тендер"><a class="ad-record-title" data-ad-detail href="${href(panel,{record:t.id,returnTo:location.hash})}">${esc(t.title||t.kind)}</a><small>${esc(t.district)} · ${esc(t.kind)}</small></td><td data-label="Бюджет">${money(t.budget)}</td><td data-label="Отклики">${t.bid_count}</td><td data-label="Статус">${statusBadge(t.status)}</td><td data-label="Опубликован">${esc(date(t.created_at))}</td></tr>`).join('')}</tbody></table></div>`:empty(params.get('q')?'Тендеры не найдены':panel==='objects'?'Объектов пока нет':'Тендеров пока нет',params.get('q')?'Измените запрос или сбросьте фильтры.':'Новые записи появятся после публикации и выбора исполнителя заказчиком.'))+paging(rows);
  root.querySelector('form').onsubmit=event=>{event.preventDefault();const next=new URLSearchParams(params);next.set('panel',panel);next.delete('p');const q=new FormData(event.target).get('q').trim();if(q)next.set('q',q);else next.delete('q');location.hash=prefix+'?'+next;};return;
 }
 if(panel==='journal'){
  const current=tab==='catalog'?'catalog':'moderation';
  if(current==='catalog'){
   if(preview){root.innerHTML=tabs([['moderation','Модерация'],['catalog','Изменения демоданных']],current)+empty('Изменений тестового каталога нет','В рабочей панели здесь отображаются записи журнала PostgreSQL.');return;}
   const logs=await cloudAPI('/rest/v1/belkhi_journal?order=id.desc&limit=31&offset='+page*30);if(!isCurrent())return;
   root.innerHTML=tabs([['moderation','Модерация'],['catalog','Изменения демоданных']],current)+(logs.length?'<ul class="ad-log-list">'+logs.slice(0,30).map(row=>`<li class="ad-log-item"><div><strong>${esc(({INSERT:'Добавление',UPDATE:'Изменение',DELETE:'Удаление'})[row.action]||row.action)}</strong><time>${esc(date(row.at))}</time></div><p>${esc(row.label)}</p><small>${esc(row.entity)}</small></li>`).join('')+'</ul>':empty('Журнал пуст','Изменения демокаталога фиксируются автоматически.'))+paging(logs);return;
  }
  const logs=await request('journal',{page,...(params.get('event')?{event:params.get('event')}:{})});if(!isCurrent())return;
  root.innerHTML=tabs([['moderation','Модерация'],['catalog','Изменения демоданных']],current)+`<form class="ad-search-form" id="ad-journal-filter"><label class="ad-field">Действие<select class="ad-select" name="event"><option value="">Все действия</option>${Object.entries(events).map(([key,label])=>`<option value="${key}" ${params.get('event')===key?'selected':''}>${label}</option>`).join('')}</select></label><button class="ad-button" type="submit">Применить</button></form>`+(logs.length?'<ul class="ad-log-list">'+logRows(logs.slice(0,30))+'</ul>':empty('Действий пока нет','Здесь сохраняются причины блокировок, восстановления доступа и просмотра переписки.'))+paging(logs);
  root.querySelector('form').onsubmit=event=>{event.preventDefault();location.hash=href('journal',{event:new FormData(event.target).get('event')});};return;
 }
 if(panel==='moderation'){
  if(!tab||tab==='blocked'){
   const rows=await request('accounts',{status:'blocked',page,role:'all'});if(!isCurrent())return;
   root.innerHTML=tabs([['blocked','Заблокированные'],['messages','Доступ к сообщениям'],['policy','Правила доступа']],'blocked')+'<p class="ad-muted">Аккаунты с ограниченным доступом к Строй Болх. Откройте карточку, чтобы проверить причину и восстановить доступ.</p>'+(rows.length?'<div class="ad-compact-list">'+rows.slice(0,30).map(user=>`<a data-ad-detail href="${prefix}/${user.id}?panel=users&tab=access&returnTo=${encodeURIComponent(location.hash)}"><span><strong>${esc(user.display_name||user.email||'Аккаунт')}</strong><small>${esc(date(user.blocked_at))}</small></span>${badge('Заблокирован','danger')}</a>`).join('')+'</div>':empty('Заблокированных аккаунтов нет','Решения об ограничении доступа принимаются в карточке пользователя с указанием причины.'))+paging(rows);return;
  }
  root.innerHTML=tabs([['blocked','Заблокированные'],['messages','Доступ к сообщениям'],['policy','Правила доступа']],tab||'blocked')+(tab==='messages'?`<section class="ad-prose"><h2>Проверка переписки</h2><p>Откройте карточку аккаунта и вкладку «Сообщения». Для каждого просмотра нужна причина. Действие попадёт в журнал модерации.</p><p>Пользовательский чат пока не подключён. Письма регистрации и коды подтверждения в этот раздел не входят.</p><a class="ad-button ad-button-primary" href="${href('users')}">Найти аккаунт</a></section>`:`<section class="ad-prose"><h2>Права администратора</h2><p>Доступ проверяется на сервере. Администратор может проверять аккаунты и ограничивать доступ к Строй Болх с указанием причины.</p><ul><li>Свой аккаунт и другие администраторы защищены от блокировки.</li><li>Блокировка действует только в Строй Болх.</li><li>Каждый просмотр переписки фиксируется с причиной.</li><li>Отклики и выбор исполнителя остаются под управлением заказчика.</li></ul></section>`);return;
 }
 if(panel==='demo'){
  const demoSections=['Тендеры','Заказчики','Исполнители','Отклики','Журнал'];
  const section=demoSections.includes(params.get('section'))?params.get('section'):'Тендеры';
  const bar=`<p class="ad-muted">Публичные примеры для знакомства с Строй Болх. Они хранятся отдельно от рабочих тендеров и аккаунтов.</p><nav class="ad-tabs" aria-label="Демонстрационные данные">${demoSections.map(label=>`<a class="ad-tab" href="${href('demo',{section:label})}" ${section===label?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
  if(preview){
   const [rows,accounts]=await Promise.all([request('tenders',{page:0}),request('accounts',{page:0})]);if(!isCurrent())return;
   root.innerHTML=bar+(section==='Тендеры'?`<div class="ad-compact-list">${rows.map(t=>`<a data-ad-detail href="${href('tenders',{record:t.id,returnTo:location.hash})}"><span><strong>${esc(t.title)}</strong><small>${esc(t.district)} · ${t.bid_count} тестовых отклика</small></span><b>${money(t.budget)}</b></a>`).join('')}</div>`:section==='Заказчики'||section==='Исполнители'?`<ul class="ad-demo-people">${accounts.filter(p=>section==='Заказчики'?p.customer_enabled:p.worker_enabled).map(p=>`<li><strong>${esc(p.display_name)}</strong><span>${esc(p.email)}</span></li>`).join('')}</ul>`:section==='Отклики'?'<p>У каждого из четырёх демонстрационных тендеров по три предложения. Сравнить их можно в тестовом кабинете заказчика.</p><a class="ad-button" href="#market">Открыть тестовую ленту</a>':empty('Нет изменений','Это пример журнала демоданных.'))+`<p class="ad-muted">Создание, редактирование и удаление демокаталога доступны после входа администратора в рабочую панель.</p>`;return;
  }
  await catalog(true,section,{show:(_step,_title,body)=>{if(!isCurrent())return;root.innerHTML=bar+'<div class="ad-legacy-catalog">'+body+'</div>';root.querySelectorAll('.admin-tabs').forEach(node=>node.remove());},notice,render,sync:async()=>{}});return;
 }
 if(panel==='settings'){
  const current=['profile','preferences','application','categories','access','security'].includes(tab)?tab:'profile';
  const account=preview?{id:previewAdminId,email:'admin@example.invalid',created_at:'2026-09-28T09:00:00Z',last_sign_in_at:null}:currentAuth()?.user;
  const email=account?.email||'Почта не указана';
  const profileLink=href('settings',{tab:'profile'});
  const settingsTabs=tabs([['profile','Мой профиль'],['access','Возможности'],['security','Безопасность'],['preferences','Моя панель'],['application','Приложение'],['categories','Категории работ']],current);
  const capabilities=[
   ['Пользователи','Поиск аккаунтов, просмотр регистрационных данных и профилей.','users'],
   ['Доступ и модерация','Блокировка и восстановление доступа с обязательной причиной.','moderation'],
   ['Тендеры и объекты','Выбранное предложение, ход работ, расходы и история решений.','tenders'],
   ['Журнал действий','История административных решений и доступов к переписке.','journal'],
   ['Тестовый каталог','Отдельное управление демонстрационными данными площадки.','demo']
  ];
  const sessionFacts=[['Браузер',readableBrowser()],['Часовой пояс браузера',Intl.DateTimeFormat().resolvedOptions().timeZone||'Не определён'],
   ['Последний вход',preview?'Пример сессии':date(account?.last_sign_in_at)],
   ['Текущий доступ',preview?'Демонстрационный режим':currentAuth()?.expires_at?`Действует до ${date(new Date(currentAuth().expires_at*1000).toISOString())}`:'Выполнен вход в аккаунт']];
  root.innerHTML=settingsTabs+
   (current==='profile'?`<section class="ad-profile"><div class="ad-profile-heading"><span class="ad-profile-avatar" aria-hidden="true">${esc(displayName.slice(0,1).toUpperCase())}</span><div><h2>${esc(displayName)}</h2><p>${esc(email)}</p>${badge(preview?'Тестовый администратор':'Администратор Строй Болх','success')}</div></div><div class="ad-profile-layout"><section class="ad-profile-editor"><h3>Как вас видят в панели</h3><p class="ad-muted">Имя поможет отличать администраторов в списке аккаунтов. ${preview?'Изменения этого профиля сохраняются только в демонстрационной панели этой вкладки.':'Имя сохраняется в вашем аккаунте. Права доступа проверяются отдельно на сервере.'}</p><form id="ad-profile-form" class="ad-profile-form"><label class="ad-field">Отображаемое имя<input class="ad-input" name="display_name" autocomplete="name" required minlength="1" maxlength="90" value="${esc(displayName)}"></label><p class="ad-form-feedback" role="status" aria-live="polite"></p><button class="ad-button ad-button-primary" type="submit">Сохранить имя</button></form></section><section class="ad-profile-facts"><h3>Аккаунт администратора</h3><dl><div><dt>Почта для входа</dt><dd>${esc(email)}</dd></div><div><dt>Дата регистрации</dt><dd>${esc(date(account?.created_at))}</dd></div><div><dt>ID аккаунта</dt><dd><span id="ad-own-account-id">${esc(account?.id||'—')}</span><button class="ad-inline-button" id="ad-copy-admin-id" type="button">Копировать ID</button></dd></div><div><dt>Роль</dt><dd>Администратор Строй Болх · проверяется сервером</dd></div></dl><a class="ad-button ad-button-ghost" href="${href('settings',{tab:'security'})}">Открыть безопасность ${icon('arrow')}</a></section></div><section class="ad-profile-shortcuts"><div class="ad-section-heading"><h3>Рабочие переходы</h3><a href="${href('settings',{tab:'access'})}">Все возможности</a></div><div><a href="${href('users')}">${icon('person')}<span>Найти пользователя</span>${icon('arrow')}</a><a href="${href('tenders',{status:'open'})}">${icon('folder')}<span>Открытые тендеры</span>${icon('arrow')}</a><a href="${href('journal')}">${icon('edit')}<span>Журнал действий</span>${icon('arrow')}</a></div></section></section>`:
    current==='preferences'?`<section class="ad-profile-preferences"><h2>Панель под вашу работу</h2><p class="ad-muted">${preview?'Настройки действуют в демонстрационной панели этой вкладки.':'Настройки сохраняются только в этом браузере для вашего аккаунта администратора.'}</p><form id="ad-preferences-form" class="ad-profile-form"><label class="ad-field">Открывать при входе в панель<select class="ad-select" name="start">${sections.filter(([key])=>preferenceSections.includes(key)).map(([key,label])=>`<option value="${key}" ${preferences.start===key?'selected':''}>${label}</option>`).join('')}</select><small>Этот раздел откроется по ссылке на панель без указанного раздела.</small></label><fieldset class="ad-profile-choice"><legend>Плотность таблиц</legend><label><input type="radio" name="density" value="comfortable" ${preferences.density==='comfortable'?'checked':''}><span><strong>Обычная</strong><small>Больше пространства между строками</small></span></label><label><input type="radio" name="density" value="compact" ${preferences.density==='compact'?'checked':''}><span><strong>Компактная</strong><small>Больше записей на одном экране компьютера</small></span></label></fieldset><p class="ad-form-feedback" role="status" aria-live="polite"></p><div class="ad-inline-actions"><button class="ad-button ad-button-primary" type="submit">Сохранить настройки</button><button class="ad-button" id="ad-reset-preferences" type="button">По умолчанию</button></div></form></section>`:
    current==='application'?`<section class="ad-prose"><h2>Строй Болх</h2><p>Тендеры на строительство и ремонт. Заказчики публикуют работы, специалисты предлагают условия.</p><dl class="ad-info-grid"><div><dt>Адрес приложения</dt><dd>${esc(location.origin+location.pathname)}</dd></div><div><dt>Установка</dt><dd>PWA · кнопка «На главный экран»</dd></div><div><dt>Рабочие данные</dt><dd>Аккаунты, тендеры и отклики — на сервере</dd></div><div><dt>CRM и портфолио</dt><dd>Общий план — на сервере; личная CRM и портфолио — на устройстве</dd></div></dl><p>Отправка откликов и административные действия требуют подключения к интернету.</p></section>`:
    current==='categories'?`<section class="ad-prose"><h2>Категории тендеров</h2><p>Текущий набор специальностей в форме публикации. Эти категории заданы в приложении; изменение выполняется вместе с обновлением сайта.</p><ul class="ad-category-list">${['Строительство дома','Фундамент','Кровля','Электромонтаж','Отделочные работы'].map((label,i)=>`<li>${icon(['home','tools','home','tools','edit'][i])}<span>${label}</span>${badge('Доступна','success')}</li>`).join('')}</ul></section>`:
    current==='access'?`<section class="ad-capabilities"><h2>Ваши возможности</h2><p class="ad-muted">${preview?'Демонстрация инструментов владельца. Изменения тестовой панели не затрагивают рабочие аккаунты.':'Владелец площадки управляет аккаунтами и проверяет состояние работ. Каждая серверная операция заново проверяет права доступа.'}</p><ul class="ad-capability-list">${capabilities.map(([label,copy,target])=>`<li><div><strong>${label}</strong><p>${copy}</p></div><a class="ad-button ad-button-ghost" href="${href(target)}">Открыть ${icon('arrow')}</a></li>`).join('')}</ul><section class="ad-profile-boundaries"><h3>Предложения остаются у заказчика</h3><p>Администратор видит количество и статус откликов. Цены, комментарии и профили в чужих предложениях не открываются через панель. Исполнителя выбирает сам заказчик.</p><p>Просмотр переписки требует причины и фиксируется в журнале. Изменение роли владельца не выполняется через редактирование имени.</p></section><a class="ad-button" href="${profileLink}">Вернуться к моему профилю</a></section>`:
    `<section class="ad-profile-security"><h2>Безопасность аккаунта</h2><section class="ad-session-info"><h3>Текущая сессия</h3><dl class="ad-info-grid">${sessionFacts.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><p class="ad-muted">${preview?'Это пример сессии администратора. Реальные ключи и данные входа не используются.':'Доступ обновляется автоматически во время работы. Список других устройств здесь пока не отображается.'}</p><button class="ad-button" id="ad-sign-out" type="button">${preview?'Открыть вход администратора':'Выйти на этом устройстве'}</button></section><section class="ad-password-section"><h3>Смена пароля</h3>${preview?'<p class="ad-muted">В демонстрационной панели пароль не меняется. Форма доступна после входа владельца.</p>':`<form id="ad-password-form" class="ad-reason-form"><label class="ad-field">Текущий пароль<input class="ad-input" name="old" type="password" required autocomplete="current-password"></label><label class="ad-field">Новый пароль<input class="ad-input" name="password" type="password" required minlength="${cloud.liveEnabled?10:8}" autocomplete="new-password"></label><label class="ad-field">Повторите новый пароль<input class="ad-input" name="confirm" type="password" required minlength="${cloud.liveEnabled?10:8}" autocomplete="new-password"></label><p class="ad-form-feedback" role="status" aria-live="polite"></p><button class="ad-button ad-button-primary" type="submit">Сменить пароль</button></form>`}</section></section>`);
  const profileForm=root.querySelector('#ad-profile-form');
  if(profileForm)profileForm.onsubmit=async event=>{
   event.preventDefault();const button=profileForm.querySelector('button'),feedback=profileForm.querySelector('[role=status]');
   const display_name=String(new FormData(profileForm).get('display_name')||'').replace(/\s+/g,' ').trim();
   if(!display_name||display_name.length>90){feedback.textContent='Укажите имя длиной от 1 до 90 символов.';profileForm.elements.display_name.focus();return;}
   button.disabled=true;feedback.textContent='Сохраняем имя…';let saved=false;
   try{
    if(preview)saveAdminPreferences(true,{display_name});
    else{await cloudAPI('/auth/v1/user',{method:'PUT',body:{data:{display_name}}});saved=true;await restoreAuth();}
    if(!isCurrent())return;const origin=location.hash;await render();if(location.hash===origin)notice(preview?'Имя изменено в демонстрационной панели.':'Имя администратора сохранено.');
   }catch(error){if(isCurrent())feedback.textContent=saved?'Имя сохранено на сервере. Обновите страницу, чтобы загрузить профиль.':error.message;}
   finally{if(isCurrent())button.disabled=false;}
  };
  root.querySelector('#ad-copy-admin-id')?.addEventListener('click',async()=>{
   try{await navigator.clipboard.writeText(account.id);notice('ID аккаунта скопирован.');}
   catch{const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(root.querySelector('#ad-own-account-id'));selection.removeAllRanges();selection.addRange(range);notice('ID выделен. Скопируйте его с помощью меню браузера.');}
  });
  const preferencesForm=root.querySelector('#ad-preferences-form');
  if(preferencesForm)preferencesForm.onsubmit=event=>{
   event.preventDefault();const values=new FormData(preferencesForm),feedback=preferencesForm.querySelector('[role=status]');
   try{const saved=saveAdminPreferences(preview,{density:values.get('density')==='compact'?'compact':'comfortable',start:preferenceSections.includes(values.get('start'))?values.get('start'):'overview'});
    document.querySelector('.admin-workspace').dataset.adDensity=saved.density;feedback.textContent='Настройки панели сохранены.';
   }catch{feedback.textContent='Браузер не разрешил сохранить настройки. Проверьте доступ к локальному хранилищу.';}
  };
  root.querySelector('#ad-reset-preferences')?.addEventListener('click',()=>{
   try{saveAdminPreferences(preview,preferenceDefaults);notice('Обычная плотность и стартовый обзор восстановлены.');void render();}
   catch{notice('Не удалось сохранить настройки в этом браузере.');}
  });
  root.querySelector('#ad-sign-out')?.addEventListener('click',async event=>{
   if(preview){location.hash='#admin';return;}event.currentTarget.disabled=true;
   try{await signOut();}catch{/* Local session is cleared by signOut even when the network is unavailable. */}finally{location.reload();}
  });
  const form=root.querySelector('#ad-password-form');
  if(form)form.onsubmit=async event=>{
   event.preventDefault();const data=new FormData(form),feedback=form.querySelector('[role=status]'),button=form.querySelector('button');
   if(data.get('password')!==data.get('confirm')){feedback.textContent='Новые пароли не совпадают.';return;}
   button.disabled=true;feedback.textContent='Меняем пароль…';let changed=false;
   try{const email=currentAuth().user.email;const fresh=await cloudAPI('/auth/v1/token?grant_type=password',{method:'POST',token:null,body:{email,password:data.get('old')}});
    await cloudAPI('/auth/v1/user',{method:'PUT',token:fresh.access_token,body:{password:data.get('password')}});changed=true;
    await signIn(email,data.get('password'));form.reset();feedback.textContent='Пароль изменён. Вход на этом устройстве обновлён.';
   }catch(error){feedback.textContent=changed?'Пароль изменён. Войдите заново с новым паролем, чтобы продолжить работу.':error.message;}
   finally{button.disabled=false;}
  };
 }

 }catch(error){if(!isCurrent())return;root.innerHTML=`<div class="ad-error" role="alert"><h2>Не удалось загрузить раздел</h2><p>${esc(error.message)}</p><button type="button" class="ad-button" id="ad-retry">Повторить</button></div>`;root.querySelector('#ad-retry').onclick=()=>render();}
}
