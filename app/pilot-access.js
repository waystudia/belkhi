import {api,isOwner} from './auth.js';

export function initPilotAccess(screen){
  function mount(){
    if(screen.dataset.page!=='admin'||!isOwner()||screen.querySelector('#pilot-access'))return;
    const root=screen.querySelector('#ad-content');
    if(!root)return;
    const box=document.createElement('details');
    box.id='pilot-access';
    box.innerHTML=`<summary>Пригласить руководителя</summary>
      <p>Сначала подайте уведомление в Роскомнадзор, проверьте хранение данных и подпишите поручение. Работников приглашает руководитель из команды объекта.</p>
      <form><label><input type="checkbox" required> Условия пилота выполнены, документы подписаны</label>
      <button class="primary">Создать код на 48 часов</button></form>
      <p role="status"></p><input readonly hidden aria-label="Код руководителя">
      <button type="button" hidden>Скопировать код</button>
      <button type="button">Отозвать все коды руководителей</button>`;
    const form=box.querySelector('form'), result=box.querySelector('[readonly]'),status=box.querySelector('[role=status]');
    const [copy,revoke]=box.querySelectorAll('button[type=button]');
    async function issue(ready){
      if(!ready&&!confirm('Отозвать все действующие коды руководителей? Аккаунты сохранятся.'))return;
      form.querySelector('button').disabled=revoke.disabled=true;
      result.hidden=copy.hidden=true;
      result.value='';
      try{
        const code=await api('/rest/v1/rpc/belkhi_company_invitation',{method:'POST',body:{p_ready:ready}});
        if(ready){result.value=code;result.hidden=copy.hidden=false;}
        status.textContent=ready?'Передайте код лично одному руководителю. После первого запроса он привязан к одной почте.':'Коды отозваны.';
        form.reset();
      }catch{status.textContent='Не удалось изменить приглашения.';}
      finally{form.querySelector('button').disabled=revoke.disabled=false;}
    }
    form.onsubmit=e=>{e.preventDefault();void issue(true);};
    revoke.onclick=()=>issue(false);
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(result.value);status.textContent='Код скопирован.';}catch{result.select();status.textContent='Скопируйте выделенный код.';}};
    root.before(box);
  }
  new MutationObserver(mount).observe(screen,{childList:true});
  mount();
}
