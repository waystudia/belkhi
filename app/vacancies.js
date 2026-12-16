import {enhanceSelects} from './workspace-crm/modern-select.js?v=20261206-team-link-2';

const units=['в месяц','за смену','в час','за объект','за м²'];
const jobs=['Постоянная','Временная','Подработка','Вахта'];
const statuses={pending:'Отклик отправлен',accepted:'Отклик принят',declined:'Отклик отклонён'};
const pin='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg>';
const amount=row=>Number(row.pay)>0 ? Number(row.pay).toLocaleString('ru-RU')+' ₽ '+row.unit : 'По договорённости';
const mine=(row,ctx)=>Boolean(ctx.me && row.owner_id===ctx.me);
const myResponse=(row,ctx)=>ctx.data.applications.find(a=>a.applicant_id===ctx.me && a.vacancy_id===row.id);
const initials=name=>name.split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toLocaleUpperCase('ru');

function heading(row,ctx){
  const {esc}=ctx;
  const badge=!row.published?'Закрыта':mine(row,ctx)?'Ваша вакансия':statuses[myResponse(row,ctx)?.status];
  return `<span class="vacancy-monogram" aria-hidden="true">${esc(initials(row.company))}</span>
    <span class="vacancy-info">
      <strong>${esc(row.title)}</strong>
      <b>${esc(amount(row))}</b>
      <span>${esc(row.company)}</span>
      <span class="vacancy-location">${pin}${esc(row.city)} · ${esc(row.employment)}</span>
      ${badge?`<small class="vacancy-badge">${esc(badge)}</small>`:''}
    </span>`;
}

export function vacancyCard(row,ctx){
  return `<a class="vacancy-card" data-vacancy-id="${ctx.esc(row.id)}" href="#vacancy/${encodeURIComponent(row.id)}">${heading(row,ctx)}</a>`;
}

const phoneField=(value,esc)=>`<label>Телефон · необязательно
  <input type="tel" name="phone" maxlength="32" autocomplete="tel" value="${esc(value||'')}" placeholder="+7 (___) ___-__-__"></label>`;
const formError='<p class="vacancy-error" role="alert"></p>';
const submitButton=label=>formError+`<button class="primary" type="submit">${label}</button>`;

function bind(form,ctx,send){
  const button=form.querySelector('button[type=submit]');
  const error=form.querySelector('[role=alert]');
  form.onsubmit=async event=>{
    event.preventDefault();
    if(button.disabled)return;
    const values=Object.fromEntries([...new FormData(form)].map(([key,v])=>[key,v.trim()]));
    error.textContent='';
    if(values.phone && (!/^\+?[\d ()-]+$/.test(values.phone)||!/^\d{7,15}$/.test(values.phone.replace(/\D/g,'')))){
      form.elements.phone.focus();
      error.textContent='Проверьте телефон. Нужен номер из 7–15 цифр.';
      return;
    }
    const label=button.textContent;
    button.disabled=true;
    button.textContent='Сохраняем…';
    try{
      const next=await send(values);
      if(ctx.isCurrent())ctx.go(next);
    }catch(e){
      button.textContent=label;
      button.disabled=false;
      error.textContent=e.message||'Не удалось сохранить. Повторите попытку.';
    }
  };
}

function vacancyActions(row,ctx){
  const {link,me,data,esc,demo}=ctx;
  if(mine(row,ctx)){
    const count=data.applications.filter(a=>a.vacancy_id===row.id).length;
    return `${link('recruiting','Отклики · '+count,'btn primary')}
      ${link('edit-vacancy/'+row.id,'Изменить вакансию','btn secondary')}
      ${row.published?`<details class="vacancy-close"><summary>Закрыть вакансию</summary>
        <p>Вакансия исчезнет из поиска. Полученные отклики сохранятся.</p>
        <form data-close-vacancy>${submitButton('Подтвердить закрытие')}</form></details>`
        :`<form data-reopen-vacancy>${submitButton('Открыть вакансию снова')}</form>`}`;
  }
  if(myResponse(row,ctx))return link('recruiting?box=sent','Мои отклики','btn secondary');
  if(!row.published)return '<p>Приём откликов завершён.</p>';
  if(!data.resumes.some(r=>r.id===me && r.published)){
    return '<p>Чтобы откликнуться, опубликуйте своё резюме.</p>'+link('my-resume','Оформить резюме','btn primary');
  }
  return `<details class="vacancy-apply">
    <summary class="btn primary"><span>Откликнуться</span><span>Свернуть отклик</span></summary>
    <form data-apply-vacancy>
      <label>Сообщение · необязательно
        <textarea name="message" rows="3" maxlength="1500" placeholder="Например, когда сможете приступить"></textarea>
      </label>
      ${phoneField('',esc)}
      <small>${demo?'Демо · отклик сохранится только в этом браузере.':'Работодатель получит ваше резюме, сообщение и указанный номер.'}</small>
      ${submitButton('Отправить отклик')}
    </form>
  </details>`;
}

