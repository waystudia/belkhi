import {analyticsAllowed,version} from './privacy.js';
import {api, currentAuth, isOwner} from "./auth.js";
import * as cloud from "./cloud.js";

const areas = {
  search:"Поиск", tender:"Создание тендера", offers:"Отклики и выбор исполнителя",
  estimate:"Смета и договор", works:"Объекты и ход работ", tasks:"Задачи и отчёты",
  team:"Команда и роли", documents:"Документы и расходы",
  notifications:"Уведомления", account:"Аккаунт и профиль", other:"Другой раздел",
};
const topics = {
  blocked:"Не удаётся выполнить действие", unclear:"Непонятно, что делать дальше",
  missing:"Не хватает функции", useless:"Лишние действия", display:"Неудобно на экране",
  slow:"Долго загружается", wrong:"Неверные данные", permissions:"Проблема с доступом",
};
const faults = {runtime:"Ошибка выполнения", promise:"Необработанный сбой операции"};
const routes = {
  market:"search", directory:"search", list:"tender", new:"tender", create:"tender",
  apply:"offers", offers:"offers", sent:"offers", estimate:"estimate", estimates:"estimate",
  works:"works", crm:"works", project:"works", "team-project":"tasks", join:"team",
  notifications:"notifications", account:"account", worker:"account", customer:"account",
};

function section(screen) {
  const page = screen.dataset.page;
  if (page === "works") {
    const view = screen.querySelector("#crm-workspace")?.contentDocument?.body?.dataset.section;
    if (view === "day") return "tasks";
    if (["tasks","team","documents"].includes(view)) return view;
  }
  return Object.hasOwn(routes,page) ? routes[page] : "other";
}

const send = (area,kind) => api("/rest/v1/rpc/belkhi_pilot_event", {
  method:"POST",body:{p_area:area,p_kind:kind,...(cloud.liveEnabled && ['runtime','promise'].includes(kind)?{p_consent:version}:{})},
});
const options = choices => Object.entries(choices).map(([id,label]) => '<option value="'+id+'">'+label+'</option>').join("");

// Re-encode on the device so metadata, original filename and full-size file stay local.
async function screenshotData(file) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>10*1024*1024) throw Error();
  const src = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.width*image.height>32000000) throw Error();
    const canvas = document.createElement("canvas");
    for (const limit of [1800,1280,960]) {
      const ratio = Math.min(1,limit/Math.max(image.width,image.height));
      canvas.width = Math.max(1,Math.round(image.width*ratio));
      canvas.height = Math.max(1,Math.round(image.height*ratio));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL("image/jpeg",.84);
      if (data.startsWith("data:image/jpeg;base64,") && data.length<=800023) return data;
    }
    throw Error();
  } finally { URL.revokeObjectURL(src); }
}

const readFeedback = body => api("/rest/v1/rpc/belkhi_feedback_read",{method:"POST",body});

