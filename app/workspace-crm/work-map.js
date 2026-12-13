// Each map belongs to the currently open panel.
let activeMap;
let activeSheet;
export function releaseMap() {
  activeSheet?.remove();
  activeSheet=null;
  activeMap?.dispose();
  activeMap = null;
}

export function drawWorkMap(container, projects, locations, editing, onOpen, preview) {
  const view=new ol.View({center:ol.proj.fromLonLat([45.695,43.317]),zoom:10,maxZoom:19});
  const map=new ol.Map({target:container,view,layers:[new ol.layer.Tile({source:new ol.source.OSM({attributionsCollapsible:false})})]});
  activeMap=map;
  for(const [selector,label] of [['.ol-zoom-in','Приблизить'],['.ol-zoom-out','Отдалить']]){
    const button=container.querySelector(selector);
    button.setAttribute('aria-label',label);
    button.title=label;
  }
  const points=[];
  let marker;
  const coordinates=point=>ol.proj.fromLonLat([point[1],point[0]]);
  function pin(point,element){
    if(!element){element=document.createElement('span');element.className='work-map-pin';}
    const overlay=new ol.Overlay({element,position:coordinates(point),positioning:'bottom-center'});
    map.addOverlay(overlay);
    return overlay;
  }
  function fit(coords){
    map.updateSize();
    if(coords.length)view.fit(ol.extent.boundingExtent(coords),{padding:[98,72,22,72],maxZoom:16});
  }
  for (const project of projects) {
    const location = locations[project.id];
    if (!location?.point || (editing && editing.id !== project.id)) continue;
    points.push(coordinates(location.point));
    const info=preview(project);
    const badge=document.createElement('span');
    badge.className='map-pin-content';
    badge.innerHTML=info.image;
    const label=document.createElement('b');
    label.textContent=project.name;
    if(project.kind && project.kind!==project.name){
      const specialty=document.createElement('small');
      specialty.textContent=project.kind;
      label.append(specialty);
    }
    badge.append(label);
    const button=document.createElement('button');
    button.type='button';
    button.className='work-photo-marker';
    button.append(badge);
    button.setAttribute('aria-label',project.name);
    marker=pin(location.point,editing?null:button);
    if (!editing) button.addEventListener('click',()=>{
      activeSheet?.remove();
      const sheet=document.createElement('dialog');
      sheet.className='map-project-sheet';
      sheet.setAttribute('aria-label',project.name);
      sheet.innerHTML='<button class="map-grip" aria-label="Закрыть карточку"></button>'+info.body+'<button class="primary" data-open-map-object>Открыть объект</button>';
      document.body.append(sheet);
      activeSheet=sheet;
      sheet.showModal();
      const grip=sheet.querySelector('.map-grip');
      grip.onclick=()=>sheet.close();
      let drag=null, suppressClick=false;
      sheet.onpointerdown=e=>{
        if(!e.isPrimary || e.button!==0)return;
        suppressClick=false;
        drag={id:e.pointerId,y:e.clientY,x:e.clientX,scroll:sheet.scrollTop,offset:0,moved:false};
      };
      sheet.onpointermove=e=>{
        if(!drag || drag.id!==e.pointerId)return;
        const dy=e.clientY-drag.y;
        if(!drag.moved && (Math.abs(dy)<6 || Math.abs(e.clientX-drag.x)>Math.abs(dy)))return;
        drag.moved=true;
        sheet.setPointerCapture(e.pointerId);
        drag.offset=Math.max(0,dy);
        sheet.scrollTop=drag.scroll+Math.max(0,-dy);
        sheet.style.transform='translateY('+drag.offset+'px)';
      };
      const finish=(e,cancelled)=>{
        if(!drag || e.pointerId!==drag.id)return;
        const {offset,moved}=drag;
        drag=null;
        if(!moved)return;
        suppressClick=true;
        const height=sheet.getBoundingClientRect().height;
        const dismiss=!cancelled && offset>height/2;
        sheet.style.transform='';
        const motion=sheet.animate([{transform:'translateY('+offset+'px)'},{transform:'translateY('+(dismiss?height:0)+'px)'}],{duration:160,easing:'ease-out'});
        motion.onfinish=()=>{if(dismiss && sheet.open)sheet.close();};
      };
      sheet.onpointerup=e=>finish(e,false);
      sheet.onpointercancel=e=>finish(e,true);
      sheet.addEventListener('click',e=>{if(suppressClick){e.stopImmediatePropagation();e.preventDefault();suppressClick=false;}},true);
      sheet.onclick=e=>{if(e.target===sheet && e.clientY<sheet.getBoundingClientRect().top)sheet.close();};
      sheet.onclose=()=>sheet.remove();
      sheet.querySelector('[data-open-map-object]').onclick=()=>{sheet.close();onOpen(project.id);};
    });
  }
  fit(points);
  if (editing) {
    map.on('singleclick',event=>{
      const [lng,lat]=ol.proj.toLonLat(event.coordinate);
      const point=[lat,lng];
      if (marker) marker.setPosition(coordinates(point));
      else marker = pin(point);
      editing.form.dataset.point=JSON.stringify(point);
      const note=editing.form.querySelector('[role=status]');
      note.classList.add("caution");
      note.textContent='Точка выбрана. Проверьте адрес и метку. При вводе адреса метка не перемещается.';
    });
  }
  requestAnimationFrame(()=>{if(activeMap===map)map.updateSize();});
}