export function renderVacancy(row,ctx){
  const {esc,show,link,screen}=ctx;
  if(!row || (!row.published && !mine(row,ctx))){
    show(null,'Вакансия','<p>Вакансия недоступна.</p>'+link('vacancies','К вакансиям'),'vacancies');
    return;
  }
  const phone=String(row.phone||'').replace(/[^+\d]/g,'');
  show(null,'Вакансия',`<section class="vacancy-view">
    <div class="vacancy-profile">${heading(row,ctx)}</div>
    <div class="vacancy-skill"><span>Специальность</span><strong>${esc(row.skill)}</strong></div>
    <h2>Работа и условия</h2>
    <p class="vacancy-description">${esc(row.description)}</p>
    <div class="vacancy-actions">
      ${phone && !mine(row,ctx)?`<a class="btn secondary" href="tel:${phone}">Позвонить · ${esc(row.phone)}</a>`:''}
      ${vacancyActions(row,ctx)}
    </div>
  </section>`,'vacancies');
  const apply=screen.querySelector('[data-apply-vacancy]');
  if(apply)bind(apply,ctx,async values=>{
    await ctx.save('apply',{vacancy_id:row.id,...values});
    return 'recruiting?box=sent';
  });
  const visibility=screen.querySelector('[data-close-vacancy],[data-reopen-vacancy]');
  if(visibility)bind(visibility,ctx,async()=>{
    const {id,title,skill,city,company,description,pay,unit,employment}=row;
    await ctx.save('save_vacancy',{id,title,skill,city,company,description,pay,unit,employment,phone:row.phone||'',published:!row.published});
    return row.published?'recruiting':'vacancies';
  });
}

export function renderVacancyEditor(row,ctx){
  const {esc,show,screen,link,skills}=ctx;
  if(row && !mine(row,ctx)){
    show(null,'Вакансия','<p>Менять вакансию может только её автор.</p>'+link('vacancies','К вакансиям'),'vacancies');
    return;
  }
  const value=name=>esc(row?.[name]??'');
  const select=(name,label,options)=>`<label>${label}<select name="${name}" required aria-label="${label}">
    ${[...new Set([...options,row?.[name]])].filter(Boolean).map(option=>
      `<option value="${esc(option)}" ${row?.[name]===option?'selected':''}>${esc(option)}</option>`).join('')}
  </select></label>`;
  show(null,row?'Изменить вакансию':'Новая вакансия',`<form id="vacancy-form">
    <label>Название вакансии<input name="title" value="${value('title')}" maxlength="120" placeholder="Например, маляр в бригаду" required></label>
    <label>Специальность<input name="skill" value="${value('skill')}" list="vacancy-skills" maxlength="120" placeholder="Маляр" required></label>
    <datalist id="vacancy-skills">${skills.map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist>
    <div class="vacancy-pair">
      <label>Город<input name="city" value="${esc(row?.city??ctx.profile?.city??'')}" maxlength="100" placeholder="Грозный" required></label>
      ${select('employment','Занятость',jobs)}
    </div>
    <div class="vacancy-pair">
      <label>Оплата, ₽<input name="pay" inputmode="decimal" value="${value('pay')}" maxlength="15" placeholder="80 000" required></label>
      ${select('unit','Период или объём',units)}
    </div>
    <small>Укажите 0, если оплата по договорённости.</small>
    <label>Работа и условия<textarea name="description" rows="4" maxlength="3000" placeholder="Задачи, график и требования к опыту" required>${value('description')}</textarea></label>
    <label>Работодатель<input name="company" value="${esc(row?.company??ctx.displayName??'')}" maxlength="120" placeholder="Имя или компания" required></label>
    ${phoneField(row?.phone,esc)}
    <small>${ctx.demo?'Демо · изменения сохраняются только в этом браузере.':'Если указать телефон, он будет виден в опубликованной вакансии.'}</small>
    ${submitButton(row?'Сохранить изменения':'Опубликовать вакансию')}
  </form>`,row?'vacancy/'+row.id:'vacancies');
  const form=screen.querySelector('#vacancy-form');
  enhanceSelects(form);
  bind(form,ctx,async values=>{
    const pay=values.pay.replace(/\s/g,'').replace(',','.');
    if(!/^\d+(\.\d{1,2})?$/.test(pay) || Number(pay)>1e11){
      form.elements.pay.focus();
      throw Error('Проверьте сумму. Укажите рубли и до двух знаков после запятой.');
    }
    if(Object.entries(values).some(([key,v])=>!v && key!=='phone'))throw Error('Заполните все обязательные поля.');
    const saved=await ctx.save('save_vacancy',{...(row?{id:row.id}:{}),...values,pay:Number(pay),published:row?.published??true});
    return 'vacancy/'+saved.id;
  });
}