function addReports(body, actor) {
  const panel = document.createElement("section");
  panel.dataset.reports = "";
  panel.innerHTML = '<h3>Сообщения со скриншотами и текстом</h3><button class="ad-button">Показать ещё</button>';
  const more = panel.querySelector("button");
  const active = () => panel.isConnected && isOwner() && currentAuth()?.user?.id===actor;
  let before = null;
  function report(row) {
    const item = document.createElement("article");
    item.style.cssText="padding:12px 0;border-bottom:1px solid currentColor;overflow-wrap:anywhere";
    item.innerHTML = '<strong></strong><div></div><time class="ad-muted"></time><p style="white-space:pre-wrap"></p>';
    item.querySelector("strong").textContent = areas[row.area];
    item.querySelector("div").textContent = topics[row.kind];
    item.querySelector("time").textContent = new Date(row.sent_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",dateStyle:"short",timeStyle:"short"});
    item.querySelector("p").textContent = row.message;
    if (row.has_image) {
      const toggle=document.createElement("button");
      toggle.className="ad-button";
      toggle.dataset.openShot="";
      toggle.textContent="Открыть скриншот";
      toggle.onclick=async()=>{
        if(!active())return;
        const previous=item.querySelector("img");
        if(previous){previous.remove();toggle.textContent="Открыть скриншот";return;}
        toggle.disabled=true;
        toggle.textContent="Загружаем…";
        try {
          const data=await readFeedback({p_image:row.id});
          if(!active())return;
          if(!data?.jpeg)throw Error();
          const image=new Image();
          image.alt="Скриншот к отзыву";
          image.style.cssText="display:block;width:100%;height:auto;margin-top:8px";
          image.src="data:image/jpeg;base64,"+data.jpeg;
          await image.decode();
          if(!active())return;
          item.append(image);
          toggle.textContent="Скрыть скриншот";
        } catch {toggle.textContent="Ошибка загрузки. Повторить";}
        finally {toggle.disabled=false;}
      };
      item.append(toggle);
    }
    panel.insertBefore(item,more);
  }
  more.onclick=async()=>{
    if(!active())return;
    more.disabled=true;
    more.textContent="Загружаем…";
    try {
      const rows=await readFeedback({p_before:before});
      if(!active())return;
      for(const row of rows) report(row);
      if(!before && !rows.length)panel.remove();
      if(rows.length<10)more.remove();
      else before=rows.at(-1).id;
      more.textContent="Показать ещё";
    }catch{more.textContent="Не удалось загрузить. Повторить";}
    finally{more.disabled=false;}
  };
  body.prepend(panel);
  more.click();
}

function addFeedback(logout, lastArea) {
  const box = document.createElement("details");
  box.id = "pilot-feedback";
  box.innerHTML = `<summary class="btn secondary" style="width:100%">${cloud.liveEnabled?'Оставить отзыв':'Оставить отзыв о тестировании'}</summary>
    <form class="entry-screen">
      <label>Где заметили проблему?<select name="area">${options(areas)}</select></label>
      <label>Что произошло?<select required name="kind"><option value="">Выберите вариант</option>${options(topics)}</select></label>
      <label>Подробности · по желанию<textarea name="message" rows="3" maxlength="1500" placeholder="Что вы нажали и что произошло?"></textarea></label>
      <label>Скриншот · по желанию<input name="screenshot" type="file" accept=".jpg,.jpeg,.png,.webp" style="width:100%;min-width:0;max-width:100%"></label>
      <small>JPG, PNG или WebP до 10 МБ. Скройте личные данные, пароли и коды. Отзыв увидит только владелец Строй Болх.</small>
      <img hidden alt="Ваш скриншот" style="width:100%;max-height:210px;object-fit:contain">
      <button class="primary wide" type="submit">Отправить отзыв</button>
      <p role="status"></p>
      <button type="button" class="secondary" hidden>Убрать скриншот</button>
    </form>`;
  const form = box.querySelector("form");
  for (const select of form.querySelectorAll("select")) select.style.minHeight = "42px";
  const button = form.querySelector("button");
  const status = form.querySelector("[role=status]");
  const actor = currentAuth()?.user?.id;
  form.elements.area.value = lastArea;
  const file=form.elements.screenshot;
  const preview=form.querySelector("img");
  const remove=form.querySelector('[type=button]');
  let picture=null;
  function clearPicture(reset=true){
    picture=null;
    if(reset)file.value="";
    preview.hidden=remove.hidden=true;
    preview.removeAttribute("src");
  }
  remove.onclick=()=>{clearPicture();status.textContent="";};
  file.onchange=async()=>{
    const selected=file.files[0];
    clearPicture(false);
    if(!selected)return;
    file.disabled=button.disabled=true;
    status.textContent="Готовим скриншот…";
    try{
      const data=await screenshotData(selected);
      if(!form.isConnected || currentAuth()?.user?.id!==actor)return;
      picture=data.split(",")[1];
      preview.src=data;
      preview.hidden=remove.hidden=false;
      status.textContent="";
    }catch{clearPicture();status.textContent="Снимок не добавлен. Выберите JPG, PNG или WebP до 10 МБ.";}
    finally{file.disabled=button.disabled=false;}
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled || !actor || currentAuth()?.user?.id !== actor) return;
    for(const field of form.elements)field.disabled=true;
    status.textContent = "Отправляем…";
    try {
      const area=form.elements.area.value, kind=form.elements.kind.value;
      const message=form.elements.message.value.trim();
      const result = message || picture ? await api("/rest/v1/rpc/belkhi_feedback_submit",{
        method:"POST",body:{p_area:area,p_kind:kind,p_message:message,p_image:picture}
      }) : await send(area,kind);
      if (result === true) {
        form.elements.kind.value = "";
        form.elements.message.value = "";
        clearPicture();
        status.textContent = "Спасибо! Отзыв учтён.";
      } else if (result === false) status.textContent = "Слишком много отзывов. Повторите позже.";
      else throw Error();
    } catch {
      status.textContent = "Отзыв не отправлен. Проверьте подключение и повторите.";
    } finally { for(const field of form.elements)field.disabled=false; }
  };
  logout.before(box);
}

