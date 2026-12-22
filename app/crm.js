import './workspace-crm/plan-picker.js?v=20261220-deal';
import {enhanceSelects} from "./workspace-crm/modern-select.js?v=20261206-team-link-2";
// Project data lives with the accepted order, so the customer sees the same progress.
export function progress(plan=[]){
  const tasks=plan.flatMap(stage=>stage.tasks);
  return {done:tasks.filter(t=>t.done).length,total:tasks.length};
}
let cancelTaskFocus;
export function crm(t,p,{esc,show,link,teamMembers,records,render,notice,channel,objectURL,persistProject,focusTask,rememberDeletedProject}){
  const plan=t.plan||[], log=t.log||[], members=teamMembers(p);
  const {done,total}=progress(plan);
  const field=(label,name,attrs='')=>'<label>'+label+'<input required name="'+name+'" '+attrs+'></label>';
  const section=(title,html,open=false)=>'<details class="fold" '+(open?'open':'')+'><summary>'+title+'</summary><div>'+html+'</div></details>';
  const assignees='<option value="">Я сам</option>'+members.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+' · '+esc(m.job)+'</option>').join('');
  const rename=(kind,item)=>section('Изменить название','<form data-rename="'+kind+'" data-id="'+esc(item.id)+'">'+field('Название','name','maxlength="120" value="'+esc(item.name)+'"')+'<button class="secondary">Сохранить название</button></form>');
  function taskView(task){
    const assignee=task.assignee?(members.find(m=>m.id===task.assignee)?.name||'Сотрудник недоступен'):p.name;
    const status=task.done?'Готово':task.type==='Количество'?task.count+' / '+task.target+' '+esc(task.unit):'В работе';
    const report=task.type==='Количество'?field('Добавить за смену · '+esc(task.unit),'amount','type="number" min="1" max="'+(task.target-task.count)+'"'):task.type==='Текст'?field('Что выполнено','note','maxlength="1000"'):'';
    const meter=task.type==='Количество'?'<progress aria-label="Объём выполненных работ" max="'+task.target+'" value="'+task.count+'"></progress>':'';
    const html=section('<span class="crm-task-title">'+esc(task.name)+'<span class="tag">'+esc(task.type)+'</span></span><small>'+esc(assignee)+(task.due?' · до '+esc(task.due):'')+' · '+status+'</small>',meter+(task.done?'<p class="crm-complete">Задача выполнена</p>':'<form data-task="'+esc(task.id)+'">'+report+'<label>Фотоотчёт '+(task.type==='Фото'?'· обязательно':'· по желанию')+'<input '+(task.type==='Фото'?'required':'')+' type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><button class="secondary">'+(task.type==='Количество'?'Записать объём':'Завершить задачу')+'</button></form>')+rename('task',task)+'<div class="actions"><button type="button" class="moderation-danger" data-crm-delete-task="'+esc(task.id)+'">Удалить задачу</button></div>');
    return html.replace('<details class="fold"','<details class="fold" data-crm-task="'+esc(task.id)+'"');
  }
  function stageView(s){
    const add='<form data-stage="'+s.id+'">'+field('Название задачи','name','maxlength="120"')+'<label>Ответственный<select name="assignee">'+assignees+'</select></label><label>Выполнить до<input name="due" type="date"></label><label>Форма отчёта<select name="type"><option>Галочка</option><option>Количество</option><option>Фото</option><option>Текст</option></select></label><fieldset hidden disabled>'+field('Плановый объём','target','type="number" min="1" max="1000000000"')+field('Единица измерения','unit','maxlength="24" placeholder="кирпичи, м²…"')+'</fieldset><button class="secondary">Создать задачу</button></form>';
    return section(esc(s.name)+'<small>'+(s.due?'До '+esc(s.due)+' · ':'')+(s.tasks.length?'Готово задач: '+s.tasks.filter(x=>x.done).length+' из '+s.tasks.length:'Пока нет задач')+'</small>',s.tasks.map(taskView).join('')+(t.internal?'':section('Добавить задачу',add))+rename('stage',s)+'<div class="actions"><button type="button" class="moderation-danger" data-crm-delete-stage="'+esc(s.id)+'">Удалить этап</button></div>').replace('<details class="fold"','<details class="fold" data-crm-stage="'+esc(s.id)+'"');
  }
  const accepted=t.bids?.find(b=>b.id===p.id);
  const budget=t.manual?t.budget:accepted?.price||t.budget;
  const period=t.manual?t.period:accepted?.period||t.period;
  const stage=plan.find(s=>!s.tasks.length||s.tasks.some(task=>!task.done));
  const task=stage?.tasks.find(task=>!task.done);
  const nextForm=!plan.length?'#crm-stage':task?'form[data-task="'+task.id+'"]':stage?'form[data-stage="'+stage.id+'"]':'';
  const nextLabel=!plan.length?'Создать первый этап':task?'Открыть задачу':'Назначить задачу';
  const nextHint=!plan.length?'С чего начнёте работы на объекте?':stage?esc(stage.name)+(task?' · '+esc(task.name):''):'Все запланированные задачи выполнены';
  const summary=`<section class="crm-overview"><small>${esc(t.district)}</small><dl class="post-spec"><div><dt>Бюджет</dt><dd>${Number(budget).toLocaleString('ru')} ₽</dd></div><div><dt>Срок работ</dt><dd>${esc(period)}</dd></div></dl>
    ${total?'<small>Задачи · '+done+' из '+total+'</small><progress aria-label="Выполнено задач" max="'+total+'" value="'+done+'"></progress>':''}</section>
    <div class="crm-next"><small>${stage||!plan.length?'Следующий шаг':'План выполнен'}</small><strong>${nextHint}</strong>${nextForm?'<button class="secondary" id="crm-next">'+nextLabel+'</button>':''}</div>`;
  const addStage=section('Добавить этап','<form id="crm-stage">'+field('Название этапа','name','maxlength="120" placeholder="Например, фундамент"')+'<label>Завершить до<input name="due" type="date"></label><button class="primary">Сохранить этап</button></form>');
  const journal=section('Журнал объекта <small>Записей: '+log.length+'</small>',log.map((entry,index)=>({entry,index})).reverse().map(({entry:e,index})=>'<p><small>'+esc(new Date(e.at).toLocaleString('ru'))+'</small><br>'+esc(e.text)+(e.photo?'<br><a href="'+esc(e.photo)+'" download="Отчёт">Скачать фото</a><br><button type="button" class="moderation-danger" data-crm-delete-photo="'+index+'">Удалить фото</button>':'')+'</p>').join('')||'Здесь появятся изменения плана и отчёты по задачам.').replace('<details class="fold"','<details class="fold" data-crm-journal="journal"');
  const attachedPhoto=(t.files||[]).find(file=>file.type?.startsWith('image/'));
  const cover=t.photo?'<img class="crm-cover" src="media/'+encodeURIComponent(t.photo)+'.jpg" alt="'+esc(t.kind)+'">':attachedPhoto?'<img class="crm-cover" src="'+objectURL(attachedPhoto)+'" alt="Фото объекта">':'';
  const files=(t.files||[]).map((f,i)=>'<a class="project" data-project-file="'+i+'">'+esc(f.name||'Файл проекта')+' · Открыть</a>').join('');
  if(t.internal){
    show(null,t.title||t.kind,`<section class="crm-overview">
      <small>Объект компании · ${esc(t.district)}</small>
      ${t.due?'<p>Срок · '+esc(t.due.split('-').reverse().join('.'))+'</p>':''}
      <small>Задачи · ${done} из ${total}</small>
      ${total?'<progress aria-label="Выполнено задач" max="'+total+'" value="'+done+'"></progress>':''}
      </section>`+'<h3>План работ</h3><div class="crm-plan">'+plan.map(stageView).join('')+'</div>'+addStage+journal,'works');
  }else show(null,t.title||t.kind,'<div class="crm-project-cover">'+cover+'</div>'+summary+section('Проект и документы',files||'<p class="muted">Чертежи и фотографии, приложенные к тендеру, будут доступны здесь.</p>')+'<h3>План работ <small>'+plan.length+' этапов</small></h3><div class="crm-plan">'+plan.map(stageView).join('')+'</div>'+section('Составить план по отклику','<form data-guide><work-plan-picker data-kind="'+esc(t.kind)+'" data-terms="'+esc(t.winningTerms||'')+'"></work-plan-picker><button type="submit" class="primary">Добавить в план</button></form>')+addStage+journal+(t.manual&&!t.cloud?'<div class="actions"><button type="button" class="moderation-danger" data-crm-delete-object>Удалить объект</button></div>':'')+link('crew','Управление командой','back'),'works');
  const root=document.querySelector('main');
  enhanceSelects(root);
  cancelTaskFocus?.();cancelTaskFocus=null;
  if(typeof focusTask==='string'&&focusTask){
    const target=[...root.querySelectorAll('[data-crm-task]')].find(node=>node.dataset.crmTask===focusTask);
    if(target){
      const focus=()=>{
        if(!target.isConnected)return;
        for(let fold=target;fold;fold=fold.parentElement?.closest('details'))fold.open=true;
        target.scrollIntoView({block:'center'});
        (target.querySelector('form[data-task] :is(input:not([type=file]),textarea,select)')||target.querySelector('summary'))?.focus({preventScroll:true});
      };
      // The router finishes its own focus reset after async child-project loading.
      // Run once now and once after that reset, without focusing a detached old task.
      const afterRootFocus=()=>requestAnimationFrame(focus);
      root.addEventListener('focus',afterRootFocus,{once:true});
      cancelTaskFocus=()=>root.removeEventListener('focus',afterRootFocus);
      requestAnimationFrame(focus);
    }else notice('Задача не найдена в актуальном плане объекта.');
  }
  root.querySelectorAll('[data-project-file]').forEach(a=>{a.href=objectURL(t.files[Number(a.dataset.projectFile)]);a.target='_blank';a.rel='noopener'});
  const next=root.querySelector('#crm-next');
  if(next)next.onclick=()=>{
    const form=root.querySelector(nextForm);
    for(let fold=form.closest('details');fold;fold=fold.parentElement.closest('details'))fold.open=true;
    form.scrollIntoView({block:'center'});
    form.querySelector('input:not([type=file]),button')?.focus({preventScroll:true});
  };
  root.querySelectorAll('[name=type]').forEach(select=>select.onchange=()=>{const f=select.form.querySelector('fieldset');f.disabled=f.hidden=select.value!=='Количество'});
  root.querySelectorAll('[data-crm-delete-task],[data-crm-delete-stage],[data-crm-delete-object],[data-crm-delete-photo]').forEach(trigger=>trigger.onclick=()=>{
    const kind=trigger.hasAttribute('data-crm-delete-task')?'task':trigger.hasAttribute('data-crm-delete-stage')?'stage':trigger.hasAttribute('data-crm-delete-photo')?'photo':'object';
    const id=kind==='task'?trigger.dataset.crmDeleteTask:kind==='photo'?Number(trigger.dataset.crmDeletePhoto):trigger.dataset.crmDeleteStage;
    const target=kind==='task'?plan.flatMap(stage=>stage.tasks).find(task=>task.id===id):kind==='stage'?plan.find(stage=>stage.id===id):kind==='photo'?log[id]:t;
    if(!target||(kind==='photo'&&!target.photo))return;
    const dialog=document.createElement('dialog');
    dialog.className='moderation-confirm';
    dialog.setAttribute('aria-labelledby','crm-delete-title');
    dialog.setAttribute('aria-describedby','crm-delete-description');
    const noun=kind==='task'?'задачу':kind==='stage'?'этап':kind==='photo'?'фото':'объект';
    const name=kind==='object'?(target.title||target.kind):kind==='photo'?String(target.text||'Фотоотчёт').slice(0,140):target.name;
    const countPhotos=object=>(object.log||[]).filter(entry=>entry.photo).length+(object.files||[]).filter(file=>file.type?.startsWith('image/')).length;
    const description=kind==='photo'?'Будет удалено только фото этой записи. Текст записи и статус задачи сохранятся.':kind==='task'?'Задача будет удалена из плана. Записи журнала сохранятся.':kind==='stage'?('Будет удалён этап и все его задачи: '+target.tasks.length+'. Записи журнала сохранятся.'):('Объект будет удалён с этапами ('+plan.length+'), задачами ('+total+'), фотографиями ('+countPhotos(target)+') и файлами ('+(target.files||[]).length+').');
    dialog.innerHTML='<h2 id="crm-delete-title">Удалить '+noun+'?</h2><p><strong>'+esc(name)+'</strong></p><p id="crm-delete-description">'+description+' Отменить удаление после подтверждения нельзя.</p><p class="account-error" role="alert" data-crm-delete-error></p><div class="actions"><button type="button" class="secondary" data-crm-delete-cancel>Отмена</button><button type="button" class="moderation-danger" data-crm-delete-confirm>Удалить '+noun+'</button></div>';
    document.body.append(dialog);
    let pending=false;
    const close=()=>{observer.disconnect();dialog.close();dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});};
    const observer=new MutationObserver(()=>{if(!trigger.isConnected&&!pending)close();});
    observer.observe(root,{childList:true,subtree:true});
    dialog.querySelector('[data-crm-delete-cancel]').onclick=close;
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!pending)close();});
    dialog.querySelector('[data-crm-delete-confirm]').onclick=async()=>{
      if(pending)return;
      pending=true;dialog.querySelectorAll('button').forEach(button=>button.disabled=true);
      try{
        const now=await records('readonly',store=>store.get(t.id));
        if(!now||now.winner!==p.id)throw Error('Нет доступа к объекту.');
        now.plan??=[];now.log??=[];
        if(kind==='object'){
          if(!now.manual||now.cloud)throw Error('Этот объект нельзя удалить из общего заказа.');
          const undoMarker=rememberDeletedProject?.(now.id);
          try {await records('readwrite',store=>store.delete(now.id));} catch(error) {undoMarker?.();throw error;}
          channel.postMessage(t.id);close();location.hash='#works';await render();notice('Объект удалён.');return;
        }
        let removed;
        if(kind==='photo'){
          removed=now.log[id];
          if(!removed?.photo||removed.at!==target.at||removed.text!==target.text||removed.photo!==target.photo)throw Error('Фотоотчёт изменился. Закройте подтверждение и обновите объект.');
          removed.photo=null;
        }else if(kind==='task'){
          const stage=now.plan.find(stage=>stage.tasks.some(task=>task.id===id));
          removed=stage?.tasks.find(task=>task.id===id);
          if(!removed)throw Error('Задача больше недоступна. Обновите объект.');
          stage.tasks=stage.tasks.filter(task=>task.id!==id);
        }else{
          removed=now.plan.find(stage=>stage.id===id);
          if(!removed)throw Error('Этап больше недоступен. Обновите объект.');
          if(removed.tasks.map(task=>task.id).sort().join('\n')!==target.tasks.map(task=>task.id).sort().join('\n'))throw Error('Состав этапа изменился. Закройте подтверждение и обновите объект.');
          now.plan=now.plan.filter(stage=>stage.id!==id);
        }
        now.log.push({at:Date.now(),text:kind==='photo'?'Удалено фото отчёта · '+removed.text.slice(0,1900):(kind==='task'?'Удалена задача · ':'Удалён этап · ')+removed.name,photo:null});
        let saved=now;
        if(now.cloud){
          if(typeof persistProject!=='function')throw Error('Сохранение общего прогресса пока недоступно. Обновите страницу.');
          saved=await persistProject(now);
          if(!saved||saved.id!==now.id)throw Error('Не удалось подтвердить сохранение объекта. Обновите страницу перед повторной попыткой.');
        }
        await records('readwrite',store=>store.put(saved));
        const expanded=[...root.querySelectorAll('details')].filter(fold=>fold.open).map(fold=>fold.dataset.crmStage||fold.dataset.crmTask||fold.dataset.crmJournal||fold.querySelector('summary').textContent);
        channel.postMessage(t.id);close();await render();
        for(const fold of root.querySelectorAll('details'))fold.open=expanded.includes(fold.dataset.crmStage||fold.dataset.crmTask||fold.dataset.crmJournal||fold.querySelector('summary').textContent);
        notice(kind==='photo'?'Фото удалено.':kind==='task'?'Задача удалена.':'Этап удалён.');
      }catch(error){dialog.querySelector('[data-crm-delete-error]').textContent=error.message||'Не удалось удалить. Проверьте подключение и повторите попытку.';}
      finally{pending=false;if(dialog.isConnected&&!trigger.isConnected)close();else if(dialog.isConnected)dialog.querySelectorAll('button').forEach(button=>button.disabled=false);}
    };
    dialog.showModal();dialog.querySelector('[data-crm-delete-cancel]').focus();
  });
  root.querySelectorAll('form').forEach(form=>form.onsubmit=async event=>{
    event.preventDefault();const button=event.submitter||form.querySelector('button');if(button)button.disabled=true;
    const data=new FormData(form),name=String(data.get('name')||'').trim();
    try{
      let photo=null;const file=data.get('photo');
      if(file?.size){
        if(file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Выберите изображение до 5 МБ.');
        photo=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Не удалось прочитать фотографию. Выберите файл ещё раз.'));r.readAsDataURL(file)});
      }
      // Never keep an IndexedDB transaction alive while waiting for the server.
      // The readonly result is a detached record; failed remote writes leave local progress intact.
      const now=await records('readonly',store=>store.get(t.id));
      if(now?.winner!==p.id)throw Error('Нет доступа к объекту.');
      now.plan??=[];now.log??=[];let text;
      if(form.dataset.rename){
        const list=form.dataset.rename==='stage'?now.plan:now.plan.flatMap(stage=>stage.tasks);
        const item=list.find(item=>item.id===form.dataset.id);
        if(!item||!name||name.length>120)throw Error('Проверьте название и обновите объект.');
        item.name=name;text='Изменено название · '+name;
      }else if(form.hasAttribute('data-guide')){
        let added=0;
        for(const selected of form.querySelector('work-plan-picker').plan){
          let stage=now.plan.find(item=>item.name===selected.name);
          if(!stage){stage={...selected,tasks:[]};now.plan.push(stage);}
          for(const task of selected.tasks)if(!stage.tasks.some(item=>item.name===task.name)){stage.tasks.push(task);added++;}
        }
        if(!added)throw Error('Выберите задачи, которых ещё нет в плане.');
        text='Добавлено задач из справочника: '+added;
      }else if(form.dataset.task){
        const task=now.plan.flatMap(s=>s.tasks).find(x=>x.id===form.dataset.task);
        if(!task||task.done)throw Error('Задача уже закрыта. Обновите объект.');
        const n=Number(data.get('amount')),note=String(data.get('note')||'').trim();
        if(task.type==='Количество'){
          if(!Number.isSafeInteger(n)||n<1||task.count+n>task.target)throw Error('Объём превышает остаток или введён неверно.');
          task.count+=n;task.done=task.count===task.target;text=task.name+' · +'+n+' '+task.unit;
        }else{
          if(task.type==='Фото'&&!photo)throw Error('Добавьте фотографию результата.');
          if(task.type==='Текст'&&!note)throw Error('Введите результат работы.');
          if(note.length>1000)throw Error('Сократите отчёт до 1000 символов.');
          task.done=true;text=task.name+' · '+(note||'Выполнено');
        }
      }else{
        if(!name||name.length>120)throw Error('Введите название длиной до 120 символов.');
        if(form.dataset.stage){
          const stage=now.plan.find(s=>s.id===form.dataset.stage);
          if(!stage)throw Error('Этап больше недоступен. Обновите объект.');
          const type=data.get('type'),target=Number(data.get('target')),unit=String(data.get('unit')||'').trim();
          if(!['Галочка','Количество','Текст','Фото'].includes(type))throw Error('Выберите форму отчёта.');
          if(type==='Количество'&&(!unit||unit.length>24||!Number.isSafeInteger(target)||target<1||target>1000000000))throw Error('Укажите объём и единицу измерения.');
          stage.tasks.push({id:crypto.randomUUID(),name,due:data.get('due'),assignee:data.get('assignee'),type,target,unit,count:0,done:false});text='Добавлена задача · '+name;
        }else{now.plan.push({id:crypto.randomUUID(),name,due:data.get('due'),tasks:[]});text='Добавлен этап · '+name;}
      }
      now.log.push({at:Date.now(),text,photo});
      let saved=now;
      if(now.cloud){
        if(typeof persistProject!=='function')throw Error('Сохранение общего прогресса пока недоступно. Обновите страницу.');
        saved=await persistProject(now);
        if(!saved||saved.id!==now.id)throw Error('Не удалось подтвердить сохранение объекта. Обновите страницу перед повторной попыткой.');
      }
      await records('readwrite',store=>store.put(saved));
      const expanded=[...root.querySelectorAll('details')].map(d=>[d.querySelector('summary').firstChild.textContent,d.open]);
      channel.postMessage(t.id);await render();
      for(const d of root.querySelectorAll('details'))d.open=expanded.some(([title,open])=>open&&title===d.querySelector('summary').firstChild.textContent);
      notice('Сохранено');
    }catch(e){notice(e.message||'Не удалось сохранить изменения. Проверьте подключение и повторите попытку.')}finally{if(button)button.disabled=false}
  });
}
