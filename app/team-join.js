import {currentAuth, enableWorkerProfile, registrationStep, setStartingMode} from './auth.js';
import {previewTeamInviteLink, joinTeamInviteLink} from './project-team-cloud.js';
import {forgetTeamJoin, pendingTeamJoin, rememberTeamJoin, validJoinToken} from './team-join-intent.js';

export async function renderTeamJoin(token, {show, esc, link, isCurrent, profile, editProfile, syncNotificationBadge}) {
  const user = currentAuth()?.user;
  const valid = () => isCurrent() && currentAuth()?.user?.id === user?.id;
  const unavailable = message => show(null, 'Приглашение недоступно',
    '<p role="alert">' + esc(message) + '</p>' + link(user ? 'works' : 'login', user ? 'Мои работы' : 'Войти', 'btn'));
  if (!validJoinToken(token)) {
    unavailable('Проверьте ссылку или попросите руководителя прислать новую.');
    return;
  }
  show(null, 'Приглашение в команду', '<p role="status">Проверяем ссылку…</p>');
  let invitation;
  try { invitation = await previewTeamInviteLink(token); }
  catch (error) {
    if (valid()) {
      if (['P0001','22023','42501'].includes(error.code)) forgetTeamJoin(token);
      unavailable(error.message);
      if (!['P0001','22023','42501'].includes(error.code)) {
        const retry = document.createElement('button');
        retry.className = 'primary';
        retry.textContent = 'Проверить ещё раз';
        retry.onclick = () => location.reload();
        document.querySelector('#screen').append(retry);
      }
    }
    return;
  }
  if (!valid()) return;
  const title = esc(invitation.title);
  const intent = pendingTeamJoin();
  const sameIntent = intent?.token === token;
  const cancel = () => {
    forgetTeamJoin(token);
    location.replace(user ? '#works' : '#market');
  };
  if (!user || registrationStep()) {
    show(null, 'Приглашение в команду', '<section class="entry-screen"><h2>' + title + '</h2><p>На этом объекте вы сможете получать задачи и отправлять отчёты о работе.</p><p>Для нового сотрудника потребуется профиль специалиста с именем, фото и стажем. После регистрации вы войдёте в команду.</p><div class="account-links"><button class="primary" data-join-signup>' + (user ? 'Продолжить регистрацию' : 'Зарегистрироваться и вступить') + '</button>' + (!user ? '<button data-join-login>У меня есть аккаунт</button>' : '') + '<button data-join-cancel>Отмена</button></div></section>');
    document.querySelector('[data-join-signup]').onclick = () => {
      rememberTeamJoin(token, invitation.expires_at, {signup: true, email: user?.email?.toLowerCase() || '', userId: user?.id || ''});
      location.hash = registrationStep() || 'signup';
    };
    const login = document.querySelector('[data-join-login]');
    if (login) login.onclick = () => {
      rememberTeamJoin(token, invitation.expires_at, {signup: false, email: '', userId: ''});
      location.hash = 'login';
    };
    document.querySelector('[data-join-cancel]').onclick = cancel;
    return;
  }
  const saved = profile();
  const complete = saved?.name && saved.avatar && Number.isInteger(saved.years);
  const consent = sameIntent && (intent.userId === user.id ||
    (intent.signup && intent.email && intent.email === user.email?.toLowerCase()));
  show(null, 'Приглашение в команду', '<section class="entry-screen"><h2>' + title + '</h2><p>После вступления вы увидите свои задачи по этому объекту и сможете отправлять отчёты.</p><p class="meta">Ваш аккаунт · ' + esc(user.email || saved?.name || 'Специалист') + '</p><p role="status" id="join-feedback"></p><div class="account-links"><button class="primary" data-join-confirm>' + (complete ? 'Вступить в команду' : 'Заполнить профиль и вступить') + '</button><button data-join-cancel>Отмена</button></div></section>');
  const button = document.querySelector('[data-join-confirm]');
  const back = document.querySelector('[data-join-cancel]');
  back.onclick = cancel;
  async function accept() {
    if (button.disabled || !valid()) return;
    button.disabled = back.disabled = true;
    const feedback = document.querySelector('#join-feedback');
    try {
      rememberTeamJoin(token, invitation.expires_at, {userId: user.id});
      if (!user.user_metadata?.belkhi_starting_mode) await setStartingMode('worker');
      else if (!user.user_metadata.belkhi_worker_enabled && user.user_metadata.belkhi_starting_mode !== 'worker') await enableWorkerProfile();
      if (!valid()) return;
      if (!complete) { editProfile(saved || {name: user.user_metadata?.display_name || ''}); return; }
      feedback.textContent = 'Присоединяем к команде…';
      const membership = await joinTeamInviteLink(token);
      if (!valid()) return;
      forgetTeamJoin(token);
      document.body.dataset.surface = 'app';
      show(null, 'Вы в команде', '<section class="entry-screen"><h2>' + esc(membership.tender_title || invitation.title) + '</h2><p>Здесь появятся задачи, которые назначит руководитель.</p><div class="account-links">' + link('team-project/' + membership.tender_id, 'Мои задачи на объекте', 'btn primary') + link('notifications', 'Уведомления', 'btn') + '</div></section>');
      void syncNotificationBadge({force: true});
    } catch (error) {
      if (valid()) { feedback.textContent = error.message; button.disabled = back.disabled = false; }
    }
  }
  button.onclick = accept;
  if (consent) await accept();
}
