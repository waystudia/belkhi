import {initPrivacyRequests} from './privacy-requests.js';
import {initPilotAccess} from './pilot-access.js';
import {initPrivacy} from './privacy.js';
import {captureMailLink,emailScreen} from './email-access.js';
import * as pilotCloud from './cloud.js';
import {installPilotInvite} from './pilot-invite.js';
import {initPilotFeedback} from './pilot-feedback.js';
import {confirmPhotoRemoval} from './photo-removal.js?v=20261206-team-link-2';
import {saveProjectProgress} from './project-cloud.js';
import {searchTeamCandidates,createTeamInviteLink,inviteTeamMember,listTeamMembers,listAssignedProjects} from './project-team-cloud.js?v=20261206-team-link-2';
import {attachDeal,dealLabels,readDeal,crew} from './deal.js';
import {renderTeamTasks} from './team-tasks.js?v=20261220-deal';
import {initializeNotifications,syncNotificationBadge,renderNotifications} from './notifications.js?v=20261216-inbox-picker';
import {renderTeamJoin} from './team-join.js';
import {afterTeamAuth,forgetTeamJoin} from './team-join-intent.js';
import {syncAccountProfiles,saveAccountProfile,makeProfileAvatar} from './profile-cloud.js';
import {sampleCustomer,sampleWorkers,samplePeople,sampleWorkspace} from './example.js?v=crm1';
import {eventKinds,eventActors,adminPanel,restoreAdminNavigation} from './admin-panel.js?v=20261221-sample';
import {demoCustomers,demoSpecialists} from './demo-fixtures.js';
import {publishTender,submitTenderBid,chooseTenderBid,syncTenders} from './tender-cloud.js?v=20261202-1';
import {mountUnifiedCRM} from './unified-crm.js?v=20261221-archive';
import {serviceAreas,servicePlaces,serviceRegion,territoryIncludes} from './service-places.js?v=20261111-2';
import {portfolio,demoRoleSwitch,resumeExamples} from './portfolio.js?v=20261216-jobs';
import {estimateRequest,agreementJobs,bidPlan,approvedPlan} from './estimate-data.js?v=20261220-tender';
import {directoryPages,directoryTabs,renderDirectory} from './directory.js?v=20261220-deal';
import {directoryWorkers} from './directory-data.js?v=20261216-jobs';
import {mountTenderWizard,tenderParameters} from './tender-wizard.js?v=20261206-team-link-2';
import {crm,progress} from './crm.js?v=20261220-deal';
import {catalog} from './catalog.js';
import {seed} from './demo.js';
import {api, accountDestination, currentAuth, currentIdentity, isOwner, registrationStep, restoreAuth, watchSession} from './auth.js';
import {accountScreen, demoMode} from './account.js?v=20261216-jobs';
import {registrationPages, registrationScreen} from './registration.js';
import {accountKey, accountStorage, initializeAccountStorage} from './account-storage.js';
import {moderation} from './moderation.js';
import {icon} from './icons.js?v=20261109-2';
import {isStoredFile, packFile, unpackFile} from './file-storage.js';
import {finishWorkspaceEdit, openWorkspaceRoute, openWorkspaceLink, replaceWorkspaceParams, replaceWorkspaceRoute, restoreWorkspace, workspaceState} from './workspace-nav.js?v=20261202-1';

