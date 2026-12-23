import {settingsButton} from './privacy.js';
import * as cloud from './cloud.js';
import {afterTeamAuth} from './team-join-intent.js';
import {accountDestination, currentAuth, currentIdentity, enableWorkerProfile, setStartingMode, signIn, signOut} from './auth.js';

import {openWorkspaceRoute, replaceWorkspaceRoute} from './workspace-nav.js';

export const demoMode = () => !cloud.liveEnabled && sessionStorage.getItem('belkhi-demo-session') === '1';

export function reloadAt(page) {
  history.replaceState(null, '', '#' + page);
  location.reload();
}

export function accountScreen(page, {show, notice, esc, link, workerEnabled, activeProfile, render}, authError) {
  const root = document.querySelector('#screen');
  const user = currentAuth()?.user;
  const name = user?.user_metadata?.display_name;
  if (page === 'start') {
    show(null, 'С чего начнём?', `<div class="entry-screen">
      <p class="muted">Выберите, что хотите сделать сейчас. Другой режим доступен из настроек аккаунта.</p>
      <form class="starting-modes">
        <button name="mode" value="customer"><span><strong>Руководитель</strong><small>Создавайте объекты и приглашайте работников.</small></span><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg></button>
        <button name="mode" value="worker" data-view-key="choose-worker"><span><strong>Исполнитель</strong><small>Вступайте в команду по ссылке руководителя.</small></span><svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg></button>
      </form></div>`, user.user_metadata?.belkhi_starting_mode ? 'account' : '');
    root.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const mode = event.submitter.value;
      if (mode === 'worker' && !workerEnabled()) {
        openWorkspaceRoute('#activate-worker?start=1', event.submitter);
        return;
      }
      const buttons = [...event.currentTarget.querySelectorAll('button')];
      buttons.forEach(button => button.disabled = true);
      try {
        await setStartingMode(mode);
        location.hash = mode === 'worker' ? 'market' : 'list';
      } catch (error) {
        notice(error.message);
      } finally {
        buttons.forEach(button => button.disabled = false);
      }
    };
    return;
  }
  if (page === 'activate-worker') {
    const params = new URLSearchParams(location.hash.split('?')[1]);
    const tender = params.get('tender');
    const switchMode = params.has('start');
    const returnToTender = tender && /^[a-z0-9-]+$/i.test(tender);
    show(null, 'Стать исполнителем?', `<div class="worker-activation">
      <p>Подключите профиль исполнителя, чтобы добавить работы и откликаться на тендеры.</p>
      <p class="muted">Своими тендерами по-прежнему можно управлять в профиле заказчика.</p>
      <button class="primary wide" type="button" id="confirm-worker">Подтвердить</button>
      <a href="#${returnToTender ? 'apply/' + tender : switchMode ? 'start' : 'account'}" class="back activation-cancel" data-workspace-back>Отмена</a>
    </div>`, returnToTender ? 'apply/' + tender : switchMode ? 'start' : 'account');
    root.querySelector('#confirm-worker').onclick = async event => {
      const button = event.currentTarget;
      const here = location.hash;
      button.disabled = true;
      try {
        await (switchMode ? setStartingMode('worker') : enableWorkerProfile());
        if (location.hash !== here) return;
        const target = switchMode ? '#market' : history.state?.workspaceOrigin?.source==='#my-resume' ? '#worker?edit=1' : returnToTender ? '#worker?edit=1&tender=' + tender : '#worker';
        replaceWorkspaceRoute(target);
        await render();
        root.focus({preventScroll: true});
        window.scrollTo(0, 0);
      } catch (error) {
        if (location.hash === here) notice(error.message);
      } finally {
        button.disabled = false;
      }
    };
    return;
  }
  if (page === 'account') {
    const enabled = workerEnabled();
    const username = currentIdentity()?.username;
    show(null, 'Настройки аккаунта', `<div class="account-settings">
      <div class="account-identity"><span class="settings-avatar" aria-hidden="true">${esc((name || username || 'Б').slice(0,1).toUpperCase())}</span>
        <div><strong>${esc(name || (username ? '@' + username : 'Аккаунт Строй Болх'))}</strong>
        <span class="muted">${esc(user.email || user.phone || '')}</span></div></div>
      <div class="account-links">${link('customer', 'Профиль заказчика', 'btn')}
      <a class="btn" data-view-key="worker-profile-action" href="#${enabled ? 'worker' : 'activate-worker'}">${enabled ? 'Профиль исполнителя' : 'Стать исполнителем'}</a>
      ${enabled ? link('start', 'Выбрать рабочий режим', 'btn') : ''}
      ${cloud.liveEnabled?link('forgot','Изменить пароль','btn'):''}
      ${cloud.liveEnabled?settingsButton:''}
      <button type="button" id="account-logout">Выйти</button></div></div>`, activeProfile());
    root.querySelector('#account-logout').onclick = async event => {
      event.currentTarget.disabled = true;
      try { await signOut(); } finally { reloadAt('login'); }
    };
    return;
  }

  const admin = page === 'admin';
  if (admin) {
    show(null, 'Вход для администратора', `<div class="entry-screen">
      <p class="muted">Используйте почту администратора «Строй Болх».</p>
      ${authError ? '<p class="account-error" role="alert">' + esc(authError) + '</p>' : ''}
      <form id="account-auth">
        <label>Почта<input name="email" type="email" autocomplete="username" maxlength="254" required></label>
        <label>Пароль<input name="password" type="password" autocomplete="current-password" required></label>
        <p id="auth-feedback" role="status" class="form-note"></p>
        <button type="submit" class="primary wide">Войти</button>
      </form>
      <div class="entry-links">${link('login','Войти в аккаунт','back')}
        ${cloud.liveEnabled?link('forgot','Забыли пароль?','back'):''}</div>
    </div>`);
  } else {
    const glyph = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    show(null, 'Вход', `<div class="login-identity">
      <div><svg viewBox="0 0 40 40" aria-hidden="true"><path fill="currentColor" d="M1 15 20 2l19 13v9L20 11 8 19v19H1zM14 22l6-5 19 13v8H14z"/></svg>Строй Болх</div>
      <p>${cloud.liveEnabled?'Закрытое тестирование для команд':'Строительные тендеры и работа на объектах'}</p>
    </div>
    <div class="login-controls">
      ${authError ? '<p class="account-error" role="alert">' + esc(authError) + '</p>' : ''}
      <form id="account-auth">
        <div class="login-field">
          ${glyph('<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>')}
          <input name="email" type="email" aria-label="Почта" placeholder="Почта" autocomplete="username" autocapitalize="none" maxlength="254" required>
        </div>
        <div class="login-field">
          ${glyph('<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/>')}
          <input name="password" type="password" aria-label="Пароль" placeholder="Пароль" autocomplete="current-password" required>
          <button type="button" class="login-eye" aria-label="Показать пароль" aria-pressed="false">${glyph('<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3l18 18"/>')}</button>
        </div>
        ${cloud.liveEnabled?link('forgot','Забыли пароль?','login-forgot'):''}
        <p id="auth-feedback" role="status" aria-live="polite"></p>
        <button type="submit" class="primary wide">Войти</button>
      </form>
      ${link('signup',cloud.liveEnabled?'Регистрация по приглашению':'Создать аккаунт','login-register')}
      ${cloud.liveEnabled?settingsButton:''}
      ${!cloud.liveEnabled ? '<button class="demo-link" type="button" id="demo-entry">Демонстрационная версия</button>' : ''}
    </div>`);
    root.querySelector('.login-controls').prepend(root.querySelector('h1'));
    const eye = root.querySelector('.login-eye');
    const password = root.querySelector('[name=password]');
    eye.onclick = () => {
      const visible = password.type === 'password';
      password.type = visible ? 'text' : 'password';
      eye.setAttribute('aria-pressed',String(visible));
      eye.setAttribute('aria-label', visible ? 'Скрыть пароль' : 'Показать пароль');
    };
  }
  if(sessionStorage.getItem('belkhi-password-changed')){
    sessionStorage.removeItem('belkhi-password-changed');
    root.querySelector('#auth-feedback').textContent='Пароль изменён. Войдите с новым паролем.';
  }
  root.querySelector('#demo-entry')?.addEventListener('click', () => {
    sessionStorage.setItem('belkhi-demo-session', '1');
    reloadAt('market');
  });
  root.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type=submit]');
    const feedback = form.querySelector('#auth-feedback');
    const values = new FormData(form);
    button.disabled = true;
    feedback.textContent = '';
    try {
      const email = values.get('email').trim(), password = values.get('password');
      await signIn(email, password);
      sessionStorage.removeItem('belkhi-demo-session');
      reloadAt(admin ? 'admin' : afterTeamAuth(accountDestination()));
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}
