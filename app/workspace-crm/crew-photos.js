// The demo stores compressed copies only in this browser.
export const safePhotos = values => Array.isArray(values)
  ? values.filter(v => typeof v === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v)).slice(0,4) : [];

async function compress(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const scale = Math.min(1, 960 / Math.max(img.naturalWidth,img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1,Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.74);
  } finally { URL.revokeObjectURL(img.src); }
}

export function gallery(values,caption) {
  const photos = safePhotos(values);
  return photos.length ? `<div class="cr-photos"><small>${caption}</small>
    ${photos.map((src,i)=>`<button type="button" class="cr-thumb" aria-label="Открыть фото ${i+1}"><img src="${src}" alt=""></button>`).join('')}</div>` : '';
}

export function bindGallery(container) {
  container.querySelectorAll('.cr-thumb').forEach(button => button.onclick = () => {
    const viewer = document.createElement('dialog');
    viewer.className = 'cr-viewer';
    viewer.innerHTML = '<button type="button">Закрыть</button>';
    viewer.append(button.querySelector('img').cloneNode());
    viewer.onclick = () => viewer.close();
    viewer.onclose = () => viewer.remove();
    document.body.append(viewer);
    viewer.showModal();
  });
}

export const photoField = required => `<div class="cr-files">
  <label>Фото · ${required?'обязательно':'по желанию'}<span class="cr-file-add">＋ Добавить фото<input type="file" name="photos" accept="image/*" multiple></span></label>
  <div class="cr-previews"></div><small role="alert"></small></div>`;

export function bindPhotos(form,initial,required=false) {
  const photos = safePhotos(initial);
  const input = form.elements.photos;
  const previews = form.querySelector('.cr-previews');
  const error = form.querySelector('[role=alert]');
  const submit = form.querySelector('[data-crew-save],button:not([type]),button[type=submit]');
  function draw() {
    form.querySelector('.cr-file-add').firstChild.textContent = photos.length ? '＋ Добавить фото · '+photos.length+' из 4' : '＋ Добавить фото';
    previews.replaceChildren();
    photos.forEach((src,i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label','Убрать фото '+(i+1));
      button.innerHTML = `<img src="${src}" alt=""><span>×</span>`;
      button.onclick = () => {photos.splice(i,1);error.textContent='';draw();};
      previews.append(button);
    });
  }
  input.onchange = async () => {
    const files = Array.from(input.files);
    input.value = '';
    error.textContent = '';
    if (files.length + photos.length > 4) {
      error.textContent = 'Можно добавить до 4 фотографий.';
      return;
    }
    input.disabled = submit.disabled = true;
    try {
      for (const file of files) photos.push(await compress(file));
    } catch { error.textContent = 'Не удалось прочитать фото. Попробуйте JPG или PNG.'; }
    finally { input.disabled = submit.disabled = false; draw(); }
  };
  draw();
  return () => {
    if (input.disabled) return null;
    if (required && !photos.length) {
      error.textContent = 'Приложите фото выполненной работы.';
      input.focus();
      return null;
    }
    return photos.slice();
  };
}
