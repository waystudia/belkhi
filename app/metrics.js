import {analyticsAllowed,guestId,version} from './privacy.js';
import {api,currentAuth,isOwner} from './auth.js';

const labels={
 login:'Вход',signup:'Регистрация',password:'Восстановление пароля',start:'Выбор роли',
 market:'Лента заказов',list:'Мои заказы',new:'Создание заказа',tender:'Карточка заказа',
 offers:'Отклики',estimate:'Сметы',works:'Объекты',tasks:'Задачи',team:'Команда',documents:'Документы',
 notifications:'Уведомления',account:'Профиль',specialists:'Специалисты',resume:'Резюме',vacancies:'Вакансии',
 vacancy:'Карточка вакансии',search:'Поиск',other:'Остальные страницы'
};
const groups={guest:'Гости',customer:'Заказчики',worker:'Исполнители',new:'Без выбранной роли'};
const details={queued:'Готовится',sent:'Принято SMTP',failed:'Ошибка отправки',verified:'Подтверждено'};
const map={forgot:'password','mail-recovery':'password','recover-code':'password','mail-signup':'signup',
 create:'new',project:'works',crm:'works',apply:'offers',sent:'offers',profile:'account',worker:'account',
 customer:'account','team-project':'tasks',crew:'team',join:'team','my-resume':'resume',pricebook:'estimate',
 'new-vacancy':'vacancies','edit-vacancy':'vacancies',recruiting:'vacancies','offer-job':'offers'};

export function observeVisits(screen){
  if(isOwner())return;
  let previous='';
  window.addEventListener('analytics-change',()=>{
    previous='';
    record(screen.dataset.page,location.hash||screen.dataset.page);
  });
  function record(page,key){
    if(!analyticsAllowed()||previous===key||!page||page.startsWith('admin'))return;
    previous=key;
    const section=page.startsWith('signup')?'signup':Object.hasOwn(map,page)?map[page]:Object.hasOwn(labels,page)?page:'other';
    void api('/belkhi-mail/visit',{method:'POST',body:{page:section,guest:currentAuth()?null:guestId(),consent:version}}).catch(()=>{});
  }
  const watched=new WeakSet();
  new MutationObserver(()=>{
    const page=screen.dataset.page;
    if(!page)return;
    const key=location.hash||page;
    if(!previous.startsWith(key+'::'))record(page,key);
    const frame=screen.querySelector('#crm-workspace');
    if(!frame||watched.has(frame))return;
    watched.add(frame);
    frame.addEventListener('load',()=>{
      const doc=frame.contentDocument;
      if(!doc?.body)return;
      const update=()=>{
        if(!frame.isConnected)return;
        const mode=doc.body.dataset.section;
        if(!mode)return;
        const view=({day:'tasks',tasks:'tasks',people:'team',team:'team',documents:'documents'})[mode]||'works';
        if(view==='works'&&previous===key)return;
        record(view,key+'::'+mode);
      };
      new MutationObserver(update).observe(doc.body,{attributes:true,attributeFilter:['data-section']});
      update();
    });
  }).observe(screen,{childList:true});
}

