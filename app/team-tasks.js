import {attachDeal,readDeal} from './deal.js';
import {currentAuth} from './auth.js';
import {listAssignedProjects,submitTeamTaskReport} from './project-team-cloud.js?v=20261206-team-link-2';

// Employees receive only the tasks assigned to their accepted account membership.
export function renderTeamTasks(initialProject,{show,esc,link,notice,focusTask='',isCurrent=()=>true}) {
  let project=initialProject,feedback="",deal;
  const account=currentAuth()?.user?.id,route=location.href;
  const expanded=new Set(focusTask?[focusTask]:[]),pending=new Set();
  const tasks=()=>project.plan.flatMap(stage=>(stage.tasks||[]).map(task=>({...task,stage:stage.name})));
  if(!expanded.size){const first=tasks().find(task=>!task.done);if(first)expanded.add(first.id);}
  const active=()=>isCurrent()&&currentAuth()?.user?.id===account&&location.href===route;
  const date=value=>value?new Date(value+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'Без срока';
  function taskHTML(task){
    const remainder=Number(task.target||0)-Number(task.count||0);
    const reportState=deal?.reports.find(r=>r.task===task.id);
    const status=reportState?.status==='pending'?'На проверке':reportState?.status==='returned'&&!task.done?'На доработку':task.done?'Выполнено':task.type==='Количество'&&task.count>0?'В работе':'К выполнению';
    const report=reportState?.status==='pending'?'<p class="team-task-complete">Отчёт отправлен на проверку.</p>':task.done?'<p class="team-task-complete">Задача выполнена.</p>':`<form data-team-report="${esc(task.id)}">${task.type==='Количество'?`<label>Сколько выполнили сейчас, ${esc(task.unit)}<input name="amount" type="number" inputmode="numeric" min="1" max="${remainder}" step="1" required><small>Осталось: ${remainder} ${esc(task.unit)}</small></label>`:''}<label>${task.type==='Текст'?'Отчёт о выполненной работе':'Комментарий · по желанию'}<textarea name="note" rows="3" maxlength="1000" ${task.type==='Текст'?'required':''}></textarea></label><label>Фото результата ${task.type==='Фото'?'· обязательно':'· по желанию'}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" ${task.type==='Фото'?'required':''}></label><p class="team-task-error" role="alert" hidden></p><button class="primary" type="submit" ${pending.has(task.id)?'disabled':''}>${deal?.foreman?'Сдать на проверку':task.type==='Количество'?'Записать выполненный объём':'Отправить отчёт и завершить'}</button></form>`;
    return `<details class="fold team-assigned-task" data-team-task="${esc(task.id)}" ${expanded.has(task.id)?'open':''}><summary><strong>${esc(task.name)}</strong><small>${esc(status)} · ${esc(date(task.due))}</small></summary><div><p class="team-task-stage">Этап: ${esc(task.stage||'Без этапа')}</p>${task.type==='Количество'?`<p>Выполнено: <strong>${Number(task.count||0)} / ${Number(task.target)} ${esc(task.unit)}</strong></p><progress aria-label="Выполненный объём" max="${task.target}" value="${task.count||0}"></progress>`:''}${!task.done&&reportState?.status==='returned'?'<p role="alert">Что исправить · '+esc(reportState.reply)+'</p>':''}${report}</div></details>`;
  }
  function draw(){
    show(null,project.title||'Мои задачи на объекте',`<section class="team-assigned-work"><nav class="employee-tabs"><strong aria-current="page">Задачи</strong>${link('team-project/'+project.id+'?tab=people','Команда','btn secondary')}</nav><div data-team-deal></div><p class="team-task-feedback" role="status">${esc(feedback)}</p><p class="form-note">Ваши задачи на этом объекте. ${deal?.internal?'Отчёт доступен руководителю и назначенному бригадиру.':deal?'Отчёт увидят руководитель работ и заказчик.':''}</p>${tasks().length?tasks().map(taskHTML).join(''):'<p class="muted">Вам пока не назначили задачи. Они появятся здесь после назначения руководителем.</p>'}${link('works','Все мои работы','btn secondary')}</section>`,'works');
    if(deal)attachDeal(document.querySelector('[data-team-deal]'),{...project,cloud:true},deal.role,{initial:deal,refresh:async()=>{project=(await listAssignedProjects()).find(t=>t.id===project.id)||project;await reload();}});
    if(deal?.status&&deal.status!=='active'){
      document.querySelector('.team-assigned-work .form-note')?.remove();
      document.querySelector('.team-assigned-work > .muted')?.remove();
    }
    for(const fold of document.querySelectorAll('[data-team-task]'))fold.addEventListener('toggle',()=>{if(fold.open)expanded.add(fold.dataset.teamTask);else expanded.delete(fold.dataset.teamTask);});
    for(const form of document.querySelectorAll('[data-team-report]'))form.onsubmit=event=>submit(event,form);
  }
  async function submit(event,form){
    event.preventDefault();const taskId=form.dataset.teamReport;
    if(pending.has(taskId)||!active()||!form.reportValidity())return;
    const button=form.querySelector('button[type=submit]'),error=form.querySelector('[role=alert]');
    pending.add(taskId);button.disabled=true;error.hidden=true;
    try{
      const file=form.elements.photo.files[0];let photo=null;
      if(file){
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Для фото выберите JPG, PNG или WebP до 5 МБ.');
        const bitmap=await createImageBitmap(file);bitmap.close();
        photo=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Не удалось прочитать фото. Выберите файл ещё раз.'));reader.readAsDataURL(file);});
      }
      if(!active()||!form.isConnected)return;
      const result=await submitTeamTaskReport({tenderId:project.id,taskId,amount:form.elements.amount?Number(form.elements.amount.value):undefined,note:form.elements.note.value.trim(),photo,revision:project.projectRevision});
      if(!active()||!form.isConnected)return;
      project={...project,projectRevision:result.revision,plan:project.plan.map(stage=>({...stage,tasks:stage.tasks.map(task=>task.id===taskId?result.task:task)}))};
      if(result.pending){
        pending.delete(taskId);feedback='Отчёт отправлен на проверку.';await reload();return;
      }
      pending.delete(taskId);feedback='Отчёт сохранён. Руководитель увидит обновлённый результат.';const scroll=window.scrollY;draw();window.scrollTo(0,scroll);
    }catch(problem){
      if(!active()||!form.isConnected)return;
      error.textContent=problem.message||'Не удалось сохранить отчёт. Попробуйте ещё раз.';error.hidden=false;
      if([401,403].includes(problem.status)){
        show(null,'Проверяем доступ','<p role="status">Обновляем список ваших задач…</p>','works');
        const fresh=await listAssignedProjects().catch(()=>null);
        if(!active())return;
        const available=fresh?.find(item=>item.id===project.id);
        if(available){project=available;pending.delete(taskId);feedback='Список задач изменился. Проверьте актуальные назначения.';draw();}
        else show(null,'Доступ к объекту закрыт','<p>Доступ больше не подтверждён. Уточните приглашение у руководителя или обновите список работ.</p>'+link('works','Мои работы','btn primary'),'works');
        return;
      }
      if(problem.status===409||problem.code==='40001'){
        const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.textContent='Обновить задачи';
        retry.onclick=async()=>{retry.disabled=true;try{const fresh=await listAssignedProjects();if(!active())return;const available=fresh.find(item=>item.id===project.id);if(!available){show(null,'Доступ к объекту закрыт','<p>Уточните доступ у руководителя.</p>'+link('works','Мои работы','btn primary'),'works');return;}project=available;draw();}catch(problem){if(retry.isConnected){retry.disabled=false;error.textContent='Не удалось обновить задачи. Попробуйте позже.';}}};error.after(retry);
      }
    }finally{pending.delete(taskId);if(button.isConnected)button.disabled=false;}
  }
  let refreshing=false,timer;
  async function refreshAccess(){
    if(!active()){dispose();return;}
    if(document.hidden||refreshing||pending.size)return;
    refreshing=true;
    try{
      const available=(await listAssignedProjects()).find(item=>item.id===project.id);
      if(!active())return;
      if(!available){show(null,'Доступ к объекту закрыт','<p>Приглашение больше не действует. Уточните доступ у руководителя.</p>'+link('works','Мои работы','btn primary'),'works');return;}
      if(available.projectRevision!==project.projectRevision){
        const drafts=[...document.querySelectorAll('[data-team-report]')].map(form=>({id:form.dataset.teamReport,note:form.elements.note.value,amount:form.elements.amount?.value,photo:form.elements.photo.files[0]}));
        project=available;const scroll=window.scrollY;await reload();if(!active())return;
        for(const draft of drafts){const form=[...document.querySelectorAll('[data-team-report]')].find(form=>form.dataset.teamReport===draft.id);if(!form)continue;form.elements.note.value=draft.note;if(form.elements.amount)form.elements.amount.value=draft.amount||'';if(draft.photo){const transfer=new DataTransfer();transfer.items.add(draft.photo);form.elements.photo.files=transfer.files;form.elements.photo.dispatchEvent(new Event('change',{bubbles:true}));}}
        window.scrollTo(0,scroll);document.querySelector('.team-task-feedback').textContent='Назначения и результаты обновлены.';
      }
    }catch(error){if(active())show(null,'Не удалось подтвердить доступ','<p>'+esc(error.message)+'</p>'+link('works','Обновить мои работы','btn primary'),'works');}
    finally{refreshing=false;}
  }
  const onVisible=()=>{if(!document.hidden)void refreshAccess();};
  function dispose(){clearInterval(timer);window.removeEventListener('focus',onVisible);document.removeEventListener('visibilitychange',onVisible);}
  async function reload(){
    deal=await readDeal(project.id).catch(()=>null);
    if(active())draw();
  }
  void reload();window.addEventListener('focus',onVisible);document.addEventListener('visibilitychange',onVisible);timer=setInterval(onVisible,15000);
  return dispose;
}
