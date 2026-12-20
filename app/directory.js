import {estimateLink,renderEstimate} from './estimates.js?v=20261220-tender';
import {directoryRequest} from './directory-data.js?v=20261216-jobs';
import {resumeCard,renderResume,renderResumeEditor} from './resumes.js?v=20261216-jobs';
import {vacancyCard,renderVacancy,renderVacancyEditor} from './vacancies.js?v=20261216-jobs';
import {icon} from './icons.js?v=20261109-2';
import {replaceWorkspaceParams,workspaceState} from './workspace-nav.js?v=20261202-1';
import {enhanceSelects} from './workspace-crm/modern-select.js?v=20261206-team-link-2';

export const directoryPages=['estimate','pricebook','specialists','resume','my-resume','vacancies','vacancy','new-vacancy','edit-vacancy','offer-job','recruiting'];
const clean=text=>String(text||'').trim().toLowerCase().replaceAll('ё','е');
// The account editor uses work categories, while people search by profession.
const searchTerms=[
  ['отделочные работы','отделочник','отделка'],
  ['электромонтаж','электрик','электромонтажник'],
  ['кровля','кровельщик'],['бетонщик','фундамент'],
  ['покраска','маляр'],['кладка кирпича','каменщик']
];
function searchable(fields){
  const text=clean(fields.join(' '));
  return [text,...searchTerms.filter(group=>group.some(term=>text.includes(term))).flat()].join(' ');
}
const amount=value=>Number(value)?Number(value).toLocaleString('ru-RU')+' ₽':'По договорённости';
const path=(type,id)=>type+'/'+encodeURIComponent(id);
const messages=ctx=>[...ctx.data.applications,...ctx.data.offers].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
const incoming=(m,ctx)=>(m.recipient_id||m.owner_id)===ctx.me;