const num=n=>Number(n||0).toLocaleString('ru-RU');
const card=(label,n)=>'<div><dt>'+label+'</dt><dd>'+num(n)+'</dd></div>';
const row=(label,n)=>'<li><span>'+label+'</span><b>'+num(n)+'</b></li>';
const date=d=>new Date(d).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
export async function showMetrics(root,params,esc,isCurrent){
  const days=[1,7,30,90].includes(+params.get('days'))?+params.get('days'):7;
  const tab=['traffic','users','mail'].includes(params.get('tab'))?params.get('tab'):'traffic';
  const data=await api('/rest/v1/rpc/belkhi_metrics',{method:'POST',body:{p_days:days}});
  if(!isCurrent())return;
  const a=data.accounts,b=data.business;
  const max=Math.max(1,...data.trend.map(x=>x.views));
  const mail=(purpose,state)=>data.mail?.find(r=>r.purpose===purpose&&r.state===state)?.total||0;
  const group=(tab,title,body,note='')=>'<section data-metric="'+tab+'" class="ad-card"><h2>'+title+'</h2>'+body+(note?'<p class="ad-muted">'+note+'</p>':'')+'</section>';
  const list=rows=>'<ul class="metric-list">'+rows+'</ul>';
  root.innerHTML=`<div class="metrics">
   <nav class="metric-nav" aria-label="Данные">${Object.entries({traffic:'Просмотры',users:'Участники',mail:'Письма'}).map(([k,name])=>'<a '+(tab===k?'aria-current="page"':'')+' href="#admin?panel=metrics&tab='+k+'&days='+days+'">'+name+'</a>').join('')}</nav>
   <nav class="ad-tabs" aria-label="Период">${[1,7,30,90].map(d=>'<a class="ad-tab" '+(d===days?'aria-current="page"':'')+' href="#admin?panel=metrics&tab='+tab+'&days='+d+'">'+(d===1?'Сегодня':d+' дней')+'</a>').join('')}</nav>
   <div class="metrics-period">По Москве · включая сегодня <button class="ad-button">Обновить</button></div>
   <section class="ad-overview-summary" data-metric="traffic"><h2>Посещения за период</h2><dl>
   ${card('Просмотры',data.views)+card('Гостевые сессии',data.guests)+card('Активные аккаунты',data.active)+card('Входили в аккаунт',a.signed)}</dl>
   ${days>1?'<div class="metrics-chart">'+data.trend.map(r=>'<i style="height:'+Math.max(2,Math.round(r.views*100/max))+'%" title="'+r.day+' · '+num(r.views)+'"></i>').join('')+'</div><div class="metrics-period">'+data.trend[0].day+'<span>Максимум за день · '+num(max===1&&!data.views?0:max)+'</span></div>':''}
   <details><summary>По дням</summary>${list([...data.trend].reverse().map(r=>row(r.day,r.views)).join(''))}</details></section>
   <div class="metrics-grid">
   ${group('traffic','Кто смотрел',list(Object.entries(groups).map(([k,label])=>row(label,data.audience?.find(x=>x.audience===k)?.views)).join('')),'Просмотры по режиму в момент открытия. Гостевая сессия длится до закрытия вкладки. Администратор исключён.')}
   ${group('traffic','Просмотры страниц',list((data.pages||[]).map(r=>row(labels[r.section],r.views)).join('')||'<li>За этот период просмотров нет.</li>'),'С 23.12.2026 учитываются только открытия с разрешённой аналитикой. Считаем просмотры разделов без поисковых запросов и адресов страниц.')}
   ${group('users','Регистрация за период',list(row('Запросили регистрацию',a.started)+row('Подтвердили почту',a.confirmed)+row('Выбрали логин и роль',a.complete)),'Учитываются аккаунты, созданные за выбранные дни.')}
   ${group('users','Все подтверждённые аккаунты',list(row('Всего',a.total)+row('Заказчики',a.customers)+row('Исполнители',a.workers)+row('Роль не выбрана',a.other)),'По текущему рабочему режиму. Каждый аккаунт учтён один раз.')}
   ${group('users','Площадка за период',list(row('Новые тендеры',b.tenders)+row('Отклики',b.bids)+row('Выбран исполнитель',b.selected)+row('Закрытые объекты',b.closed)+row('Новые открытые вакансии',b.vacancies)+row('Новые доступные резюме',b.resumes)))}
   ${group('mail','Письма за период',['signup','recovery'].map(p=>'<h3>'+(p==='signup'?'Регистрация':'Восстановление пароля')+'</h3>'+list(Object.entries(details).map(([k,label])=>row(label,mail(p,k))).join(''))).join(''),'В этом месяце использовано '+num(data.monthUsed)+' из 900 отправок. Принято SMTP означает, что почтовый сервер принял письмо. Подтверждение фиксируется после ввода кода или перехода по ссылке.')}
   </div>
   ${group('mail','Последние события почты',data.recent?list(data.recent.map(r=>'<li><span>'+(r.purpose==='signup'?'Регистрация':'Смена пароля')+'<small>'+esc(r.recipient)+' · '+date(r.created_at)+'</small></span><b>'+details[r.state]+'</b></li>').join('')):'Писем за этот период пока нет.')}
  </div>`;
  for(const item of root.querySelectorAll('[data-metric]'))if(item.dataset.metric!==tab)item.remove();
  root.querySelector('button').onclick=()=>{if(isCurrent())void showMetrics(root,params,esc,isCurrent).catch(()=>{root.textContent='Не удалось обновить данные. Попробуйте позже.';});};
}
