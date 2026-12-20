import {api,currentAuth} from './auth.js';
import {demoCustomers} from './demo-fixtures.js';

export const workerOf=m=>m.applicant_id||m.recipient_id;
export const customerOf=m=>m.owner_id||m.sender_id;
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
export const money=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
export function decimal(value){
  const raw=String(value).trim().replace(',','.');
  return /^\d{1,12}(\.\d{1,2})?$/.test(raw)?Number(raw):NaN;
}
// Hundredths of a unit × kopecks × basis points, half up once per line.
export function cost({qty,rate,discount}){
  if(!(qty>0&&qty<=1e6&&rate>0&&rate<=1e11&&discount>=0&&discount<=100))return NaN;
  const scaled=n=>BigInt(Math.round(n*100));
  return Number((scaled(qty)*scaled(rate)*(10000n-scaled(discount))+500000n)/1000000n)/100;
}
export const categories=['Материалы','Работы','Доставка и разгрузка','Техника','Прочее'];
export const maxLines=120;
export function sections(items){
  return categories.map(category=>{
    const lines=items.filter(item=>(item.category||'Работы')===category);
    return {category,lines,total:lines.reduce((sum,i)=>sum+Math.round(i.cost*100),0)/100};
  }).filter(group=>group.lines.length);
}
export function calculate(items){
  if(!items.length||items.length>maxLines)throw Error('Выберите от 1 до '+maxLines+' позиций.');
  let cents=0;
  const lines=items.map(item=>{
    const line={...item,cost:cost(item)};
    if(!item.name||!item.unit||!Number.isFinite(line.cost))throw Error('Заполните название, единицу, объём и цену. Скидка от 0 до 100%.');
    cents+=Math.round(line.cost*100);
    return line;
  });
  if(cents<=0||cents>1e13)throw Error('Проверьте итоговую стоимость сметы.');
  return {items:lines,total:cents/100};
}

// A bid has a single price. Never invent individual prices by splitting that
// total across stages. Prefill matching personal rates where available.
function bidScope(description){
  const stages=[];
  for(const raw of String(description||'').split('\n')){
    const line=raw.trim();
    if(line.startsWith('Беру на себя: '))stages.push(...line.slice('Беру на себя: '.length).split(', '));
    else if(line.startsWith('Доп. работа: '))stages.push(line.slice('Доп. работа: '.length));
  }
  return [...new Set(stages.map(s=>s.trim().slice(0,120)).filter(Boolean))].slice(0,maxLines);
}
export function bidLines(m,services){
  const names=bidScope(m.description);
  if(!names.length)names.push(m.title);
  return names.map(name=>{
    const match=services.find(s=>s.name.toLowerCase()===name.toLowerCase());
    const single=names.length===1;
    return {name,unit:single?'компл.':match?.unit||'этап',qty:1,rate:single?m.pay:match?.price||'',discount:0};
  });
}