export function directoryTabs(active){
  return '<nav class="directory-tabs" aria-label="Разделы поиска">'+[['specialists','Специалисты'],['vacancies','Вакансии'],['market?view=grid','Тендеры']]
    .map(([href,title])=>`<a href="#${href}" ${href===active?'aria-current="page"':''}>${title}</a>`).join('')+'</nav>';
}
function searchPage(ctx,page,params){
  const people=page==='specialists';
  const {esc,screen,show,link,data}=ctx;
  const rows=(people?data.resumes:data.vacancies).filter(row=>row.published);
  const options=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru')).map(value=>`<option value="${esc(value)}">${esc(value)}</option>`).join('');
  const pending=messages(ctx).filter(m=>needsResponse(m,ctx)).length;
  const mine=people?'my-resume':'new-vacancy';
  const myLink=people?'Моё резюме':'Создать вакансию';
  show(null,people?'Найти мастера':'Вакансии',`
    ${directoryTabs(page)}
    <div class="dir-query">
      <label>${icon('search')}<input type="search" id="directory-query" maxlength="100" aria-label="Поиск по ${people?'резюме':'вакансиям'}" placeholder="${people?'Имя, специальность, город':'Вакансия, компания, город'}" autocomplete="off"></label>
      <button data-directory-filter aria-label="Фильтры поиска" aria-haspopup="dialog">${icon('filter')}</button>
    </div>
    <dialog class="dir-filter" aria-labelledby="dir-filter-title">
      <form id="directory-filter">
        <div><h2 id="dir-filter-title">Фильтры</h2><button type="button" aria-label="Закрыть" data-dismiss>×</button></div>
        <label>Город<select name="city"><option value="">Все города</option>${options(rows.map(r=>r.city))}</select></label>
        <label>Специальность<select name="skill"><option value="">Все специальности</option>${options(rows.flatMap(r=>people?r.skills:[r.skill]))}</select></label>
        ${people?`<label>Стаж<select name="years"><option value="">Любой опыт</option><option value="1">От 1 года</option><option value="3">От 3 лет</option><option value="5">От 5 лет</option><option value="10">От 10 лет</option></select></label>
          <label class="dir-check"><input type="checkbox" name="available">Только свободные</label>`:
          `<label>Занятость<select name="employment"><option value="">Любая</option>${options(rows.map(r=>r.employment))}</select></label>
          <label>Вид оплаты<select name="unit"><option value="">Любой</option>${options(rows.map(r=>r.unit))}</select></label>
          <label>Оплата от, ₽<input type="number" min="0" max="100000000000" inputmode="numeric" name="pay" placeholder="Любая сумма"></label>`}
        <div><button type="button" class="secondary" data-reset>Сбросить</button><button type="submit" class="primary">Показать</button></div>
      </form>
    </dialog>
    <div class="dir-chips"></div>
    <div class="dir-results"></div>
    <footer class="dir-bottom"></footer>
    <div class="dir-more">${people?link(mine,myLink,'btn secondary'):''}${link('recruiting','Отклики и предложения','btn secondary')}</div>
    ${ctx.demo?'<p class="dir-note">Демо · данные сохраняются в этом браузере</p>':''}`);
  const heading=screen.querySelector(':scope > h1');
  heading.innerHTML=`<span>${heading.textContent}</span><a href="#recruiting" aria-label="Мои вакансии, резюме и отклики">${icon('folder')} Мои${pending?' · '+pending:''}</a>`;
  const form=screen.querySelector('#directory-filter'),modal=form.closest('dialog');
  const search=screen.querySelector('#directory-query'),results=screen.querySelector('.dir-results');
  const chips=screen.querySelector('.dir-chips'),footer=screen.querySelector('.dir-bottom');
  const keys=people?['city','skill','years','available']:['city','skill','employment','pay','unit'];
  const field=key=>form.elements.namedItem(key);
  search.value=(params.get('q')||'').slice(0,100);
  function resetFields(){
    for(const key of keys){
      const f=field(key);
      if(f.type==='checkbox')f.checked=params.has(key);
      else f.value=params.get(key)||'';
    }
  }
  resetFields();
  enhanceSelects(form);
  // Keep the action linked to a visible card as the first result scrolls away.
  let visibleCards;
  function selectCard(card){
    results.querySelector('.is-selected')?.classList.remove('is-selected');
    card.classList.add('is-selected');
    footer.innerHTML=link(path('resume',card.dataset.resumeId),'Открыть профиль','btn primary wide');
    footer.firstElementChild.setAttribute('aria-label','Открыть профиль · '+card.querySelector('strong').textContent);
  }
  function draw(){
    visibleCards?.disconnect();
    const tokens=clean(search.value).split(/\s+/);
    const matches=rows.filter(row=>{
      if(params.get('city')&&row.city!==params.get('city'))return false;
      if(params.get('skill')&&!(people?row.skills:[row.skill]).includes(params.get('skill')))return false;
      if(people){
        if(params.has('available')&&!row.available)return false;
        if(params.get('years')&&!(Number(row.years)>=Number(params.get('years'))))return false;
      }else{
        if(params.get('employment')&&row.employment!==params.get('employment'))return false;
        if(params.get('unit')&&row.unit!==params.get('unit'))return false;
        if(Number(row.pay)<Number(params.get('pay')))return false;
      }
      const text=searchable([row.city,...(people?[row.name,row.type,...row.skills,...row.services.map(s=>s.name)]:[row.title,row.company,row.skill,row.employment,row.description])]);
      return tokens.every(token=>text.includes(token));
    });
    const tags={available:'Свободны',years:'Стаж от '+params.get('years')+(params.get('years')==='1'?' года':' лет'),pay:'От '+amount(params.get('pay'))};
    chips.innerHTML=keys.filter(k=>params.has(k)).map(k=>`<button data-clear-filter="${k}">${esc(tags[k]||params.get(k))} <span aria-hidden="true">×</span></button>`).join('');
    results.innerHTML=matches.map(row=>people?resumeCard(row,ctx):vacancyCard(row,ctx)).join('')||
      `<section class="dir-empty"><h2>${rows.length?'Ничего не найдено':people?'Пока нет резюме':'Пока нет вакансий'}</h2>${rows.length?'<button class="secondary" data-clear-search>Сбросить поиск</button>':''}</section>`;
    if(people&&matches.length){
      const cards=[...results.querySelectorAll('.resume-card')];
      const focus=workspaceState()?.focus;
      selectCard(cards.find(card=>card.getAttribute('href')===focus)||cards[0]);
      const observer=new IntersectionObserver(entries=>{
        if(!results.isConnected||observer!==visibleCards){observer.disconnect();return;}
        const bounds=entries[0].rootBounds;
        if(!bounds)return;
        const visible=card=>{
          const rect=card.getBoundingClientRect();
          return rect.bottom>bounds.top+rect.height/2&&rect.top<bounds.bottom-rect.height/2;
        };
        if(visible(results.querySelector('.is-selected')))return;
        const next=cards.find(visible);
        if(next)selectCard(next);
      },{rootMargin:'-56px 0px -110px',threshold:0.5});
      visibleCards=observer;
      for(const card of cards)observer.observe(card);
    }else footer.innerHTML=link(mine,myLink,'btn primary wide');
  }
  function update(){
    replaceWorkspaceParams(params);
    draw();
  }
  search.oninput=()=>{
    if(search.value.trim())params.set('q',search.value);else params.delete('q');
    update();
  };
  screen.querySelector('[data-directory-filter]').onclick=()=>{
    resetFields();
    enhanceSelects(form);
    modal.showModal();
  };
  form.querySelector('[data-dismiss]').onclick=()=>modal.close();
  form.querySelector('[data-reset]').onclick=()=>{for(const key of keys)params.delete(key);modal.close();update();};
  form.onsubmit=e=>{
    e.preventDefault();
    const selected=new FormData(form);
    for(const k of keys)if(selected.get(k))params.set(k,selected.get(k));else params.delete(k);
    modal.close();update();
  };
  chips.onclick=e=>{
    const button=e.target.closest('button');
    if(button){params.delete(button.dataset.clearFilter);update();}
  };
  results.onclick=e=>{
    if(e.target.closest('[data-clear-search]')){
      search.value='';params=new URLSearchParams();update();return;
    }
  };
  draw();
  return ()=>visibleCards?.disconnect();
}

