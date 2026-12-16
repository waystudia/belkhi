import {api,currentAuth} from './auth.js';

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

function training(me,action,p){
  const key='belkhi-demo-directory-v1';
  const data=JSON.parse(localStorage.getItem(key)||'null');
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
  }else if(action==='actual'&&worker&&q?.state==='approved'&&Number.isInteger(p.index)&&q.items[p.index]){
    q.actuals||={};
    if(p.clear===true)delete q.actuals[p.index];
    else{
      if(!p.date||p.date>today()||!(p.amount>=0&&p.amount<=1e11))throw Error('Проверьте дату и сумму расхода.');
      q.actuals[p.index]={amount:p.amount,date:p.date};
    }
  }else if(action==='progress'&&worker&&q?.state==='approved'&&p.count>=0&&p.count<=q.items[p.index]?.qty){
    q.progress[p.index]=p.count;
  }else throw Error('Действие недоступно. Проверьте статус сметы.');
  localStorage.setItem(key,JSON.stringify(data));
  return m.quote;
}
export async function estimateRequest(ctx,action,payload={}){
  if(!ctx.isCurrent())throw Error('Страница изменилась.');
  if(ctx.demo)return training(ctx.me,action,payload);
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
    return {id:'agreement-'+m.id,agreement:m.id,title:q.title,kind:'По договору',district:q.address,
      projectSkill:'Договор № '+m.id.slice(0,8).toUpperCase(),
      cloud:true,created:Date.parse(q.approved),due:q.due,budget:q.total,period:q.due,worker:q.worker,
      plan:[...phases.values()]};
  });
}
