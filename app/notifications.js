import {demoRequests,storeDemo} from "./demo-specialties.js";
import {listTeamInvitations,respondTeamInvitation} from './project-team-cloud.js?v=20261206-team-link-2';
import {currentAuth} from './auth.js';
import {listNotifications, unreadNotificationCount, markNotificationRead, markAllNotificationsRead} from './notifications-api.js';

const bell = '<svg class="ui-icon notification-bell" aria-hidden="true" viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 20a2 2 0 0 0 4 0"/></svg>';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
let initialized = false, badgeEnabled = true, badgeAccount = '', badgeCount = null;
let badgeSequence = 0, lastAttempt = 0, inFlight;

let demoSession=()=>false, example;
const previewMode=()=>demoSession() || location.hash==='#notifications?demo=1';
function demoInbox(){
  if(example)return example;
  const events=[
    ['team_invitation','Смена специальности','Бетонщик → Маляр','team','Дом 120 м² · Грозный','house'],
    ['task','Новая задача','Связать арматуру · Дом 120 м²','task'],
    ['photo','Новый фотоотчёт','Фундамент · 3 фото','photo'],
    ['team_invitation','Приглашение в команду','Отделка квартиры','team','Отделка квартиры · Цоци-Юрт','room'],
    ['date','Срок изменён','Уложить пол · до 18 декабря','task'],
    ['payment','Оплата получена','25 000 ₽ · Отделка квартиры','payment'],
    ['document','Документ подписан','Акт приёмки','document'],
    ['new_bid','Новый отклик','Кровля · 180 м²','bid']
  ];
  const invites=[];
  const rows=events.map(([type,title,body,category,project,image],index)=>{
    const at=new Date();
    if(index>=3){at.setDate(at.getDate()-1);at.setHours(20-index,15);}
    else at.setMinutes(Math.max(0,at.getMinutes()-index*7));
    const id='demo-'+index, created_at=at.toISOString();
    if(project)invites.push({id,tender_id:id,created_at,status:'pending',tender_title:project,inviter_name:index?'СК ПрофСтрой':'СтройГрупп',specialty:!index,image:'media/'+image+'.jpg'});
    return {id,type,title,body,category,tender_id:id,created_at,read_at:index>=3?created_at:null,image:type==='photo'?'media/site.jpg':''};
  });
  return example={rows,invites};
}

function canShowBadge() {
  const page = location.hash.slice(1).split(/[/?]/)[0];
  return badgeEnabled && Boolean(currentAuth()?.user?.id || previewMode()) && document.body.dataset.surface === 'app'
    && !['login','start','register','admin','admin-preview','catalog'].includes(page) && !page.startsWith('signup');
}

function paintBadge({failed = false} = {}) {
  const account = currentAuth()?.user?.id || '';
  if (account !== badgeAccount) {
    badgeAccount = account; badgeCount = null; lastAttempt = 0; badgeSequence++;
  }
  const anchor = document.querySelector('#notifications-link');
  if (!anchor) return;
  anchor.hidden = !canShowBadge();
  const badge = anchor.querySelector('.notification-count');
  if (badge) {
    badge.textContent = badgeCount > 99 ? '99+' : badgeCount > 0 ? String(badgeCount) : '';
    badge.hidden = !(badgeCount > 0);
  }
  const label = badgeCount === null ? 'Уведомления' : badgeCount > 0
    ? 'Уведомления, непрочитанных: ' + badgeCount : 'Уведомления, новых нет';
  anchor.setAttribute('aria-label', label + (failed ? '. Не удалось обновить счётчик.' : ''));
  anchor.title = failed ? 'Не удалось обновить уведомления. Проверьте подключение.' : 'Уведомления';
  if (location.hash.split('?')[0] === '#notifications') anchor.setAttribute('aria-current','page');
  else anchor.removeAttribute('aria-current');
}