if(pilotCloud.liveEnabled)captureMailLink();
let authError;
try { await restoreAuth(); }
catch (error) { authError = error.message; }
if(currentAuth()) sessionStorage.removeItem('belkhi-demo-session');
else if(!authError && !pilotCloud.pilotEnabled) sessionStorage.setItem('belkhi-demo-session','1');
initializeAccountStorage();
let profileSyncWarning='';
try{await syncAccountProfiles(accountStorage);}catch{profileSyncWarning='Не удалось загрузить профиль с сервера. Проверьте подключение и обновите страницу.';}
watchSession();
initializeNotifications(demoMode);
const screen = document.querySelector('#screen');
if(pilotCloud.liveEnabled){
  document.querySelector('.admin-entry[href="#catalog"]')?.remove();
  document.querySelector('.rail footer').textContent='Строй Болх';
  initPrivacy();
  initPrivacyRequests();
  initPilotAccess(screen);
}
initPilotFeedback();
if(pilotCloud.pilotEnabled && !pilotCloud.liveEnabled && currentAuth())void import('./pilot-push.js').then(m=>m.startPilotPush()).catch(()=>{});
const dialog = document.querySelector('dialog');
const roles = ['Создание тендера', 'Отклики', 'Профиль исполнителя', 'Мой объект'];
const kinds = ['Строительство дома', 'Фундамент', 'Кровля', 'Электромонтаж', 'Отделочные работы'];
const durations = ['До 2 недель', 'До 1 месяца', '1–2 месяца', '3–5 месяцев', 'Указать в описании'];
const people = [
  {name:'СК ПрофСтрой', type:'Компания', photo:'team',teamSize:12,about:'Строим частные дома от фундамента до кровли. Перед заливкой показываем армирование, после каждого этапа присылаем фото.', rating:'4,8', reviews:42, factor:295/300, years:8, projects:120, terms:'Работы, инструмент и технический надзор', portfolio:['house','house2','pan'], review:'Сдали в согласованный срок. Прораб присылал фотографии после каждого этапа.'},
  {name:'Андрей Ковалёв и бригада', type:'Бригада', photo:'team2', rating:'4,9', reviews:28, factor:0.9, years:6, projects:54, terms:'Работа бригады и инструмент', portfolio:['roof','house','room'], review:'Объяснили смету до начала работ и помогли с приёмкой материалов.'},
  {name:'ДомСтрой Групп', type:'Компания', photo:'house2', rating:'4,7', reviews:19, factor:31/30, years:7, projects:76, terms:'Работы, инструмент и организация доставки', portfolio:['pan','room','house2'], review:'Удобно было сверять ход работ с планом. Получили фото и акт по завершении.'}
];
const db = await new Promise((resolve,reject) => {
  const request = indexedDB.open(accountKey('belkhi-customer'),1);
  request.onupgradeneeded = () => request.result.createObjectStore('tenders',{keyPath:'id'});
  request.onsuccess = () => resolve(request?.result);
  request.onerror = () => reject(request.error);
}).catch(() => null);
async function records(mode,operation) {
  if (!db) throw Error('Хранилище браузера недоступно. Разрешите локальное хранение данных.');
  return new Promise((resolve,reject) => {
    const tx=db.transaction('tenders',mode);
    const request=operation(tx.objectStore('tenders'));
    tx.oncomplete=()=>resolve(request?.result);
    tx.onabort=()=>reject(tx.error || Error('Не удалось сохранить данные на устройстве.'));
  });
}
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('ru-RU').format(n)+' ₽';
function viewerId(){
  if(currentAuth())return currentAuth().user.id;
  if(activeProfile()==='customer')return 'demo-customer:'+(accountStorage.getItem('belkhi-demo-customer')||'maria');
  return 'demo-worker:'+(accountStorage.getItem('belkhi-demo-specialist')||portfolioOwner());
}
function ownsTender(t){
  if(t.ownerAccount)return t.ownerAccount===viewerId();
  // Legacy records are scoped to the signed-in account's own IndexedDB database.
  return !t.demo&&!t.owner&&!t.parentId&&(Boolean(currentAuth())||!t.localDemo);
}
function bidCount(t){return t.cloud&&!ownsTender(t)?'Только заказчику':bids(t).length;}
function currentSample(){
  if(!currentAuth()&&demoMode())return samplePeople.find(p=>viewerId().split(':')[1]===p.id);
}
function demoSelector(){
  if(currentAuth()||!demoMode())return '';
  return '<label class="demo-persona">Тестовый пользователь<select id="demo-persona" aria-label="Тестовый пользователь">'+
    '<option value="local" '+(!accountStorage.getItem('belkhi-demo-specialist')&&activeProfile()==='worker'?'selected':'')+'>Мой профиль специалиста</option>'+
    '<optgroup label="Заказчики">'+[sampleCustomer,...demoCustomers].map(p=>'<option value="customer:'+p.id+'" '+(viewerId()==='demo-customer:'+p.id?'selected':'')+'>'+esc(p.name)+' · '+esc(p.city)+'</option>').join('')+'</optgroup>'+
    '<optgroup label="Специалисты">'+[...sampleWorkers,...demoSpecialists,...directoryWorkers].map(p=>'<option value="worker:'+p.id+'" '+(viewerId()==='demo-worker:'+p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</optgroup></select></label>'+
    (currentSample()&&route().page!=='example'?link('example/'+currentSample().id,'Открыть мои объекты','btn secondary'):'');
}
function bids(t) {
  if(t.cloud)return t.bids||[];
  if(t.catalogBids)return [...(t.bids||[]),...t.catalogBids.map(p=>({portfolio:[],rating:'—',projects:0,years:0,review:'Отзывов пока нет.',...people[p.id],...p,...t.offerEdits?.[p.id],about:p.id==='0' && (!p.about || p.about==='Дома под ключ. Работаем с 2016 года.')?people[0].about:p.about||people[p.id]?.about}))];
  const overrides=JSON.parse(accountStorage.getItem('belkhi-firms')||'{}');
  const samples = people.map((base, i) => ({
    ...base,...overrides[i], id:String(i), demo:true,
    price:Math.max(1,Math.round(t.budget*base.factor)),
    period:t.period==='3–5 месяцев'?['4 месяца','3–4 месяца','4 месяца'][i]:t.period==='Указать в описании'?'По условиям тендера':t.period
  }));
  return [...(t.bids || []), ...samples.map(p=>({...p,...t.offerEdits?.[p.id]})).filter(p=>(!p.deleted&&!p.hidden) || String(t.winner)===p.id)];
}
function bidById(t,id){return bids(t).find(p=>p.id===String(id))}
const channel = new BroadcastChannel(accountKey('belkhi-tenders'));
channel.onmessage=({data})=>{
  if(['offers','list','market'].includes(route().page)||(route().page==='sent'&&route().id===data))render();
};
const img = (key,alt='') => '<img src="media/'+encodeURIComponent(key)+'.jpg" alt="'+esc(alt)+'">';
const link=(hash,text,cls='btn')=>'<a class="'+cls+'" href="#'+esc(hash)+'">'+esc(text)+'</a>';
const tabs=(values,current)=>'<div class="tabs">'+values.map(v=>'<button data-tab="'+esc(v)+'" aria-pressed="'+(v===current)+'">'+esc(v)+'</button>').join('')+'</div>';
let current, generation=0, urls=[], fileUrls=new WeakMap();
let profileReturn='';
function notice(msg){document.querySelector('#message').textContent=msg}
function objectURL(file){
  if(fileUrls.has(file))return fileUrls.get(file);
  const url=URL.createObjectURL(unpackFile(file));
  urls.push(url);fileUrls.set(file,url);return url;
}
const workerPages=['worker','market','works','crew','apply','sent','crm','team-project','manual','buyer'];
const activeProfile=()=>!currentAuth()&&demoMode()?(accountStorage.getItem('belkhi-demo-role')==='customer'?'customer':'worker'):currentAuth() && accountDestination()!=='market'?'customer':'worker';

function bottomNav(page, params){
  const customerMode = activeProfile()==='customer';
  const items = pilotCloud.liveEnabled ? [
    [page==='list'?'list':'market','Главная','home'],
    ['works','Работы','helmet'],
    ['account','Профиль','person']
  ] : [
    ['market','Лента','home'],
    ['specialists','Поиск','search'],
    ['new','Создать тендер','add'],
    ['works','Работы','helmet'],
    [activeProfile(),'Профиль','person']
  ];
  const active = directoryPages.includes(page) || (page==='market' && params.get('view')==='grid') ? 'specialists'
    : ({example:'works',crm:'works','team-project':'works',manual:'works',crew:'works',apply:'market',sent:'works',offers:'list',
      profile:'list',project:'list',customer:activeProfile(),worker:activeProfile(),account:activeProfile(),'activate-worker':activeProfile()})[page] || page;
  const nav=document.querySelector('#bottom-nav'),signature=items.map(item=>item[0]).join('|');
  if(nav.dataset.items!==signature){
    nav.dataset.items=signature;
    nav.innerHTML=items.map(([path,title,symbol])=>'<a href="#'+path+'" aria-label="'+title+'" title="'+title+'">'+icon(symbol)+'<span>'+title+'</span></a>').join('');
  }
  for(const item of nav.querySelectorAll('a')){
    if(item.hash==='#'+(pilotCloud.liveEnabled&&['worker','customer','activate-worker'].includes(active)?'account':active))item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
}
function teamMembers(p){return JSON.parse(accountStorage.getItem('belkhi-team-'+p.id)||'[]')}
function crewScreen(p){
  const members=teamMembers(p);
  show(null,'Моя команда','<p class="muted">Добавьте людей, которых сможете назначать на выигранные объекты.</p>'+members.map(m=>'<div class="stage"><span class="avatar">'+esc(m.name.slice(0,1))+'</span><div><b>'+esc(m.name)+'</b><div class="meta">'+esc(m.job)+'</div></div></div>').join('')+'<form id="crew-form"><label for="member">Имя работника</label><input id="member" name="name" required maxlength="90"><label for="job">Специальность</label><input id="job" name="job" required maxlength="100" placeholder="Например, каменщик"><button class="primary wide">Добавить работника</button></form>');
}
function projectCrew(t,p){
  if(String(t.winner)!==p.id)return '';
  const team=teamMembers(p);
  return '<h3>Работники на объекте</h3><form id="staff-form"><div class="chips">'+team.map(m=>'<label><input type="checkbox" name="member" value="'+m.id+'" '+((t.staff||[]).includes(m.id)?'checked':'')+'> '+esc(m.name)+' · '+esc(m.job)+'</label>').join('')+'</div>'+(team.length?'<button class="wide secondary">Сохранить состав</button>':'<p>Добавьте первого работника в команду.</p>')+'</form>'+link('crew','Моя команда','back');
}
function customerDetails(){
  const fixture=!currentAuth()&&demoMode()?[sampleCustomer,...demoCustomers].find(p=>p.id===(accountStorage.getItem('belkhi-demo-customer')||'maria')):null;
  const p=fixture||JSON.parse(accountStorage.getItem('belkhi-customer-profile')||'null') || {name: currentAuth()?.user?.user_metadata?.display_name};
  const username=currentIdentity()?.username;
  return {p,username,savedHandle:username||accountStorage.getItem('belkhi-public-handle/customer')};
}
async function customerProfile(seq){
  const {p,savedHandle}=customerDetails();
  const all=await records('readonly',store=>store.getAll());
  if(seq!==generation)return;
  const own=all.filter(t=>!t.manual&&ownsTender(t)&&!t.parentId).sort((a,b)=>b.created-a.created);
  const labels=await dealLabels();
  if(seq!==generation)return;
  const objects=own.length?own.map(t=>tenderRow({...t,kind:t.title||t.kind},(t.winner==null?'offers/':'project/')+t.id,t.winner==null?'Отклики · '+bids(t).length:({review:'На приёмке',closed:'Закрыт'})[labels[t.id]?.status]||'В работе')).join(''):'<p class="muted">Здесь появятся ваши тендеры и объекты.</p>'+link('new','Создать тендер','btn primary');
  const owner=!currentAuth()&&demoMode()?'customer/'+(p.id||'maria'):'customer';
  const person={...p,name:p.name||(savedHandle?'@'+savedHandle:'Заказчик'),type:p.type||'Частный заказчик',handle:!currentAuth()&&demoMode()?'demo_'+(p.id||'maria'):savedHandle,objectCount:own.length};
  await portfolio(person,owner,true,portfolioUI,'','',objects);
}
function editCustomerProfile(){
  const {p,username,savedHandle}=customerDetails();
  const handle=savedHandle||'belhi_'+crypto.randomUUID().replaceAll('-','').slice(0,8);
  show(null,'Редактировать профиль','<form id="customer-form" class="customer-settings">'+
    '<section><h3>Основные сведения</h3><label for="customer-name">Имя или название<input id="customer-name" name="name" required maxlength="90" value="'+esc(p.name||'')+'" placeholder="Например, Ахмед или СК Монолит"></label>'+
    '<div class="settings-pair"><label for="customer-type">Тип профиля<select id="customer-type" name="type"><option '+(p.type==='Частный заказчик'?'selected':'')+'>Частный заказчик</option><option '+(p.type==='Компания-заказчик'?'selected':'')+'>Компания-заказчик</option></select></label>'+
    placeField('customer-city','city','Город',p.city)+'</div>'+
    '<label for="customer-handle">Ник профиля<span class="handle-field"><b>@</b><input id="customer-handle" name="handle" required maxlength="30" pattern="[A-Za-z0-9._]{3,30}" '+(username?'readonly ':'')+'value="'+esc(handle)+'"></span><small>'+(username?'@логин аккаунта':'Латиница, цифры, точка или подчёркивание')+'</small></label></section>'+
    '<section><h3>О себе</h3><label for="customer-about">Короткое описание<textarea id="customer-about" name="about" maxlength="500" rows="3" placeholder="Расскажите, какие объекты вы строите и что для вас важно">'+esc(p.about||'')+'</textarea></label></section>'+
    '<div class="privacy-note"><strong>Ваши данные защищены</strong><span>До выбора исполнителя участники тендера не видят имя, профиль и контакты заказчика.</span></div>'+
    '<button class="primary wide">Сохранить изменения</button></form>','customer');
  bindPlacePicker(document.querySelector('#customer-city-picker'));
}
document.addEventListener('submit',async e=>{
  const id=e.target.id;
  if(!['crew-form','staff-form','customer-form'].includes(id))return;
  e.preventDefault();
  const data=new FormData(e.target);
  try{
    if(id==='staff-form'){
      const p=myProfile(), projectId=current.id;
      const staff=data.getAll('member').filter(id=>teamMembers(p).some(m=>m.id===id));
      await records('readwrite',s=>{
        const req=s.get(projectId);
        req.onsuccess=()=>{if(String(req.result?.winner)===p.id)s.put({...req.result,staff})};
        return req;
      });
      channel.postMessage(projectId);
    }else{
      const name=data.get('name').trim();
      if(!name)throw Error('Укажите имя.');
      if(id==='customer-form'){
        const handle=data.get('handle').trim().toLowerCase();
        if(!/^[a-z0-9._]{3,30}$/.test(handle))throw Error('Проверьте ник профиля: используйте латиницу, цифры, точку или подчёркивание.');
        let profile={name,type:data.get('type'),city:data.get('city').trim(),about:data.get('about').trim(),handle};
        if(currentAuth()){profile=await saveAccountProfile('customer',profile);await api('/auth/v1/user',{method:'PUT',body:{data:{display_name:name}}});await restoreAuth();profileSyncWarning='';}
        accountStorage.setItem('belkhi-customer-profile',JSON.stringify(profile));
        accountStorage.setItem('belkhi-public-handle/customer',handle);
      }
      else{
        const p=myProfile(),job=data.get('job').trim();
        if(!job)throw Error('Укажите специальность.');
        accountStorage.setItem('belkhi-team-'+p.id,JSON.stringify([...teamMembers(p),{id:crypto.randomUUID(),name,job}]));
      }
    }
    if(id==='customer-form'){if(!finishWorkspaceEdit('#customer'))await render();return}
    await render();notice('Сохранено');
  }catch(error){notice(error.message)}
});

function show(step,title,body,back=''){
  const workerMode=workerPages.includes(route().page);
  const {page,params}=route();
  bottomNav(page,params);
  const steps=workerMode?['Мой профиль','Доступные заявки','Отклик на заявку','Мой отклик']:roles;
  document.querySelector('.head>span').textContent=document.body.dataset.surface==='admin'?'Администрирование':'Мой кабинет';
  document.querySelector('.rail small').textContent='СТРОЙ БОЛХ';
  document.querySelector('.rail h2').textContent='От заявки до стройки';
  const toggle=document.querySelector('#switch-role');
  toggle.hidden=!currentAuth() || page==='worker';
  toggle.innerHTML=icon('person')+'<span>'+(currentAuth()?'Аккаунт':'Войти')+'</span>';
  toggle.setAttribute('aria-label',currentAuth()?'Настройки аккаунта':'Войти');
  toggle.href=currentAuth()?'#account':'#login';
  document.querySelector('.brand').href=currentAuth()?'#'+accountDestination():demoMode()?'#market':'#login';
  document.querySelector('#bottom-nav').hidden=document.body.dataset.surface!=='app';
  document.querySelector('#workspace-saved').hidden=pilotCloud.liveEnabled||document.body.dataset.surface!=='app';
  const heading=back
    ? '<div class="screen-heading"><a href="#'+esc(back)+'" aria-label="Назад" title="Назад"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></a><h1>'+esc(title)+'</h1></div>'
    : '<h1>'+esc(title)+'</h1>';
  screen.classList.remove('unified-crm-host');
  screen.dataset.page=page;
  screen.innerHTML=heading+(['market','list','customer','worker'].includes(page)&&!(page==='market'&&params.get('view')==='grid')?demoSelector():'')+body;
  document.querySelector('#steps').innerHTML=pilotCloud.liveEnabled?'':steps.map((v,i)=>'<li class="'+(i===step?'active':'')+'"><span class="num">'+(i+1)+'</span>'+v+'</li>').join('');
  document.title=title+' · Строй Болх';
  void syncNotificationBadge({enabled:document.body.dataset.surface==='app'});
  if(profileSyncWarning&&['customer','worker'].includes(page))notice(profileSyncWarning);
}
let disposeTenderWizard,disposeTeamTasks;
function form(){
  disposeTenderWizard=mountTenderWizard({show,esc,icon,placeField,bindPlacePicker,notice,objectURL,packFile,
    storage:accountStorage,draftKey:accountKey('belkhi-tender-draft-v2'),
    publishNote:currentAuth()?'Тендер будет опубликован для специалистов. Все отклики увидите только вы; каждому специалисту доступен его собственный отклик.':'Тестовый тендер сохранится на этом устройстве. Предложения для сравнения будут демонстрационными.',
    onPublish:async(values,rawFiles)=>{
      const parentId=route().params.get('parent');
      const parent=parentId?await records('readonly',s=>s.get(parentId)):null;
      if(parentId&&parent?.winner!==myProfile()?.id)throw Error('Объект недоступен');
      const files=await Promise.all(rawFiles.map(packFile));
      let t={...values,ownerAccount:viewerId(),...(parent?{parentId,parentOwner:myProfile().id,requester:{...myProfile()}}:{}),
        budget:Number(values.budget),created:Date.now(),id:crypto.randomUUID(),files,winner:null,localDemo:!currentAuth()&&demoMode()};
      if(currentAuth())t=await publishTender(t);
      await records('readwrite',s=>s.add(t));
      channel.postMessage(t.id);location.hash='offers/'+t.id;
    }
  });
}
function customerBadge(t){
  if(!t.owner)return '';
  const record=readLocal('belkhi-customers',{})[t.owner];
  if(record?.deleted)return '';
  return '<span class="customer-badge">'+img(['maria','ivan','musa'].includes(t.owner)?t.owner:'man')+'<span>'+esc(record?.name||t.customer)+'</span></span>';
}
function tenderPhotoControls(t){
  if(t.cloud||!ownsTender(t))return '';
  const pictures=(t.files||[]).map((file,index)=>({file,index})).filter(({file})=>isStoredFile(file)&&file.type?.startsWith('image/'));
  if(!pictures.length)return '';
  return '<section class="tender-photo-management"><h3>Фотографии тендера</h3>'+pictures.map(({file,index})=>'<div class="tender-photo-item"><img src="'+esc(objectURL(file))+'" alt="'+esc(file.name||'Фото тендера')+'"><div><strong>'+esc(file.name||'Фото тендера')+'</strong><button type="button" class="saved-photo-remove" data-remove-tender-photo="'+index+'">Удалить фото</button></div></div>').join('')+'</section>';
}
function bindTenderPhotoControls(t){
  if(t.cloud||!ownsTender(t))return;
  for(const trigger of screen.querySelectorAll('[data-remove-tender-photo]'))trigger.onclick=()=>{
    const index=Number(trigger.dataset.removeTenderPhoto),file=t.files?.[index];
    if(!file||!file.type?.startsWith('image/'))return;
    confirmPhotoRemoval({title:'Удалить фотографию тендера?',description:'«'+(file.name||'Фото тендера')+'» будет удалено из материалов тендера. Сам тендер, отклики и остальные файлы сохранятся.',photoURL:objectURL(file),trigger,remove:async()=>{
      let changed=false;
      await records('readwrite',store=>{const req=store.get(t.id);req.onsuccess=()=>{
        const now=req.result,latest=now?.files?.[index];
        if(!now||now.cloud||!ownsTender(now)||now.files.length!==t.files.length||!latest||latest.name!==file.name||latest.type!==file.type||latest.lastModified!==file.lastModified)return;
        if(latest.bytes instanceof ArrayBuffer&&file.bytes instanceof ArrayBuffer){const bytes=new Uint8Array(file.bytes),current=new Uint8Array(latest.bytes);if(current.length!==bytes.length||!current.every((value,i)=>value===bytes[i]))return;}
        now.files.splice(index,1);store.put(now);changed=true;
      };return req;});
      if(!changed)throw Error('Фотография или права изменились. Обновите тендер и попробуйте снова.');
      channel.postMessage(t.id);await render();notice('Фотография тендера удалена.');
    }});
  };
}
function offers(t,filter){
  const types={'Компании':'Строительная компания','Мастера':'Частный мастер'};
  if(filter==='Бригады')filter='Компании';
  const all=bids(t), list=all.filter(p=>filter==='Все'||workerType(p.type)===types[filter]);
  const filters=['Все',...Object.keys(types)].map(name=>
    '<button data-tab="'+name+'" aria-pressed="'+(name===filter)+'">'+name+'</button>'
  ).join('');
  const photo=t.files?.find(file=>isStoredFile(file) && file.type.startsWith('image/'));
  const cover=photo?'<img src="'+objectURL(photo)+'" alt="Фото объекта">':t.id==='demo-3' && t.photo==='site' && t.description?.includes('10 × 8')?'<img src="media/foundation-plan.svg" alt="Схема ленточного основания 10 на 8 метров">':t.photo?img(t.photo,'Фото объекта'):'';
  const post=`<article class="tender-post">
    <div class="post-heading"><strong>${esc(t.title||t.kind)}</strong><small>${esc([t.kind,t.district].filter(Boolean).join(" · "))}</small></div>
    ${cover}<div class="post-caption"><dl class="post-spec"><div><dt>Бюджет</dt><dd>до ${money(t.budget)}</dd></div><div><dt>Срок работ</dt><dd>${esc(t.period)}</dd></div></dl>
    ${t.description?'<p>'+esc(t.description)+'</p>':''}${tenderParameters(t,esc)}</div></article>`;
  const cards=list.map(p=>`<article class="entry offer-row">${avatar(p)}<div><strong>${esc(p.name)}</strong>
    <small>${p.editedAt?'Изменено · ':''}${p.demo?'<b class="score">★ '+esc(p.rating)+'</b> · ':''}${esc(workerType(p.type))}${p.demo?' · Демо':''}</small>
    <div class="offer-foot"><div><b>${money(p.price)}</b><small>${esc(p.period)}</small></div>
    ${link('profile/'+t.id+'/'+encodeURIComponent(p.id),'Посмотреть','btn primary')}</div></div></article>`).join('');
  show(1,'Отклики на тендер',post+tenderPhotoControls(t)+'<h3 class="responses-title">Отклики <small>'+all.length+'</small></h3><div class="offer-filters">'+filters+'</div>'+ (cards||'<p class="muted">Таких откликов пока нет.</p>'),'list');
  bindTenderPhotoControls(t);
}
function tenderDescription(value) {
  const text = value || 'Описание работ не указано.';
  if (text.length <= 160) return '<p class="apply-description">' + esc(text) + '</p>';
  const preview = text.slice(0, 157).replace(/\s+\S*$/, '');
  return '<div class="description-fold"><p class="apply-description">' + esc(preview) +
    '<span data-ellipsis>…</span><span hidden data-remainder>' + esc(text.slice(preview.length)) +
    '</span></p><button type="button" data-description-toggle aria-expanded="false">Читать полностью</button></div>';
}
function avatar(p){return p.portrait?'<span class="avatar resume-portrait" data-portrait="'+esc(p.portrait)+'"></span>':p.demo?img(p.photo):'<span class="avatar">'+esc(p.name.trim().slice(0,1))+'</span>'}
async function profile(t,p,tab,filter){
  const live=myProfile();
  const person=live?.id===p.id?live:{...p,type:workerType(p.type)};
  const terms=`<details class="bid-details"><summary><strong>Отклик · ${esc(t.kind)}</strong>
    <b>${money(p.price)} · ${esc(p.period)}</b></summary>
    <div class="bid-expanded"><div class="bid-copy"><strong>Ваша задача</strong><small>${esc(t.district)}</small>
    ${t.description?'<p>'+esc(t.description)+'</p>':''}</div>
    ${p.terms?'<div class="bid-copy"><strong>Что предлагает исполнитель</strong><p>'+esc(p.terms)+'</p></div>':''}
    <button class="primary" data-choose="${esc(p.id)}">Выбрать исполнителя</button></div></details>`;
  await portfolio(person,p.demo?'demo/'+p.id:p.id,false,portfolioUI,terms,'offers/'+t.id+'?tab='+encodeURIComponent(filter));
}
function project(t,tab){
  const p=bidById(t,t.winner), stages=t.kind==='Строительство дома'?['Подготовительные работы','Фундамент','Коробка дома','Кровля','Отделочные работы']:['Подготовительные работы',t.kind,'Приёмка работ'];
  const team='<div class="info">'+avatar(p)+'<div><strong>'+esc(p.name)+'</strong><span>'+esc(p.type)+' · Исполнитель выбран</span></div></div>';
  const files=(t.files||[]).map(f=>'<a class="project" download="'+esc(f.name)+'" href="'+objectURL(f)+'">'+esc(f.name)+' ↓</a>').join('')||'<p class="muted">Файлы к тендеру не прикреплены.</p>';
  const plan=t.plan?.length?t.plan.map(stage=>'<details class="fold customer-project-stage"><summary><b>'+esc(stage.name)+'</b><span>'+progress([stage]).done+' / '+stage.tasks.length+' задач</span></summary><div>'+stage.tasks.map(task=>'<div class="stage"><div><b>'+esc(task.name)+'</b><div class="meta">'+(task.type==='Количество'?esc(task.count+' / '+task.target+' '+task.unit)+' · ':'')+(task.done?'Выполнено':'В работе')+'</div></div></div>').join('')+'</div></details>').join(''):stages.map((name,i)=>'<div class="stage"><span class="num">'+(i+1)+'</span><div><b>'+name+'</b><div class="meta">Запланировано</div></div></div>').join('');
  const log=(t.log||[]).slice().reverse().map(entry=>'<article class="project-log-entry"><time>'+esc(new Date(entry.at).toLocaleString('ru-RU'))+'</time><p>'+esc(entry.text)+'</p>'+(/^data:image\/(jpeg|png|webp);base64,/.test(entry.photo||'')?'<a href="'+esc(entry.photo)+'" download="Фотоотчёт"><img src="'+esc(entry.photo)+'" alt="Фотоотчёт по задаче" loading="lazy"></a>':'')+'</article>').join('')||'<p class="muted">Здесь появятся этапы, задачи и отчёты выбранного исполнителя.</p>';
  const cover=tenderMedia(t).find(file=>file.image),projectCover=cover?'<img src="'+esc(cover.url)+'" alt="Фото объекта">':'<span class="avatar">'+icon('tools')+'</span>';
  show(3,'Мой объект','<div class="info">'+projectCover+'<div><strong>'+esc(t.title||t.kind)+'</strong><div class="meta">'+esc(t.district)+'</div><span class="tag" data-deal-status>В работе</span></div></div>'+tabs(['Этапы','Команда','Документы','Журнал'],tab)+(tab==='Команда'?team:tab==='Документы'?files+tenderPhotoControls(t):tab==='Журнал'?log:plan)+'<h3>Условия заказа</h3><div class="summary"><b>'+esc(p.name)+'</b><br>'+money(p.price)+' · '+esc(p.period)+'<br>'+esc(p.terms)+'</div><p>'+esc(t.description)+'</p>','list');
  bindTenderPhotoControls(t);
  const panel=document.createElement('div');
  screen.querySelector('.info').after(panel);
  attachDeal(panel,t,'customer',{files:tab==='Документы'});
}
const profileKey='belkhi-specialist-v1';
function portfolioOwner(){
  if(currentAuth())return currentAuth().user.id;
  const key='belkhi-portfolio-owner';
  if(!accountStorage.getItem(key))accountStorage.setItem(key,crypto.randomUUID());
  return accountStorage.getItem(key);
}
function myProfile(){
  if(!currentAuth()&&demoMode()&&activeProfile()==='customer')return null;
  const fixture=!currentAuth()&&demoMode()?[...sampleWorkers,...demoSpecialists,...directoryWorkers].find(p=>p.id===accountStorage.getItem('belkhi-demo-specialist')):null;
  const p=fixture||JSON.parse(accountStorage.getItem(profileKey)||'null');
  return p && {...p,id:currentAuth()?.user.id||p.id,type:workerType(p.type),handle:currentIdentity()?.username||p.handle,teamSize:teamMembers(p).length+1};
}
function workerType(type){return ['Бригада','Компания'].includes(type)?'Строительная компания':type}
function workerEnabled(){
  const auth=currentAuth();
  const data=auth?.user?.user_metadata;
  return !auth || data?.belkhi_worker_enabled===true || data?.belkhi_starting_mode==='worker' || Boolean(myProfile());
}
const searchKey=value=>value.trim().toLocaleLowerCase('ru').replaceAll('ё','е');
const splitPlaces=value=>value.split(/[,;\n]+/).map(item=>item.trim()).filter(Boolean);
const uniqueLabels=skills=>[...new Map(skills.filter(Boolean).map(skill=>[searchKey(skill),skill])).values()];

function placeField(id,name,label,value='',required=false){
  return `<div id="${id}-picker" class="worker-picker place-field">
    <label for="${id}">${label}</label>
    <div class="worker-search">${icon('search')}<input id="${id}" name="${name}" type="search"
      maxlength="100" autocomplete="off" placeholder="Найти город или район"
      aria-controls="${id}-results" value="${esc(value)}" ${required?'required':''}></div>
    <div id="${id}-results" class="worker-suggestions" hidden></div>
    <p class="worker-picker-note" role="status"></p>
  </div>`;
}

function bindPlacePicker(picker,{excluded=()=>[],select}={}){
  const input=picker.querySelector('input[type="search"]');
  const results=picker.querySelector('.worker-suggestions');
  const note=picker.querySelector('.worker-picker-note');
  const placeKey=value=>searchKey(value).replace(/[\s‐‑–—-]+/g,' ');
  const suggest=()=>{
    const query=placeKey(input.value);
    const chosen=new Set(excluded().map(placeKey));
    const options=query?servicePlaces.filter(place=>placeKey(place).startsWith(query)&&!chosen.has(placeKey(place))):[];
    results.innerHTML=options.map(place=>'<button type="button" data-place="'+esc(place)+'">'+esc(place)+'</button>').join('');
    results.hidden=!options.length;
    note.textContent=query&&!options.length?(select?'Нет новых совпадений. Попробуйте другое название.':'В списке нет совпадений. Можно оставить введённое название.'):'';
  };
  input.oninput=input.onfocus=suggest;
  picker.addEventListener('focusout',event=>{
    if(!picker.contains(event.relatedTarget))results.hidden=true;
  });
  picker.onkeydown=event=>{
    if(event.key==='Escape'&&!results.hidden){
      event.preventDefault();
      input.focus();
      results.hidden=true;
    }
    if(event.target!==input||results.hidden||!['ArrowDown','Enter'].includes(event.key))return;
    event.preventDefault();
    const buttons=results.querySelectorAll('button');
    if(event.key==='Enter'&&buttons.length===1)buttons[0].click();
    else buttons[0]?.focus();
  };
  results.onclick=event=>{
    const option=event.target.closest('[data-place]');
    if(!option)return;
    const place=option.dataset.place;
    if(select){
      if(select(place)===false)return;
    }else{
      input.value=place;
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    input.focus();
    results.hidden=true;
    note.textContent='';
  };
}

function bindWorkerPickers(){
  const bindTags=(picker,field,read,serialize)=>{
    const input=picker.querySelector('input:not([type="hidden"])');
    const stored=picker.querySelector('input[name="'+field+'"]');
    const tags=picker.querySelector('.worker-picked');
    const note=picker.querySelector('.worker-picker-note');
    const selected=read(stored.value);
    const paint=()=>{
      stored.value=serialize(selected);
      tags.innerHTML=selected.map((item,index)=>'<button type="button" data-remove-tag="'+index+
        '" aria-label="Убрать '+esc(item)+'">'+esc(item)+' <span aria-hidden="true">×</span></button>').join('');
    };
    tags.onclick=event=>{
      const button=event.target.closest('[data-remove-tag]');
      if(!button)return;
      selected.splice(Number(button.dataset.removeTag),1);
      note.textContent='';
      paint();
      input.focus();
    };
    paint();
    return {input,selected,note,paint};
  };
  const geo=document.querySelector('#worker-area-picker');
  const areas=bindTags(geo,'areas',splitPlaces,items=>items.join(', '));
  geo.querySelector('[data-all-region]').onclick=()=>{areas.selected.splice(0,areas.selected.length,serviceRegion);areas.input.value='';areas.paint();geo.querySelector('.worker-suggestions').hidden=true;};
  bindPlacePicker(geo,{
    excluded:()=>areas.selected,
    select(place){
      if([...areas.selected,place].join(', ').length>240){
        areas.note.textContent='Список мест слишком длинный. Уберите одно из выбранных.';
        return false;
      }
      areas.selected.push(place);
      areas.input.value='';
      areas.paint();
    }
  });

  const custom=document.querySelector('#worker-skill-picker');
  const skills=bindTags(custom,'custom_skills',JSON.parse,JSON.stringify);
  const toggle=document.querySelector('#worker-skill-toggle');
  const editor=custom.querySelector('#worker-skill-editor');
  const editorState=custom.querySelector('[name="skill_editor_open"]');
  toggle.onclick=()=>{
    const open=editor.hidden;
    editor.hidden=!open;
    editorState.value=open?'1':'0';
    toggle.setAttribute('aria-expanded',String(open));
    if(open)skills.input.focus();
  };
  const addSkill=()=>{
    const skill=skills.input.value.trim().replace(/\s+/g,' ');
    if(!skill)return;
    const standard=kinds.find(kind=>searchKey(kind)===searchKey(skill));
    if(standard){
      const checkbox=[...custom.closest('fieldset').querySelectorAll('input[name="skills"]')].find(field=>field.value===standard);
      checkbox.checked=true;
    }else if(!skills.selected.some(item=>searchKey(item)===searchKey(skill))){
      if(skills.selected.length>=12){skills.note.textContent='Можно добавить до 12 своих специализаций.';return}
      skills.selected.push(skill);
      skills.paint();
    }
    skills.input.value='';
    skills.note.textContent='Добавлено: '+skill;
    skills.input.focus();
  };
  custom.querySelector('.worker-custom button').onclick=addSkill;
  skills.input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();addSkill()}};
}

function editProfile(p={},joining=false){
  const name=p.name||'Исполнитель';
  const types=[['Частный мастер','person'],['Строительная компания','home']];
  const draft=workspaceState()?.draft;
  const values=new URLSearchParams(draft?.id==='worker-profile'?draft.values:[]);
  const places=values.has('city')||!values.has('areas')
    ?uniqueLabels([values.get('city')??p.city,...splitPlaces(values.get('areas')??p.areas??'')]).join(', ')
    :values.get('areas');
  const customSkills=(p.skills||[]).filter(skill=>!kinds.includes(skill));
  const skillEditorOpen=values.get('skill_editor_open')==='1';
  show(null,joining?'Профиль специалиста':'Настройки профиля',`<form id="worker-profile" data-joining="${joining}">
    <div class="worker-editor-identity">
      <span class="settings-avatar" aria-hidden="true">${esc(name.slice(0,1).toUpperCase())}</span>
      <div><strong>${esc(name)}</strong><small>Профиль исполнителя</small></div>
    </div>
    <section aria-labelledby="work-identity">
      <h2 id="work-identity">Основные сведения</h2>
      ${joining&&pilotCloud.liveEnabled?'<p class="muted">Для пилота используйте условное имя. Фотография не нужна.</p>':''}
      ${joining&&!pilotCloud.liveEnabled?'<label>Фото профиля<input type="file" name="profile_photo" accept="image/jpeg,image/png,image/webp" '+(p.avatar?'':'required')+'></label>'+(p.avatar?'<img width="64" height="64" src="'+esc(p.avatar)+'" alt="Текущее фото профиля">':''):''}
      <label>Имя или название команды<input id="work-name" name="name" maxlength="90" required value="${esc(p.name||'')}"></label>
      <fieldset class="worker-formats">
        <legend>Формат работы</legend>
        <div>${types.map(([type,symbol])=>`<label><input type="radio" name="type" value="${type}" ${(p.type||types[0][0])===type?'checked':''}>${icon(symbol)}<span>${type}</span></label>`).join('')}</div>
      </fieldset>
      <label>О себе<textarea id="work-about" name="about" rows="2" maxlength="1500" placeholder="Расскажите о вашем опыте и работах">${esc(p.about||'')}</textarea></label>
    </section>
    <section aria-labelledby="work-location">
      <h2 id="work-location">География и стаж</h2>
      <div id="worker-area-picker" class="worker-picker">
        <label for="work-areas">Города и районы работы</label>
        <div class="worker-search">${icon('search')}<input id="work-areas" name="area_query" type="search" maxlength="100" autocomplete="off" placeholder="Найти город или район" aria-controls="worker-area-results"></div>
        <input type="hidden" name="areas" value="${esc(places)}">
        <button type="button" class="btn secondary" data-all-region>По всей ЧР</button><div id="worker-area-results" class="worker-suggestions" hidden></div>
        <div class="worker-picked" role="group" aria-label="Выбранные места"></div>
        <p class="worker-picker-note" role="status"></p>
      </div>
      <label class="worker-years">Стаж, лет<input id="work-years" type="number" inputmode="numeric" min="0" max="100" name="years" ${joining&&!pilotCloud.liveEnabled?'required':''} value="${esc(p.years??'')}"></label>
    </section>
    <fieldset class="specialties">
      <legend>Специализация</legend>
      <div class="chips">${kinds.map(kind=>`<label><input type="checkbox" name="skills" value="${esc(kind)}" ${p.skills?.includes(kind)?'checked':''}> ${esc(kind)}</label>`).join('')}
        <button id="worker-skill-toggle" type="button" aria-expanded="${skillEditorOpen}" aria-controls="worker-skill-editor">${icon('add')} Другая специальность</button>
      </div>
      <div id="worker-skill-picker" class="worker-picker">
        <div id="worker-skill-editor" ${skillEditorOpen?'':'hidden'}>
          <label for="work-custom-skill">Название специальности</label>
          <div class="worker-custom"><input id="work-custom-skill" name="skill_query" maxlength="60" placeholder="Например, сварочные работы"><button type="button" aria-label="Добавить специализацию">${icon('add')}</button></div>
        </div>
        <input type="hidden" name="skill_editor_open" value="${skillEditorOpen?'1':'0'}">
        <input type="hidden" name="custom_skills" value="${esc(values.get('custom_skills')??JSON.stringify(customSkills))}">
        <div class="worker-picked" role="group" aria-label="Добавленные специализации"></div>
        <p class="worker-picker-note" role="status"></p>
      </div>
    </fieldset>
    <button class="primary wide">${joining?'Сохранить и вступить в команду':'Сохранить профиль'}</button>
    ${joining?'<button type="button" class="wide" data-join-profile-cancel>Отмена</button>':''}
  </form>`,joining?'':'worker');
  bindWorkerPickers();
  if (joining) document.querySelector('[data-join-profile-cancel]').onclick = ()=>{
    forgetTeamJoin(route().id);
    location.replace('#works');
  };
}
function myBid(t,p){const bid=[...(t.bids||[]),...(t.demo?t.catalogBids||[]:[])].find(b=>b.id===p.id);return bid && {...bid,...t.offerEdits?.[bid.id]}}
const marketCategories=[
  ['Фундамент','site','Фундамент'], ['Строительство дома','house','Строительство'],
  ['Кровля','roof','Кровля'], ['Отделочные работы','room','Отделка'], ['Электромонтаж',null,'Электрика']
];
const savedTab='Сохранённые';
const savedTenders=()=>new Set(readLocal('belkhi-saved-tenders',[]));
const detailRoute=(t,p)=>'#'+(myBid(t,p)?'sent/':'apply/')+encodeURIComponent(t.id);
function tenderMedia(t){
  const files=(t.files||[]).filter(isStoredFile).map(file=>({
    url:objectURL(file),name:file.name,image:file.type.startsWith('image/')
  }));
  if(t.photo)files.unshift({url:'media/'+encodeURIComponent(t.photo)+'.jpg',name:'Фото объекта',image:true});
  if(t.id==='demo-3' && t.description?.includes('10 × 8')){
    files.push({url:'media/foundation-plan.svg',name:'Схема основания',image:true});
  }
  return files;
}
const bidPlural=new Intl.PluralRules('ru');
function feedPost(t,p,saved){
  const target=ownsTender(t)?'#offers/'+encodeURIComponent(t.id):detailRoute(t,p), own=myBid(t,p);
  const files=tenderMedia(t);
  const media=files.map((file,index)=>`<a class="feed-slide" href="${esc(target)}" data-view-key="${esc(t.id+'/'+index)}" aria-label="${esc(t.kind+' · '+file.name)}">
    ${file.image?'<img loading="lazy" src="'+esc(file.url)+'" alt="'+esc(file.name)+'">':'<strong>Документ заказчика</strong>'}
    ${files.length>1?'<span class="media-position">'+(index+1)+' / '+files.length+'</span>':''}</a>`).join('');
  const responseTarget='#apply/'+encodeURIComponent(t.id)+'?respond=1';
  const responseAction=ownsTender(t)?`<a class="btn primary" href="${esc(target)}">Смотреть отклики</a>`:own
    ? `<a class="btn primary" href="${esc(target)}">Мой отклик</a>`
    : t.winner==null?`<a class="btn primary" href="${esc(responseTarget)}">Откликнуться</a>`:'';
  const photoBudget=files.some(file=>file.image);
  const budget=`<strong aria-label="Бюджет заказчика ${esc(money(t.budget))}">${money(t.budget)}</strong>`;
  const bookmark=`<button class="workspace-icon bookmark" type="button" data-save-tender="${esc(t.id)}" aria-label="Сохранить тендер" aria-pressed="${saved}">${icon('bookmark')}</button>`;
  const count=bidCount(t);
  const countWord={one:'отклик',few:'отклика',many:'откликов',other:'отклика'}[bidPlural.select(count)];
  const title=(t.title||t.kind).replace(/(\d)\s+(м[²³]?)(?=\s|$|[,.])/gu,'$1\u00a0$2');
  return `<article class="feed-post">
    <div class="post-heading"><span class="feed-subject-icon">${icon('tools')}</span><div><a href="${esc(target)}"><strong>${esc(t.kind)}</strong></a><small>${esc(t.district)}${t.demo||t.localDemo?' · Демо':''}${t.winner!=null?' · Закрыт':''}</small></div>${bookmark}</div>
    ${media?'<div class="feed-visual"><div class="feed-cover feed-gallery" data-gallery="'+esc(t.id)+'">'+media+'</div>'+(photoBudget?'<span class="feed-photo-budget">'+budget+'</span>':'')+'</div>':''}
    <div class="feed-caption">
      <h3 class="feed-title"><a href="${esc(target)}">${esc(title)}</a></h3>
      <div class="feed-conditions">${photoBudget?'':budget}${t.period?'<span>'+esc(t.period)+'</span>':''}<span>${count} ${countWord}</span></div>
      ${t.description?'<p class="feed-summary-description">'+esc(t.description)+'</p>':''}
      ${responseAction?'<div class="feed-tender-actions">'+responseAction+'</div>':''}
    </div></article>`;
}
function marketTile(t,p){
  const cover=tenderMedia(t).find(file=>file.image);
  return `<a class="market-tile" href="${esc(detailRoute(t,p))}"><span class="market-tile-media">
    ${cover?'<img loading="lazy" src="'+esc(cover.url)+'" alt="">':icon('tools')}
    ${t.demo?'<small>Демо</small>':''}</span>
    <strong>${esc(t.kind)}</strong><span>${esc(t.district)}</span><b>${money(t.budget)}</b></a>`;
}
function tenderRow(t, target, status, ownerVisible=false){
  const attachment=t.files?.find(f=>isStoredFile(f) && f.type.startsWith('image/'));
  const thumb=attachment?'<img src="'+objectURL(attachment)+'" alt="">':t.photo?img(t.photo,''):'<span class="tender-placeholder" aria-hidden="true">⌂</span>';
  return '<a class="tender-card" href="#'+esc(target)+'">'+thumb+'<div class="tender-details"><strong>'+esc(t.title||t.kind)+'</strong><span class="meta">'+esc(t.district)+' · '+esc(t.period)+'</span><div class="tender-price"><b>'+money(t.budget)+'</b><span class="tag">'+esc(status)+'</span></div>'+(ownerVisible?customerBadge(t):'')+'</div></a>';
}

function market(tenders,p,params){
  const grid=params.get('view')==='grid';
  const filter=params.get('tab')||(p.skills.length&&!grid?'По специальности':'Все');
  const saved=savedTenders();
  const available=tenders.filter(t=>!t.manual && (myBid(t,p) || t.cloud || ownsTender(t) || ((t.demo||t.localDemo||t.owner) && t.parentOwner!==p.id)));
  const relevant=available.filter(t=>{
    if(filter==='Мои отклики')return myBid(t,p);
    if(filter===savedTab)return saved.has(t.id);
    return t.winner==null && (filter==='Все' || p.skills.includes(t.kind));
  }).sort((a,b)=>b.created-a.created);
  const choices=key=>[...new Set(available.map(t=>t[key]).filter(Boolean))].sort();
  const region=serviceRegion;
  const areaNames=new Set(servicePlaces);
  const geoOptions=[{name:region,type:'region',district:''},...serviceAreas,
    ...choices('district').filter(name=>!areaNames.has(name)).map(name=>({name,type:'city',district:''}))];
  const showSearch=grid || filter===savedTab;
  const filters=`<form id="feed-filter" ${showSearch?'':'hidden'}>
    ${showSearch?`
    <div class="market-search-field">${icon('search')}<input type="search" name="query" id="tender-search" aria-label="Поиск объектов" placeholder="Город, вид работ или объект"></div>
    <button type="button" class="workspace-icon" id="filter-open" aria-haspopup="dialog" aria-label="Фильтры">${icon('filter')}<small hidden></small></button>
    ` : ''}
    <dialog id="market-panel" aria-labelledby="filter-title">
      <div class="market-panel-head"><h3 id="filter-title">Фильтры</h3><button type="button" class="workspace-icon" id="filter-close" aria-label="Закрыть фильтры">×</button></div>
      <div class="market-panel-content">
      <fieldset class="market-geography"><legend>Где искать работу</legend>
        <div class="worker-search">${icon('search')}<input type="search" name="geo_query" aria-label="Найти территорию" placeholder="Название города, села или района" autocomplete="off"></div>
        <div id="filter-selected" class="worker-picked" role="group" aria-label="Выбранные территории"></div>
        <div class="market-geo-options" role="group" aria-label="Список территорий">
          ${geoOptions.map(place=>`<label data-geo-type="${place.type}"><input type="checkbox" name="city" value="${esc(place.name)}" aria-label="${esc(place.name)}"><span><strong>${esc(place.name)}</strong><small>${esc(place.type==='region'?'Все населённые пункты республики':place.type==='district'?'Район · Чеченская Республика':place.parent||place.district||({city:'Город',district:'Район',village:'Сельский населённый пункт'})[place.type])}</small></span></label>`).join('')}
        </div>
        <p id="filter-geo-empty" class="form-note" hidden>Ничего не найдено. Попробуйте другое название.</p>
      </fieldset>
      <fieldset class="market-work-kinds"><legend>Тип работ</legend><div class="chips">
        ${['',...new Set([...kinds,...choices('kind')])].map(kind=>`<label><input type="radio" name="kind" value="${esc(kind)}" ${!kind?'checked':''}>${esc(kind||'Все работы')}</label>`).join('')}
      </div></fieldset>
      <div class="pair"><label>Бюджет от, ₽<input name="min" type="number" min="0" inputmode="numeric" placeholder="От"></label><label>До, ₽<input name="max" type="number" min="0" inputmode="numeric" placeholder="До"></label></div>
      </div>
      <div class="filter-actions"><button type="reset">Сбросить</button><button type="button" class="primary" id="filter-done">Показать тендеры</button></div>
    </dialog></form>`;
  const categories='<div class="round-shortcuts market-categories" data-gallery="market-categories" aria-label="Виды работ">'+
    marketCategories.map(([kind,photo,title])=>`<button type="button" data-kind="${kind}" aria-pressed="false">
      <span class="shortcut-circle">${photo?img(photo):icon('tools')}</span><span>${title}</span></button>`).join('')+'</div>';
  const modes=[['Все','Все'],['По специальности','Подходящие'],['Мои отклики','Мои отклики']];
  const switcher=filter===savedTab?'':'<div class="market-modes" aria-label="Лента тендеров">'+modes.map(([value,label])=>
    `<button data-tab="${value}" aria-pressed="${filter===value}">${label}</button>`).join('')+'</div>';
  const profileHint=!grid&&filter!==savedTab&&accountDestination()==='market'&&workerEnabled()&&!myProfile()
    ? '<p class="market-profile-hint">Готовы откликаться? '+link('worker?edit=1','Заполнить профиль','back')+'</p>' : '';
  show(1,filter===savedTab?savedTab:grid?'Поиск тендеров':'Тендеры',(grid?directoryTabs('market?view=grid'):'')+filters+categories+switcher+profileHint+
    '<div id="results" class="'+(grid?'market-grid':'market-stream')+'"></div>');
  screen.dataset.marketView=filter===savedTab?'saved':grid?'grid':'feed';
  const form=screen.querySelector('#feed-filter');
  const panel=form.querySelector('#market-panel');
  const opener=form.querySelector('#filter-open');
  const resultsNode=screen.querySelector('#results');
  const chips=[...screen.querySelectorAll('[data-kind]')];
  const restored=new FormData();
  for(const [key,value] of workspaceState()?.filters||[]) {
    if(showSearch || key==='kind')restored.append(key,value);
  }
  for(const control of form.querySelectorAll('[name]')){
    if(['checkbox','radio'].includes(control.type)){if(restored.has(control.name))control.checked=restored.getAll(control.name).includes(control.value);}
    else if(restored.has(control.name))control.value=restored.get(control.name);
  }
  if(opener)opener.onclick=()=>panel.showModal();
  form.querySelector('#filter-done').onclick=form.querySelector('#filter-close').onclick=()=>panel.close();
  const geography=[...panel.querySelectorAll('[data-geo-type]')];
  const selected=panel.querySelector('#filter-selected');
  selected.onclick=event=>{
    const button=event.target.closest('[data-remove-place]');
    if(!button)return;
    const field=geography.map(row=>row.querySelector('input')).find(field=>field.value===button.dataset.removePlace);
    field.checked=false;
    results();
    panel.querySelector('[name="geo_query"]').focus();
  };
  function results(){
    const checked=geography.map(row=>row.querySelector('input')).filter(input=>input.checked);
    for(const input of checked){
      if(checked.some(parent=>parent!==input&&territoryIncludes(parent.value,input.value)))input.checked=false;
    }
    const values=new FormData(form);
    const query=String(values.get('query')||'').trim().toLocaleLowerCase('ru');
    const cities=values.getAll('city');
    const kind=values.get('kind');
    const geoQuery=searchKey(String(values.get('geo_query')||'')).replace(/[\s‐‑–—-]+/g,' ');
    let geoCount=0;
    for(const row of geography){
      const input=row.querySelector('input');
      const ancestor=cities.find(city=>city!==input.value&&territoryIncludes(city,input.value));
      input.disabled=Boolean(ancestor);
      const place=geoOptions.find(place=>place.name===input.value);
      const description=place.type==='region'?'Все населённые пункты республики':
        place.type==='district'?'Район · '+region:place.parent||place.district||({city:'Город',village:'Сельский населённый пункт'})[place.type];
      row.querySelector('small').textContent=ancestor?'Уже включено: '+ancestor:description;
      const matches=!geoQuery||searchKey(input.value).replace(/[\s‐‑–—-]+/g,' ').includes(geoQuery);
      row.hidden=!matches;
      if(matches)geoCount++;
    }
    panel.querySelector('#filter-geo-empty').hidden=geoCount>0;
    selected.innerHTML=cities.map(city=>'<button type="button" data-remove-place="'+esc(city)+'" aria-label="Убрать '+esc(city)+'">'+esc(city)+' <span aria-hidden="true">×</span></button>').join('');
    if(opener){
      const count=cities.length+['kind','min','max'].filter(key=>values.get(key)).length;
      opener.setAttribute('aria-label',count?'Фильтры, выбрано '+count:'Фильтры');
      opener.querySelector('small').hidden=!count;
      opener.querySelector('small').textContent=count;
    }
    for(const chip of chips)chip.setAttribute('aria-pressed',String(chip.dataset.kind===kind));
    const visible=relevant.filter(t=>(filter!==savedTab||saved.has(t.id))&&
      (!cities.length||cities.some(city=>territoryIncludes(city,t.district)))&&(!kind||t.kind===kind)&&
      (!values.get('min')||Number(t.budget)>=Number(values.get('min')))&&
      (!values.get('max')||Number(t.budget)<=Number(values.get('max')))&&
      [t.kind,t.district,t.description].join(' ').toLocaleLowerCase('ru').includes(query));
    form.querySelector('#filter-done').textContent='Показать тендеры · '+visible.length;
    resultsNode.innerHTML=visible.map(t=>{
      if(grid)return marketTile(t,p);
      if(t.winner==null||filter===savedTab)return feedPost(t,p,saved.has(t.id));
      const own=myBid(t,p);
      const status=!own?'Тендер закрыт':String(t.winner)===own.id?'Вас выбрали':'Выбран другой исполнитель';
      return tenderRow(t,detailRoute(t,p).slice(1),status);
    }).join('')||'<p class="market-empty">'+(filter===savedTab&&!saved.size?'Здесь появятся тендеры, которые вы сохранили.':
      filter==='Мои отклики'&&!relevant.length?'Здесь появятся ваши предложения по тендерам.':
      'Тендеры не найдены. Попробуйте другой запрос или измените фильтры.')+'</p>';
  }
  for(const chip of chips)chip.onclick=()=>{
    const next=form.elements.kind.value===chip.dataset.kind?'':chip.dataset.kind;
    for(const radio of form.querySelectorAll('[name="kind"]'))radio.checked=radio.value===next;
    results();
  };
  resultsNode.onclick=event=>{
    const button=event.target.closest('[data-save-tender]');
    if(!button)return;
    const id=button.dataset.saveTender;
    if(saved.has(id))saved.delete(id);else saved.add(id);
    writeLocal('belkhi-saved-tenders',[...saved]);
    if(filter===savedTab&&!saved.has(id)){results();screen.focus({preventScroll:true})}
    else button.setAttribute('aria-pressed',String(saved.has(id)));
  };
  form.oninput=results;
  form.onreset=()=>setTimeout(results,0);
  form.onsubmit=event=>event.preventDefault();
  results();
}
async function workerScreen(page,id,params,seq){
  const savedProfile=myProfile();
  const p=savedProfile||{id:portfolioOwner(),name:currentAuth()?.user?.user_metadata?.display_name||'Исполнитель',handle:currentIdentity()?.username,skills:[]};
  if(page==='worker'){
    if(!workerEnabled()){
      const tender=params.get('tender');
      replaceWorkspaceRoute('#activate-worker'+(tender&&/^[a-z0-9-]+$/i.test(tender)?'?tender='+tender:''));
      await render();
      return;
    }
    if(params.has('edit'))editProfile(savedProfile || {name: currentAuth()?.user?.user_metadata?.display_name});
    else await portfolio(p,p.id,true,portfolioUI,'',profileReturn||'market');
    return;
  }
  if(page==='manual'){
    show(null,'Новый объект',`<form id="manual-project">
      <p class="form-note">Свой заказ в разделе «Работы». Этапы добавите после создания.</p>
      <label>Название объекта<input name="kind" placeholder="Например, дом из кирпича" required maxlength="100"></label>
      ${placeField('manual-district','district','Город или район','',true)}
      <div class="project-terms">
        <label>Бюджет, ₽<input type="number" inputmode="numeric" name="budget" min="1" placeholder="350 000" required></label>
        <label>Срок работ<input name="period" placeholder="3 недели" required maxlength="80"></label>
      </div>
      <button class="primary" type="submit">Создать объект</button>
    </form>`,'works');
    bindPlacePicker(document.querySelector('#manual-district-picker'));
    document.querySelector('#manual-project').onsubmit=async e=>{
      e.preventDefault();const f=e.target,b=e.submitter||f.querySelector('button[type=submit]');b.disabled=true;
      try{const data=Object.fromEntries(new FormData(f)),id=crypto.randomUUID();
        await records('readwrite',s=>s.add({...data,id,created:Date.now(),manual:true,winner:p.id,description:'',files:[],bids:[]}));
        location.hash='crm/'+id;
      }catch(error){notice(error.message)}finally{b.disabled=false}
    };return
  }
  if(page==='crew'){crewScreen(p);return}
  if(page==='works'){
    if(!currentAuth()&&demoMode()){
    const demoId='crm-demo-'+p.id;
    const deletedManual=JSON.parse(accountStorage.getItem('belkhi-deleted-manual-projects')||'[]');
    if(!deletedManual.includes(demoId)&&!await records('readonly',s=>s.get(demoId))){
      const plan=[{id:'prep',name:'Подготовка',tasks:[{id:'mark',name:'Разметить участок',type:'Галочка',done:true,assignee:'',due:''}]},{id:'base',name:'Фундамент',tasks:[{id:'rebar',name:'Связать арматуру',type:'Количество',count:40,target:100,unit:'м',done:false,assignee:'',due:''},{id:'pour',name:'Залить бетон',type:'Галочка',done:false,assignee:'',due:''}]}];
      await records('readwrite',s=>s.put({id:demoId,kind:'Демо · Дом 120 м²',district:'Грозный',period:'2 месяца',budget:850000,photo:'house',manual:true,demo:true,winner:p.id,created:0,plan,log:[{at:Date.now(),text:'Демо · Разметка участка завершена. Арматура: 40 из 100 м.',photo:null}]}));
    }
    const secondId=demoId+'-finish';
    if(!deletedManual.includes(secondId)&&!await records('readonly',s=>s.get(secondId))){
      await records('readwrite',s=>s.put({id:secondId,kind:'Демо · Отделка квартиры',district:'Цоци-Юрт',period:'3 недели',budget:240000,photo:'room',manual:true,demo:true,winner:p.id,created:1,plan:[{id:'finish',name:'Чистовая отделка',tasks:[{id:'paint',name:'Покрасить стены',type:'Галочка',done:true,assignee:'',due:''},{id:'floor',name:'Уложить пол',type:'Количество',count:30,target:60,unit:'м²',done:false,assignee:'',due:''}]}],log:[{at:Date.now(),text:'Демо · Стены покрашены. Напольное покрытие уложено на 30 м².'}]}));
    }
    }
    const all=await records('readonly',s=>s.getAll());if(seq!==generation)return;
    const sorted=all.filter(t=>!currentAuth()||!t.demo).sort((a,b)=>b.created-a.created);
    const managerJobs=sorted.filter(t=>String(t.winner)===p.id);
    const accountId=currentAuth()?.user?.id;
    let assigned=[],teamInvitations=[],serverPeople=[];
    if(accountId){
      show(null,'Работы','<p role="status">Проверяем доступ к вашим объектам…</p>');
      try{
        assigned=await listAssignedProjects();
        const rosters=await Promise.all(managerJobs.filter(job=>job.cloud).map(job=>listTeamMembers(job.id)));
        teamInvitations=rosters.flat();
        if(teamInvitations.some(i=>i.status==='accepted') || assigned.length){
          const roles=await import('./project-team-cloud.js?v=20261216-inbox-picker').then(api=>api.specialties()).catch(()=>null);
          if(roles){
            for(const invite of teamInvitations)invite.specialty=roles.find(r=>!r.incoming && r.membership===invite.id);
            for(const job of assigned)job.projectSkill=roles.find(r=>r.incoming && r.tender_id===job.id)?.current;
          }else notice('Не удалось загрузить специальности. Обновите страницу.');
        }
        serverPeople=[...new Map(teamInvitations.filter(row=>row.status==='accepted').map(row=>[row.member_id,{id:row.member_id,name:row.member_name||row.member_handle,job:'Сотрудник команды',serverMember:true,teamMembershipId:row.id}])).values()];
        if(assigned.length&&!serverPeople.some(person=>person.id===accountId))serverPeople.push({id:accountId,name:p.name||'Вы',job:'Ваши задачи',serverMember:true});
      }catch(error){if(seq!==generation)return;show(null,'Не удалось загрузить работы','<p>'+esc(error.message)+'</p><button class="primary" data-team-load-retry>Повторить загрузку</button>');screen.querySelector('[data-team-load-retry]').onclick=()=>render();return;}
      if(seq!==generation||currentAuth()?.user?.id!==accountId)return;
    }
    const labels=accountId?await dealLabels():{};
    if(seq!==generation)return;
    for(const job of [...assigned,...managerJobs])job.dealLabel=labels[job.id];
    const jobs=[...managerJobs.map(job=>({...job,canInviteTeam:Boolean(accountId&&job.cloud&&job.dealLabel?.status!=="closed"&&(job.winner===accountId||job.ownerAccount===accountId))})),...assigned.filter(job=>!managerJobs.some(own=>own.id===job.id))];
    const me=viewerId(),isCurrent=()=>seq===generation && viewerId()===me;
    let agreementError=false;
    try{
      const contracts=await estimateRequest({me,isCurrent,demo:!accountId},'contracts');
      if(!isCurrent())return;
      const agreed=agreementJobs(contracts).filter(job=>!job.tenderId||!jobs.some(t=>t.id===job.tenderId));
      jobs.unshift(...agreed);
      for(const job of agreed){
        const id=job.plan[0].tasks[0].assignee;
        if(!serverPeople.some(p=>p.id===id))serverPeople.push({id,name:job.worker,job:'По договору',serverMember:true});
      }
    }catch{
      if(!isCurrent())return;
      agreementError=true;
    }
    const offers=sorted.filter(t=>myBid(t,p)&&String(t.winner)!==p.id);
    show(null,'Работы','');
    if(agreementError)notice('Не удалось загрузить договоры. Обновите «Работы».');
    screen.classList.add('unified-crm-host');
    const managerAction = async (projectId, run) => {
      if (!accountId || currentAuth()?.user?.id !== accountId) throw Error('Войдите в аккаунт заново.');
      if (!jobs.some(job => job.id === projectId && job.canInviteTeam)) throw Error('Выберите свой общий объект.');
      const result = await run();
      if (currentAuth()?.user?.id !== accountId) throw Error('Аккаунт изменился. Откройте «Работы» снова.');
      return result;
    };
    mountUnifiedCRM(screen,{onRefresh:()=>{if(isCurrent())render()},crewDemo:!accountId && demoMode(),noticeProject:!accountId && demoMode() && params.has('notice') ? 'crm-demo-'+p.id : '',teamInvitations,serverPeople,authoritativeTeamProjects:Boolean(accountId),canInviteTeam:jobs.some(job=>job.canInviteTeam),
      onSpecialty:({membership,skill})=>managerAction(teamInvitations.find(i=>i.id===membership)?.tender_id,async()=>{
        const api=await import('./project-team-cloud.js?v=20261216-inbox-picker');
        return api.specialties({mid:membership,skill_name:skill});
      }),
      onSearchTeam:({projectId,query})=>managerAction(projectId,()=>searchTeamCandidates({tenderId:projectId,query})),
      onCreateTeamLink:({projectId})=>managerAction(projectId,()=>createTeamInviteLink(projectId)),
      onInviteTeam:({projectId,handle})=>managerAction(projectId,()=>inviteTeamMember({tenderId:projectId,handle})),
      deletedProjectIds:JSON.parse(accountStorage.getItem('belkhi-deleted-manual-projects')||'[]'),jobs:jobs.map(job=>{if(job.agreement)return job;const thumbnail=tenderMedia(job).find(file=>file.image)?.url;const contractor=job.winner===p.id?p:job.bids?.find(b=>b.id===job.winner);return {...job,mapContractor:contractor?{id:contractor.id,name:contractor.name,phone:contractor.phone||''}:null,winningTerms:job.winner===p.id?bidById(job,job.winner)?.terms||'':'',thumbnailUrl:thumbnail?new URL(thumbnail,location.href).href:''}}),people:teamMembers(p),onPeopleChange:members=>{try{accountStorage.setItem('belkhi-team-'+p.id,JSON.stringify(members))}catch{notice('Не удалось обновить список команды. Освободите место в хранилище браузера.')}},offers:offers.map(t=>({id:t.id,name:t.kind,status:t.winner==null?'На рассмотрении':'Тендер закрыт'}))});
    return;
  }
  if(page==='market'){const all=await records('readonly',s=>s.getAll());if(seq===generation)market(all,p,params);return}
  if(page==='team-project'){
    show(null,'Мои задачи на объекте','<p role="status">Проверяем доступ и загружаем назначенные задачи…</p>','works');
    try{
      const assigned=await listAssignedProjects();if(seq!==generation)return;
      const job=assigned.find(job=>job.id===id);
      if(!job){show(null,'Доступ к объекту закрыт','<p>У вас нет действующего приглашения на этот объект.</p>'+link('works','Мои работы','btn primary'),'works');return;}
      if(params.get('tab')==='people'){
        const api=await import('./project-team-cloud.js?v=20261216-inbox-picker');
        const role=(await api.specialties()).find(row=>row.incoming && row.tender_id===id);
        if(seq!==generation)return;
        if(!role)throw Error('Участие в команде не подтверждено.');
        const membership=await readDeal(id).catch(()=>null);
        if(seq!==generation)return;
        show(null,job.title,`<section class="team-assigned-work">
          <nav class="employee-tabs">${link('team-project/'+id,'Задачи','btn secondary')}<strong aria-current="page">Команда</strong></nav>
          <h2>Ваша роль на объекте</h2>
          <div class="employee-role"><strong>${esc(p.name||'Сотрудник')} · Вы</strong>
          <b>${esc(role.current)}</b><small>Только на этом объекте</small></div>
          ${membership?'<section class="deal-panel">'+crew(membership,true)+'</section>':''}
          ${link('works','Все мои работы','btn secondary')}</section>`,'works');
        return;
      }
      disposeTeamTasks=renderTeamTasks(job,{esc,show,link,notice,focusTask:params.get('task'),isCurrent:()=>seq===generation});
    }catch(error){if(seq===generation)show(null,'Не удалось загрузить задачи','<p>'+esc(error.message)+'</p>'+'<button class="primary" data-team-load-retry>Повторить загрузку</button>'+link('works','Мои работы','btn secondary'),'works');if(seq===generation)screen.querySelector('[data-team-load-retry]').onclick=()=>render();}
    return;
  }
  const t=await records('readonly',s=>s.get(id));if(seq!==generation)return;
  if(!t){location.replace('#market');return}
  current=t;
  if(page==='apply'&&ownsTender(t)){location.replace('#offers/'+t.id);return}
  if(page==='buyer'){location.replace('#works');return}
  if(page==='crm'){if(t.winner!==p.id){location.replace('#works');return}const roster=t.cloud?await listTeamMembers(t.id):[];if(seq!==generation)return;const accepted=roster.filter(row=>row.status==='accepted').map(row=>({id:row.member_id,name:row.member_name||row.member_handle,job:'Сотрудник команды'}));const allMembers=[...teamMembers(p).filter(member=>!accepted.some(person=>person.id===member.id)),...accepted];crm({...t,winningTerms:bidById(t,t.winner)?.terms||''},p,{esc,show,link,teamMembers:()=>allMembers,records,render,notice,channel,objectURL,focusTask:params.get('task'),rememberDeletedProject:id=>{const key='belkhi-deleted-manual-projects',before=accountStorage.getItem(key)||'[]',ids=JSON.parse(before);accountStorage.setItem(key,JSON.stringify([...new Set([...ids,id])]));return()=>accountStorage.setItem(key,before);},persistProject:async now=>{const saved=await saveProjectProgress(now);return {...now,plan:saved.plan,log:saved.log,projectRevision:saved.revision};}});
    const dealRoot=document.createElement('div');
    screen.querySelector('.crm-overview').after(dealRoot);
    attachDeal(dealRoot,t,'manager',{refresh:render});
    if(t.internal)return;
    const children=(await records('readonly',s=>s.getAll())).filter(child=>child.parentId===t.id);
    if(seq!==generation)return;
    const canHire=!t.cloud || dealRoot.dataset.state==='active';
    screen.insertAdjacentHTML('beforeend','<section data-subcontract'+(canHire||children.length?'':' hidden')+'><h3>Субподряд</h3><span data-hire'+(canHire?'':' hidden')+'>'+link('new?parent='+encodeURIComponent(t.id),'＋ Нанять на часть работ','btn secondary pill')+'</span>'+children.map(child=>tenderRow(child,(child.winner==null?'offers/':'project/')+child.id,child.winner==null?'Сравнить отклики · '+bids(child).length:'В работе')).join('')+'</section>');return}
  const own=myBid(t,p);
  const attachments=tenderMedia(t);
  const cover=attachments.find(file=>file.image);
  const requestCard='<article class="apply-request">'+
    (cover?'<button type="button" class="apply-cover" data-cover aria-label="Открыть фото объекта"><img src="'+esc(cover.url)+'" alt="'+esc(cover.name)+'"></button>':'')+
    '<div class="apply-request-body"><div class="apply-request-head"><div><h2>'+esc(t.title||t.kind)+'</h2><span>'+esc([t.kind,t.district].filter(Boolean).join(' · '))+'</span></div><span class="tag">'+(t.winner==null?'Приём откликов':'Закрыт')+'</span></div>'+
    '<dl class="apply-facts"><div><dt>Бюджет заказчика</dt><dd>'+money(t.budget)+'</dd></div><div><dt>Желаемый срок</dt><dd>'+esc(t.period)+'</dd></div><div><dt>Откликов</dt><dd class="bid-count-people"><span>'+bidCount(t)+'</span><span class="bid-people" aria-hidden="true">'+Array.from({length:Math.min(3,Math.max(0,Number(bidCount(t))||0))},()=>icon('person')).join('')+'</span></dd></div></dl>'+
    tenderDescription(t.description)+tenderParameters(t,esc)+'</div></article>';
  const intro=requestCard;
  const editing=Boolean(own && t.winner==null && params.has('edit'));
  if(own && !editing){
    const status=t.winner==null?'Отклик отправлен':String(t.winner)===own.id?'Заказчик выбрал вас':'Выбран другой исполнитель';
    show(3,status,intro+'<article class="entry offer-row own-offer">'+avatar({...p,...own})+'<div><strong>'+esc(own.name||p.name)+' <small>Ваш отклик'+(own.editedAt?' · Изменено':'')+'</small></strong><div><b>'+money(own.price)+'</b> · '+esc(own.period)+'</div><p>'+esc(own.terms)+'</p></div></article>'+(t.winner==null?link('sent/'+t.id+'?edit=1','Редактировать отклик','btn secondary'):'')+(String(t.winner)===p.id?link('crm/'+t.id,'Открыть объект в CRM','btn primary'):'')+projectCrew(t,p)+link('market?tab='+encodeURIComponent('Мои отклики'),'Мои отклики','btn secondary'),'market');return
  }
  if(t.winner!=null){show(2,'Тендер закрыт',intro+'<p>Заказчик уже выбрал исполнителя.</p>','market');return}
  const materials=attachments.length>1||attachments.some(file=>!file.image)
    ? '<details class="fold apply-files"><summary>Материалы заказчика</summary><div>'+
      attachments.map(file=>'<a class="project" href="'+esc(file.url)+'" target="_blank" rel="noopener">'+esc(file.name)+'</a>').join('')+'</div></details>'
    : '';
  if(!savedProfile){
    const enabled=workerEnabled();
    show(2,'Тендер',requestCard+materials+'<div class="tender-next"><p>Для отклика понадобится профиль исполнителя.</p>'+
      link((enabled?'worker?edit=1&tender=':'activate-worker?tender=')+encodeURIComponent(id),
        enabled?'Заполнить профиль':'Стать исполнителем','btn primary')+'</div>','market');
    return;
  }
  if(currentAuth()&&t.demo){show(2,'Тестовый тендер',requestCard+'<p class="demo-note">Предложения в этом тендере демонстрационные. Для проверки ролей откройте демоверсию без входа в аккаунт. Для настоящих откликов создайте новый тендер.</p>','market');return;}
  const stages=({
    'Фундамент':['Закупка материалов','Разметка','Копка траншей','Подготовка основания','Опалубка','Армирование','Заливка бетона','Распалубка'],
    'Кровля':['Закупка материалов','Демонтаж покрытия','Монтаж обрешётки','Укладка покрытия','Монтаж водостока'],
    'Электромонтаж':['Закупка материалов','Прокладка кабеля','Установка розеток','Сборка щита','Подключение освещения'],
    'Отделочные работы':['Закупка материалов','Демонтаж','Подготовка поверхностей','Чистовая отделка'],
    'Строительство дома':['Закупка материалов','Фундамент','Возведение стен','Перекрытия','Кровля']
  })[t.kind] || [];
  const scope=stages.length?'<fieldset class="bid-scope"><legend>Какие работы возьмёте?</legend><div>'+stages.map(stage=>'<label><input type="checkbox" name="stage" value="'+esc(stage)+'">'+esc(stage)+'</label>').join('')+'</div><section data-extra-work></section><button type="button" data-add-work>＋ Добавить ещё</button></fieldset>':'';
  const topics=['Об опыте','О сроках','Вопрос'];
  const durations=['1 день','2–3 дня','1 неделя','До 2 недель','3 недели','1 месяц','1–2 месяца','3–6 месяцев'];
  show(2,'Отклик на заявку',requestCard+materials+
    '<button type="button" class="primary wide" data-open-bid>'+ (editing?'Редактировать отклик':'Откликнуться')+'</button><dialog class="bid-sheet" aria-label="Оформление отклика"><button type="button" class="bid-grip" data-close-bid aria-label="Закрыть панель"><span></span></button><section class="bid-compose"><div class="bid-compose-head"><h3>Ваш отклик</h3><span>'+esc(t.subtype||t.kind)+'</span></div>'+
    '<form id="bid-form">' +
    scope+'<label for="bid-comment">Сообщение заказчику</label><div class="bid-phrases">'+topics.map((label,i)=>'<button type="button" aria-expanded="false" aria-controls="bid-topic-'+i+'" data-phrase="'+i+'">＋ '+esc(label)+'</button>').join('')+'</div>'+
    topics.map((label,i)=>'<label hidden class="bid-topic">'+(i===2?'Вопрос заказчику':label)+'<input id="bid-topic-'+i+'" data-topic="'+(i===2?'Вопрос заказчику':label)+'" maxlength="1500" disabled></label>').join('')+
    '<textarea id="bid-comment" name="terms" maxlength="1500" placeholder="Укажите, что входит в стоимость, когда готовы начать и какую гарантию даёте"></textarea>'+
    '<div class="bid-fields"><div><label for="bid-price">Стоимость работ, ₽<input id="bid-price" name="price" type="number" inputmode="numeric" min="1" max="100000000000" required aria-describedby="price-example"></label><small id="price-example">Например, '+Math.round(Number(t.budget)*.9).toLocaleString('ru-RU')+' ₽</small></div>'+
    '<div><label for="bid-duration">Срок выполнения<select id="bid-duration" required><option value="">Выберите</option>'+durations.map(duration=>'<option>'+duration+'</option>').join('')+'<option value="custom">Свой срок</option></select></label></div></div>'+
    '<label class="bid-custom-period" hidden>Свой срок<input id="bid-period" name="period" maxlength="80" placeholder="Например, 10 дней"></label>'+
    '<p data-bid-error role="alert" hidden></p><div class="bid-submit"><button class="primary" type="submit">'+(editing?'Сохранить изменения':'Отправить отклик')+'</button></div></form></section></dialog>','market');
  const sheet=screen.querySelector('.bid-sheet'), form=sheet.querySelector('form');
  if(editing){
    form.dataset.edit='1';
    for(const key of ['price','period','terms'])form.elements[key].value=own[key]??'';
  }
  const duration=form.querySelector('#bid-duration'), periodInput=form.elements.period;
  let customPeriod=durations.includes(periodInput.value)?'':periodInput.value;
  duration.value=customPeriod?'custom':periodInput.value;
  const updateDuration=()=>{
    const custom=duration.value==='custom';
    periodInput.parentElement.hidden=!custom;
    periodInput.required=custom;
    periodInput.value=custom?customPeriod:duration.value;
  };
  periodInput.oninput=()=>{customPeriod=periodInput.value;};
  duration.onchange=updateDuration;
  updateDuration();
  const comment=form.elements.terms;
  const boxes=[...form.querySelectorAll('[name=stage]')];
  if(boxes.length){
    const [first,...rest]=comment.value.split('\n');
    const selected=first.startsWith('Беру на себя: ')?first.slice('Беру на себя: '.length).split(', '):[];
    if(selected.length && selected.every(stage=>stages.includes(stage))){
      boxes.forEach(box=>box.checked=selected.includes(box.value));
      comment.value=rest.join('\n').trimStart();
    }
  }
  const extraWork=form.querySelector('[data-extra-work]');
  if(extraWork){
    function addWork(value=''){
      const row=document.createElement('div');
      row.className='extra-work-row';
      row.innerHTML='<input name="extraWork" maxlength="120" aria-label="Название дополнительной работы" placeholder="Название работы"><button type="button" aria-label="Убрать работу">×</button>';
      extraWork.append(row);
      const input=row.querySelector('input');
      input.value=value;
      row.querySelector('button').onclick=()=>{row.remove();form.querySelector('[data-add-work]').focus();};
      return input;
    }
    form.querySelector('[data-add-work]').onclick=()=>addWork().focus();
    if(editing){
      const parts=comment.value.split('\n\n');
      while(parts[0]?.startsWith('Доп. работа: ') && !parts[0].includes('\n')){
        addWork(parts.shift().slice('Доп. работа: '.length));
      }
      comment.value=parts.join('\n\n');
    }
  }
  for(const button of form.querySelectorAll('[data-phrase]')){
    const input=form.querySelector('#'+button.getAttribute('aria-controls'));
    const setOpen=open=>{
      input.disabled=!open;
      input.parentElement.hidden=!open;
      button.setAttribute('aria-expanded',String(open));
      button.textContent=(open?'✓ ':'＋ ')+topics[Number(button.dataset.phrase)];
    };
    const prefix=input.dataset.topic+': ';
    const paragraphs=comment.value.split('\n\n');
    const index=paragraphs.findIndex(part=>part.startsWith(prefix)&&!part.includes('\n'));
    if(editing && index>=0){
      input.value=paragraphs.splice(index,1)[0].slice(prefix.length);
      comment.value=paragraphs.join('\n\n');
      setOpen(true);
    }
    button.onclick=()=>{
      setOpen(input.disabled);
      if(!input.disabled)input.focus();
    };
  }
  screen.querySelector('[data-open-bid]').onclick=()=>sheet.showModal();
  const grip=sheet.querySelector('[data-close-bid]');
  let startY=null, dragged=false;
  grip.onpointerdown=e=>{startY=e.clientY;dragged=false;grip.setPointerCapture(e.pointerId);};
  grip.onpointermove=e=>{
    if(startY===null)return;
    const dy=Math.max(0,e.clientY-startY);
    if(dy>6)dragged=true;
    sheet.style.transform='translateY('+dy+'px)';
  };
  grip.onpointerup=e=>{
    if(startY!==null && e.clientY-startY>55)sheet.close();
    startY=null;sheet.style.transform='';
  };
  grip.onpointercancel=()=>{startY=null;dragged=false;sheet.style.transform='';};
  grip.onclick=e=>{if(!dragged||e.detail===0)sheet.close();dragged=false;};
  sheet.onclick=e=>{
    if(e.target!==sheet)return;
    const r=sheet.getBoundingClientRect();
    if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)sheet.close();
  };
  if(editing || params.has('respond'))sheet.showModal();
}
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!['worker-profile','bid-form'].includes(form.id))return;
  event.preventDefault();const data=new FormData(form);
  const value=key=>String(data.get(key)||'').trim();
  const submit=form.querySelector('button.primary');submit.disabled=true;
  try{
    if(form.id==='worker-profile'){
      if(!currentAuth())accountStorage.setItem('belkhi-demo-specialist','');
      if(!workerEnabled())return;
      const query=value('skill_query').replace(/\s+/g,' ');
      const pendingSkill=kinds.find(kind=>searchKey(kind)===searchKey(query))||query;
      const skills=uniqueLabels([...data.getAll('skills'),...JSON.parse(value('custom_skills')),pendingSkill]);
      if(value('area_query'))throw Error('Выберите город или район из подсказок либо очистите поиск.');
      if(skills.filter(skill=>!kinds.some(kind=>searchKey(kind)===searchKey(skill))).length>12)throw Error('Можно добавить до 12 своих специализаций.');
      const [city]=splitPlaces(value('areas'));
      if(!skills.length||!value('name')||!city)throw Error('Укажите имя, место работы и хотя бы одну специальность.');
      let profile={id:myProfile()?.id||portfolioOwner(),name:value('name'),city,years:value('years'),areas:value('areas'),about:value('about'),type:workerType(value('type'))||'Частный мастер',skills};
      if (form.dataset.joining === 'true' && !pilotCloud.liveEnabled) {
        const file = form.elements.profile_photo.files[0];
        if (file) profile.avatar = await makeProfileAvatar(file);
        else if (!myProfile()?.avatar) throw Error('Добавьте фото профиля.');
        if (profile.years === '') throw Error('Укажите стаж. Если только начинаете, введите 0.');
      }
      if(currentAuth()){profile=await saveAccountProfile('worker',profile);await api('/auth/v1/user',{method:'PUT',body:{data:{display_name:profile.name}}});await restoreAuth();profileSyncWarning='';}
      accountStorage.setItem(profileKey,JSON.stringify(profile));
      if(!currentAuth() && history.state?.workspaceOrigin?.source==='#my-resume')accountStorage.setItem('belkhi-demo-role','worker');
      if (form.dataset.joining === 'true') { if (form.isConnected) await render(); return; }
      const tender=route().params.get('tender');
      const target=history.state?.workspaceOrigin?.source==='#my-resume'?'#my-resume':tender&&/^[a-z0-9-]+$/i.test(tender)?'#apply/'+tender:'#worker';
      if(!finishWorkspaceEdit(target))await render();
      return
    }
    const id=current.id, p=myProfile(), period=value('period'),price=Number(value('price'));
    if(!p||!period||!Number.isSafeInteger(price)||price<=0||price>100000000000)throw Error('Проверьте цену и срок выполнения.');
    if(ownsTender(current))throw Error('Нельзя откликнуться на собственный тендер.');
    if(currentAuth()&&current.demo)throw Error('Это тестовый тендер. Для проверки откликов выберите тестового пользователя в демоверсии.');
    const selected=data.getAll('stage');
    const details=[...form.querySelectorAll('[data-topic]:enabled')].filter(input=>input.value.trim()).map(input=>input.dataset.topic+': '+input.value.trim());
    const terms=[selected.length?'Беру на себя: '+selected.join(', '):'',...data.getAll('extraWork').map(item=>item.trim()).filter(Boolean).map(item=>'Доп. работа: '+item),value('terms'),...details].filter(Boolean).join('\n\n');
    if(terms.length>1500)throw Error('Сократите комментарий. Выбранные работы и сообщение должны поместиться в 1500 символов.');
    const bid={...p,id:currentAuth()?.user.id||p.id,price,period,terms};
    const editing=form.dataset.edit==='1';
    if(editing){
      if(!myBid(current,p)||current.winner!=null)throw Error('Редактирование недоступно.');
      bid.editedAt=current.cloud?await api('/rest/v1/rpc/belkhi_edit_bid',{method:'POST',body:{p_tender:id,p_price:price,p_period:period,p_terms:bid.terms}}):new Date().toISOString();
    }else if(current.cloud)await submitTenderBid(current,p,bid);
    let failure;
    await records('readwrite',store=>{
      const req=store.get(id);
      req.onsuccess=()=>{const tender=req.result;
        if(!tender||tender.winner!=null){failure='Приём предложений по этому тендеру завершён.';return}
        if(editing){
          if(!myBid(tender,p)){failure='Отклик не найден.';return;}
          if(tender.bids?.some(b=>b.id===bid.id))store.put({...tender,bids:tender.bids.map(b=>b.id===bid.id?{...b,price,period,terms:bid.terms,editedAt:bid.editedAt}:b)});
          else store.put({...tender,offerEdits:{...tender.offerEdits,[bid.id]:{...tender.offerEdits?.[bid.id],price,period,terms:bid.terms,editedAt:bid.editedAt}}});
          return;
        }
        if(myBid(tender,p))return;
        store.put({...tender,bids:[...(tender.bids||[]),bid]});
      };return req;
    });
    if(failure)throw Error(failure);
    channel.postMessage(id);location.hash='sent/'+id;
  }catch(error){const feedback=form.querySelector('[data-bid-error]');if(feedback){feedback.hidden=false;feedback.textContent=error.message;}else notice(error.message)}finally{submit.disabled=false}
});

