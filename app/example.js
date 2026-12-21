export const sampleCustomer={id:'sample-customer',name:'Тестовый заказчик',city:'Грозный',type:'Частный заказчик',about:'Фундамент дома 120 м² и отмостка у гаража'};
export const sampleWorkers=[
  ['manager','Тестовый специалист','СК Пример','Компания'],
  ['foreman','Тестовый бригадир','Мастер Тест','Частный мастер'],
  ['member','Тестовый рабочий','Бетонщик Тест','Частный мастер']
].map(([role,name,about,type])=>({id:'sample-'+role,name,about,type,city:'Грозный',areas:'Грозный',skills:['Фундамент'],portfolio:['site'],projects:1,demo:true,handle:'sample_'+role}));
export const samplePeople=[sampleCustomer,...sampleWorkers];

// Adapt the recorded run to the same project, person and task records as the CRM.
// Keep the original deadline separate from the day the work was accepted.
const localDay=at=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date(at));
const localTime=at=>new Date(at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'});
export function sampleWorkspace(data,viewer,{eventKinds,eventActors}){
  const {id,details,deal,events,log,plan,payments,offers}=data;
  const customer=viewer==='sample-customer', worker=viewer==='sample-member';
  const people=[
    ['manager',deal.name,'Руководитель','finish'],
    ['foreman','Мастер Тест','Бригадир','paint'],
    ['member','Бетонщик Тест','Бетонщик','concrete']
  ].map(([role,name,job,demoPortrait])=>({id:'sample-'+role,name,role:job,demoPortrait,demoProject:id}));
  const closed=localDay(events.find(e=>e.kind==='closed').at);
  const projects=[{id,name:details.title,place:details.district,kind:details.kind,phase:'Ленточный фундамент',
    manager:'sample-manager',image:'site',due:deal.contract.due,closed,dealLabel:{status:data.status},
    stages:plan.map(s=>({name:s.name})),expenses:worker?[]:deal.expenses.map(e=>({...e,date:localDay(e.at)})),
    offers:customer?offers:[],customer:sampleCustomer.name}];
  if(customer||worker)projects.push({id:'garage',name:'Отмостка у гаража',place:'Грозный',kind:'Фундамент',
    manager:'sample-member',phase:'Исполнитель выбран',budget:80000,price:75000,period:'1 неделя',customer:sampleCustomer.name});
  const tasks=plan.flatMap(stage=>stage.tasks.map(t=>{
    const reports=log.filter(l=>l.text.includes(' · '+t.name+' · +'));
    return {...t,id:id+'/'+t.id,project:id,stage:stage.name,assignee:'sample-member',amount:t.count,
      status:t.done?'done':'doing',completedOn:localDay(reports.at(-1)?.at||closed),
      photo:reports.some(l=>l.photo)?'site':'',textReport:reports.map(l=>l.text.split(' · ').slice(2).join(' · ')).join('\n')};
  }));
  const paymentDates=events.filter(e=>e.kind==='payment').map(e=>localDay(e.at));
  const documents=worker?[]:[
    {kind:'Договор',name:'Договор подряда',key:'contract',date:localDay(deal.contract.approved),
      amount:deal.price+deal.approved_extra,paid:payments.reduce((sum,n)=>sum+n,0),base:deal.price,extra:deal.approved_extra,
      items:deal.contract.items,payments:payments.map((amount,i)=>({amount,date:paymentDates[i],method:i?'После приёмки':'Аванс'}))},
    {kind:'Смета',name:'Материалы и доставка',key:'estimate',date:localDay(deal.expenses.at(-1).at)},
    {kind:'Оплата',name:'Аванс за фундамент',key:'advance',date:paymentDates[0]},
    {kind:'Акт',name:'Акт приёмки работ',key:'act',date:closed}
  ].map(doc=>({...doc,id:id+'/'+doc.key,project:id,status:'received',file:{url:'../example/'+doc.key+'-test.pdf',name:doc.name+'.pdf'}}));
  const journal=events.filter(e=>!worker||['foreman','assign','submitted','returned','accepted','closed'].includes(e.kind))
    .map((e,i)=>({id:'event-'+i,project:id,at:localTime(e.at),atMs:Date.parse(e.at),text:eventKinds[e.kind]+' · '+eventActors[e.actor]}));
  for(const [i,l] of log.entries())journal.push({id:'report-'+i,project:id,at:localTime(l.at),atMs:l.at,text:l.text,
    photo:l.photo?{url:'../media/site.jpg'}:null});
  return {version:1,viewer,projects,tasks,people,documents,journal,roles:samplePeople.map(({id,name})=>({id,name}))};
}