function offerPage(row,ctx){
  const {esc,show,screen}=ctx;
  if(!row?.published||row.id===ctx.me)throw Error('Это резюме недоступно для предложений.');
  const services=row.services.map((s,i)=>`<label class="dir-check"><input type="checkbox" name="work" value="${i}">${esc(s.name)}</label>`).join('');
  show(null,'Предложить работу',`<div class="directory-offer">${resumeCard(row,ctx)}
    <form id="offer-form" class="dir-form">
      <label>Название работы<input name="title" maxlength="120" required placeholder="Отделка квартиры"></label>
      <label>Город<input name="city" maxlength="100" required value="${esc(row.city)}"></label>
      ${services?`<fieldset><legend>Виды работ</legend>${services}</fieldset>`:''}
      <label>Описание и объём<textarea rows="2" name="description" maxlength="1500" placeholder="Например, уложить 60 м² пола"></textarea></label>
      <div class="dir-pair"><label>Бюджет, ₽<input name="pay" type="number" min="0" max="100000000000" inputmode="numeric" placeholder="120 000" required></label>
      <label>Срок<input name="period" maxlength="80" placeholder="14 дней" required></label></div>
      <label>Телефон для связи · необязательно<input name="phone" type="tel" autocomplete="tel" maxlength="32" placeholder="+7"></label>
      <small>${ctx.demo?'Демо · предложение останется в этом браузере.':'Предложение и телефон увидит только выбранный специалист.'}</small>
      <p role="alert"></p>
      <button class="primary wide">Отправить предложение</button>
    </form></div>`,path('resume',row.id));
  const form=screen.querySelector('#offer-form');
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('button'),error=form.querySelector('[role=alert]');
    if(submit.disabled)return;
    const values=new FormData(form),value=k=>String(values.get(k)||'').trim();
    const description=[...values.getAll('work').map(i=>row.services[i].name),value('description')].filter(Boolean).join('\n');
    if(description.length>3000){error.textContent='Сократите список работ или описание.';return;}
    if(!value('title')||!value('period')||!value('city')){error.textContent='Укажите название работы, город и срок.';return;}
    if(value('phone')&&(!/^\+?[\d ()-]+$/.test(value('phone'))||!/^\d{7,15}$/.test(value('phone').replace(/\D/g,'')))){error.textContent='Проверьте номер телефона.';return;}
    submit.disabled=true;
    try{
      await ctx.save('offer',{recipient_id:row.id,title:value('title'),city:value('city'),description,pay:Number(value('pay')),period:value('period'),phone:value('phone')});
      ctx.go('recruiting?box=sent');
    }catch(err){error.textContent=err.message;submit.disabled=false;}
  };
}

