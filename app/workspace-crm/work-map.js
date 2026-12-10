// Each map belongs to the currently open panel. Release Leaflet's event handlers on navigation.
let activeMap;
let activeSheet;
export function releaseMap() {
  activeSheet?.remove();
  activeSheet=null;
  activeMap?.remove();
  activeMap = null;
}

export function drawWorkMap(container, projects, locations, editing, onOpen, preview) {
  const map = L.map(container).setView([43.317, 45.695], 10);
  activeMap = map;
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  const dot = L.divIcon({className:'work-map-pin',iconSize:[22,22],iconAnchor:[11,11]});
  const points = [];
  const markers=new Map();
  let marker;
  function pin(point) {
    return L.marker(point,{icon:dot}).addTo(map);
  }
  for (const project of projects) {
    const location = locations[project.id];
    if (!location?.point || (editing && editing.id !== project.id)) continue;
    points.push(location.point);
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
    marker = editing ? pin(location.point) : L.marker(location.point,{icon:L.divIcon({
      className:'work-photo-marker',html:badge,iconSize:[116,project.kind && project.kind!==project.name?83:68],iconAnchor:[58,project.kind && project.kind!==project.name?83:68]
    })}).addTo(map);
    const name = document.createElement('span');
    name.textContent = project.name;
    markers.set(project.id,marker);
    marker.bindTooltip(name);
    marker.getElement().setAttribute('aria-label',project.name);
    if (!editing) marker.on('click',()=>{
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
  if (points.length) map.fitBounds(points,{paddingTopLeft:[60,88],paddingBottomRight:[60,18],maxZoom:16});
  if (editing) {
    map.on('click',event=>{
      const point = [event.latlng.lat,L.Util.wrapNum(event.latlng.lng,[-180,180])];
      if (marker) marker.setLatLng(point);
      else marker = pin(point);
      editing.form.dataset.point=JSON.stringify(point);
      editing.form.querySelector('[role=status]').textContent='Точка выбрана';
    });
  }
  requestAnimationFrame(()=>{if(activeMap===map)map.invalidateSize();});
  return ids=>{
    const visible=[];
    for(const [id,pin] of markers){
      if(ids.has(id)){pin.addTo(map);visible.push(pin.getLatLng());}
      else pin.remove();
    }
    if(visible.length)map.fitBounds(visible,{paddingTopLeft:[60,88],paddingBottomRight:[60,18],maxZoom:16});
  };
}
