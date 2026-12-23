import {api, currentAuth, signOut, verifyMail} from './auth.js';
import {reloadAt} from './account.js';
import {afterTeamAuth} from './team-join-intent.js';
import {accountDestination} from './auth.js';

const key='belkhi-recover-email';
let ticket='',purpose='';
export function captureMailLink(){
  const match=location.hash.match(/^#mail-(signup|recovery)\?token=([\w-]{32,160})$/);
  if(!match)return;
  ticket=match[2];purpose=match[1];
  history.replaceState(null,'','#mail-'+match[1]);
}
export function mailbox(email){
  const domain=email.split('@').pop().toLowerCase();
  const url=({'gmail.com':'https://mail.google.com/','outlook.com':'https://outlook.live.com/mail/',
    'hotmail.com':'https://outlook.live.com/mail/','live.com':'https://outlook.live.com/mail/',
    'ya.ru':'https://mail.yandex.ru/','yandex.ru':'https://mail.yandex.ru/','icloud.com':'https://www.icloud.com/mail/'})[domain]
    || (/^(mail|list|inbox|bk)\.ru$/.test(domain)?'https://e.mail.ru/':'');
  return typeof url==='string'&&url?'<a class="registration-secondary" rel="noopener noreferrer" target="_blank" href="'+url+'">Открыть почту</a>':'';
}
export const codeInput='<label for="registration-field">Код из письма</label><input id="registration-field" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="6 цифр" required>';
export function emailScreen(page,{show,esc,link}){
  const signup=page==='mail-signup',fromLink=page.startsWith('mail-');
  const request=page==='forgot';
  const email=sessionStorage.getItem(key)||currentAuth()?.user?.email||'';
  if(!request && (fromLink?(!ticket||page!=='mail-'+purpose):!email)){location.replace(signup?'#signup':'#forgot');return;}
  const title=signup?'Подтвердите почту':request?'Забыли пароль?':'Восстановление пароля';
  const heading=request?'Отправим код и ссылку для смены пароля.':fromLink?
    (signup?'Продолжите регистрацию, если вы запросили это письмо.':'Продолжите, если вы запросили смену пароля.'):
    'Если аккаунт с почтой <strong>'+esc(email)+'</strong> существует, письмо придёт в течение нескольких минут. Код действует 10 минут.';
  show(null,title,`<div class="registration"><p class="registration-intro">${heading}</p>
   <form id="access-form">${request?'<label for="registration-field">Почта аккаунта</label><input name="email" type="email" id="registration-field" value="'+esc(email)+'" required autocomplete="email" maxlength="254">':fromLink?'':codeInput}
   <p role="status" class="registration-feedback"></p>
   <button class="primary wide">${request?'Получить код':signup?'Подтвердить почту':fromLink?'Продолжить':'Подтвердить код'}</button>
   ${request||fromLink?'':mailbox(email)+'<button type="button" class="registration-secondary" id="repeat-code">Отправить код ещё раз</button>'}
   </form><div class="registration-footer">${!request?link(signup?'signup':'forgot','Запросить новое письмо','back'):''}
   ${link(currentAuth()?'account':'login','Назад','back')}</div></div>`);
  const form=document.querySelector('#access-form');
  form.insertAdjacentHTML('afterend','<div class="legal-links"><a href="./legal.html#policy" target="_blank" rel="noopener noreferrer">Политика конфиденциальности</a></div>');
  const send=address=>api('/belkhi-mail/request',{method:'POST',token:null,body:{email:address,type:'recovery'}});
  async function submit(action){
    if(form.getAttribute('aria-busy')==='true')return;
    form.setAttribute('aria-busy','true');
    const status=form.querySelector('[role=status]');
    status.textContent='Подождите…';
    const buttons=[...form.querySelectorAll('button')];
    buttons.forEach(b=>b.disabled=true);
    try{await action(status);}catch(e){status.textContent=e.message;status.dataset.state='error';}
    finally{buttons.forEach(b=>b.disabled=false);form.removeAttribute('aria-busy');}
  }
  form.querySelector('#repeat-code')?.addEventListener('click',()=>submit(async status=>{
    await send(email);status.textContent='Запрос отправлен. Используйте последнее письмо.';
  }));
  form.onsubmit=e=>{
    e.preventDefault();
    void submit(async status=>{
      if(request){
        const address=form.elements.email.value.trim();
        await send(address);
        sessionStorage.setItem(key,address);
        location.hash='recover-code';return;
      }
      const result=await verifyMail(signup?'signup':'recovery',fromLink?{hash:ticket}:{email,code:form.elements.code.value});
      ticket='';
      if(!form.isConnected)return;
      if(signup){reloadAt(afterTeamAuth(accountDestination()));return;}
      sessionStorage.removeItem(key);
      // A recovery session is used only to change this password, never persisted.
      form.closest('.registration').querySelector('.registration-intro').textContent='Придумайте новый пароль для '+result.user.email+'. Минимум 10 символов.';
      form.innerHTML=`<label for="registration-field">Новый пароль</label><input id="registration-field" name="password" type="password" autocomplete="new-password" minlength="10" required>
        <label for="password-again">Повторите пароль</label><input id="password-again" name="again" type="password" autocomplete="new-password" minlength="10" required>
        <p role="status" class="registration-feedback"></p><button class="primary wide">Сохранить пароль</button>`;
      form.onsubmit=event=>{
        event.preventDefault();
        void submit(async()=>{
          const password=form.elements.password.value;
          if(password!==form.elements.again.value)throw Error('Пароли не совпадают.');
          await api('/auth/v1/user',{method:'PUT',token:result.access_token,body:{password,data:{belkhi_password_set:true}}});
          await api('/auth/v1/logout?scope=global',{method:'POST',token:result.access_token}).catch(()=>{});
          if(currentAuth())await signOut().catch(()=>{});
          sessionStorage.setItem('belkhi-password-changed','1');
          reloadAt('login');
        });
      };
    });
  };
}
