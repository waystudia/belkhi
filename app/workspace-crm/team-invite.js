// Requests from the workspace iframe are scoped to the current signed-in parent.
const requests = new Map();
window.addEventListener("message", event => {
  if (event.source !== parent || event.origin !== location.origin) return;
  const reply = event.data;
  const request = requests.get(reply?.requestId);
  if (!request || reply.type !== request.type + "-result") return;
  clearTimeout(request.timer);
  requests.delete(reply.requestId);
  request.resolve(reply);
});

export function requestTeam(type, payload) {
  const requestId = crypto.randomUUID();
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      requests.delete(requestId);
      resolve({ok:false, error:"Нет ответа от сервера. Проверьте подключение и попробуйте ещё раз."});
    }, 15000);
    requests.set(requestId, {resolve, type, timer});
    parent.postMessage({type, requestId, ...payload}, location.origin);
  });
}

export function invitationForm(projectOptions) {
  return `<form id="team-invite-form">
    <label>Общий объект<select name="projectId" required aria-label="Общий объект">${projectOptions}</select></label>
    <div class="invite-modes segmented" role="group" aria-label="Способ приглашения">
      <button type="button" data-mode="name" aria-pressed="true">По имени</button>
      <button type="button" data-mode="link" aria-pressed="false">По ссылке</button>
    </div>
    <section class="invite-method invite-name">
      <label>Найти сотрудника<input name="search" type="search" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Имя или @ник"></label>
      <div data-search-results class="invite-candidates"></div>
      <p data-search-status class="form-note" role="status"></p>
      <input type="hidden" name="handle">
      <div class="invite-help"><strong>Что увидит мастер</strong><p>После принятия приглашения ему будут доступны назначенные ему задачи этого объекта.</p></div>
      <button type="submit" class="primary" disabled>Отправить приглашение</button>
      <p role="alert" data-invite-error class="task-photo-error" hidden></p>
    </section>
    <section class="invite-method invite-link">
      <p class="link-notice" hidden>Передайте ссылку лично одному мастеру. Не публикуйте её в общем чате.</p>
      <button type="button" class="secondary" data-create-link>Создать ссылку вместо поиска</button>
      <div data-link-result hidden>
        <label>Ссылка для сотрудника<input type="text" readonly data-invite-url></label>
        <button type="button" class="secondary" data-copy-link>Скопировать ссылку</button>
        <button type="button" class="secondary" data-share-link hidden>Поделиться</button>
      </div>
      <p class="form-note" role="status" data-link-status></p>
    </section>
    <button type="button" class="primary" data-search-start>Найти сотрудника</button>
  </form>`;
}