function needsResponse(m,ctx){
  if(!m.quote)return incoming(m,ctx)&&m.status==='pending';
  if(m.quote.state==='review')return ctx.me===(m.owner_id||m.sender_id);
  return m.quote.state==='changes'&&ctx.me===(m.applicant_id||m.recipient_id);
}

function recruiting(ctx,params){
  const {esc,link,me,data,screen,show}=ctx;
  const mine=data.resumes.find(r=>r.id===me);
  const own=data.vacancies.filter(r=>r.owner_id===me);
  const all=messages(ctx);
  const waiting=all.filter(m=>needsResponse(m,ctx));
  const sent=params.has('box')?params.get('box')==='sent':waiting.length>0&&waiting.every(m=>!incoming(m,ctx));
  const items=all.filter(m=>incoming(m,ctx)!==sent);
  function card(m){
    const application=Boolean(m.vacancy_id);
    const person=application?m.applicant_name:sent?m.recipient_name:m.sender_name;
    const profile=application?m.applicant_id:m.recipient_id;
    const state=m.quote?'Смета № '+m.quote.revision:{accepted:'Принято',declined:'Отклонено',pending:sent?'Ожидает ответа':'Нужен ответ'}[m.status];
    const phone=String(m.phone||'').replace(/[^+\d]/g,'');
    const vacancy=data.vacancies.find(v=>v.id===m.vacancy_id);
    return `<article class="dir-message">
      <small>${application?'Отклик':'Предложение'} · ${state}</small>
      <h3>${esc(m.vacancy_title||m.title)}</h3>
      <strong>${esc(person)}</strong>
      ${application?'':`<p>${esc(m.city)} · ${amount(m.pay)} · ${esc(m.period)}</p>`}
      <p>${esc(m.message||m.description||'')}</p>
      <div class="dir-links">
        ${vacancy?link(path('vacancy',vacancy.id),'Вакансия','dir-link'):''}
        ${data.resumes.some(r=>r.id===profile)&&profile!==me?link(path('resume',profile),'Резюме','dir-link'):''}
        ${!sent&&phone?`<a href="tel:${phone}">Позвонить</a>`:''}
      </div>
      ${!sent&&m.status==='pending'?`<div class="dir-pair" data-response="${esc(m.id)}">
        <button class="primary" value="accepted">Принять</button><button class="secondary" value="declined">Отклонить</button>
      </div><p role="alert"></p>`:''}
      ${estimateLink(m,ctx)}
    </article>`;
  }
  show(null,'Мои объявления',`<section class="dir-hub">
    <div class="dir-pair">${link('my-resume',mine?'Моё резюме':'Создать резюме','btn secondary')}${link('new-vacancy','Новая вакансия','btn primary')}</div>
    ${link('pricebook','Шаблоны смет и расценки','btn secondary')}
    ${mine?`<small>Резюме · ${mine.published?'В поиске':'Скрыто'}</small>`:''}
    ${own.length?`<h2>Мои вакансии</h2>${own.map(r=>vacancyCard(r,ctx)).join('')}`:''}
    <h2>Отклики и предложения</h2>
    <nav class="directory-tabs">${[['in','Входящие'],['sent','Отправленные']].map(([key,title])=>
      `<a href="#recruiting?box=${key}" ${(key==='sent')===sent?'aria-current="page"':''}>${title} · ${all.filter(m=>incoming(m,ctx)===(key==='in')).length}</a>`).join('')}</nav>
    ${items.map(card).join('') || `<p class="dir-note">${sent?'Вы пока не отправляли отклики или предложения.':'Здесь появятся предложения работы и отклики на ваши вакансии.'}</p>`}
    ${ctx.demo?`<details class="dir-persona"><summary>Демо · сменить пользователя</summary>${ctx.demoSelector()}</details>`:''}
  </section>`,'specialists');
  for(const pair of screen.querySelectorAll('[data-response]')){
    pair.onclick=async e=>{
      const button=e.target.closest('button');
      if(!button||button.disabled)return;
      const buttons=pair.querySelectorAll('button');
      buttons.forEach(b=>b.disabled=true);
      try{
        const result=await ctx.save('respond',{id:pair.dataset.response,status:button.value});
        if(!ctx.isCurrent())return;
        const m=items.find(m=>m.id===result.id);
        m.status=result.status;
        pair.closest('article').outerHTML=card(m);
      }catch(error){
        pair.nextElementSibling.textContent=error.message;
        buttons.forEach(b=>b.disabled=false);
      }
    };
  }
}