// Demo equivalents of the database plan projection. Never change task IDs,
// assignments, evidence rules or progress after work has started.
export function bidPlan(t,chosen){
  const names=bidScope(chosen?.terms);
  if(t.plan?.length||!names.length)return t.plan||[];
  return [{id:'bid-scope',name:t.kind||'Работы по отклику',tasks:names.map((name,i)=>({
    id:'bid-'+i,name,due:'',assignee:'',type:'Галочка',done:false
  }))}];
}
export function approvedPlan(plan,quote){
  const stages=structuredClone(plan||[]);
  const stage=stages.find(s=>s.id==='bid-scope')||{id:'bid-scope',name:'Работы по смете',tasks:[]};
  const matched=new Set();
  const grouped=new Map();
  for(const [i,item] of quote.items.entries()){
    if((item.category||'Работы')!=='Работы')continue;
    const task=stage.tasks.find(t=>/^bid-\d+$/.test(t.id)&&!matched.has(t.id)&&t.name===item.name);
    if(task)matched.add(task.id);
    if(task?.type==='Количество'&&(task.target!==item.qty||task.unit!==item.unit))
      throw Error('Смета расходится с планом по работе «'+item.name+'». Сверьте объём и единицу измерения.');
    const next=task||{id:'quote-'+i,name:item.name,assignee:'',type:'Галочка',done:false};
    next.due=next.due||quote.due;
    if(next.type==='Галочка'&&!next.done&&Number.isInteger(item.qty)&&item.unit.length<=24)
      Object.assign(next,{type:'Количество',target:item.qty,unit:item.unit,count:0});
    if(item.stage&&item.stage!==stage.name){
      if(!grouped.has(item.stage))grouped.set(item.stage,{id:'quote-stage-'+i,name:item.stage,tasks:[]});
      grouped.get(item.stage).tasks.push(next);
      if(task)stage.tasks.splice(stage.tasks.indexOf(task),1);
    }else if(!task){stage.tasks.push(next);matched.add(next.id);}
  }
  const missing=stage.tasks.find(t=>/^bid-\d+$/.test(t.id)&&!matched.has(t.id)&&(t.done||t.count));
  if(missing)throw Error('В смете нет начатой работы «'+missing.name+'». Верните смету на доработку.');
  stage.tasks=stage.tasks.filter(t=>matched.has(t.id)||!/^bid-\d+$/.test(t.id)||t.assignee||t.due||t.type!=='Галочка');
  if(stage.tasks.length&&!stages.includes(stage))stages.push(stage);
  return [...stages.filter(s=>s!==stage||s.tasks.length),...grouped.values()];
}

