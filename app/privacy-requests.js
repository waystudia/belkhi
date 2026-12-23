import {api,currentAuth,isOwner} from './auth.js';
import * as cloud from './cloud.js';

const kinds = {
  access:'Запросить сведения о моих данных',
  correct:'Уточнить данные',block:'Заблокировать данные',stop:'Прекратить обработку',
  withdraw:'Отозвать согласие на обработку данных',
  delete:'Запросить удаление аккаунта'
};
const states = {new:'Получено', review:'На проверке', answered:'Ответ отправлен'};
const call = (action,body) => api('/rest/v1/rpc/belkhi_privacy_'+action,{method:'POST',body});
const date = value => new Date(value).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'});
function el(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
function action(text,fn){
  const node=el('button',text);
  node.type='button';
  node.onclick=fn;
  return node;
}

function mountBefore(anchor,admin){
  const box=document.createElement('details');
  box.id='privacy-requests';
  const notice=el('p','');
  notice.setAttribute('role','status');
  const body=el('div','');
  let offset=0, busy=false, loaded=false;
  async function load(){
    const {requests,consents}=await call('requests',{p_offset:offset,p_self:!admin});
    const rows=document.createDocumentFragment();
    if(!admin){
      rows.append(el('p','Оператор проверит обращение. Ответ появится здесь. Отзыв согласия не отменяет обработку по другим законным основаниям. Удаление выполняется после проверки, договоры автоматически не удаляются.'));
      const form=el('form','');
      for(const [key,name] of Object.entries(kinds)){
        const label=el('label','');
        const radio=el('input','');
        radio.type='radio';
        radio.name='kind';
        radio.value=key;
        radio.required=true;
        label.append(radio,el('span',name));
        form.append(label);
      }
      const submit=el('button','Отправить обращение');
      submit.type='submit';
      form.append(submit);
      form.onsubmit=e=>{
        e.preventDefault();
        run(async()=>{
          const id=await call('submit',{p_kind:form.elements.kind.value});
          offset=0;
          return id?'Обращение получено.':'Такое обращение уже на рассмотрении.';
        });
      };
      rows.append(form);
    }else{
      rows.append(el('p','До ответа проверьте заявителя и исполнение запроса. Ответ виден автору в аккаунте. При удалении заранее сообщите результат согласованным способом. Смена статуса сама по себе данные не удаляет.'));
    }
    rows.append(el('h3',admin?'Обращения':'Мои обращения'));
    if(!requests.length)rows.append(el('p','Здесь нет обращений.'));
    for(const entry of requests.slice(0,20)){
      const item=el('article','');
      if(admin)item.append(el('b',entry.email));
      item.append(el('strong',kinds[entry.kind]),el('small',states[entry.status]+' · '+date(entry.created_at)+' МСК'));
      if(entry.review_at)item.append(el('small','Взято в работу · '+date(entry.review_at)));
      if(entry.answered_at)item.append(el('small','Ответ · '+date(entry.answered_at)),el('p',entry.reply));
      if(admin && entry.status!=='answered'){
        const review=(p_status,p_reply)=>run(async()=>{
          const ok=await call('review',{p_id:entry.id,p_status,p_reply});
          return !ok?'Статус уже изменился.':p_status==='review'?'Принято в работу.':'Ответ сохранён.';
        });
        if(entry.status==='new')item.append(action('Взять в работу',()=>review('review')));
        else{
          const reply=el('textarea','');
          reply.required=true;
          reply.maxLength=1500;
          reply.placeholder='Результат проверки без паролей и кодов';
          reply.setAttribute('aria-label','Ответ участнику');
          item.append(reply,action('Отправить ответ',()=>{
            if(!reply.value.trim()){reply.focus();return;}
            review('answered',reply.value.trim());
          }));
        }
      }
      rows.append(item);
    }
    rows.append(el('h3','Условия при регистрации'));
    if(!consents.length)rows.append(el('p','Здесь нет записей.'));
    for(const c of consents.slice(0,20)){
      const item=el('article','');
      if(admin)item.append(el('b',c.email));
      item.append(el('small','Выбор · '+date(c.recorded_at)+' МСК'),
        el('small',c.confirmed_at?'Почта подтверждена · '+date(c.confirmed_at):'Почта ещё не подтверждена'),
        el('span','Соглашение · '+c.agreement),el('span','Согласие · '+c.personal));
      if(c.company)item.append(el('span','Поручение · '+c.company));
      rows.append(item);
    }
    if(offset)rows.append(action('Предыдущие записи',()=>run(null,offset-20)));
    if(requests.length>20 || consents.length>20)rows.append(action('Следующие записи',()=>run(null,offset+20)));
    body.replaceChildren(rows);
    loaded=true;
  }
  async function run(change,nextOffset=offset){
    if(busy)return;
    busy=true;
    body.inert=true;
    notice.textContent='Подождите…';
    const oldOffset=offset;
    let result='';
    try{
      offset=nextOffset;
      if(change)result=await change();
      await load();
      notice.textContent=result;
    }catch{
      offset=oldOffset;
      notice.textContent=(result||'Не удалось проверить результат.')+' Обновите список или откройте «Документы и cookie» для связи с оператором.';
    }finally{
      body.inert=false;
      busy=false;
    }
  }
  box.append(el('summary',admin?'Обращения и согласия':'Конфиденциальность'),notice,
    action('Обновить список',()=>run(null,0)),body);
  box.ontoggle=()=>{if(box.open && !loaded)run();};
  anchor.before(box);
}

let initialized=false;
export function initPrivacyRequests(){
  const screen=document.querySelector('#screen');
  if(initialized || !screen || !cloud.liveEnabled)return;
  initialized=true;
  function mount(){
    if(!currentAuth()?.user?.id || screen.querySelector('#privacy-requests'))return;
    if(screen.dataset.page==='account'){
      const anchor=screen.querySelector('#account-logout');
      if(anchor)mountBefore(anchor,false);
    }else if(screen.dataset.page==='admin' && isOwner()){
      const anchor=screen.querySelector('.admin-workspace #ad-content');
      if(anchor)mountBefore(anchor,true);
    }
  }
  new MutationObserver(mount).observe(screen,{childList:true});
  mount();
}
