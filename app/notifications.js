import {listTeamInvitations,respondTeamInvitation} from './project-team-cloud.js?v=20261206-team-link-1';
import {currentAuth} from './auth.js';
import {listNotifications, unreadNotificationCount, markNotificationRead, markAllNotificationsRead} from './notifications-api.js';

const bell = '<svg class="ui-icon notification-bell" aria-hidden="true" viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 20a2 2 0 0 0 4 0"/></svg>';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
let initialized = false, badgeEnabled = true, badgeAccount = '', badgeCount = null;
let badgeSequence = 0, lastAttempt = 0, inFlight;

function canShowBadge() {
  const page = location.hash.slice(1).split(/[/?]/)[0];
  return badgeEnabled && Boolean(currentAuth()?.user?.id) && document.body.dataset.surface === 'app'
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

export function initializeNotifications() {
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
  const path = type === 'new_bid'
    ? 'M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0ZM7 9h10M7 13h6'
    : type === 'bid_selected' ? 'M5 12l4 4L19 6' : 'M7 3h8l4 4v14H5V3h2Zm7 0v5h5M8 12h8M8 16h5';
  return '<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>';
}

export async function renderNotifications({show,esc,link,notice,isCurrent = () => true}) {
  const account = currentAuth()?.user?.id;
  if (!account) {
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

  function paint() {
    if (!valid()) return;
    const focused = host.contains(document.activeElement) ? document.activeElement.closest('[data-view-key]')?.dataset.viewKey : null;
    const now = new Date(), midnight = new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
    const tomorrow = new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
    const today = row => { const at = Date.parse(row.created_at); return at >= midnight && at < tomorrow; };
    const rowHTML = row => {
      const target = row.type === 'team_invitation' ? '#notifications' : uuid.test(String(row.tender_id)) ? '#' + (row.type === 'team_joined' ? 'team-project/' : row.type === 'new_bid' ? 'offers/' : 'sent/') + row.tender_id : '#market';
      const at = new Date(row.created_at), time = Number.isFinite(at.getTime()) ? (today(row) ? todayTime : absoluteDate).format(at) : '';
      return '<li class="notification-row" data-unread="'+!row.read_at+'">'+
        '<a class="notification-item" href="'+esc(target)+'" data-notification-id="'+esc(row.id)+'" data-view-key="notification/'+esc(row.id)+'">'+
        '<span class="notification-event notification-event-'+esc(row.type)+'">'+eventIcon(row.type)+'</span>'+
        '<span class="notification-copy"><strong>'+esc(row.title)+'</strong><span class="notification-body">'+esc(row.body)+'</span>'+
        (time?'<time class="notification-time" datetime="'+esc(row.created_at)+'">'+esc(time)+'</time>':'')+'</span>'+
        (!row.read_at?'<span class="notification-unread-dot"><span class="notification-sr-only">Непрочитано</span></span>':'')+'</a></li>';
    };
    const groups = [[true,'Сегодня'],[false,'Ранее']].map(([isToday,title]) => {
      const group = rows.filter(row=>today(row)===isToday);
      return group.length ? '<section class="notification-group" aria-labelledby="notification-group-'+(isToday?'today':'earlier')+'"><h2 id="notification-group-'+(isToday?'today':'earlier')+'">'+title+'</h2><ul class="notification-list">'+group.map(rowHTML).join('')+'</ul></section>' : '';
    }).join('');
    const invitationHTML='<section class="team-incoming-invitations" aria-label="Приглашения на объекты">'+invitations.filter(item=>item.status==='pending').map(item=>'<article class="team-incoming-invitation"><h2>Приглашение в команду</h2><p><strong>'+esc(item.inviter_name || 'Руководитель')+'</strong> приглашает вас на объект «'+esc(item.tender_title)+'».</p><p>После принятия вы увидите только назначенные вам задачи и сможете отправлять отчёты.</p><div class="actions"><button type="button" class="primary" data-team-invitation="'+esc(item.id)+'" data-team-response="accept" '+(invitationBusy.has(item.id)?'disabled':'')+'>Принять</button><button type="button" class="secondary" data-team-invitation="'+esc(item.id)+'" data-team-response="decline" '+(invitationBusy.has(item.id)?'disabled':'')+'>Отклонить</button></div></article>').join('')+(invitationError?'<p role="alert" class="notification-error">'+esc(invitationError)+'</p><button type="button" data-action="retry-load">Повторить загрузку приглашений</button>':'')+'</section>';
    host.innerHTML = invitationHTML + '<div class="notification-toolbar"><p>Приглашения, отклики и решения по тендерам.</p>'+
      (rows.length?'<button type="button" class="notification-mark-all" data-action="mark-all" data-view-key="notifications-mark-all" '+(markingAll?'disabled':'')+'>'+(markingAll?'Отмечаем…':'Прочитать все')+'</button>':'')+'</div>'+
      '<p class="notification-status" role="status">'+esc(status || (loading?'Загружаем уведомления…':''))+'</p>'+(acceptedInvite?'<a class="btn secondary" href="#works" data-view-key="team-invitation-works">Открыть мои задачи</a>':'')+
      (loadError?'<div class="notification-error" role="alert"><p>'+esc(loadError)+'</p><button type="button" data-action="retry-load" data-view-key="notifications-retry" '+(loading?'disabled':'')+'>Попробовать ещё раз</button></div>':'')+
      (mutationError?'<p class="notification-error" role="alert">'+esc(mutationError)+'</p>':'')+
      '<div class="notification-results" aria-busy="'+loading+'">'+groups+
      (loaded&&!rows.length&&!invitations.some(item=>item.status==='pending')&&!loadError?'<div class="notification-empty">'+bell+'<h2>Пока нет уведомлений</h2><p>Здесь появятся приглашения в команду, отклики и решения по тендерам.</p></div>':'')+'</div>'+
      (hasMore?'<div class="notification-pagination"><button type="button" data-action="load-more" data-view-key="notifications-more" '+(loading?'disabled':'')+'>'+(loading?'Загружаем…':'Показать ещё')+'</button></div>':'');
    if (focused) [...host.querySelectorAll('[data-view-key]')].find(node=>node.dataset.viewKey===focused)?.focus({preventScroll:true});
  }

  async function load(append = false) {
    if (loading || !valid()) return;
    loading = true; loadError = ''; status = ''; retryAppend = append; paint();
    try {
      const [notificationResult,invitationResult]=await Promise.allSettled([listNotifications({limit:30,...(append&&cursor?{before:cursor}:{})}),append?Promise.resolve(invitations):listTeamInvitations()]);
      if(!valid())return;
      if(invitationResult.status==='fulfilled'){invitations=invitationResult.value || [];invitationError='';}else invitationError='Не удалось загрузить приглашения. Проверьте подключение.';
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
    const invitationButton=event.target.closest('[data-team-invitation]');
    if(invitationButton){
      const id=invitationButton.dataset.teamInvitation,accept=invitationButton.dataset.teamResponse==='accept';
      if(invitationBusy.has(id)||!invitations.some(item=>item.id===id&&item.status==='pending'))return;
      invitationBusy.add(id);invitationError='';paint();
      void respondTeamInvitation(id,accept).then(result=>{
        if(!valid())return;
        if(!result || result.id!==id || result.status!==(accept?'accepted':'declined'))throw Error('Не удалось подтвердить ответ сервера.');
        invitations=invitations.map(item=>item.id===id?result:item);acceptedInvite=accept;status=accept?'Приглашение принято. Назначенные вам задачи появятся в разделе «Работы».':'Приглашение отклонено.';
        void syncNotificationBadge({force:true,enabled:badgeEnabled});
      }).catch(error=>{if(valid())invitationError=error.message||'Не удалось ответить. Попробуйте ещё раз.';}).finally(()=>{invitationBusy.delete(id);paint();});return;
    }

    const anchor = event.target.closest('[data-notification-id]');
    if (anchor) {
      const row = rows.find(item=>item.id===anchor.dataset.notificationId);
      if (!row || row.read_at || marking.has(row.id)) return;
      marking.add(row.id);
      // Navigation stays with the shared workspace handler, which captures exact
      // scroll/focus state before following the original link.
      void markNotificationRead(row.id).then(()=>{
        if (currentAuth()?.user?.id !== account) return;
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
      void markAllNotificationsRead().then(()=>{
        if (currentAuth()?.user?.id !== account) return;
        if (valid()) {
          const readAt = new Date().toISOString(); rows.forEach(row=>{row.read_at ||= readAt;});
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
