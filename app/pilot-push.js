import {api, currentAuth} from './auth.js';
import * as cloud from './cloud.js';

const supported = () => window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
const call = (action, body = {}) => api('/belkhi-push/' + action, {method:'POST', body});
const bytes = key => Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
let observer;

async function disable(subscription) {
  // Remove the server registration as well as revoking the browser capability.
  const [server, browser] = await Promise.allSettled([
    call('unsubscribe', {endpoint:subscription.endpoint}), subscription.unsubscribe()
  ]);
  if (browser.status !== 'fulfilled' || !browser.value) throw Error('Cannot unsubscribe browser');
  return server.status === 'fulfilled';
}

export async function stopPilotPush() {
  observer?.disconnect();
  if (!cloud.pilotEnabled || !supported() || !currentAuth()) return;
  await Promise.race([
    new Promise(resolve => setTimeout(resolve, 1800)),
    (async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) await disable(subscription);
      for (const note of await registration.getNotifications({tag:'belkhi-inbox'})) note.close();
    })()
  ]).catch(() => {});
}

async function render(host, actor) {
  const box = document.createElement('section');
  const message = document.createElement('p');
  message.className = 'form-note';
  message.setAttribute('role','status');
  box.append(message);
  host.before(box);
  const valid = () => box.isConnected && currentAuth()?.user?.id === actor;
  if (!supported()) {
    message.textContent = /iPhone|iPad|iPod/.test(navigator.userAgent)
      ? 'Для уведомлений добавьте Строй Болх на экран «Домой» и откройте с него.'
      : 'Этот браузер не поддерживает уведомления на устройстве.';
    return;
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary wide';
  button.disabled = true;
  button.textContent = 'Проверяем уведомления…';
  box.prepend(button);
  let current, registration, key;
  function paint() {
    button.textContent = current ? 'Отключить на этом устройстве' : 'Включить уведомления на устройстве';
    message.textContent = current ? 'На экране появится только сообщение о новом событии.'
      : 'Имена, суммы и текст останутся внутри Строй Болх.';
    button.disabled = false;
  }
  async function load() {
    try {
      registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(reject, 7000))
      ]);
      if (!valid()) return;
      const existing = await registration.pushManager.getSubscription();
      current = existing && (await call('status', {endpoint:existing.endpoint})).subscribed ? existing : null;
      key = bytes((await call('key')).publicKey);
      if (!valid()) return;
      paint();
      button.onclick = toggle;
    } catch {
      button.disabled = false;
      button.textContent = 'Проверить ещё раз';
      message.textContent = 'Не удалось проверить уведомления на устройстве.';
      button.onclick = load;
    }
  }
  async function toggle() {
    if (!valid() || button.disabled) return;
    button.disabled = true;
    try {
      if (current) {
        const acknowledged = await disable(current);
        current = null;
        paint();
        message.textContent = acknowledged ? 'Уведомления отключены.' : 'Браузер отписан. Сервер не подтвердил отключение.';
        return;
      }
      if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
        message.textContent = 'Уведомления выключены. Разрешение можно изменить в настройках браузера.';
        return;
      }
      if (!valid()) return;
      // Do not reassign an existing subscription from another account.
      const stale = await registration.pushManager.getSubscription();
      if (stale) await stale.unsubscribe();
      const created = await registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:key});
      try {
        if (!valid() || !(await call('subscribe', created.toJSON())).subscribed || !valid()) throw Error();
        current = created;
      } catch {
        await created.unsubscribe();
        throw Error();
      }
      paint();
    } catch {
      message.textContent = 'Не удалось изменить настройку. Проверьте подключение и повторите.';
    } finally { button.disabled = false; }
  }
  await load();
}

export function startPilotPush() {
  const actor = currentAuth()?.user?.id;
  const screen = document.querySelector('#screen');
  if (!cloud.pilotEnabled || !screen || !actor || observer) return;
  let previous;
  const mount = () => {
    const host = screen.querySelector('#notifications-inbox');
    if (!host || previous === host || currentAuth()?.user?.id !== actor) return;
    previous = host;
    void render(host, actor);
  };
  observer = new MutationObserver(mount);
  observer.observe(screen, {childList:true, subtree:true});
  mount();
}