export function initializeNotifications(isDemo) {
  if(isDemo) demoSession=isDemo;
  let anchor = document.querySelector('#notifications-link');
  if (!anchor) {
    const head = document.querySelector('.head');
    if (!head) return null;
    anchor = document.createElement('a');
    anchor.id = 'notifications-link';
    anchor.className = 'workspace-icon notification-header-link';
    anchor.href = '#notifications';
    anchor.dataset.viewKey = 'notifications-inbox';
    anchor.hidden = true;
    anchor.innerHTML = bell + '<span class="notification-count" aria-hidden="true" hidden></span>';
    const before = head.querySelector('#workspace-saved') || head.querySelector('#install-app');
    head.insertBefore(anchor,before);
  }
  anchor.classList.add('workspace-icon','notification-header-link');
  anchor.href = '#notifications';
  anchor.dataset.viewKey = 'notifications-inbox';
  if (!anchor.querySelector('.notification-bell') || !anchor.querySelector('.notification-count')) {
    anchor.innerHTML = bell + '<span class="notification-count" aria-hidden="true" hidden></span>';
  }
  if (!initialized) {
    initialized = true;
    window.addEventListener('focus', () => {
      if (!document.hidden) void syncNotificationBadge({force:true,enabled:badgeEnabled});
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void syncNotificationBadge({force:true,enabled:badgeEnabled});
    });
    setInterval(() => {
      if (!document.hidden && badgeEnabled) void syncNotificationBadge({enabled:badgeEnabled});
    },15000);
  }
  paintBadge();
  return anchor;
}

export async function syncNotificationBadge({force = false, enabled = true} = {}) {
  badgeEnabled = enabled;
  initializeNotifications();
  const account = currentAuth()?.user?.id || '';
  if (account !== badgeAccount) {
    badgeAccount = account; badgeCount = null; lastAttempt = 0; badgeSequence++;
  }
  paintBadge();
  if (!canShowBadge() || document.hidden) return;
  if(!account && previewMode()){
    badgeCount=demoInbox().rows.filter(row=>!row.read_at).length;
    paintBadge();return;
  }
  if (!force && inFlight?.account === account) return inFlight.promise;
  if (!force && Date.now() - lastAttempt < 15000) return;
  lastAttempt = Date.now();
  const sequence = ++badgeSequence;
  const promise = (async () => {
    try {
      const count = await unreadNotificationCount();
      if (sequence !== badgeSequence || currentAuth()?.user?.id !== account) return;
      badgeCount = count; paintBadge();
    } catch {
      if (sequence === badgeSequence && currentAuth()?.user?.id === account) paintBadge({failed:true});
    }
  })();
  inFlight = {account,promise};
  try { await promise; } finally { if (inFlight?.promise === promise) inFlight = null; }
}

const absoluteDate = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
const todayTime = new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
function eventIcon(type) {
  const symbols={
    team_invitation:'M3 7h18v13H3zM8 7V4h8v3M3 12h18M12 11v3',
    team_joined:'M4 13l5 5L20 6',date:'M3 6h18v15H3zM7 3v5m10-5v5M3 11h18',
    payment:'M3 5h18v14H3zM3 10h18M6 15h4',task:'M5 5h14v16H5zM9 3h6v4H9zM9 14l2 2 4-5'
  };
  const path = symbols[type] || (type === 'new_bid'
    ? 'M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0ZM7 9h10M7 13h6'
    : type === 'bid_selected' ? 'M5 12l4 4L19 6' : 'M7 3h8l4 4v14H5V3h2Zm7 0v5h5M8 12h8M8 16h5');
  return '<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>';
}