export function bindInvitation(form) {
  const {search, projectId, handle} = form.elements;
  const list = form.querySelector("[data-search-results]");
  const searchStatus = form.querySelector("[data-search-status]");
  const linkStatus = form.querySelector("[data-link-status]");
  const output = form.querySelector("[data-invite-url]");
  const createLink = form.querySelector("[data-create-link]");
  const linkResult = form.querySelector("[data-link-result]");
  const submit = form.querySelector("[type=submit]");
  let searchVersion = 0;
  let linkVersion = 0;
  let timer;

  const notice = form.querySelector(".link-notice");
  const modes = form.querySelectorAll("[data-mode]");
  const startSearch = form.querySelector("[data-search-start]");
  startSearch.onclick = () => search.focus();
  function switchMode(mode) {
    const byLink = mode === "link";
    modes.forEach(button => button.setAttribute("aria-pressed",String(button.dataset.mode === mode)));
    form.querySelector(".invite-name").hidden = byLink;
    startSearch.hidden = byLink || !!search.value.trim() || !linkResult.hidden;
    createLink.textContent = byLink ? "Создать ссылку" : "Создать ссылку вместо поиска";
    notice.hidden = !byLink && linkResult.hidden;
    submit.disabled = byLink || !handle.value;
  }
  modes.forEach(button => button.onclick = () => switchMode(button.dataset.mode));

  function lookup() {
    const version = ++searchVersion;
    clearTimeout(timer);
    list.replaceChildren();
    handle.value = "";
    submit.disabled = true;
    form.querySelector("[data-invite-error]").hidden = true;
    const query = search.value.trim().replace(/^@/, "");
    startSearch.hidden = !!query || !linkResult.hidden || form.querySelector(".invite-name").hidden;
    searchStatus.textContent = query ? "Ищем сотрудников…" : "";
    if (!query) return;
    timer = setTimeout(async () => {
      const result = await requestTeam("belkhi-team-search", {projectId: projectId.value, query});
      if (!form.isConnected || version !== searchVersion) return;
      if (!result.ok) {
        searchStatus.textContent = result.error || "Поиск временно недоступен.";
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "text-button";
        retry.textContent = "Повторить поиск";
        retry.onclick = lookup;
        list.append(retry);
        return;
      }
      const people = result.candidates || [];
      searchStatus.textContent = people.length ? "Выберите сотрудника из списка." : "Никого не нашли. Уточните имя или отправьте ссылку.";
      for (const person of people) {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "invite-candidate";
        option.dataset.inviteCandidate = person.handle;
        option.setAttribute("aria-pressed", "false");
        const avatar = document.createElement("span");
        avatar.className = "invite-avatar";
        avatar.textContent = (person.name || person.handle).slice(0,1).toUpperCase();
        if (person.avatar) {
          const img = new Image();
          img.alt = "";
          img.loading = "lazy";
          img.src = person.avatar;
          img.onerror = () => img.remove();
          avatar.append(img);
        }
        const identity = document.createElement("span");
        const name = document.createElement("strong");
        name.textContent = person.name || person.handle;
        const username = document.createElement("small");
        username.textContent = "@" + person.handle;
        identity.append(name, username);
        option.append(avatar, identity);
        option.onclick = () => {
          handle.value = person.handle;
          submit.disabled = false;
          list.replaceChildren(option);
          option.setAttribute("aria-pressed","true");
          searchStatus.textContent = "Пригласить " + username.textContent + " на объект «" + projectId.selectedOptions[0].textContent + "»?";
          form.querySelector("[data-invite-error]").hidden = true;
        };
        list.append(option);
      }
    }, 180);
  }
  search.addEventListener("input", lookup);
  projectId.addEventListener("change", () => {
    linkVersion++;
    output.value = "";
    linkResult.hidden = true;
    createLink.hidden = false;
    createLink.disabled = false;
    linkStatus.textContent = "";
    switchMode(form.querySelector('[data-mode][aria-pressed="true"]').dataset.mode);
    lookup();
  });
  createLink.onclick = async () => {
    const version = ++linkVersion;
    createLink.disabled = true;
    linkStatus.textContent = "Создаём ссылку…";
    const result = await requestTeam("belkhi-team-link", {projectId:projectId.value});
    if (!form.isConnected || version !== linkVersion) return;
    createLink.disabled = false;
    if (!result.ok || !result.url) {
      linkStatus.textContent = result.error || "Не удалось создать ссылку. Попробуйте ещё раз.";
      return;
    }
    startSearch.hidden = true;
    notice.hidden = false;
    output.value = result.url;
    createLink.hidden = true;
    linkResult.hidden = false;
    form.querySelector("[data-share-link]").hidden = !navigator.share;
    const date = new Date(result.expires_at);
    linkStatus.textContent = result.expires_at && Number.isFinite(date.getTime()) ? "Ссылка действует до " + date.toLocaleDateString("ru-RU",{day:"numeric",month:"long"}) + "." : "Ссылка готова.";
  };
  form.querySelector("[data-copy-link]").onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      linkStatus.textContent = "Ссылка скопирована.";
    } catch {
      output.focus();
      output.select();
      linkStatus.textContent = "Ссылка выделена. Нажмите «Скопировать» в меню телефона.";
    }
  };
  form.querySelector("[data-share-link]").onclick = async () => {
    try {
      await navigator.share({title:"Приглашение в команду Белхи", url:output.value});
    } catch (error) {
      if (error.name !== "AbortError") linkStatus.textContent = "Не удалось открыть отправку. Скопируйте ссылку.";
    }
  };
}
