// Persistent photos are removed only after an explicit, separate confirmation.
export function confirmPhotoRemoval({title='Удалить фотографию?',description,photoURL='',trigger,remove}) {
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='photo-removal-confirm';
    const heading=document.createElement('h2');heading.textContent=title;
    const descriptionNode=document.createElement('p');descriptionNode.textContent=description||'После подтверждения восстановить фотографию не получится.';
    const error=document.createElement('p');error.className='photo-removal-error';error.setAttribute('role','alert');error.hidden=true;
    const actions=document.createElement('div');actions.className='photo-removal-actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.className='photo-removal-cancel';cancel.textContent='Отмена';
    const confirm=document.createElement('button');confirm.type='button';confirm.className='photo-removal-submit';confirm.textContent='Удалить';
    heading.id='photo-removal-title';descriptionNode.id='photo-removal-description';dialog.setAttribute('aria-labelledby',heading.id);dialog.setAttribute('aria-describedby',descriptionNode.id);
    dialog.append(heading,descriptionNode);
    if(photoURL){const image=new Image();image.src=photoURL;image.alt='Фотография, которую вы удаляете';dialog.append(image);}
    actions.append(cancel,confirm);dialog.append(error,actions);document.body.append(dialog);
    let pending=false,settled=false;
    const origin=location.href;
    const close=(value,restoreFocus=true)=>{if(settled)return;settled=true;window.removeEventListener('hashchange',navigate);window.removeEventListener('popstate',navigate);window.removeEventListener('pagehide',navigate);observer.disconnect();dialog.close();dialog.remove();if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});resolve(value);};
    const navigate=()=>close(false,false);
    const observer=new MutationObserver(()=>{if(!pending&&trigger&&!trigger.isConnected)navigate();});
    observer.observe(document.body,{childList:true,subtree:true});
    window.addEventListener('hashchange',navigate);window.addEventListener('popstate',navigate);window.addEventListener('pagehide',navigate);
    cancel.onclick=()=>{if(!pending)close(false);};
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!pending)close(false);});
    confirm.onclick=async()=>{
      if(pending||settled)return;if(location.href!==origin||(trigger&&!trigger.isConnected)){navigate();return;}pending=true;cancel.disabled=confirm.disabled=true;error.hidden=true;
      try{await remove();close(true);}
      catch(problem){error.textContent=problem.message||'Не удалось удалить фотографию. Попробуйте ещё раз.';error.hidden=false;}
      finally{pending=false;cancel.disabled=confirm.disabled=false;}
    };
    dialog.showModal();cancel.focus();
  });
}
