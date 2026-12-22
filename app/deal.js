import {api,currentAuth} from './auth.js';
import {addReceipt,listFiles,mountFiles} from './deal-files.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const money=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
const types={materials:'Материалы',delivery:'Доставка',other:'Прочие расходы',extra:'Допработы'};
const roles={manager:'Руководитель',foreman:'Бригадир',worker:'Работник',customer:'Заказчик'};
const states={active:'В работе',review:'На приёмке',closed:'Объект закрыт'};
const wrap=(title,body,key,open=false)=>`<details data-part="${key}" ${open?'open':''}><summary>${title}</summary><div>${body}</div></details>`;
const option=(id,name,selected)=>`<option value="${esc(id)}" ${id===selected?'selected':''}>${esc(name)}</option>`;
const btn=(key,text,id='',primary=false)=>`<button type="button" class="${primary?'primary':'secondary'}" data-do="${key}" data-id="${esc(id)}">${text}</button>`;
const submit=text=>`<button type="submit" class="primary">${text}</button>`;
const reason=label=>`<label>${label}<textarea name="reason" maxlength="500" rows="2" required></textarea></label>`;
async function request(action,payload){
 const account=currentAuth()?.user?.id;
 if(!account)throw Error('Войдите в аккаунт.');
 const data=await api('/rest/v1/rpc/belkhi_deal',{method:'POST',body:{action,payload}});
 if(account!==currentAuth()?.user?.id)throw Error('Сменился аккаунт.');
 return data;
}
export async function dealLabels(){
 try{return currentAuth()?await request('labels',{}):{};}catch{return {};}
}
export const readDeal=id=>request('get',{tender_id:id});
export function crew(d,open=false){
 const who=d.team.find(m=>m.id===d.foreman);
 const manager=d.foreman===d.owner||!who;
 const roster=`<p><b>${esc(d.manager)}</b> · Руководитель${manager&&d.foreman?' · Принимает отчёты':''}</p>`+
  (who?`<p><b>${esc(who.name)}</b> · Бригадир · Принимает отчёты</p>`:'')+
  d.team.filter(m=>m.id!==d.foreman).map(m=>`<p>${esc(m.name)} · Работник</p>`).join('');
 const selection=d.role==='manager'&&d.status==='active'?`<form data-do="foreman"><label>Кто проверяет отчёты<select name="member">${option(d.owner,'Я · Руководитель',d.foreman)}${d.team.map(m=>option(m.id,m.name+' · Бригадир',d.foreman)).join('')}</select></label>${submit(d.foreman?'Сохранить выбор':'Включить проверку')}</form>`:'';
 return wrap('Команда и проверка отчётов',roster+(!d.foreman?'<small>Отчёты засчитываются сразу.</small>':'')+selection,'crew',open);
}
function evaluations(d){
 return d.reports.filter(r=>r.status==='pending').map(r=>`<article><b>${esc(r.name)}</b><p>${esc(r.text)}</p>
  ${r.photo?`<img alt="Фото отчёта" loading="lazy" src="${esc(r.photo)}">`:''}
  ${r.canReview?btn('accept','Принять работу',r.id,true)+wrap('На доработку',`<form data-do="return" data-id="${r.id}">${reason('Что исправить')}${submit('Вернуть работнику')}</form>`,'return-'+r.id):'<small>На проверке у руководителя</small>'}</article>`).join('');
}
function editor(d,plan){
 const locked=q=>d.protected?.includes(q?.id);
 const form=(s,q)=>`<form data-do="${q?'assign':'create'}" data-id="${esc(q?.id)}">
  <input type="hidden" name="stage" value="${esc(s.id)}">
  <label>Задача<input name="name" ${locked(q)?'readonly':''} maxlength="120" value="${esc(q?.name)}" required></label>
  <label>Кто выполняет<select name="member">${option(d.owner,d.manager+' · Руководитель',q?.assignee)}${d.team.map(m=>option(m.id,m.name,q?.assignee)).join('')}</select></label>
  <label>Срок<input type="date" name="due" value="${esc(q?.due)}"></label>
  ${!q?.count&&!locked(q)?`<label>Как сдавать<select name="type">${['Галочка','Фото','Текст','Количество'].map((type,i)=>option(type,['Отметка о выполнении','Фотоотчёт','Описание работ','Объём работ'][i],q?.type)).join('')}</select></label>
   <fieldset ${q?.type==='Количество'?'':'hidden disabled'}><label>Плановый объём<input required name="target" type="number" min="1" max="1000000000" value="${q?.target||''}"></label>
   <label>Единица<input required name="unit" maxlength="24" placeholder="м², м³, шт." value="${esc(q?.unit)}"></label></fieldset>`:`<small>Принято ${q.count||0} из ${q.target||1} ${esc(q.unit)}</small>`}
  ${submit(q?'Сохранить назначение':'Создать задачу')}</form>`;
 const rows=plan.map(s=>`<b>${esc(s.name)}</b>`+s.tasks.map(q=>{
  const status=q.done?'Выполнено':d.reports.some(r=>r.task===q.id&&r.status==='pending')?'На проверке':'';
  const holder=q.assignee?d.team.find(m=>m.id===q.assignee)?.name||'Сотрудник недоступен':d.manager;
  const title=esc(q.name)+'<small>'+esc(holder)+(q.due?' · '+esc(q.due.split('-').reverse().join('.')):'')+'</small>';
  return status?`<p>${title} · ${status}</p>`:wrap(title,form(s,q),'edit-'+esc(q.id));
 }).join('')+wrap('＋ Задача',form(s),'create-'+esc(s.id))).join('');
 return rows?wrap('Назначить или изменить задачу',rows,'plan',d.role==='foreman'):'';
}
function finances(d){
 const expenses=d.expenses;
 const sum=test=>expenses.filter(test).reduce((a,e)=>a+Math.round(e.amount*100),0)/100;
 const extra=sum(e=>e.status==='approved'),pending=sum(e=>e.status==='pending'),cost=sum(e=>e.status==='recorded');
 const amount=(label,n)=>`<div><dt>${label}</dt><dd>${money(n)}</dd></div>`;
 const form=d.status==='active'?`<form data-do="expense">
   <label>Категория<select name="kind">${Object.entries(types).filter(([k])=>k!=='extra'||(!d.internal&&d.role==='manager')).map(([k,v])=>option(k,v)).join('')}</select></label>
   <label>Назначение<input name="purpose" maxlength="200" required placeholder="Например, 20 м³ песка"></label>
   <label>Сумма, ₽<input name="amount" type="number" step="0.01" min="0.01" max="999999999999.99" inputmode="decimal" required></label>
   <label>Причина или примечание<textarea name="reason" rows="2" maxlength="500"></textarea></label>
   <label>Чек или фото · по желанию<input name="upload" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>
   <label>Или документ объекта<select name="file"><option value="">Не выбран</option></select></label>
   <small>Закупки учитываются отдельно от цены работ.</small>${submit('Записать расход')}</form>`:'';
 const list=expenses.map(e=>`<article><small>${types[e.kind]} · ${({recorded:'Учтено',pending:'Ждёт решения',approved:'Согласовано',rejected:'Отклонено'})[e.status]}</small><b>${esc(e.purpose)} · ${money(e.amount)}</b>
   ${e.reason?'<p>'+esc(e.reason)+'</p>':''}${e.file?'<small>Документ · '+esc(e.file)+'</small>':''}
   ${e.status==='pending'&&d.role==='customer'?btn('approve','Согласовать доплату',e.id,true)+btn('reject','Отклонить',e.id):''}</article>`).join('');
 const totals=d.internal?`<dl>${amount('Закупки и расходы',cost)}</dl>`:`<dl>${amount(d.quote==='approved'?'По договору':'По отклику',d.contract)}${amount('Согласовано сверх',extra)}${amount('Закупки и расходы',cost)}${amount('Всего по объекту',Number(d.contract)+extra+cost)}</dl>`;
 return wrap((d.internal?'Расходы':'Расходы и доплаты')+(pending?' · ждут решения '+money(pending):''),totals+(pending?'<small>До согласования доплата в итог не входит.</small>':'')+(form?wrap('＋ Добавить расход',form,'expense'):'')+list,'budget',!!pending);
}
function acceptance(d){
 if(d.internal){
  if(d.status==='closed')return '<p>Объект закрыт руководителем.</p>';
  return d.total&&d.done===d.total?wrap('Завершить объект',btn('close','Подтвердить закрытие','',true),'close'):'';
 }
 if(d.status==='closed')return '<p>Работы приняты заказчиком.</p>';
 if(d.status==='review')return d.role==='customer'?`<article><b>Приёмка объекта · ${d.done} из ${d.total} задач</b><p>Проверьте журнал, документы и суммы перед закрытием.</p>${btn('close','Принять работы и закрыть объект','',true)}${wrap('Вернуть на доработку',`<form data-do="reopen">${reason('Что нужно исправить')}${submit('Вернуть исполнителю')}</form>`,'reopen')}</article>`:'<p>Ожидаем решения заказчика</p>';
 if(d.role!=='manager')return '';
 if(d.total&&d.done===d.total){
  if(d.expenses.some(e=>e.status==='pending')||['review','changes'].includes(d.quote))return '<p>Перед сдачей согласуйте смету и доплаты.</p>';
  return btn('review','Сдать объект заказчику','',true);
 }
 return '';
}
export function attachDeal(root,t,role,{plan=t.plan||[],initial,refresh,files=true}={}){
 const id=t.id,full=['manager','customer'].includes(role);
 if(!t.cloud){
  if(!t.manual&&full)root.innerHTML=`<a class="btn secondary" href="#estimate/tender-${encodeURIComponent(id)}">Смета и договор</a>`;
  return;
 }
 root.innerHTML='<section class="deal-panel"></section>'+(full&&files?'<div data-deal-files></div>':'');
 const panel=root.firstElementChild;
 if(full&&files)void mountFiles(root.lastElementChild,id,role,undefined,t.internal);
 let data,busy=false;
 async function draw(next){
  const d=next||await readDeal(id);
  if(!root.isConnected)return;
  data=d;
  const open=new Set([...panel.querySelectorAll('details[open]')].map(e=>e.dataset.part));
  const live=d.status==='active',activeManager=['manager','foreman'].includes(d.role);
  panel.innerHTML=`<div class="deal-bar"><strong>${roles[d.role]}</strong><span>${states[d.status]}</span></div>
    ${live&&d.role==='manager'&&d.internal?`<a class="btn secondary" data-invite-crew href="#works?team=${encodeURIComponent(id)}&invite=1">Пригласить сотрудника</a>`:''}
    ${full&&!d.internal?`<a class="btn secondary" href="#estimate/tender-${encodeURIComponent(id)}">Смета и договор${d.quote==='approved'?' · '+money(d.contract):''}</a>`:''}
    ${activeManager?evaluations(d):''}${crew(d)}
    ${live&&activeManager?editor(d,d.plan||plan):d.role==='foreman'?wrap('Результаты бригады',d.plan.flatMap(s=>s.tasks.map(q=>`<article><b>${esc(q.name)}</b><small>${esc(s.name)} · ${q.done?'Выполнено':'В работе'}</small></article>`)).join(''),'result',true):''}
    ${full?finances(d)+acceptance(d)+wrap('История объекта',d.events.map(e=>`<article><small>${new Date(e.at).toLocaleString('ru-RU')} · ${esc(e.who)}</small>${esc(e.note)}${e.revision?' · версия '+esc(e.revision)+' · '+money(e.price):''}</article>`).join('')||'Событий пока нет','history'):''}
    <output role="status"></output>`;
  for(const fold of panel.querySelectorAll('details'))if(open.has(fold.dataset.part)&&fold.dataset.part!=='expense')fold.open=true;
  const summary=document.querySelector('[data-deal-status]');
  if(summary)summary.remove();
  if(d.role==='manager'){
   root.dataset.state=d.status;
   const sub=document.querySelector('[data-subcontract]');
   if(sub){
    sub.querySelector('[data-hire]').hidden=!live;
    sub.hidden=!live&&!sub.querySelector('.tender-card');
   }
   const budget=document.querySelector('.crm-overview dd');
   if(budget&&d.quote==='approved')budget.textContent=money(d.contract);
   for(const node of document.querySelectorAll('.crm-plan [data-crm-task]')){
    const locked=d.protected?.includes(node.dataset.crmTask);
    if(locked){
      node.querySelector('[data-rename]')?.closest('details').setAttribute('hidden','');
      node.querySelector('[data-crm-delete-task]')?.setAttribute('hidden','');
      node.closest('[data-crm-stage]')?.querySelector('[data-crm-delete-stage]')?.setAttribute('hidden','');
    }
    const form=node.querySelector('form[data-task]');
    if(form&&(!live||d.reports.some(r=>r.task===node.dataset.crmTask&&r.status==='pending')))form.hidden=true;
   }
   document.querySelectorAll('.crm-plan form,.crm-plan .moderation-danger,#crm-stage,#crm-next,[data-guide],[data-crm-delete-photo],.crm-next').forEach(e=>{
     if(!live)(e.closest('details')||e).hidden=true;
   });
   if(!live)document.querySelectorAll('.crm-plan [data-crm-task],.crm-plan [data-crm-stage]').forEach(e=>e.hidden=false);
  }
  const expense=panel.querySelector('[data-part="expense"]');
  if(expense)expense.ontoggle=async()=>{
   if(!expense.open)return;
   try{const items=await listFiles(id);expense.querySelector('[name=file]').innerHTML=option('','Не выбран')+items.map(f=>option(f.id,f.title)).join('');}
   catch{panel.querySelector('output').textContent='Список документов не загрузился.';}
  };
 }
 panel.onchange=e=>{
  const f=e.target.form;
  if(e.target.name==='type')f.querySelector('fieldset').disabled=f.querySelector('fieldset').hidden=e.target.value!=='Количество';
  if(e.target.name==='kind'){
   const extra=e.target.value==='extra';
   f.elements.reason.required=extra;
   f.querySelector('small').textContent=extra?'Укажите причину. Сумма изменится только после согласия заказчика.':'Закупки учитываются отдельно от цены работ.';
   f.querySelector('button[type=submit]').textContent=extra?'Запросить доплату':'Записать расход';
  }
 };
 async function run(el){
  if(busy)return;
  const action=el.dataset.do,form=el.matches('form'),payload={tender_id:id,id:el.dataset.id,revision:data.revision};
  const button=form?el.querySelector('button[type=submit]'):el;
  button.disabled=busy=true;
  try{
   if(form){
    Object.assign(payload,Object.fromEntries(new FormData(el)));
    const upload=payload.upload;delete payload.upload;
    if(upload?.size){
     if(payload.file)throw Error('Выберите один файл или документ объекта.');
     payload.file=await addReceipt(id,upload,payload.purpose);
     window.dispatchEvent(new CustomEvent('deal-files-changed'));
    }
    if(action==='assign')payload.task=el.dataset.id;
   }
   await request(action,payload);
   if(!root.isConnected)return;
   if(['assign','create','accept','return'].includes(action)&&refresh){await refresh();return;}
   if(action==='approve')window.dispatchEvent(new CustomEvent('deal-files-changed'));
   await draw();
   panel.querySelector('output').textContent='Сохранено';
  }catch(e){
   if(!el.isConnected)return;
   el.parentElement.querySelector(':scope > [role=alert]')?.remove();
   const msg=document.createElement('p');msg.setAttribute('role','alert');msg.textContent=e.message;el.after(msg);
  }finally{button.disabled=busy=false;}
 }
 panel.onclick=e=>{const el=e.target.closest('button[data-do]');if(el)void run(el);};
 panel.onsubmit=e=>{e.preventDefault();void run(e.target);};
 void draw(initial).catch(()=>{panel.textContent='Не удалось загрузить данные объекта. Обновите страницу.';});
}
