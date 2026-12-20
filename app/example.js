export const sampleCustomer={id:'sample-customer',name:'Тестовый заказчик',city:'Грозный',type:'Частный заказчик',about:'Фундамент дома 120 м² и отмостка у гаража'};
export const sampleWorkers=[
  ['manager','Тестовый специалист','СК Пример','Компания'],
  ['foreman','Тестовый бригадир','Мастер Тест','Частный мастер'],
  ['member','Тестовый рабочий','Бетонщик Тест','Частный мастер']
].map(([role,name,about,type])=>({id:'sample-'+role,name,about,type,city:'Грозный',areas:'Грозный',skills:['Фундамент'],portfolio:['site'],projects:1,demo:true,handle:'sample_'+role}));
export const samplePeople=[sampleCustomer,...sampleWorkers];

export function exampleHTML(data,id,{esc,money,eventKinds,eventActors}){
  const customer=id===sampleCustomer.id, member=id==='sample-member', crew=member||id==='sample-foreman';
  const {details,deal,events,log,plan,offers,payments}=data;
  const tasks=plan.flatMap(stage=>stage.tasks);
  const total=deal.price+deal.approved_extra;
  const purchases=deal.expenses.filter(e=>e.state==='recorded').reduce((n,e)=>n+e.amount,0);
  const row=(name,value)=>'<div><dt>'+esc(name)+'</dt><dd><strong>'+esc(String(value))+'</strong></dd></div>';
  const fold=(title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+esc(title)+'</summary><div>'+body+'</div></details>';
  const file=(key,title,ext='pdf')=>'<a class="btn secondary" target="_blank" rel="noopener" href="example/'+key+'-test.'+ext+'">'+title+'</a>';
  const role=customer?'Заказчик':member?'Бетонщик Тест · исполнитель':crew?'Мастер Тест · бригадир':'СК Пример · подрядчик';
  const journal=crew?events.filter(e=>['foreman','assign','submitted','returned','accepted','closed'].includes(e.kind)):events;
  return '<section class="deal-panel" data-example="'+esc(data.id)+'">'+
    '<div class="deal-bar"><strong>'+role+'</strong><span>Объект закрыт</span></div>'+
    '<h2>'+esc(details.title)+'</h2><p>'+esc(details.district)+' · '+esc(details.subtype)+' фундамент</p>'+
    '<small>Сохранённый пример · только просмотр</small>'+
    (crew?'':'<dl>'+row('Работы с доплатой',money(total))+row('Оплачено',money(payments.reduce((n,x)=>n+x,0)))+'</dl>')+
    (customer?fold('Выбор подрядчика · 2 отклика','<p>'+esc(details.description)+'</p><dl>'+row('Бюджет работ',money(details.budget))+'</dl>'+
      offers.map(o=>'<article><b>'+esc(o.name)+(o.name===deal.name?' · выбран':'')+'</b><p>'+money(o.price)+' · '+esc(o.period)+'</p>'+esc(o.terms).replaceAll('\n','<br>')+'</article>').join('')):'')+
    (crew?'':fold('Смета и договор','<dl>'+deal.contract.items.map(i=>row(i.name+' · '+i.qty+' '+i.unit,money(i.cost))).join('')+row('По договору',money(deal.price))+row('Срок',deal.contract.due.split('-').reverse().join('.'))+'</dl>'+file('contract','Договор')))+
    fold((member?'Мои задачи':'Задачи бригады')+' · '+tasks.filter(t=>t.done).length+' из '+tasks.length,
      '<small>Бригадир · Мастер Тест<br>Исполнитель · Бетонщик Тест</small><dl>'+tasks.map(t=>row(t.name,t.count+' из '+t.target+' '+t.unit)).join('')+'</dl>',true)+
    fold('Отчёты и фото',log.map(l=>'<article>'+esc(l.text)+(l.photo?'<img loading="lazy" style="width:100%;border-radius:10px" src="'+esc(l.photo)+'" alt="Фотоотчёт по опалубке">':'')+'</article>').join(''))+
    (crew?'':fold('Расходы и доплаты','<dl>'+deal.expenses.slice().reverse().map(e=>row(e.purpose+({approved:' · согласовано',rejected:' · отклонено'}[e.state]||''),money(e.amount))).join('')+
      row('Материалы и доставка',money(purchases))+row('Всего с работами',money(total+purchases))+'</dl>'+file('estimate','Смета закупок')+file('purchase','Закупка','png')+file('change','Доплата','png'))+
      fold('Оплаты и акт','<dl>'+row('Аванс',money(payments[0]))+row('После приёмки',money(payments[1]))+'</dl>'+file('advance','Аванс')+file('act','Акт приёмки')))+
    fold('История · '+journal.length,journal.map(e=>'<article>'+esc(eventKinds[e.kind]||e.kind)+'<small>'+esc(eventActors[e.actor]||e.actor)+' · '+new Date(e.at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК</small></article>').join(''))+
    '</section>'+
    (member||customer?'<section class="deal-panel"><div class="deal-bar">Отмостка у гаража<span>Исполнитель выбран</span></div><p>Грозный · самостоятельный заказ</p><p>Бетонщик Тест · 1 неделя</p><dl>'+row('Бюджет',money(80000))+row('Предложение',money(75000))+'</dl></section>':'');
}