const readLocal=(key,fallback)=>JSON.parse(accountStorage.getItem(key)||JSON.stringify(fallback));
const writeLocal=(key,value)=>accountStorage.setItem(key,JSON.stringify(value));
const portfolioUI={show,esc,link,objectURL,notice,render,showSamples:demoMode(),signedIn:Boolean(currentAuth())};
function route(){
  const [path,query]=location.hash.slice(1).split('?');const [page,id,index]=path.split('/');
  return {page:page||(currentAuth()?accountDestination():demoMode()?'market':'login'),id,index,params:new URLSearchParams(query)};
}
let seeded;
let disposeDirectory;
const accountUI={show,notice,esc,link,workerEnabled,activeProfile,render};
async function render(){
  if(pilotCloud.liveEnabled)captureMailLink();
  disposeTenderWizard?.();disposeTenderWizard=null;
  disposeTeamTasks?.();disposeTeamTasks=null;
  disposeDirectory?.();disposeDirectory=null;
  const seq=++generation;const {page,id,index,params}=route();
  dialog.close();notice('');urls.forEach(URL.revokeObjectURL);urls=[];fileUrls=new WeakMap();current=null;
  const auth=currentAuth();
  const mailPage=pilotCloud.liveEnabled&&['mail-signup','mail-recovery','forgot','recover-code'].includes(page);
  const isRegistration=mailPage||registrationPages.includes(page);
  const isSettings=['account','activate-worker'].includes(page);
  const isAccountPage=isRegistration||page==='join'||['login','start'].includes(page)||isSettings;
  document.body.dataset.surface = ['admin','admin-preview'].includes(page) ? 'admin' : page==='catalog' ? 'catalog'
    : isAccountPage&&!isSettings&&!(page==='start'&&auth?.user?.user_metadata?.belkhi_starting_mode) ? 'account' : 'app';
  try{
    if(mailPage){emailScreen(page,accountUI);return;}
    if(pilotCloud.liveEnabled&&['admin-preview','catalog','example'].includes(page)){location.replace('#'+(auth?accountDestination():'login'));return;}
    const pending=registrationStep();
    if(page==='join'){
      await renderTeamJoin(id,{...accountUI,syncNotificationBadge,isCurrent:()=>seq===generation,profile:myProfile,editProfile:p=>editProfile(p,true)});
      return;
    }
    if(auth && !pending && (!location.hash || page==='login' || page==='signup-confirm')){
      const next=afterTeamAuth(accountDestination());
      if(next.startsWith('join/')){location.replace('#'+next);return;}
    }
    if(pending && page!==pending){location.replace('#'+pending);return}
    if(!auth && pilotCloud.pilotEnabled && !pilotCloud.liveEnabled && page==='signup'){location.replace('#login?invite=');return}
    if(isRegistration){
      const guestStep=['signup','signup-confirm'].includes(page);
      if((auth && !pending) || (!auth && !guestStep)){
        location.replace('#'+(auth?accountDestination():'signup'));return;
      }
      registrationScreen(page,accountUI,authError);
      return;
    }
    if(page==='admin-preview'){await adminPanel({id,params,...accountUI,isCurrent:()=>seq===generation,preview:true});return;}
    if(page==='admin'){
      if(!auth){accountScreen('admin',accountUI,authError);if(!pilotCloud.liveEnabled)screen.insertAdjacentHTML('beforeend','<a class="btn secondary" href="#admin-preview">Посмотреть демонстрацию админки</a>');return}
      if(!isOwner()){
        show(null,'Администрирование','<p>У этого аккаунта нет прав администратора.</p>'+link('account','Настройки аккаунта','btn'));
        return;
      }
      await adminPanel({id,params,...accountUI,isCurrent:()=>seq===generation});
      return;
    }
    if(page==='catalog'){await catalog(false,params.get('section'),{show,notice,render});return}
    if(!auth && (!demoMode() || isSettings || page==='start') && !['login','signup'].includes(page)){
      location.replace('#login');return;
    }
    if(auth && page==='login'){location.replace('#'+accountDestination());return}
    if(auth && !isAccountPage && accountDestination()==='start'){location.replace('#start');return}
    if(isAccountPage){
      accountScreen(page,accountUI,authError);
      if(page==='login'&&!pilotCloud.liveEnabled)installPilotInvite(screen);
      return;
    }
    if(pilotCloud.liveEnabled){
      // Keep existing sign-in return addresses, but no public feed, portfolio
      // or directory routes in a closed deployment, including direct links.
      if(page==='market'||page==='list'){
        show(null,'Закрытый пилот',`
          <section class="deal-panel">
            <h2>Работа на объектах</h2>
            <p>${auth.user.user_metadata?.company_version==='2026-12-23.2'?'Откройте «Работы», чтобы создать объект или посмотреть задачи своей команды.':'Откройте «Работы», чтобы посмотреть свои задачи и отправить отчёт.'}</p>
            ${link('works','Открыть работы','btn primary wide')}
          </section>
          <p>Для присоединения к объекту откройте личную ссылку от руководителя.</p>
          <p class="muted">Общий поиск и публикации отключены. Для проверки используйте вымышленные адреса и примеры работ без личных данных.</p>
          ${link('account','Настройки и обратная связь','btn secondary wide')}`);
        return;
      }
      if((page==='worker'||page==='customer')&&!params.has('edit')){
        show(null,page==='worker'?'Профиль исполнителя':'Профиль заказчика',
          '<p>Профиль не публикуется в общем поиске. Имя и сведения об участии в работе доступны команде вашего объекта.</p>'+
          link(page+'?edit=1','Редактировать профиль','btn primary wide'),'account');
        return;
      }
      if(!['works','crm','team-project','customer','worker','notifications'].includes(page)){
        location.replace('#works');
        return;
      }
    }
    if(page==='example'||(page==='works'&&currentSample()&&!params.has('notice'))){
      const viewer=page==='example'?id:currentSample().id;
      if(auth||!samplePeople.some(p=>p.id===viewer)){location.replace('#market');return}
      const response=await fetch('example/foundation.json');
      if(!response.ok)throw new Error('Не удалось загрузить объекты');
      const data=await response.json();
      if(seq!==generation)return;
      selectPersona(viewer===sampleCustomer.id?'customer':'worker',viewer);
      show(null,'Работы','');
      screen.classList.add('unified-crm-host');
      mountUnifiedCRM(screen,{jobs:[],people:[],offers:[],archive:sampleWorkspace(data,viewer,{eventKinds,eventActors})});
      return;
    }
    if(!pilotCloud.liveEnabled&&!seeded)seeded=seed(records).catch(()=>{seeded=null});
    if(['market','apply','list','offers','profile','project','sent','works','crm','customer'].includes(page))await seeded;
    if(auth&&['market','apply','list','offers','profile','project','sent','works','crm','customer'].includes(page))await syncTenders(records);
    if(seq!==generation)return;
    if(directoryPages.includes(page)){
      const me=viewerId(),profile=myProfile(),displayName=profile?.name||customerDetails().p?.name||'Заказчик';
      const isCurrent=()=>seq===generation && viewerId()===me;
      const dispose=await renderDirectory(page,id,params,{
        ...accountUI,screen,me,displayName,profile,isCurrent,demo:!auth,demoSelector,
        skills:[...new Set([...kinds,...directoryWorkers.flatMap(p=>p.skills),'Каменщик','Сантехник','Кровельщик'])],
        getDemoTender:async id=>{
          const t=await records('readonly',s=>s.get(id));
          if(!t||t.cloud||t.winner==null)return null;
          return {...t,chosen:bidById(t,t.winner)};
        },
        onTenderApproved:async(tenderId,quote)=>{
          if(!isCurrent()||auth)return;
          let problem;
          await records('readwrite',s=>{
            const read=s.get(tenderId);
            read.onsuccess=()=>{
              try{
                const t=read.result;
                if(!t||t.cloud||!ownsTender(t))throw Error('Объект недоступен.');
                s.put({...t,plan:approvedPlan(t.plan,quote)});
              }catch(e){problem=e;}
            };
            return read;
          });
          if(problem)throw problem;
          channel.postMessage(tenderId);
        },
        getPortfolio:profile?()=>resumeExamples(profile.id):null,
        go(hash){
          if(!isCurrent())return;
          if(!finishWorkspaceEdit('#'+hash))render();
        }
      });
      if(isCurrent())disposeDirectory=dispose;
      else dispose?.();
      return;
    }
    if(page==='notifications'){await renderNotifications({...accountUI,openWorkspaceRoute,
      demoHouse:auth?'':'crm-demo-'+(myProfile()?.id||portfolioOwner()),isCurrent:()=>seq===generation});return;}
    if(workerPages.includes(page)){await workerScreen(page,id,params,seq);return}
    if(page==='customer'){
      if(!auth&&!demoMode()){location.replace('#worker'+(params.has('edit')?'?edit=1':''));return}
      if(params.has('edit'))editCustomerProfile();
      else await customerProfile(seq);
      return;
    }
    if(page==='inbox'){location.replace('#list');return}
    if(page==='new'){
      const parentId=params.get('parent');
      if(parentId){const parent=await records('readonly',s=>s.get(parentId));if(!parent||parent.winner!==myProfile()?.id){notice('Объект недоступен');return}}
      form();return
    }
    if(page==='list'){
      const all=await records('readonly',s=>s.getAll());
      if(seq!==generation)return;
      const own=all.filter(t=>!t.manual && ownsTender(t) && !t.parentId).sort((a,b)=>b.created-a.created);
      const labels=await dealLabels();
      if(seq!==generation)return;
      const sections=['Ищем исполнителя','В работе','На приёмке','Закрытые объекты'].map((name,i)=>{
        const active=i>0;
        const items=own.filter(t=>(t.winner==null?0:({closed:3,review:2})[labels[t.id]?.status]||1)===i);
        if(!items.length)return '';
        const rows=items.map(t=>{
          if(!active)return tenderRow(t,'offers/'+t.id,'Сравнить отклики · '+bids(t).length);
          const winner=bidById(t,t.winner);
          const stage=t.plan?.find(s=>progress([s]).done<s.tasks.length);
          return tenderRow(t,'project/'+t.id,[winner?.name,i>1?i===3?'Закрыт':'На приёмке':stage?.name||'Ход работ'].filter(Boolean).join(' · '));
        }).join('');
        return '<section class="object-group"><h3>'+name+' <small>'+items.length+'</small></h3>'+rows+'</section>';
      }).join('');
      show(null,'Мои объекты',link('new','＋ Создать тендер','btn primary new-tender')+(sections||'<p class="muted">Создайте первый тендер, чтобы получить предложения исполнителей.</p>'));return
    }
    const t=id&&await records('readonly',s=>s.get(id));if(seq!==generation)return;
    if(!t||t.manual){location.replace('#list');return}
    if(!ownsTender(t)){show(null,'Доступ ограничен','<p>Отклики на этот тендер может просматривать только его заказчик. Специалисту доступен собственный отклик.</p>'+link('apply/'+t.id,'Открыть тендер','btn primary'),'market');return;}
    current=t;
    if(t.winner!=null&&page!=='project'){location.replace('#project/'+id);return}
    const tab=params.get('tab');
    if(page==='project'&&t.winner!=null)project(t,tab||'Этапы');
    else if(page==='profile'&&bidById(t,index))await profile(t,bidById(t,index),tab,params.get('from')||'Все');
    else offers(t,tab||'Все');
  }catch(e){notice(e.message)}
}
document.addEventListener('change',async event=>{
  if(event.target.id!=='demo-persona'||currentAuth()||!demoMode())return;
  const [role,id]=event.target.value.split(':');
  if(samplePeople.some(p=>p.id===id)){location.hash='example/'+id;return}
  selectPersona(role,id);
  if(['market','recruiting'].includes(route().page))await render();else location.hash=role==='customer'?'list':'worker';
});
function selectPersona(role,id){
  if(role==='customer'){
    accountStorage.setItem('belkhi-demo-role','customer');accountStorage.setItem('belkhi-demo-customer',id);
  }else{
    accountStorage.setItem('belkhi-demo-role','worker');accountStorage.setItem('belkhi-demo-specialist',id||'');
  }
}
document.addEventListener('click',async e=>{
  const a=e.target.closest('a,button');if(!a)return;
  if(a.dataset.demoRole&&!currentAuth()&&demoMode()){accountStorage.setItem('belkhi-demo-role',a.dataset.demoRole==='customer'?'customer':'worker');location.hash=activeProfile();return;}
  if(a.dataset.tab){
    const r=route();r.params.set('tab',a.dataset.tab);
    replaceWorkspaceParams(r.params,r.page==='market');
    const here=location.hash;
    await render();
    if(location.hash===here){
      const selected=[...screen.querySelectorAll('[data-tab]')].find(button=>button.dataset.tab===a.dataset.tab);
      selected?.focus({preventScroll:true});
    }
    return;
  }
  if(a.tagName==='A' && (document.body.dataset.surface==='app' || a.matches('.screen-heading a'))){
    if(a.hash?.startsWith('#profile/')&&route().params.get('tab')&&!a.hash.includes('?')){
      a.hash+='?from='+encodeURIComponent(route().params.get('tab'));
    }
    openWorkspaceLink(e,a);
  }
  if(a.hasAttribute('data-description-toggle')){
    const open=a.getAttribute('aria-expanded')==='false';
    a.parentElement.querySelector('[data-remainder]').hidden=!open;
    a.parentElement.querySelector('[data-ellipsis]').hidden=open;
    a.setAttribute('aria-expanded',String(open));
    a.textContent=open?'Свернуть':'Читать полностью';
  }
  if(a.hasAttribute('data-cover')){
    const image=a.querySelector('img').cloneNode();
    image.className='cover-enlarged';
    dialog.innerHTML='<button data-cancel aria-label="Закрыть фото">Закрыть</button>';
    dialog.append(image);dialog.showModal();
  }
  if(a.dataset.choose!==undefined&&current&&ownsTender(current)){
    const i=a.dataset.choose,p=bidById(current,i);
    dialog.innerHTML='<h2>Выбрать исполнителя?</h2><p>'+esc(p.name)+'</p><div class="summary"><b>'+money(p.price)+'</b> · '+esc(p.period)+'<br>'+esc(p.terms)+'</div><p>После подтверждения тендер перейдёт в работу.</p><div class="actions"><button data-cancel>Вернуться</button><button class="primary" data-confirm="'+i+'">Подтвердить выбор</button></div>';dialog.showModal();
  }
  if(a.hasAttribute('data-cancel'))dialog.close();
  if(a.dataset.confirm!==undefined&&current&&ownsTender(current)){
    a.disabled=true;const id=current.id,winner=a.dataset.confirm;
    try{if(current.cloud)await chooseTenderBid(current,winner);await records('readwrite',s=>{const req=s.get(id);req.onsuccess=()=>{if(req.result&&req.result.winner==null&&ownsTender(req.result))s.put(req.result.cloud?{...req.result,winner}:{...req.result,winner,plan:bidPlan(req.result,bidById(req.result,winner))})};return req});channel.postMessage(id);dialog.close();location.hash='project/'+id}catch(e){dialog.close();notice(e.message)}
  }
});
window.addEventListener('hashchange',async event=>{
  const here=location.hash;
  if(route().page==='worker'){
    const prior=new URL(event.oldURL).hash.slice(1);
    if(!prior.startsWith('worker'))profileReturn=(!myProfile()&&workerPages.includes(prior.split(/[/?]/)[0]))?'list':prior;
  }
  await render();
  if(location.hash!==here)return;
  if(document.body.dataset.surface==='admin'&&restoreAdminNavigation())return;
  if((document.body.dataset.surface==='app'||route().page==='start') && restoreWorkspace())return;
  screen.focus({preventScroll:true});window.scrollTo(0,0);
  screen.querySelector('[data-current-publication]')?.scrollIntoView({block:'start'});
});
await render();
if(document.body.dataset.surface==='admin')restoreAdminNavigation();
if(document.body.dataset.surface==='app' && !restoreWorkspace()){
  screen.querySelector('[data-current-publication]')?.scrollIntoView({block:'start'});
}
