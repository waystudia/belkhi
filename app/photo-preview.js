// A selected photo should be visible before any form is saved.
// Tender attachments, profile publications and task editing own their previews.
const previews = new Map();
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ownPreview = input => input.matches('#tw-upload, .cr-files input, .portrait input, .photo-picker input, #task-form [name="upload"]');

function release(entry) {
  for (const url of entry.urls) URL.revokeObjectURL(url);
  entry.urls.length = 0;
}
function showPreview(input) {
  if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.accept.includes('image/') || ownPreview(input)) return;
  let entry = previews.get(input);
  if (!entry) {
    const host = document.createElement('div');
    host.className = 'selected-photo-preview';
    host.setAttribute('aria-live', 'polite');
    (input.closest('label') || input).after(host);
    entry = {host, urls: [], generation: 0};
    previews.set(input, entry);
  }
  entry.generation++;
  const generation = entry.generation;
  release(entry);entry.host.replaceChildren();
  const files = [...input.files];
  entry.host.hidden = !files.length;
  for (const file of files) {
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = 'Выбрано: ' + file.name;
    if (imageTypes.has(file.type)) {
      const image = new Image();
      const url = URL.createObjectURL(file);entry.urls.push(url);
      image.alt = 'Выбранное фото: ' + file.name;
      image.src = url;
      image.onerror = () => {
        if (generation !== entry.generation || !input.isConnected) return;
        image.remove();caption.classList.add('selected-photo-error');
        caption.textContent = 'Не удалось открыть «' + file.name + '». Выберите другое фото.';
      };
      figure.append(image);
    }
    figure.append(caption);entry.host.append(figure);
  }
  if (files.length) {
    const clear = document.createElement('button');clear.type = 'button';clear.className = 'selected-photo-clear';clear.textContent = 'Отменить выбор';
    clear.addEventListener('click', () => {
      input.value = '';
      input.dispatchEvent(new Event('change', {bubbles:true}));
      input.focus({preventScroll:true});
    });
    entry.host.append(clear);
  }
}
document.addEventListener('change', event => showPreview(event.target), true);
new MutationObserver(() => {
  for (const [input, entry] of previews) {
    if (input.isConnected) continue;
    release(entry);entry.host.remove();previews.delete(input);
  }
}).observe(document.body, {childList:true, subtree:true});
