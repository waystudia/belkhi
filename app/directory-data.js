import {api,currentAuth} from './auth.js';
import {demoSpecialists} from './demo-fixtures.js';

// Training profiles are independent of real accounts and are never uploaded.
const workers=[
  ['finish','Руслан Алиев','Отделочник',8,'4,9',38,true,'Грозный',['Укладка пола','Покраска стен'],[600,350],['room','pan']],
  ['paint','Адам Умаров','Маляр',6,'4,8',24,true,'Грозный',['Покраска стен','Покраска потолка'],[350,450],['pan','room']],
  ['concrete','Иса Исаев','Бетонщик',5,'4,7',17,true,'Грозный',['Заливка фундамента','Укладка плитки'],[4200,900],['site','room']],
  ['electric','Муса Абаев','Электрик',9,'4,9',29,false,'Аргун',['Электромонтаж','Установка розеток'],[800,400],['construction']]
];
export const directoryWorkers=workers.map(([portrait,name,skill,years,rating,reviews,available,city,services,prices,images])=>({
  id:'craft-'+portrait,portrait,name,city,areas:city,years,rating,reviews,available,type:'Частный мастер',demo:true,
  skills:portrait==='paint'?[skill,'Отделочник']:[skill],portfolio:images,
  about:services.join(', ')+'. Работаю по согласованной смете.',
  services:services.map((name,i)=>({name,price:prices[i],unit:portrait==='electric'?'шт.':portrait==='concrete'&&!i?'м³':'м²'})),
  photos:images.map(key=>'media/'+key+'.jpg')
}));
function sampleData(){
  const resumes=[...directoryWorkers,...demoSpecialists].map(p=>({
    ...p,id:'demo-worker:'+p.id,published:true,available:p.available??true,
    avatar:p.photo?'media/'+p.photo+'.jpg':'',phone:'',photos:p.photos||[],services:p.services||[]
  }));
  const vacancies=[
    ['finish','Отделочник в бригаду','Отделочник','Грозный','СК ПрофСтрой',110000,'в месяц','Постоянная','Чистовая отделка квартир. Нужен мастер с опытом укладки пола и установки плинтусов. График 5/2, инструмент предоставим.','demo-worker:0'],
    ['electric','Электрик на монтаж','Электрик','Аргун','Андрей Ковалёв и бригада',5500,'за смену','Временная','Монтаж освещения и розеток в частном доме. Работы на две недели, оплата каждую неделю.','demo-worker:1'],
    ['base','Бетонщик на фундамент','Бетонщик','Истра','Мария Соколова',6000,'за смену','Подработка','Сборка опалубки и заливка фундамента. Нужен помощник на три смены.','demo-customer:maria'],
    ['roof','Кровельщик','Кровля','Урус-Мартан','Муса Алиев',180000,'за объект','Временная','Монтаж скатной кровли частного дома. Площадь 180 м², материалы на объекте.','demo-customer:musa']
  ].map(([id,title,skill,city,company,pay,unit,employment,description,owner_id])=>({id,owner_id,title,skill,city,company,pay,unit,employment,description,published:true,phone:''}));
  return {resumes,vacancies,applications:[],offers:[]};
}

const demoKey='belkhi-demo-directory-v1';
function training(action,payload,{me,displayName,profile}){
  const stored=localStorage.getItem(demoKey);
  const db=stored?JSON.parse(stored):sampleData();
  const {resumes,vacancies,applications,offers}=db;
  if(action==='list')return {
    resumes:resumes.filter(r=>r.published||r.id===me),
    vacancies:vacancies.filter(v=>v.published||v.owner_id===me),
    applications:applications.filter(a=>a.owner_id===me||a.applicant_id===me),
    offers:offers.filter(o=>o.sender_id===me||o.recipient_id===me)
  };
  const id=crypto.randomUUID(), created_at=new Date().toISOString();
  const pending={id,created_at,status:'pending'};
  const mine=resumes.find(r=>r.id===me);
  let row;
  if(action==='save_resume' && profile){
    const {name,city,skills,years,type,portrait,rating,reviews}=profile;
    const avatar=profile.avatar||(profile.photo?'media/'+profile.photo+'.jpg':'');
    row={...payload,id:me,name,city,skills,years,type,portrait,rating,reviews,avatar,created_at};
    if(mine)Object.assign(mine,row);else resumes.unshift(row);
  }
  if(action==='save_vacancy'){
    const existing=vacancies.find(v=>v.id===payload.id && v.owner_id===me);
    if(payload.id&&!existing)throw Error('Эта вакансия недоступна.');
    row={...payload,id:existing?.id||id,owner_id:me,created_at};
    if(existing)Object.assign(existing,row);else vacancies.unshift(row);
  }
  if(action==='apply'){
    const v=vacancies.find(v=>v.id===payload.vacancy_id && v.published && v.owner_id!==me);
    if(!mine?.published||!v)throw Error('Проверьте доступность вакансии и опубликуйте резюме.');
    if(applications.some(a=>a.applicant_id===me&&a.vacancy_id===v.id))throw Error('Вы уже откликнулись.');
    row={...pending,...payload,vacancy_title:v.title,owner_id:v.owner_id,applicant_id:me,applicant_name:mine.name};
    applications.unshift(row);
  }
  if(action==='offer'){
    if(offers.some(o=>o.sender_id===me&&o.recipient_id===payload.recipient_id&&o.title===payload.title&&o.city===payload.city&&o.status==='pending'))throw Error('Это предложение уже отправлено. Дождитесь ответа.');
    const r=resumes.find(r=>r.id===payload.recipient_id && r.id!==me && r.published);
    if(!r)throw Error('Резюме недоступно.');
    row={...pending,...payload,sender_id:me,sender_name:displayName,recipient_name:r.name};
    offers.unshift(row);
  }
  if(action==='respond'){
    row=applications.find(a=>a.id===payload.id&&a.owner_id===me)||offers.find(o=>o.id===payload.id&&o.recipient_id===me);
    if(!row||row.status!=='pending'||!['accepted','declined'].includes(payload.status))throw Error('Запрос уже обработан или недоступен.');
    row.status=payload.status;
  }
  if(!row)throw Error('Действие недоступно.');
  try{localStorage.setItem(demoKey,JSON.stringify(db));}
  catch{throw Error('Не хватает места в браузере. Попробуйте уменьшить количество фотографий.');}
  return row;
}

export async function directoryRequest(ctx,action,payload={}){
  if(!ctx.isCurrent())throw Error('Страница изменилась.');
  if(ctx.demo)return training(action,payload,ctx);
  if(!ctx.me||currentAuth()?.user?.id!==ctx.me)throw Error('Войдите в аккаунт повторно.');
  const result=await api('/rest/v1/rpc/belkhi_directory',{method:'POST',body:{action,payload}});
  if(currentAuth()?.user?.id!==ctx.me)throw Error('Аккаунт изменился.');
  return result;
}