export async function renderNotifications({show,esc,link,notice,openWorkspaceRoute,demoHouse,isCurrent = () => true}) {
  const account = currentAuth()?.user?.id;
  const demo=!account && previewMode();
  if (!account && !demo) {
    show(null,'Уведомления','<p>Войдите, чтобы видеть отклики и решения по вашим тендерам.</p>'+link('login','Войти','btn primary'),'market');
    return;
  }
  show(null,'Уведомления','<section id="notifications-inbox" aria-label="Ваши уведомления"></section>','market');
  const host = document.querySelector('#notifications-inbox');
  if (!host) return;
  const valid = () => isCurrent() && currentAuth()?.user?.id === account && document.querySelector('#notifications-inbox') === host;
  let invitations=[], invitationError='', invitationBusy=new Set(), acceptedInvite=false;
  let rows = [], loading = false, loaded = false, hasMore = false, cursor, markingAll = false;
  let loadError = '', mutationError = '', status = '', retryAppend = false;
  const marking = new Set();

  const roleLink=row=>demo ? '#works?notice=role&'+new URLSearchParams({
    project:row.membership?row.tender_id:demoHouse,member:row.membership||'crm-demo-person-concrete'
  }) : '#team-project/'+encodeURIComponent(row.tender_id)+'?tab=people';
  let showCategories=false;
  let tab='all', filter='all', category='all';
  const categories={all:'Все категории',team:'Команда',bid:'Тендеры',task:'Задачи',photo:'Фотоотчёты',payment:'Оплаты',document:'Документы'};
  const categoryOf=row=>row.category || (/^(team_|specialty_)/.test(row.type)?'team':'bid');
  const refreshBadge=()=>syncNotificationBadge({force:true,enabled:badgeEnabled});
  function decisionKey(row) {return 'belkhi-response/'+account+'/'+row.id;}
  function decision(row) {
    if(row.answer || demo || row.type!=='team_invitation')return row.answer;
    try {return localStorage.getItem(decisionKey(row));} catch {return null;}
  }
  function entries() {
    const items=rows.map(row=>({...row,answer:decision(row)}));
    for(const invite of invitations.filter(item=>item.status==='pending')){
      const row=items.find(item=>invite.membership?item.id===invite.id:item.type==='team_invitation' && item.tender_id===invite.tender_id);
      if(row && (!invite.created_at || Date.parse(row.created_at)>=Date.parse(invite.created_at))) row.invite=invite;
      else items.push({id:'invite-'+invite.id,type:'team_invitation',title:'Приглашение в команду',body:invite.tender_title,created_at:invite.created_at,invite,synthetic:true,read_at:invite.seen});
    }
    return items.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  }
  function paint() {
    if (!valid()) return;
    const focused=host.contains(document.activeElement)?document.activeElement.closest('[data-view-key]')?.dataset.viewKey:null;
    const items=entries(), pending=items.filter(row=>row.invite);
    const visible=tab==='requests'?pending:items.filter(row=>
      (category==='all'||categoryOf(row)===category) && (filter==='all'||Boolean(row.read_at)===(filter==='read')));
    const now=new Date(), midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
    const yesterday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1).getTime();
    function destination(row){
      if(row.invite)return '';
      if(demo){
        if(row.membership || row.id==='demo-0')return roleLink(row);
        if(row.type==='new_bid')return '#apply/demo-2';
        const page={task:'rebar',date:'floor',photo:'photos',payment:'documents',document:'documents',team_invitation:'crew'}[row.type];
        return page?'#works?notice='+page:'';
      }
      if(!uuid.test(String(row.tender_id)))return '';
      const id=row.tender_id;
      if(row.type==='specialty_result')return '#works?team='+id;
      if(row.type==='specialty_request')return roleLink(row);
      if(row.type==='team_invitation')return row.answer==='declined'?'':'#team-project/'+id+'?tab=people';
      return '#'+(row.type==='team_joined'?'team-project/':row.type==='new_bid'?'offers/':'sent/')+id;
    }
    function rowHTML(row){
      const invite=row.invite, at=new Date(row.created_at);
      const time=Number.isFinite(+at)?(at>=yesterday?todayTime:absoluteDate).format(at):'';
      const target=destination(row);
      const tag=target?'a':'button';
      const answer=row.answer || (row.type==='bid_selected'?'accepted':row.type==='bid_declined'?'declined':'');
      const title=invite?.specialty?'Смена специальности':row.title;
      const mark=invite?(tab==='all'?'<span class="notice-chip pending">Нужен ответ</span>':''):answer?'<span class="notice-chip">'+(answer==='accepted'?'✓ Принято':'Отклонено')+'</span>':'';
      const expanded=invite && (tab==='requests'||row.synthetic);
      const details=expanded?`<span class="notification-body">${esc(invite.inviter_name || 'Руководитель')}</span>
        <span class="notice-project">${invite.image?`<img alt="" src="${esc(invite.image)}">`:''}${esc(invite.tender_title)}</span>
        ${invite.specialty?`<strong>${esc(invite.current||'Бетонщик')} → ${esc(invite.skill||'Маляр')}</strong><small>Только для этого объекта. Профиль останется без изменений.</small>`:''}`:
        `<span class="notification-body">${esc(row.body)}</span>`;
      return `<li class="notification-row ${invite?'team-incoming-invitation':''}" data-unread="${!row.read_at}">
        <${tag} ${target?'href="'+esc(target)+'"':'type="button"'} class="notification-item" data-notification-id="${esc(row.id)}" data-view-key="notification/${esc(row.id)}">
          ${!row.read_at?'<span class="notification-unread-dot"><span class="notification-sr-only">Непрочитано</span></span>':''}
          <span class="notification-event">${row.image?`<img alt="" src="${esc(row.image)}">`:eventIcon(row.type)}</span>
          <span class="notification-copy"><strong>${esc(title)}</strong>${details}${mark}${row.type==='specialty_result'?'<strong>Открыть команду →</strong>':''}</span>
          <time class="notification-time">${esc(time)}</time>
        </${tag}>
        ${expanded?`<div class="actions">${['accept','decline'].map(action=>`<button type="button" class="${action==='accept'?'primary':'secondary'}" data-team-invitation="${esc(invite.id)}" data-team-response="${action}" ${invitationBusy.has(invite.id)?'disabled':''}>${action==='accept'?(invite.specialty?'Подтвердить':'Принять'):'Отклонить'}</button>`).join('')}</div>`:''}
      </li>`;
    }
    const groups=[['Сегодня',row=>Date.parse(row.created_at)>=midnight],['Вчера',row=>Date.parse(row.created_at)>=yesterday&&Date.parse(row.created_at)<midnight],['Ранее',row=>!(Date.parse(row.created_at)>=yesterday)]].map(([label,test])=>{
      const group=visible.filter(test);
      return group.length?`<section class="notification-group"><h2>${label}</h2><ul class="notification-list">${group.map(rowHTML).join('')}</ul></section>`:'';
    }).join('');
    const choices=(name,options,value)=>Object.entries(options).map(([key,text])=>
      `<button type="button" data-inbox-filter="${name}" value="${key}" data-view-key="inbox-${name}-${key}" aria-pressed="${value===key}">${text}</button>`).join('');
    const empty=tab==='requests'?'Нет запросов для ответа':filter!=='all'||category!=='all'?'По фильтрам ничего не найдено':'Пока нет уведомлений';
    host.innerHTML=`${demo?'<small class="demo-notice">Демо · ответы видны только вам</small>':''}
      <div class="notice-tabs">
        <button data-tab-inbox="all" data-view-key="inbox-all" aria-pressed="${tab==='all'}">Все</button>
        <button data-tab-inbox="requests" data-view-key="inbox-requests" aria-pressed="${tab==='requests'}">Требуют ответа ${pending.length||''}</button>
      </div>
      ${tab==='all'?`<div class="notice-filters">
        <div role="group" aria-label="Прочтение">${choices('read',{all:'Все',unread:'Новые',read:'Прочитанные'},filter)}</div>
        <button type="button" data-category-toggle aria-label="Категории" aria-expanded="${showCategories}" aria-controls="notice-categories" data-active="${category!=='all'}" data-view-key="category-toggle">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18l-7 9v6l-4 2v-8z"/></svg>
        </button></div>
        <div id="notice-categories" role="group" aria-label="Категории" ${showCategories?'':'hidden'}>${choices('category',Object.fromEntries(Object.entries(categories).filter(([key])=>demo||['all','team','bid'].includes(key))),category)}</div>
        ${!showCategories&&category!=='all'?`<button class="notice-reset" data-inbox-filter="category" value="all">${categories[category]} ×</button>`:''}
      ${items.some(row=>!row.read_at)||hasMore?`<button class="notification-mark-all" data-action="mark-all" data-view-key="notifications-mark-all" ${markingAll?'disabled':''}>${markingAll?'Отмечаем…':'Прочитать все'}</button>`:''}`:''}
      <p class="notification-status" role="status">${esc(status || (loading?'Загружаем уведомления…':''))}</p>
      ${acceptedInvite?'<a class="btn secondary" href="#works" data-view-key="team-invitation-works">Открыть мои задачи</a>':''}
      ${loadError||invitationError?`<div class="notification-error" role="alert">${esc(loadError||invitationError)} <button data-action="retry-load">Повторить загрузку</button></div>`:''}
      ${mutationError?`<p class="notification-error" role="alert">${esc(mutationError)}</p>`:''}
      <div class="notification-results" aria-busy="${loading}">${groups}
      ${loaded&&!visible.length&&!loadError&&!invitationError?`<div class="notification-empty">${bell}<h2>${empty}</h2></div>`:''}</div>
      ${hasMore&&tab==='all'?`<div class="notification-pagination"><button data-action="load-more" data-view-key="notifications-more" ${loading?'disabled':''}>Показать ещё</button></div>`:''}`;
    if(focused) [...host.querySelectorAll('[data-view-key]')].find(node=>node.dataset.viewKey===focused)?.focus({preventScroll:true});
  }
  async function load(append = false) {
    if (loading || !valid()) return;
    if(demo){
      const history=demoRequests();
      rows=demoInbox().rows.filter(r=>!history.length||r.id!=='demo-0');
      invitations=demoInbox().invites.filter(r=>!history.length||(!r.membership && r.id!=='demo-0'));
      for(const r of history){
        rows.unshift({...r,type:'team_invitation',category:'team',title:'Смена специальности',body:r.tender_title+' · '+r.current+' → '+r.skill,answer:r.status==='pending'?null:r.status,read_at:r.status==='pending'?null:r.created_at});
        invitations.push(r);
      } loaded=true; paint(); return;
    }
    loading = true; loadError = ''; status = ''; retryAppend = append; paint();
    try {
      const [notificationResult,invitationResult,skills]=await Promise.allSettled([listNotifications({limit:30,...(append&&cursor?{before:cursor}:{})}),append?Promise.resolve(invitations):listTeamInvitations(),
        append?[]:import('./project-team-cloud.js?v=20261216-specialty').then(api=>api.specialties())]);
      if(!valid())return;
      if(invitationResult.status==='fulfilled'){invitations=invitationResult.value || [];invitationError='';}else invitationError='Не удалось загрузить приглашения. Проверьте подключение.';
      if(!append && skills.status==='fulfilled'){
        invitations=[...invitations.filter(i=>!i.membership),...skills.value.filter(r=>r.incoming && r.id).map(r=>({...r,specialty:true,status:'pending'}))];
      }else if(skills.status==='rejected')invitationError='Не удалось загрузить запросы специальности.';
      if(notificationResult.status==='rejected')throw notificationResult.reason;
      const batch=notificationResult.value;
      if (!valid()) return;
      const existing = new Set(append ? rows.map(row=>row.id) : []);
      rows = [...(append?rows:[]),...batch.filter(row=>!existing.has(row.id))];
      if (batch.length) cursor = batch.at(-1);
      hasMore = batch.length === 30; loaded = true;
    } catch {
      if (valid()) loadError = 'Не удалось загрузить уведомления. Проверьте подключение и попробуйте ещё раз.';
    } finally { loading = false; paint(); }
  }

  host.addEventListener('click',event=>{
    if(event.target.closest('[data-category-toggle]')){
      showCategories=!showCategories;paint();return;
    }
    const choice=event.target.closest('[data-inbox-filter]');
    if(choice){
      if(choice.dataset.inboxFilter==='read')filter=choice.value;
      else {category=choice.value;showCategories=false;}
      status='';paint();
      if(choice.dataset.inboxFilter==='category')host.querySelector('[data-category-toggle]')?.focus({preventScroll:true});
      return;
    }
    const switcher=event.target.closest('[data-tab-inbox]');
    if(switcher){tab=switcher.dataset.tabInbox;status='';paint();return;}
    const invitationButton=event.target.closest('[data-team-invitation]');
    if(invitationButton){
      const id=invitationButton.dataset.teamInvitation,accept=invitationButton.dataset.teamResponse==='accept';
      if(invitationBusy.has(id)||!invitations.some(item=>item.id===id&&item.status==='pending'))return;
      invitationBusy.add(id);invitationError='';paint();
      const item=entries().find(row=>row.invite?.id===id);
      const request=demo ? Promise.resolve({...item.invite,status:accept?'accepted':'declined'}) : item.invite.specialty
        ? import('./project-team-cloud.js?v=20261216-specialty').then(api=>api.specialties({mid:item.invite.membership,request_id:id,decision:accept}))
        : respondTeamInvitation(id,accept);
      void request.then(result=>{
        if(!valid())return;
        if(!result || result.id!==id || result.status!==(accept?'accepted':'declined'))throw Error('Не удалось подтвердить ответ сервера.');
        const stored=rows.find(row=>row.id===item.id);
        if(stored){
          stored.read_at ||= new Date().toISOString();
          stored.answer=result.status;
          if(!demo)try{localStorage.setItem(decisionKey(stored),result.status);}catch{}
        }
        invitations=invitations.map(invite=>invite.id===id?result:invite);
        if(demo && item.invite.specialty && !result.membership && accept){
          Object.assign(result,{membership:'crm-demo-person-concrete',tender_id:demoHouse,current:'Бетонщик',skill:'Маляр'});
        }
        if(demo && result.membership)storeDemo(result);
        if(demo)demoInbox().invites=invitations;
        acceptedInvite=accept&&!demo&&!item.invite.specialty;
        status=item.invite.specialty?(accept?'Смена специальности подтверждена.':'Запрос отклонён.'):accept?'Приглашение принято.':'Приглашение отклонено.';
        void refreshBadge();
        if(accept && item.invite.specialty){
          openWorkspaceRoute(roleLink(demo?result:item.invite),invitationButton);
        }
      }).catch(error=>{if(valid())invitationError=error.message||'Не удалось ответить. Попробуйте ещё раз.';}).finally(()=>{invitationBusy.delete(id);paint();});return;
    }

    const anchor = event.target.closest('[data-notification-id]');
    if (anchor) {
      const row = rows.find(item=>item.id===anchor.dataset.notificationId);
      if(row && tab==='all' && entries().some(item=>item.id===row.id && item.invite)){
        tab='requests'; status=''; paint();
        [...host.querySelectorAll('[data-notification-id]')].find(node=>node.dataset.notificationId===row.id)?.scrollIntoView({block:'center'});
      }
      if(!row){
        const invitation=invitations.find(i=>'invite-'+i.id===anchor.dataset.notificationId);
        if(invitation){invitation.seen=true;paint();}
        return;
      }
      if(!anchor.hash && row.answer==='declined' && row.type==='team_invitation'){
        status='Приглашение отклонено. Доступ к объекту не предоставлен.';paint();
      }
      if (row.read_at || marking.has(row.id)) return;
      marking.add(row.id);
      // Navigation stays with the shared workspace handler, which captures exact
      // scroll/focus state before following the original link.
      void (demo?Promise.resolve():markNotificationRead(row.id)).then(()=>{
        if (currentAuth()?.user?.id !== account) return;
        if (demo) row.read_at ||= new Date().toISOString();
        if (valid()) { row.read_at = new Date().toISOString(); mutationError = ''; paint(); }
        void syncNotificationBadge({force:true,enabled:badgeEnabled});
      }).catch(()=>{
        if (currentAuth()?.user?.id !== account) return;
        if (valid()) { mutationError = 'Не удалось отметить уведомление прочитанным. Нажмите на него ещё раз.'; paint(); }
        else notice?.('Не удалось отметить уведомление прочитанным. Попробуйте ещё раз в уведомлениях.');
      }).finally(()=>marking.delete(row.id));
      return;
    }
    const action = event.target.closest('button[data-action]')?.dataset.action;
    if (action === 'load-more') void load(true);
    else if (action === 'retry-load') void load(retryAppend);
    else if (action === 'mark-all' && !markingAll) {
      markingAll = true; mutationError = ''; status = ''; paint();
      void (demo?Promise.resolve():markAllNotificationsRead()).then(()=>{
        if (currentAuth()?.user?.id !== account) return;
        if (valid()) {
          const readAt = new Date().toISOString(); rows.forEach(row=>{row.read_at ||= readAt;});
          invitations.forEach(invite=>{invite.seen=true;});
          status = 'Все уведомления отмечены прочитанными.';
        }
        void syncNotificationBadge({force:true,enabled:badgeEnabled});
      }).catch(()=>{
        if (valid()) mutationError = 'Не удалось отметить уведомления прочитанными. Попробуйте ещё раз.';
      }).finally(()=>{markingAll = false;paint();});
    }
  });
  paint();
  await load();
  if (valid()) void syncNotificationBadge({force:true,enabled:badgeEnabled});
}
