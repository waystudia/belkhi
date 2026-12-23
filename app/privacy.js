import * as cloud from './cloud.js';
export const registrationTerms = cloud.registrationTerms === true;
export const version = '2026-12-23.1';
const key = 'stroybolh-analytics';
const guestKey = 'belkhi-visit';
function choice(){
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if(saved?.version === version && typeof saved.allowed === 'boolean' &&
       saved.time <= Date.now() && Date.now()-saved.time < 180*86400000) return saved.allowed;
  } catch {}
  return null;
}
export function analyticsAllowed(){
  if(choice() === true) return true;
  try {sessionStorage.removeItem(guestKey);} catch {}
  return false;
}
export function guestId(){
  if(!analyticsAllowed())return null;
  try {
    const id = sessionStorage.getItem(guestKey) || crypto.randomUUID();
    sessionStorage.setItem(guestKey,id);
    return id;
  } catch {return null;}
}
export const settingsButton = '<button type="button" class="privacy-open">Документы и cookie</button>';
function doc(id,title){
  return '<a href="./legal.html#'+id+'" target="_blank" rel="noopener noreferrer">'+title+'</a>';
}
export const agreements = `
  <label class="legal-check"><input required type="checkbox" name="agreement"><span>Принимаю ${doc('terms','пользовательское соглашение')}</span></label>
  <label class="legal-check"><input required type="checkbox" name="personal"><span>Даю ${doc('consent','согласие на обработку персональных данных')}</span></label>
  <div class="legal-links">${doc('policy','Политика конфиденциальности')} ${settingsButton}</div>`;
const options = '<div class="privacy-actions"><button type="button" data-choice="no">Только необходимые</button><button type="button" data-choice="yes">Разрешить аналитику</button></div>';
const explanation = 'Хранилище браузера нужно для входа и настроек. С вашего разрешения будем учитывать просмотры разделов и ошибки.';
export const notice = '<div role="region" class="analytics-notice" aria-label="Настройки cookie"><p>'+explanation+'</p>'+options+'</div>';

export function initPrivacy(){
  const panel = document.createElement('dialog');
  panel.className='privacy-panel';
  panel.setAttribute('aria-labelledby','privacy-title');
  panel.innerHTML=`<form method="dialog"><button aria-label="Закрыть">×</button></form>
    <h2 id="privacy-title">Документы и cookie</h2>
    <nav>${registrationTerms ? doc('terms','Пользовательское соглашение')+doc('policy','Политика конфиденциальности')+doc('consent','Обработка персональных данных') : ''}${doc('cookies','Cookie и аналитика')}</nav>
    <p>${explanation} После входа просмотры связаны с аккаунтом. Выбор действует в этом браузере 180 дней. Его можно изменить здесь.</p>
    <strong role="status"></strong>${options}`;
  document.body.append(panel);
  function refresh(){
    const value = choice();
    analyticsAllowed();
    document.querySelectorAll('.analytics-notice').forEach(el=>el.hidden=value!==null);
    panel.querySelector('strong').textContent=value===null?'Аналитика выключена по умолчанию':value?'Аналитика разрешена':'Только необходимые данные';
    panel.querySelectorAll('[data-choice]').forEach(btn=>btn.setAttribute('aria-pressed',String(value===(btn.dataset.choice==='yes'))));
  }
  new MutationObserver(refresh).observe(document.querySelector('#screen'),{childList:true});
  refresh();
  window.addEventListener('storage',e=>{
    if(e.key===key || e.key===null)refresh();
  });
  document.addEventListener('click',e=>{
    if(e.target.closest('.privacy-open')){refresh();panel.showModal();return;}
    const button=e.target.closest('[data-choice]');
    if(!button?.closest('.privacy-panel,.analytics-notice'))return;
    const allowed=button.dataset.choice==='yes';
    try {
      localStorage.setItem(key,JSON.stringify({version,allowed,time:Date.now()}));
    } catch {
      try {localStorage.removeItem(key);} catch {}
      refresh();
      panel.querySelector('strong').textContent='Браузер не сохранил выбор. Проверьте настройки хранилища.';
      if(!panel.open)panel.showModal();
      return;
    }
    refresh();
    panel.close();
    window.dispatchEvent(new Event('analytics-change'));
  });
}
