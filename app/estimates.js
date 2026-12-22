import {mountFiles} from "./deal-files.js";
import {workerOf,estimateRequest,sections,decimal,cost,money,today,bidLines} from './estimate-data.js?v=20261220-tender';
import {mountEditor,templateFields,sampleTemplates} from './estimate-editor.js?v=20261220-tender';
import {wallMetrics} from './estimate-walls.js?v=20261216-walls';

const date=value=>new Date(value.length===10?value+'T12:00Z':value).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'});
const num=n=>String(n).replace('.',',');
const label={review:'На согласовании',changes:'Нужны исправления',approved:'Согласовано'};
const quoteUrl=m=>'estimate/'+encodeURIComponent(m.id);
const projectUrl=(ctx,m)=>(ctx.me===workerOf(m)?'crm/':'project/')+encodeURIComponent(m.tender_id);
export function estimateLink(m,ctx){
  if(m.status==='declined'||(m.vacancy_id&&m.status!=='accepted'))return '';
  const worker=workerOf(m)===ctx.me,q=m.quote;
  if(!worker&&!q)return '';
  const title=!q?'Составить смету':q.state==='approved'?'Открыть договор':
    q.state==='changes'&&worker?'Исправить смету':q.state==='review'&&!worker?'Проверить смету':'Посмотреть смету';
  return '<div class="quote-link">'+(q?'<small>'+label[q.state]+' · '+money(q.total)+'</small>':'')+
    ctx.link(quoteUrl(m),title,'btn '+(!q||q.state==='review'&&!worker?'primary':'secondary'))+'</div>';
}
function fail(root,error){
  const el=root.querySelector(':scope > [role=alert]')||root.querySelector('[role=alert]');
  el.textContent=error.message;
  el.scrollIntoView({block:'center'});
}
async function perform(ctx,root,action,payload,done,feedback=root){
  if(root.ariaBusy==='true')return;
  root.ariaBusy='true';
  const buttons=root.querySelectorAll('button:not(:disabled)');
  buttons.forEach(b=>b.disabled=true);
  feedback.querySelector('[role=alert]').textContent='';
  try{
    const result=await estimateRequest(ctx,action,payload);
    if(ctx.isCurrent())done(result);
  }catch(e){fail(feedback,e);}
  finally{root.ariaBusy='false';buttons.forEach(b=>b.disabled=false);}
}
function bindPdf(root,read){
  const button=root.querySelector('[data-pdf]');
  button.onclick=async()=>{
    root.querySelector(':scope > [role=alert]').textContent='';
    button.disabled=true;
    button.textContent='Готовим PDF…';
    try{
      const q=read();
      const {downloadEstimate}=await import('./estimate-pdf.js?v=20261216-walls');
      if(root.isConnected)await downloadEstimate(q);
    }catch(error){fail(root,error);}
    finally{button.disabled=false;button.textContent='Скачать смету в PDF';}
  };
}

