export const version='2026-12-23.2';
// Closed pilot. Also clear any choice made on a shared device before the pilot.
export const analyticsAllowed=()=>false;
export const guestId=()=>null;
export const settingsButton='<button type="button" class="privacy-open">Документы и cookie</button>';
function doc(id,title){
  return '<a href="./legal.html#'+id+'" target="_blank" rel="noopener noreferrer">'+title+'</a>';
}
export const agreements = manager => `
  <label class="legal-check"><input required type="checkbox" name="agreement"><span>Принимаю ${doc('terms','пользовательское соглашение')}. Мне есть 18 лет.</span></label>
  <label class="legal-check"><input required type="checkbox" name="personal"><span>Даю ${doc('consent','согласие на обработку данных рабочего профиля')}</span></label>
  ${manager?'<label class="legal-check"><input required type="checkbox" name="company"><span>Подтверждаю полномочия и ознакомление с '+doc('company','поручением компании')+'. Его нужно подписать отдельно.</span></label>':''}
  <div class="legal-links">${doc('policy','Политика конфиденциальности')} ${settingsButton}</div>`;

export function initPrivacy(){
  try {sessionStorage.removeItem('belkhi-visit');localStorage.removeItem('stroybolh-analytics');} catch {}
  const panel=document.createElement('dialog');
  panel.className='privacy-panel';
  panel.setAttribute('aria-labelledby','privacy-title');
  panel.innerHTML=`<form method="dialog"><button aria-label="Закрыть">×</button></form>
    <h2 id="privacy-title">Документы и cookie</h2>
    <nav>${doc('terms','Пользовательское соглашение')}${doc('policy','Политика конфиденциальности')}${doc('consent','Обработка данных профиля')}${doc('company','Поручение компании')}${doc('publication','Распространение данных · образец')}${doc('cookies','Cookie и аналитика')}</nav>
    <p>В закрытом тестировании аналитика и внешние push-уведомления выключены. Хранилище браузера используется для работы сервиса.</p>`;
  document.body.append(panel);
  document.addEventListener('click',e=>{
    if(e.target.closest('.privacy-open'))panel.showModal();
  });
}
