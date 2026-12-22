import {icon} from './icons.js?v=20261109-2';

const portraits = new Set(['finish','paint','concrete','electric']);
const number = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const plural = (n,one,few,many) => n%100>=11 && n%100<=14 ? many : n%10===1 ? one : n%10>=2 && n%10<=4 ? few : many;
const years = value => value==='' || value==null ? '' : Number(value)===0 ? 'Без опыта' : value+' '+plural(Number(value),'год','года','лет');
const pin = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>';
const phoneIcon = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2c1 9 7 15 16 16a2 2 0 0 0 2-2v-3l-5-2-2 2a14 14 0 0 1-6-6l2-2z"/></svg>';
const messageIcon = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1-5a9 9 0 1 1 4 4z"/></svg>';

function avatar(row,esc){
  const photo=row.avatar || (row.photo ? 'media/'+encodeURIComponent(row.photo)+'.jpg' : '');
  if(photo)return `<img class="resume-avatar" src="${esc(photo)}" alt="" loading="lazy">`;
  if(portraits.has(row.portrait))return `<span aria-hidden="true" class="resume-avatar resume-portrait" data-portrait="${row.portrait}"></span>`;
  const initials=(row.name||'').trim().split(/\s+/).slice(0,2).map(s=>s.slice(0,1)).join('');
  return `<span class="resume-avatar" aria-hidden="true">${esc(initials)}</span>`;
}

function rating(row){
  const count=Number(row.reviews),value=Number(String(row.rating).replace(',','.'));
  if(!Number.isFinite(value)||value<=0||value>5)return '';
  return `<span class="resume-rating">${icon('star')}<b>${number.format(value)}</b>${count>0?' ('+number.format(count)+' '+plural(count,'отзыв','отзыва','отзывов')+')':''}</span>`;
}

function availability(row){
  if(row.published===false)return '<span class="resume-availability">Скрыто</span>';
  return `<span class="resume-availability${row.available?' is-free':''}">${row.available?'Свободен':'Занят'}</span>`;
}

export function resumeCard(row,{esc}){
  const skills=row.skills||[],experience=years(row.years);
  return `<a class="resume-card" data-resume-id="${esc(row.id)}" href="#resume/${encodeURIComponent(row.id)}">
    ${avatar(row,esc)}
    <span class="resume-summary">
      <span class="resume-name"><strong>${esc(row.name)}</strong>${availability(row)}</span>
      <span class="resume-job">${esc(skills[0]||row.type||'Специалист')}${skills.length>1?' +'+(skills.length-1):''}</span>
      ${rating(row)}
      <span class="resume-location">${row.city?`<span>${pin}${esc(row.city)}</span>`:''}${experience?`<span>${row.years>0?'Опыт '+esc(experience):experience}</span>`:''}</span>
    </span>
  </a>`;
}

export function renderResume(row,ctx){
  const {esc,link,show,me,screen}=ctx;
  if(!row){
    show(null,'Резюме','<p>Резюме скрыто или больше недоступно.</p>'+link('specialists','Найти мастера','btn primary'),'specialists');
    return;
  }
  const own=row.id===me,photos=row.photos||[],services=row.services||[],experience=years(row.years);
  const phone=String(row.phone||'').replace(/[ ()-]/g,'');
  const contact=!own && /^\+?\d{7,15}$/.test(phone);
  const gallery=photos.map((src,i)=>`<button type="button" class="resume-photo" data-photo="${i}" aria-label="Открыть фото ${i+1}"><img alt="" src="${esc(src)}"></button>`).join('');
  show(null,'Резюме',`<article class="resume-page">
    <div class="resume-heading">
      ${avatar(row,esc)}
      <div class="resume-summary"><h2>${esc(row.name)}</h2>
        <span>${esc(row.skills?.join(' · ')||row.type||'Специалист')}</span>
        ${row.city?`<span>${pin}${esc(row.city)}</span>`:''}
        ${rating(row)}${availability(row)}
      </div>
    </div>
    ${experience?`<div class="resume-experience"><span>Опыт работы</span><strong>${esc(experience)}</strong></div>`:''}
    ${gallery?`<section><h3>Примеры работ</h3><div class="resume-gallery">${gallery}</div></section>
      <dialog class="resume-preview" aria-label="Пример работы"><form method="dialog"><button aria-label="Закрыть фото">×</button></form><img alt="Пример работы"></dialog>`:''}
    ${services.length?`<section><h3>Услуги</h3><dl class="resume-services">${services.map(s=>`<div><dt>${esc(s.name)}</dt><dd>${Number(s.price)>0?'от '+number.format(s.price)+' ₽'+(s.unit?'/'+esc(s.unit):''):'По договорённости'}</dd></div>`).join('')}</dl></section>`:''}
    ${row.about?`<section><h3>О себе</h3><p class="resume-about">${esc(row.about)}</p></section>`:''}
    ${contact?`<div class="resume-contacts"><a class="btn" href="tel:${phone}">${phoneIcon} Позвонить</a><a class="btn" href="sms:${phone}" aria-label="Написать СМС">${messageIcon} Написать</a></div>`:''}
    ${own?link('my-resume','Изменить резюме','btn primary wide'):link('offer-job/'+encodeURIComponent(row.id),'Предложить работу','btn primary wide')}
  </article>`,'specialists');
  const dialog=screen.querySelector('.resume-preview');
  if(dialog){
    screen.querySelector('.resume-gallery').onclick=event=>{
      const button=event.target.closest('[data-photo]');
      if(!button)return;
      dialog.querySelector('img').src=photos[button.dataset.photo];
      dialog.showModal();
    };
    dialog.onclick=event=>{if(event.target===dialog)dialog.close();};
  }
}