function addSummary(content) {
  const box = document.createElement("details");
  box.id = "pilot-summary";
  box.className = "ad-card";
  box.innerHTML = `<summary>${cloud.liveEnabled?'Отзывы и ошибки':'Тестирование · отзывы и ошибки'}</summary>
    <p class="ad-muted">Последние 30 дней. Считаем события, а не отдельных пользователей. Даты по Москве.</p>
    <button class="ad-button" type="button">Обновить</button>
    <p role="status"></p><div data-counts></div>`;
  const body = box.querySelector("[data-counts]");
  const status = box.querySelector("[role=status]");
  const button = box.querySelector("button");
  const actor = currentAuth()?.user?.id;
  async function load() {
    if (!box.open || !isOwner() || button.disabled || !box.isConnected) return;
    button.disabled = true;
    body.replaceChildren();
    status.textContent = "Загружаем сводку…";
    try {
      const rows = await api("/rest/v1/rpc/belkhi_pilot_summary",{method:"POST",body:{}});
      if (!box.isConnected || currentAuth()?.user?.id !== actor || !isOwner()) return;
      if (!Array.isArray(rows)) throw Error();
      status.textContent = rows.length ? "" : "Пока нет отзывов и ошибок.";
      for (const [title, kinds] of [["Отзывы",topics],["Автоматические ошибки",faults]]) {
        const list = document.createElement("ul");
        list.className = "ad-log-list";
        let total = 0;
        for (const row of rows) {
          if (!Object.hasOwn(kinds,row.kind) || !Object.hasOwn(areas,row.area) || !Number.isSafeInteger(row.total)) continue;
          const item = document.createElement("li");
          item.className = "ad-log-item";
          item.innerHTML = "<div><strong></strong><time></time></div><p></p>";
          item.querySelector("strong").textContent = areas[row.area] + " · " + row.total;
          item.querySelector("time").textContent = "Последний раз " + new Date(row.last_day).toLocaleDateString("ru-RU",{timeZone:"UTC"});
          item.querySelector("p").textContent = kinds[row.kind];
          total += row.total;
          list.append(item);
        }
        if (total) {
          const heading = document.createElement("h3");
          heading.textContent = title + " · " + total;
          body.append(heading,list);
        }
      }
      addReports(body,actor);
    } catch { status.textContent = "Не удалось загрузить сводку. Повторите позже."; }
    finally { button.disabled = false; }
  }
  button.onclick = load;
  box.ontoggle = load;
  content.before(box);
}

let initialized = false;
export function initPilotFeedback() {
  if (initialized || cloud.pilotEnabled !== true) return;
  const screen = document.querySelector("#screen");
  if (!screen) return;
  initialized = true;
  let lastArea = "other";
  const recent = new Map();
  // Never inspect message, reason, stack, filename, URL or the user's input.
  function count(kind) {
    if (!analyticsAllowed()) return;
    if (!currentAuth()?.user?.id || !screen.dataset.page || screen.dataset.page.startsWith("admin")) return;
    const area = section(screen);
    const key = area + "/" + kind;
    if ((recent.get(key) || 0) > Date.now()) return;
    recent.set(key,Date.now()+60000);
    void send(area,kind).catch(()=>{});
  }
  const watched = new WeakSet();
  function watch(target) {
    if (!target?.document || watched.has(target.document)) return;
    watched.add(target.document);
    target.addEventListener("error", () => count("runtime"));
    target.addEventListener("unhandledrejection", () => count("promise"));
  }
  watch(window);
  function mount() {
    if (!currentAuth()?.user?.id) return;
    const page = screen.dataset.page;
    const logout = screen.querySelector("#account-logout");
    if (page === "account" && logout && !screen.querySelector("#pilot-feedback")) addFeedback(logout,lastArea);
    const content = screen.querySelector(".admin-workspace #ad-content");
    if (page === "admin" && isOwner() && content && !screen.querySelector("#pilot-summary")) addSummary(content);
    if (page !== "account") lastArea = section(screen);
    const frame = screen.querySelector("#crm-workspace");
    if (frame) frame.addEventListener("load",()=>{ if (frame.contentDocument) watch(frame.contentWindow); });
  }
  new MutationObserver(mount).observe(screen,{childList:true});
  mount();
}
