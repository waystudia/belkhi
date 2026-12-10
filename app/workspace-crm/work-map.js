// Each map belongs to the currently open panel. Release Leaflet's event handlers on navigation.
let activeMap;
export function releaseMap() {
  activeMap?.remove();
  activeMap = null;
}

export function drawWorkMap(container, projects, locations, editing, onOpen) {
  const map = L.map(container).setView([43.317, 45.695], 10);
  activeMap = map;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  const dot = L.divIcon({className:'work-map-pin',iconSize:[22,22],iconAnchor:[11,11]});
  const points = [];
  let marker;
  function pin(point) {
    return L.marker(point,{icon:dot}).addTo(map);
  }
  for (const project of projects) {
    const location = locations[project.id];
    if (!location?.point || (editing && editing.id !== project.id)) continue;
    points.push(location.point);
    marker = pin(location.point);
    const name = document.createElement('span');
    name.textContent = project.name;
    marker.bindTooltip(name);
    marker.getElement().setAttribute('aria-label',project.name);
    if (!editing) marker.on('click',()=>onOpen(project.id));
  }
  if (points.length) map.fitBounds(points,{padding:[24,24],maxZoom:16});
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
}