async function training(ctx,action,p){
  const {me}=ctx;
  const key='belkhi-demo-directory-v1';
  const tender=action==='tender'?await ctx.getDemoTender?.(p.tender_id):null;
  if(!ctx.isCurrent())throw Error('Страница изменилась.');
  const data=JSON.parse(localStorage.getItem(key)||'null')||ctx.data;
  const templatesKey='belkhi-demo-templates/'+me;
  if(['templates','save_template','delete_template'].includes(action)){
    const templates=JSON.parse(localStorage.getItem(templatesKey)||'[]');
    if(action==='templates')return templates;
    const next=templates.filter(t=>t.name!==p.name);
    if(action==='save_template')next.unshift({name:p.name,walls:p.walls,items:calculate(p.items).items});
    if(next.length>30)throw Error('Можно сохранить до 30 шаблонов.');
    localStorage.setItem(templatesKey,JSON.stringify(next));
    return {};
  }
  if(action==='tender'){
    const winner='demo-worker:'+tender?.winner,bid=tender?.chosen;
    if(!tender||tender.cloud||tender.id!==p.tender_id||tender.winner==null||!bid||
       String(bid.id)!==String(tender.winner)||!tender.ownerAccount||tender.ownerAccount===winner||
       ![winner,tender.ownerAccount].includes(me))throw Error('Смета для этого тендера недоступна.');
    const existing=data.offers.find(m=>m.tender_id===tender.id);
    if(existing){
      if(existing.sender_id!==tender.ownerAccount||existing.recipient_id!==winner)throw Error('Участники объекта изменились.');
      return existing;
    }
    const entry={id:crypto.randomUUID(),tender_id:tender.id,status:'accepted',created_at:new Date().toISOString(),
      sender_id:tender.ownerAccount,recipient_id:winner,recipient_name:bid.name,
      sender_name:demoCustomers.find(c=>'demo-customer:'+c.id===tender.ownerAccount)?.name||tender.requester?.name||'Заказчик',
      title:tender.title||tender.kind,city:tender.district,address:[tender.district,tender.locationNote].filter(Boolean).join(', ').slice(0,200),
      description:bid.terms,pay:bid.price,period:bid.period};
    data.offers.unshift(entry);
    localStorage.setItem(key,JSON.stringify(data));
    return entry;
  }
  const messages=[...data?.offers||[],...data?.applications||[]].filter(m=>[workerOf(m),customerOf(m)].includes(me));
  if(action==='contracts')return messages.filter(m=>m.quote?.state==='approved').sort((a,b)=>b.quote.approved.localeCompare(a.quote.approved));
  const m=messages.find(m=>m.id===p.id);
  if(!m||m.status==='declined'||(m.vacancy_id&&m.status!=='accepted'))throw Error('Предложение недоступно.');
  const q=m.quote;
  if(p.revision!==(q?.revision||0))throw Error('Версия изменилась. Откройте смету заново.');
  const worker=workerOf(m)===me;
  const stamp=new Date().toISOString();
  if(action==='submit'&&worker&&(!q||q.state==='changes')){
    if(!p.terms||!p.address||!p.due||p.due<today())throw Error('Укажите адрес, срок и условия оплаты.');
    const vacancy=data.vacancies.find(v=>v.id===m.vacancy_id);
    m.quote={...calculate(p.items),walls:p.walls,revision:p.revision+1,state:'review',sent:stamp,title:m.title||m.vacancy_title,
      worker:m.recipient_name||m.applicant_name,customer:m.sender_name||vacancy?.company,address:p.address,due:p.due,terms:p.terms};
    m.status='accepted';
  }else if(action==='revise'&&!worker&&q?.state==='review'&&p.comment){
    Object.assign(q,{state:'changes',comment:p.comment});
  }else if(action==='approve'&&!worker&&q?.state==='review'){
    if(q.due<today())throw Error('Срок прошёл. Верните смету на доработку.');
    Object.assign(q,{state:'approved',approved:stamp,number:m.id,progress:{}});
    if(m.tender_id){
      if(!ctx.onTenderApproved)throw Error('Не удалось открыть тендер. Обновите страницу.');
      await ctx.onTenderApproved(m.tender_id,q);
    }
  }else if(action==='actual'&&worker&&q?.state==='approved'&&Number.isInteger(p.index)&&q.items[p.index]){
    if(m.tender_id)throw Error('Добавьте расход в карточке объекта.');
    q.actuals||={};
    if(p.clear===true)delete q.actuals[p.index];
    else{
      if(!p.date||p.date>today()||!(p.amount>=0&&p.amount<=1e11))throw Error('Проверьте дату и сумму расхода.');
      q.actuals[p.index]={amount:p.amount,date:p.date};
    }
  }else if(action==='progress'&&worker&&q?.state==='approved'&&p.count>=0&&p.count<=q.items[p.index]?.qty){
    if(m.tender_id)throw Error('Отметьте выполнение в задачах объекта.');
    if(p.count<(q.progress[p.index]||0))throw Error('Нельзя уменьшить выполненную работу.');
    q.progress[p.index]=p.count;
  }else throw Error('Действие недоступно. Проверьте статус сметы.');
  localStorage.setItem(key,JSON.stringify(data));
  return m.quote;
}
export async function estimateRequest(ctx,action,payload={}){
  if(!ctx.isCurrent())throw Error('Страница изменилась.');
  if(ctx.demo)return training(ctx,action,payload);
  if(!ctx.me||currentAuth()?.user?.id!==ctx.me)throw Error('Войдите в аккаунт заново.');
  const result=await api('/rest/v1/rpc/belkhi_estimate',{method:'POST',body:{action,payload}});
  if(!ctx.isCurrent()||currentAuth()?.user?.id!==ctx.me)throw Error('Аккаунт изменился.');
  return result;
}

// Build the same project and task ids for both participants on every sync.
export function agreementJobs(messages){
  return messages.map(m=>{
    const q=m.quote;
    const tasks=q.items.map((item,i)=>({
      id:String(i),name:item.name,unit:item.unit,target:item.qty,count:q.progress[i]||0,
      done:q.progress[i]===item.qty,assignee:'contractor-'+workerOf(m),type:'Количество',due:q.due
    }));
    const phases=new Map();
    tasks.forEach((task,i)=>{
      const line=q.items[i];
      const name=line.stage||line.category||'Работы по смете';
      if(!phases.has(name))phases.set(name,{id:'estimate-'+i,name,tasks:[]});
      phases.get(name).tasks.push(task);
    });
    return {id:'agreement-'+m.id,agreement:m.id,tenderId:m.tender_id,title:q.title,kind:'По договору',district:q.address,
      projectSkill:'Договор № '+m.id.slice(0,8).toUpperCase(),
      cloud:true,created:Date.parse(q.approved),due:q.due,budget:q.total,period:q.due,worker:q.worker,
      plan:[...phases.values()]};
  });
}