export async function renderDirectory(page,encodedId,params,ctx){
  const {show,esc,isCurrent}=ctx;
  const back=page==='estimate'||page==='pricebook'?'recruiting':page.includes('vacancy')?'vacancies':'specialists';
  try{
    const id=decodeURIComponent(encodedId||'');
    if(!ctx.demo)show(null,'Поиск','<p role="status">Загружаем объявления…</p>');
    ctx.save=(action,payload)=>directoryRequest(ctx,action,payload);
    ctx.data=await ctx.save('list');
    if(!isCurrent())return;
    if(page==='specialists'||page==='vacancies')return searchPage(ctx,page,params);
    if(page==='pricebook'||page==='estimate'){
      if(page==='estimate'&&!id)throw Error('Выберите предложение для сметы.');
      return await renderEstimate(ctx,page==='pricebook'?'':id,params);
    }
    if(page==='recruiting')return recruiting(ctx,params);
    if(page==='my-resume')return renderResumeEditor(ctx);
    if(page==='new-vacancy')return renderVacancyEditor(null,ctx);
    if(page==='edit-vacancy'||page==='vacancy'){
      const vacancy=ctx.data.vacancies.find(v=>v.id===id);
      if(!vacancy||page==='vacancy')return renderVacancy(vacancy,ctx);
      return renderVacancyEditor(vacancy,ctx);
    }
    let row=ctx.data.resumes.find(r=>r.id===id);
    if(page==='offer-job')return offerPage(row,ctx);
    if(!ctx.demo && row && id!==ctx.me)row=await ctx.save('resume',{id});
    if(isCurrent())renderResume(row,ctx);
  }catch(error){
    if(!isCurrent())return;
    show(null,'Поиск',`<p role="alert">${esc(error.message||'Не удалось загрузить объявления.')}</p><button class="secondary" data-directory-retry>Повторить</button>`,back);
    ctx.screen.querySelector('[data-directory-retry]').onclick=ctx.render;
  }
}