function formPage(ctx,m,templates,params){
  const {show,screen,esc,data,me}=ctx;
  const q=m?.quote;
  const services=data.resumes.find(r=>r.id===me)?.services||[];
  const request=m?.description||m?.message||'';
  const vacancy=m&&data.vacancies.find(v=>v.id===m.vacancy_id);
  const selected=templates.find(t=>t.name===params.get('name'));
  const back=m?.tender_id?projectUrl(ctx,m):m?'recruiting?box='+(m.vacancy_id?'sent':'in'):'recruiting';
  const lines=m?.tender_id&&!q?bidLines(m,services):null;
  show(null,m?'Составить смету':'Шаблоны смет',`<form class="estimate" id="estimate-form">
    ${m?`<section class="est-block"><small>Заказчик · ${esc(m.sender_name||vacancy?.company||'')}</small>
      <h2>${esc(m.title||m.vacancy_title)}</h2>
      ${m.pay?`<b>${m.tender_id?'Цена отклика':'Бюджет'} ${money(m.pay)}</b>`:''} ${m.period?esc(m.period):''}
      <p style="white-space:pre-line">${esc(request)}</p>
      ${lines?.length>1?'<small>В отклике указана общая цена. Проверьте объём и расценку каждой работы.</small>':''}</section>
      ${q?`<section class="est-note"><b>Замечания заказчика</b><p>${esc(q.comment)}</p></section>`:''}`:
    '<p>Сохраните свои расценки и типовые объёмы. Шаблоны видны только вам.</p>'}
    ${templateFields(templates,services,selected,esc,!!m)}
    ${m?`<section class="est-block">
      <label>Адрес объекта<input name="address" maxlength="200" required value="${esc(q?.address||m.address||m.city||vacancy?.city||'')}"></label>
      <label>Завершить до<input type="date" name="due" min="${today()}" max="9999-12-31" required value="${esc(q?.due||'')}"></label>
      <label>Условия оплаты и приёмки<textarea name="terms" rows="3" required maxlength="1200" placeholder="Как принимаете и оплачиваете работы, кто покупает материалы">${esc(q?.terms||'')}</textarea></label>
    </section>`:''}
    <button type="button" class="secondary wide" data-pdf>Скачать смету в PDF</button>
    ${m?'<small>Отправляя смету, вы подтверждаете условия со своей стороны. После согласования заказчиком они войдут в договор.</small>':''}
    <p role="alert"></p>
    <button class="primary wide" type="submit">${m?'Отправить на согласование':'Сохранить шаблон'}</button>
    ${!m?'<button type="button" class="secondary" data-delete hidden>Удалить шаблон</button>':''}
  </form>`,back);
  const form=screen.querySelector('#estimate-form');
  const preset=form.elements.preset;
  const read=mountEditor(form,{templates,services,request,selected,quote:!!m,q,esc,lines});
  bindPdf(form,()=>({...read(),demo:ctx.demo,state:'draft',title:m?.title||m?.vacancy_title||form.elements.template?.value.trim()||'Смета',
    customer:m?.sender_name||vacancy?.company,worker:m?.recipient_name||m?.applicant_name,
    address:form.elements.address?.value.trim(),due:form.elements.due?.value,terms:form.elements.terms?.value.trim()}));
  if(!m)form.querySelector('[data-delete]').onclick=()=>{
    const t=templates[preset.value];
    if(t&&confirm('Удалить шаблон «'+t.name+'»?'))perform(ctx,form,'delete_template',{name:t.name},()=>ctx.render());
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const value=name=>form.elements[name].value.trim();
    try{
      const {items,walls}=read();
      if(!m){
        const name=value('template');
        if(!name)throw Error('Укажите название шаблона.');
        if(templates.some(t=>!t.sample&&t.name===name)&&!confirm('Обновить цены и объёмы в шаблоне «'+name+'»?'))return;
        return perform(ctx,form,'save_template',{items,walls,name},()=>ctx.go('recruiting'));
      }
      const payload={id:m.id,revision:q?.revision||0,items,walls,address:value('address'),due:value('due'),terms:value('terms')};
      if(!payload.address||!payload.terms)throw Error('Укажите адрес и условия оплаты.');
      perform(ctx,form,'submit',payload,result=>{m.quote=result;view(ctx,m);scrollTo(0,0);});
    }catch(error){fail(form,error);}
  };
}