async function optimizePhoto(file){
  if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>15*1024*1024)throw Error('Выберите JPG, PNG или WebP до 15 МБ.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=url;
    await img.decode();
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
    for(const edge of [960,720,480,320]){
      const scale=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      context.fillStyle='white';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(img,0,0,canvas.width,canvas.height);
      const photo=canvas.toDataURL('image/jpeg',0.79);
      if(photo.startsWith('data:image/jpeg;base64,')&&photo.length<=160000)return photo;
    }
  }catch{
    throw Error('Не удалось открыть фото. Выберите другой файл.');
  }finally{URL.revokeObjectURL(url);}
  throw Error('Выберите фотографию меньшего размера.');
}

export function renderResumeEditor(ctx){
  const {data,me,profile,show,screen,esc,link}=ctx;
  const row=data.resumes.find(person=>person.id===me);
  if(!profile?.name || !profile.city || !profile.skills?.length){
    show(null,'Моё резюме','<p>Сначала укажите в профиле имя, специальность и город. Они появятся в резюме.</p>'+link('worker?edit=1','Заполнить профиль','btn primary wide'),'specialists');
    return;
  }
  const photos=[...(row?.photos||[])];
  show(null,'Моё резюме',`<form id="resume-editor">
    <div class="resume-heading">
      ${avatar(profile,esc)}
      <div class="resume-summary">
        <h2>${esc(profile.name)}</h2>
        <span>${esc(profile.skills.join(' · '))}</span>
        <span>${pin}${esc([profile.city,years(profile.years)].filter(Boolean).join(' · '))}</span>
        ${link('worker?edit=1','Изменить профиль','resume-edit-link')}
      </div>
    </div>
    <label class="resume-check"><input type="checkbox" name="available" ${row?.available===false?'':'checked'}>Готов брать заказы</label>
    <label>О себе<textarea name="about" rows="3" maxlength="1500" placeholder="Какие работы вы выполняете">${esc(row?.about??profile.about??'')}</textarea></label>
    <section><h3>Услуги и цены</h3><div class="resume-lines"></div>
      <button type="button" class="secondary wide" data-add-line>+ Добавить услугу</button>
    </section>
    <section><h3>Примеры работ</h3>
      <div class="resume-images"></div>
      <label class="photo-picker">+ Добавить фото<input type="file" multiple accept="image/jpeg,image/png,image/webp" name="examples"></label>
      <small>До 4 фото. Добавляйте только то, что можно показать другим.</small>
      ${ctx.getPortfolio?'<button type="button" class="secondary wide" data-portfolio>Выбрать из портфолио</button><div class="resume-portfolio"></div>':''}
    </section>
    <label>Телефон для связи · необязательно<input type="tel" name="phone" maxlength="32" autocomplete="tel" placeholder="+7" value="${esc(row?.phone||'')}"></label>
    <p class="resume-privacy">${ctx.demo?'Демо · резюме сохранится только в этом браузере.':'После публикации пользователи Строй Болх увидят имя, фото, специальности, город, стаж, описание, услуги, примеры работ и указанный телефон.'}</p>
    <p role="alert" hidden></p>
    <button class="primary wide" type="submit" value="publish">${row?.published?'Сохранить изменения':'Опубликовать резюме'}</button>
    <button class="secondary wide" type="submit" value="hide">${row?.published?'Скрыть из поиска':'Сохранить черновик'}</button>
  </form>`,'specialists');

  const form=screen.querySelector('#resume-editor');
  const lines=form.querySelector('.resume-lines'),addButton=form.querySelector('[data-add-line]');
  const gallery=form.querySelector('.resume-images'),filePicker=form.elements.examples;
  const alert=form.querySelector('[role=alert]');
  let busy=false;
  function showError(text=''){
    alert.textContent=text;
    alert.hidden=!text;
    if(text)alert.scrollIntoView({block:'center'});
  }
  function setBusy(value){
    busy=value;
    form.querySelectorAll('button[type=submit]').forEach(button=>button.disabled=value);
    filePicker.disabled=value || photos.length>=4;
    form.setAttribute('aria-busy',String(value));
  }
  function addLine(service={}){
    const line=document.createElement('div');
    line.className='resume-line';
    line.innerHTML=`<label>Услуга<input name="service" maxlength="120" placeholder="Укладка пола" value="${esc(service.name||'')}"></label>
      <button type="button" aria-label="Убрать услугу">×</button>
      <label>Цена от, ₽<input name="price" inputmode="decimal" placeholder="600" maxlength="15" value="${esc(String(service.price??''))}"></label>
      <label>За единицу<input name="unit" maxlength="50" placeholder="м²" value="${esc(service.unit||'')}"></label>`;
    lines.append(line);
    line.querySelector('button').onclick=()=>{line.remove();addButton.hidden=false;};
    addButton.hidden=lines.childElementCount>=20;
    return line;
  }
  for(const service of row?.services||[])addLine(service);
  addButton.onclick=()=>addLine().querySelector('input').focus();

  function drawPhotos(){
    gallery.innerHTML=photos.map((photo,i)=>`<div><img src="${esc(photo)}" alt="Пример работы ${i+1}"><button type="button" data-remove="${i}" aria-label="Убрать фото ${i+1}">×</button></div>`).join('');
    filePicker.closest('label').hidden=photos.length>=4;
  }
  drawPhotos();
  gallery.onclick=event=>{
    const button=event.target.closest('[data-remove]');
    if(!button||busy)return;
    photos.splice(Number(button.dataset.remove),1);
    drawPhotos();setBusy(false);
  };
  async function addPhotos(files){
    if(busy||!files.length)return;
    if(photos.length+files.length>4)return showError('Можно добавить только 4 фотографии. Уберите лишние или выберите меньше.');
    setBusy(true);showError();
    try{
      const processed=[];
      for(const file of files)processed.push(await optimizePhoto(file));
      photos.push(...processed);drawPhotos();
    }catch(error){showError(error.message);}
    finally{setBusy(false);}
  }
  filePicker.onchange=()=>{
    const files=[...filePicker.files];
    filePicker.value='';
    void addPhotos(files);
  };
  const portfolioButton=form.querySelector('[data-portfolio]');
  if(portfolioButton)portfolioButton.onclick=async()=>{
    const box=form.querySelector('.resume-portfolio');
    portfolioButton.disabled=true;
    try{
      const examples=await ctx.getPortfolio();
      if(!form.isConnected)return;
      if(!examples.length)box.textContent='В портфолио пока нет фотографий.';
      examples.forEach(({file,title},i)=>{
        const button=document.createElement('button');
        button.type='button';button.textContent='+ '+(title||'Работа '+(i+1));
        button.onclick=()=>addPhotos([file]);
        box.append(button);
      });
      portfolioButton.hidden=true;
    }catch{showError('Не удалось открыть портфолио. Добавьте фото с устройства.');}
    finally{portfolioButton.disabled=false;}
  };
  function values(){
    const phone=form.elements.phone.value.trim();
    if(phone && (!/^\+?[\d ()-]+$/.test(phone)||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))))throw Error('Укажите телефон с кодом страны или оставьте поле пустым.');
    const services=[];
    for(const line of lines.children){
      const [name,raw,unit]=Array.from(line.querySelectorAll('input'),input=>input.value.trim());
      if(!name&&!raw&&!unit)continue;
      if(!name)throw Error('Укажите название услуги.');
      const price=raw.replace(',','.');
      if(price && (!/^\d+(\.\d{1,2})?$/.test(price)||Number(price)>1e11))throw Error('Проверьте цену услуги. Укажите сумму в рублях без пробелов.');
      services.push({name,price:Number(price),unit:unit||'работа'});
    }
    return {services,phone,photos,about:form.elements.about.value.trim()};
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy)return;
    const published=event.submitter?.value!=='hide';
    const hiding=!published && row?.published;
    showError();setBusy(true);
    try{
      await ctx.save('save_resume',{...values(),published,available:form.elements.available.checked});
      if(!form.isConnected || !ctx.isCurrent())return;
      const from=history.state?.workspaceOrigin?.source||'';
      ctx.go(published&&from.startsWith('#vacancy/')?from.slice(1):'resume/'+encodeURIComponent(me));
      ctx.notice(hiding?'Резюме скрыто из поиска':published?'Резюме опубликовано':'Черновик сохранён');
    }catch(error){showError(error.message);}
    finally{setBusy(false);}
  };
}
