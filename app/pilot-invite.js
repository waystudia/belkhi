import {api} from './auth.js';
import * as cloud from './cloud.js';

export function installPilotInvite(screen) {
  const login = screen.querySelector('#account-auth');
  if (!login || cloud.pilotEnabled !== true || login.dataset.pilot) return;
  login.dataset.pilot='true';
  const email = login.elements.email;
  email.type='text';
  email.closest('label').firstChild.textContent='Логин или почта';
  email.autocapitalize='none';
  email.spellcheck=false;
  login.addEventListener('formdata', ({formData}) => {
    const value = formData.get('email').trim().replace(/^@/,'');
    if (/^[A-Za-z0-9_]{3,30}$/.test(value)) formData.set('email',value.toLowerCase()+'@pilot.invalid');
  });
  const register = screen.querySelector('a[href="#signup"]');
  if (register) {
    register.textContent='У меня есть приглашение';
    register.href='#login?invite=';
  }
  const params = new URLSearchParams(location.hash.split('?')[1]);
  if (!params.has('invite')) return;
  const code = params.get('invite');
  const heading = screen.querySelector('h1');
  const entry = login.closest('.entry-screen');
  const signup = document.createElement('div');
  entry.hidden=true;
  heading.textContent='Войти по приглашению';
  signup.className='entry-screen';
  signup.innerHTML=`
    <p class="muted">Закрытый тест Строй Болх. Используйте вымышленное имя и отдельный пароль. Не добавляйте личные данные и настоящие документы.</p>
    <form>
      <label>Код приглашения<input name="code" required autocomplete="off" maxlength="32" autocapitalize="none" spellcheck="false"></label>
      <label>Тестовое имя<input name="name" required autocomplete="off" maxlength="90" placeholder="Например, Мастер Тест"></label>
      <label>Логин<input name="login" required autocomplete="username" autocapitalize="none" spellcheck="false"
        pattern="[A-Za-z0-9][A-Za-z0-9_]{2,29}" minlength="3" maxlength="30" placeholder="Например, master_17">
        <small>Латинские буквы, цифры и знак подчёркивания. Логин понадобится для входа.</small></label>
      <label>Пароль<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="72" required>
        <small>От 10 символов. Восстановление по почте отключено.</small></label>
      <label>Как начнёте работу<select name="mode" required>
        <option value="">Выберите режим</option><option value="customer">Заказчик</option><option value="worker">Исполнитель</option>
      </select></label>
      <p class="muted">Вместо даты рождения сохраним тестовую дату 01.01.1990.</p>
      <p role="alert" class="account-error"></p>
      <button class="primary wide">Создать аккаунт и войти</button>
    </form>
    <div class="entry-links"><a class="back" href="#login">У меня уже есть аккаунт</a></div>`;
  entry.after(signup);
  const form = signup.querySelector('form');
  if (/^[a-zA-Z0-9_-]{32}$/.test(code)) {
    form.elements.code.value=code;
    form.elements.code.closest('label').hidden=true;
    history.replaceState(history.state,'','#login?invite=');
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    if(button.disabled) return;
    button.disabled=true;
    const alert=form.querySelector('[role=alert]');
    alert.textContent='';
    const data=Object.fromEntries(new FormData(form));
    try {
      await api('/belkhi-invite/redeem',{method:'POST',token:null,body:data});
      if(!form.isConnected) return;
      history.replaceState(history.state,'','#login');
      signup.remove();
      heading.textContent='Войти в Строй Болх';
      entry.hidden=false;
      email.value=data.login.trim().toLowerCase();
      login.elements.password.value=data.password;
      login.requestSubmit();
    } catch (error) {
      alert.textContent=error.status ? error.message : 'Не удалось подключиться. Попробуйте войти с выбранным логином.';
      button.disabled=false;
    }
  };
}