function view(ctx,m,params=new URLSearchParams()){
  const {esc,screen,show,link}=ctx;
  const q=m.quote,approved=q.state==='approved',worker=workerOf(m)===ctx.me;
  const review=!worker&&q.state==='review';
  const base=quoteUrl(m),short=q.number?.slice(0,8).toUpperCase();
  const savings=q.items.reduce((sum,i)=>sum+cost({...i,discount:0})-i.cost,0);
  const project=approved&&!m.tender_id&&params.has('work');
  const back=m.tender_id?projectUrl(ctx,m):project?'works':('recruiting?box='+(m.owner_id===ctx.me||m.recipient_id===ctx.me?'in':'sent'));
  const metrics=q.walls&&wallMetrics(q.walls);
  const table=`<h3>Смета · версия ${q.revision}</h3>
    ${metrics?`<p>Дом ${num(q.walls.length)} × ${num(q.walls.width)} м · стены ${num(q.walls.thickness)} мм<br>Без проёмов ${num(metrics.area)} м² · кладка ${num(metrics.volume)} м³</p>`:''}
    ${sections(q.items).map(group=>`<div class="est-section est-pair"><b>${group.category}</b><b>${money(group.total)}</b></div>
      ${group.lines.map(item=>`<div class="est-charge"><b>${esc(item.name)}</b><strong>${money(item.cost)}</strong>
        <small>${item.stage?esc(item.stage)+' · ':''}${num(item.qty)} ${esc(item.unit)} × ${money(item.rate)}${item.discount?' · скидка '+num(item.discount)+'%':''}</small></div>`).join('')}`).join('')}
    <div class="est-total">${savings>0.004?'<div>Скидка учтена <b>− '+money(savings)+'</b></div>':''}
    <div>Итого <strong>${money(q.total)}</strong></div></div>`;
  const doc=`<article class="est-block est-document">
    <small>${ctx.demo?'Демо · ':''}${label[q.state]}</small>
    ${approved?`<h2>Договор № ${short}</h2><small>от ${date(q.approved)}</small>`:''}
    <h2>${esc(q.title)}</h2><p>${esc(q.address)}</p>
    ${m.tender_id&&!approved?`<div class="est-pair">Цена отклика <b>${money(m.pay)}</b></div><p style="white-space:pre-line">${esc(m.description||'')}</p>`:''}
    <dl><dt>Заказчик</dt><dd>${esc(q.customer)}</dd><dt>Исполнитель</dt><dd>${esc(q.worker)}</dd>
    <dt>Завершить до</dt><dd>${date(q.due)}</dd></dl>
    ${approved?'<p>Исполнитель обязуется выполнить перечисленные работы в согласованный срок. Заказчик обязуется принять и оплатить их по указанным условиям.</p>':''}
    ${table}
    <h3>Оплата и приёмка</h3><p>${esc(q.terms)}</p>
    <small>Исполнитель подтвердил условия ${date(q.sent)}</small>
    ${approved?`<small>Заказчик подтвердил условия ${date(q.approved)}</small><small>Согласовано в Строй Болх · без электронной подписи</small>`:''}
  </article>`;
  const actuals=q.actuals||{};
  const entries=Object.values(actuals);
  const spent=entries.reduce((sum,a)=>sum+Math.round(a.amount*100),0)/100;
  const difference=(amount,plan)=>{
    const delta=Math.round(amount*100)-Math.round(plan*100);
    return delta===0?'По плану':(delta>0?'Перерасход ':'Экономия ')+money(Math.abs(delta)/100);
  };
  const work=project?`<div class="est-block"><h2>${esc(q.title)}</h2><p>${esc(q.address)}</p>
    <b>${esc(q.worker)} · до ${date(q.due)}</b><strong>${money(q.total)}</strong>
    ${link(base,'Договор и смета','btn secondary')}</div>
    <section class="est-block">
      <h2>План и факт</h2>
      <div class="est-pair">По смете <b>${money(q.total)}</b></div>
      <div class="est-pair">Расходы <b>${entries.length?money(spent):'—'}</b></div>
      <small>${entries.length===q.items.length?difference(spent,q.total):'Заполнено '+entries.length+' из '+q.items.length+' позиций. Общая разница появится после заполнения всех строк.'}</small>
      ${worker?'<small>Заказчик видит суммы и даты расходов.</small>':''}
    </section>
    <h2>Работы по смете</h2>
    ${q.items.map((line,index)=>{
      const count=q.progress[index]||0,actual=actuals[index];
      return `<section class="est-block" id="position-${index}">
        <small>${esc([line.stage,line.category||'Работы'].filter(Boolean).join(' · '))}</small>
        <div class="est-pair"><b>${esc(line.name)}</b><strong>${money(line.cost)}</strong></div>
        <progress max="${line.qty}" value="${count}"></progress>
        <small>${count===line.qty?'Выполнено':'Готово'} · ${num(count)} из ${num(line.qty)} ${esc(line.unit)}</small>
        ${worker?`<form data-position="${index}"><label>Выполнено всего<input inputmode="decimal" required name="count" value="${num(count)}"></label>
          <button class="secondary">Сохранить</button><p role="alert"></p></form>`:''}
        <div class="est-fact"><div class="est-pair">Факт <b>${actual?money(actual.amount):'—'}</b></div>
          ${actual?`<small>${date(actual.date)} · ${difference(actual.amount,line.cost)}</small>`:''}
          ${worker?`<details><summary>${actual?'Изменить расход':'Указать расход'}</summary>
            <form data-actual="${index}">
              <label>Всего по позиции, ₽<input name="amount" required inputmode="decimal" value="${actual?num(actual.amount):''}"></label>
              <label>Дата расхода<input name="date" type="date" required max="${today()}" value="${actual?.date||today()}"></label>
              <button class="secondary">Сохранить расход</button>
              ${actual?'<button type="submit" name="clear" formnovalidate>Удалить расход</button>':''}
              <p role="alert"></p>
            </form></details>`:''}</div></section>`;
    }).join('')}`:'';
  show(null,project?'Объект':approved?'Договор':'Согласование сметы',`<div class="estimate">
    ${work||doc}
    ${approved&&!ctx.demo?'<div data-agreement-files></div>':''}
    <button type="button" class="secondary wide" data-pdf>Скачать смету в PDF</button>
    ${project?link('works','Все объекты','btn primary'):approved?`
      ${link(m.tender_id?projectUrl(ctx,m):'works?agreement='+m.id,'Открыть в Работах','btn primary wide')}
      <button class="secondary" data-print>Распечатать договор</button>`:''}
    ${review?`<section class="est-block">
      <p>${m.tender_id?'После согласования договор и работы появятся на этом объекте.':'После согласования появятся договор и объект в «Работах».'} Изменить эту смету будет нельзя.</p>
      <button class="primary wide" data-approve>Согласовать за ${money(q.total)}</button>
      <details><summary>Вернуть на доработку</summary><form data-revise><label>Что изменить<textarea required name="comment" maxlength="800" rows="3"></textarea></label>
      <button class="secondary wide">Отправить замечания</button></form></details></section>`:''}
    ${q.state==='changes'?'<div class="est-note">На доработке<p>'+esc(q.comment)+'</p></div>':''}
    ${worker&&!approved?'<p>Смета отправлена. Ждём ответа заказчика.</p>':''}
    <p role="alert"></p>
  </div>`,back);
  const root=screen.querySelector('.estimate');
  if(approved&&!ctx.demo)mountFiles(root.querySelector('[data-agreement-files]'),m.tender_id||'agreement-'+m.id,worker?'manager':'customer');
  bindPdf(root,()=>({...q,demo:ctx.demo}));
  const payload={id:m.id,revision:q.revision};
  const redraw=result=>{m.quote=result;view(ctx,m,params);scrollTo(0,0);};
  if(review){
    root.querySelector('[data-approve]').onclick=()=>perform(ctx,root,'approve',payload,redraw);
    root.querySelector('[data-revise]').onsubmit=e=>{
      e.preventDefault();
      const comment=e.target.elements.comment.value.trim();
      if(!comment)return fail(root,Error('Опишите, что нужно изменить.'));
      perform(ctx,root,'revise',{...payload,comment},redraw);
    };
  }
  if(approved&&!project)root.querySelector('[data-print]').onclick=()=>window.print();
  if(project){
    if(params.has('task'))document.getElementById('position-'+params.get('task'))?.scrollIntoView({block:'center'});
    for(const form of root.querySelectorAll('form[data-actual]'))form.onsubmit=e=>{
      e.preventDefault();
      const index=Number(form.dataset.actual),clear=e.submitter?.name==='clear';
      const amount=decimal(form.elements.amount.value),date=form.elements.date.value;
      if(clear&&!confirm('Удалить расход по этой позиции?'))return;
      if(!clear&&!(amount>=0&&amount<=1e11))return fail(form,Error('Проверьте сумму расхода.'));
      perform(ctx,root,'actual',{...payload,index,...(clear?{clear}:{amount,date})},result=>{
        m.quote=result;
        params.set('task',index);
        view(ctx,m,params);
        ctx.notice(clear?'Расход удалён':'Расход сохранён');
      },form);
    };
    for(const form of root.querySelectorAll('form[data-position]'))form.onsubmit=e=>{
      e.preventDefault();
      const index=Number(form.dataset.position),count=decimal(form.elements.count.value);
      const current=q.progress[index]||0;
      if(!(count>=current&&count<=q.items[index].qty))return fail(form,Error('Введите объём от '+num(current)+' до '+num(q.items[index].qty)));
      perform(ctx,root,'progress',{...payload,index,count},result=>{
        m.quote=result;
        params.set('task',index);
        view(ctx,m,params);
        ctx.notice('Объём сохранён');
      },form);
    };
  }
}
export async function renderEstimate(ctx,id,params){
  const m=id?.startsWith('tender-')?await estimateRequest(ctx,'tender',{tender_id:id.slice(7)}):
    id&&[...ctx.data.offers,...ctx.data.applications].find(item=>item.id===id);
  if(!ctx.isCurrent())return;
  if(m?.tender_id&&!m.quote&&m.sender_id===ctx.me){
    const {show,esc,link}=ctx;
    return show(null,'Смета',`<section class="estimate"><article class="est-block">
      <h2>${esc(m.title)}</h2><b>${esc(m.recipient_name)} · ${money(m.pay)}</b>
      <p>Ждём смету от исполнителя. После отправки здесь можно будет проверить работы и цены.</p>
      ${link(projectUrl(ctx,m),'Вернуться на объект','btn secondary')}</article></section>`,projectUrl(ctx,m));
  }
  if(id&&(!m||m.status==='declined'||(m.vacancy_id&&m.status!=='accepted')||(!m.quote&&workerOf(m)!==ctx.me)))throw Error('Смета недоступна.');
  if(m?.quote&&!(m.quote.state==='changes'&&workerOf(m)===ctx.me))return view(ctx,m,params);
  const templates=await estimateRequest(ctx,'templates');
  if(ctx.isCurrent())formPage(ctx,m,ctx.demo&&!templates.length?sampleTemplates():templates,params);
}
