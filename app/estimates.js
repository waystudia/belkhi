import {workerOf,estimateRequest,calculate,decimal,cost,money,today} from './estimate-data.js?v=20261216-quotes';
import {enhanceSelects} from './workspace-crm/modern-select.js?v=20261206-team-link-2';

const date=value=>new Date(value.length===10?value+'T12:00Z':value).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'});
const num=n=>String(n).replace('.',',');
const label={review:'На согласовании',changes:'Нужны исправления',approved:'Согласовано'};
const rateLine=s=>({name:s.name,unit:s.unit||'работа',qty:1,rate:s.price||'',discount:0});
const quoteUrl=m=>'estimate/'+encodeURIComponent(m.id);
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
  const el=root.querySelector('[role=alert]');
  el.textContent=error.message;
  el.scrollIntoView({block:'center'});
}
async function perform(ctx,root,action,payload,done){
  if(root.ariaBusy==='true')return;
  root.ariaBusy='true';
  const buttons=root.querySelectorAll('button:not(:disabled)');
  buttons.forEach(b=>b.disabled=true);
  root.querySelector('[role=alert]').textContent='';
  try{
    const result=await estimateRequest(ctx,action,payload);
    if(ctx.isCurrent())done(result);
  }catch(e){fail(root,e);}
  finally{root.ariaBusy='false';buttons.forEach(b=>b.disabled=false);}
}
function formPage(ctx,m,templates,params){
  const {show,screen,esc,data,me}=ctx;
  const q=m?.quote;
  const services=data.resumes.find(r=>r.id===me)?.services||[];
  const request=m?.description||m?.message||'';
  const vacancy=m&&data.vacancies.find(v=>v.id===m.vacancy_id);
  const selected=templates.find(t=>t.name===params.get('name'));
  const requested=services.filter(s=>request.split('\n').includes(s.name));
  const lines=q?.items||selected?.items||services.map(rateLine);
  const back=m?'recruiting?box='+(m.vacancy_id?'sent':'in'):'recruiting';
  show(null,m?'Составить смету':'Шаблоны смет',`<form class="estimate" id="estimate-form">
    ${m?`<section class="est-block"><small>Заказчик · ${esc(m.sender_name||vacancy?.company||'')}</small>
      <h2>${esc(m.title||m.vacancy_title)}</h2>
      ${m.pay?`<b>Бюджет ${money(m.pay)}</b>`:''} ${m.period?esc(m.period):''}
      <p>${esc(request)}</p></section>
      ${q?`<section class="est-note"><b>Замечания заказчика</b><p>${esc(q.comment)}</p></section>`:''}`:
    '<p>Сохраните свои расценки и типовые объёмы. Шаблоны видны только вам.</p>'}
    <section class="est-block">
      <label>Заполнить из шаблона<select name="preset"><option value="">Выберите шаблон</option>
        ${templates.map((t,i)=>`<option value="${i}" ${t===selected?'selected':''}>${esc(t.name)}</option>`).join('')}
        ${services.length?'<option value="rates">Прайс из резюме</option>':''}</select></label>
      ${m?'':`<label>Название шаблона<input name="template" maxlength="60" required placeholder="Например, чистовая отделка" value="${esc(selected?.name||'')}"></label>`}
      <small>${m?'Цены и скидки меняются только в этой смете.':'При выборе шаблона строки в форме заменятся.'}</small>
    </section>
    <div class="est-pair"><h2>Виды работ</h2><b data-items></b></div>
    ${m?'<small>Отметьте только те работы, которые берёте на себя.</small>':''}
    <div class="est-lines"></div>
    <button class="secondary wide" type="button" data-extra>＋ Добавить работу</button>
    ${m?`<section class="est-block">
      <label>Адрес объекта<input name="address" maxlength="200" required value="${esc(q?.address||m.city||vacancy?.city||'')}"></label>
      <label>Завершить до<input type="date" name="due" min="${today()}" max="9999-12-31" required value="${esc(q?.due||'')}"></label>
      <label>Условия оплаты и приёмки<textarea name="terms" rows="3" required maxlength="1200" placeholder="Как принимаете и оплачиваете работы, кто покупает материалы">${esc(q?.terms||'')}</textarea></label>
    </section>`:''}
    <section class="est-total" aria-live="polite"></section>
    ${m?'<small>Отправляя смету, вы подтверждаете условия со своей стороны. После согласования заказчиком они войдут в договор.</small>':''}
    <p role="alert"></p>
    <button class="primary wide" type="submit">${m?'Отправить на согласование':'Сохранить шаблон'}</button>
    ${!m?'<button type="button" class="secondary" data-delete hidden>Удалить шаблон</button>':''}
  </form>`,back);
  const form=screen.querySelector('#estimate-form'),box=form.querySelector('.est-lines');
  const preset=form.elements.preset;
  const rows=()=>[...box.children].filter(el=>el.querySelector('[name=take]').checked);
  function values(el){
    const value=name=>el.querySelector('[name='+name+']').value.trim();
    return {name:value('work'),unit:value('unit'),qty:decimal(value('qty')),rate:decimal(value('rate')),discount:decimal(value('discount')||0)};
  }
  function update(){
    let total=0,saved=0;
    for(const el of box.children){
      const active=el.querySelector('[name=take]').checked;
      el.querySelector('fieldset').disabled=!active;
      el.querySelector('[name=work]').disabled=!active;
      const line=values(el),amount=cost(line);
      el.querySelector('output').textContent=Number.isFinite(amount)?money(amount):'Укажите объём и цену';
      if(active){
        total+=amount;
        saved+=cost({...line,discount:0})-amount;
      }
    }
    form.querySelector('[data-items]').textContent=rows().length+' из '+box.children.length;
    form.querySelector('.est-total').innerHTML=(saved>0.004?'<div>Скидка <b>− '+money(saved)+'</b></div>':'')+
      '<div>Итого <strong>'+(Number.isFinite(total)?money(total):'—')+'</strong></div>';
    form.querySelector('[data-extra]').disabled=box.children.length>=40;
  }
  function add(item={},take=true){
    const el=document.createElement('section');
    el.className='est-block est-row';
    const field=(name,text,value,len=15)=>`<label>${text}<input name="${name}" maxlength="${len}" ${name==='unit'?'':'inputmode="decimal"'} value="${esc(value??'')}" required></label>`;
    el.innerHTML=`<div class="est-name">
      <input type="checkbox" name="take" aria-label="Включить работу" ${take?'checked':''}>
      <input name="work" required aria-label="Название работы" maxlength="120" value="${esc(item.name||'')}" placeholder="Название работы">
      <button type="button" aria-label="Убрать работу">×</button></div>
      <fieldset>${field('qty','Объём',item.qty??1)}${field('unit','Ед. изм.',item.unit||'м²',50)}
      ${field('rate','Цена за ед., ₽',item.rate)}${field('discount','Скидка, %',item.discount||0)}
      <output></output></fieldset>`;
    el.querySelector('button').onclick=()=>{el.remove();update();};
    box.append(el);
  }
  function fill(items,initial=false){
    box.replaceChildren();
    if(!items.length)add();
    for(const item of items)add(item,!initial||!m||!!q||!requested.length||requested.some(s=>s.name===item.name));
    if(!m)form.querySelector('[data-delete]').hidden=!templates[Number(preset.value)]||!preset.value;
    update();
  }
  fill(lines,true);
  form.oninput=update;
  form.querySelector('[data-extra]').onclick=()=>{add();update();box.lastElementChild.querySelector('[name=work]').focus();};
  preset.onchange=()=>{
    if(!preset.value)return;
    const t=templates[preset.value];
    if(!m)form.elements.template.value=t?.name||'';
    fill(t?.items||services.map(rateLine));
  };
  enhanceSelects(form);
  if(!m)form.querySelector('[data-delete]').onclick=()=>{
    const t=templates[preset.value];
    if(t&&confirm('Удалить шаблон «'+t.name+'»?'))perform(ctx,form,'delete_template',{name:t.name},()=>ctx.render());
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const value=name=>form.elements[name].value.trim();
    try{
      const {items}=calculate(rows().map(values));
      if(!m){
        const name=value('template');
        if(!name)throw Error('Укажите название шаблона.');
        if(templates.some(t=>t.name===name)&&!confirm('Обновить цены и объёмы в шаблоне «'+name+'»?'))return;
        return perform(ctx,form,'save_template',{items,name},()=>ctx.go('recruiting'));
      }
      const payload={id:m.id,revision:q?.revision||0,items,address:value('address'),due:value('due'),terms:value('terms')};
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
  const project=approved&&params.has('work');
  const back=project?'works':('recruiting?box='+(m.owner_id===ctx.me||m.recipient_id===ctx.me?'in':'sent'));
  const table=`<h3>Смета · версия ${q.revision}</h3>${q.items.map(item=>`
    <div class="est-charge"><b>${esc(item.name)}</b><strong>${money(item.cost)}</strong>
    <small>${num(item.qty)} ${esc(item.unit)} × ${money(item.rate)}${item.discount?' · скидка '+num(item.discount)+'%':''}</small></div>`).join('')}
    <div class="est-total">${savings>0.004?'<div>Скидка <b>− '+money(savings)+'</b></div>':''}
    <div>Итого <strong>${money(q.total)}</strong></div></div>`;
  const doc=`<article class="est-block est-document">
    <small>${ctx.demo?'Демо · ':''}${label[q.state]}</small>
    ${approved?`<h2>Договор № ${short}</h2><small>от ${date(q.approved)}</small>`:''}
    <h2>${esc(q.title)}</h2><p>${esc(q.address)}</p>
    <dl><dt>Заказчик</dt><dd>${esc(q.customer)}</dd><dt>Исполнитель</dt><dd>${esc(q.worker)}</dd>
    <dt>Завершить до</dt><dd>${date(q.due)}</dd></dl>
    ${approved?'<p>Исполнитель обязуется выполнить перечисленные работы в согласованный срок. Заказчик обязуется принять и оплатить их по указанным условиям.</p>':''}
    ${table}
    <h3>Оплата и приёмка</h3><p>${esc(q.terms)}</p>
    <small>Исполнитель подтвердил условия ${date(q.sent)}</small>
    ${approved?`<small>Заказчик подтвердил условия ${date(q.approved)}</small><small>Согласовано в Белхи · без электронной подписи</small>`:''}
  </article>`;
  const work=project?`<div class="est-block"><h2>${esc(q.title)}</h2><p>${esc(q.address)}</p>
    <b>${esc(q.worker)} · до ${date(q.due)}</b><strong>${money(q.total)}</strong>
    ${link(base,'Договор и смета','btn secondary')}</div><h2>Работы по смете</h2>
    ${q.items.map((line,index)=>{
      const count=q.progress[index]||0;
      return `<section class="est-block" id="position-${index}">
        <div class="est-pair"><b>${esc(line.name)}</b><strong>${money(line.cost)}</strong></div>
        <progress max="${line.qty}" value="${count}"></progress>
        <small>${count===line.qty?'Выполнено':'Готово'} · ${num(count)} из ${num(line.qty)} ${esc(line.unit)}</small>
        ${worker?`<form data-position="${index}"><label>Выполнено всего<input inputmode="decimal" required name="count" value="${num(count)}"></label>
          <button class="secondary">Сохранить</button><p role="alert"></p></form>`:''}</section>`;
    }).join('')}`:'';
  show(null,project?'Объект':approved?'Договор':'Согласование сметы',`<div class="estimate">
    ${work||doc}
    ${project?link('works','Все объекты','btn primary'):approved?`
      ${link('works?agreement='+m.id,'Открыть в Работах','btn primary wide')}
      <button class="secondary" data-print>Распечатать или сохранить PDF</button>`:''}
    ${review?`<section class="est-block">
      <p>После согласования появятся договор и объект в «Работах». Изменить эту смету будет нельзя.</p>
      <button class="primary wide" data-approve>Согласовать за ${money(q.total)}</button>
      <details><summary>Вернуть на доработку</summary><form data-revise><label>Что изменить<textarea required name="comment" maxlength="800" rows="3"></textarea></label>
      <button class="secondary wide">Отправить замечания</button></form></details></section>`:''}
    ${q.state==='changes'?'<div class="est-note">На доработке<p>'+esc(q.comment)+'</p></div>':''}
    ${worker&&!approved?'<p>Смета отправлена. Ждём ответа заказчика.</p>':''}
    <p role="alert"></p>
  </div>`,back);
  const root=screen.querySelector('.estimate');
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
    for(const form of root.querySelectorAll('form[data-position]'))form.onsubmit=e=>{
      e.preventDefault();
      const index=Number(form.dataset.position),count=decimal(form.elements.count.value);
      if(!(count>=0&&count<=q.items[index].qty))return fail(form,Error('Введите объём от 0 до '+num(q.items[index].qty)));
      perform(ctx,root,'progress',{...payload,index,count},result=>{
        m.quote=result;
        params.set('task',index);
        view(ctx,m,params);
        ctx.notice('Объём сохранён');
      });
    };
  }
}
export async function renderEstimate(ctx,id,params){
  const m=id&&[...ctx.data.offers,...ctx.data.applications].find(item=>item.id===id);
  if(id&&(!m||m.status==='declined'||(m.vacancy_id&&m.status!=='accepted')||(!m.quote&&workerOf(m)!==ctx.me)))throw Error('Смета недоступна.');
  if(m?.quote&&!(m.quote.state==='changes'&&workerOf(m)===ctx.me))return view(ctx,m,params);
  const templates=await estimateRequest(ctx,'templates');
  if(ctx.isCurrent())formPage(ctx,m,templates,params);
}
