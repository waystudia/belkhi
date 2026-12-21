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
  method:"POST",body:{p_area:area,p_kind:kind},
});
const options = choices => Object.entries(choices).map(([id,label]) => '<option value="'+id+'">'+label+'</option>').join("");

function addFeedback(logout, lastArea) {
  const box = document.createElement("details");
  box.id = "pilot-feedback";
  box.innerHTML = `<summary class="btn secondary" style="width:100%">${cloud.liveEnabled?'Оставить отзыв':'Оставить отзыв о тестировании'}</summary>
    <form class="entry-screen">
      <label>Где заметили проблему?<select name="area">${options(areas)}</select></label>
      <label>Что произошло?<select required name="kind"><option value="">Выберите вариант</option>${options(topics)}</select></label>
      <p class="muted">Учитываем только раздел и вид проблемы. При сбое автоматически записываем тип ошибки. Текст страниц, файлы и контакты в отчёт не входят.</p>
      <button class="primary wide" type="submit">Отправить отзыв</button>
      <p role="status"></p>
    </form>`;
  const form = box.querySelector("form");
  for (const select of form.querySelectorAll("select")) select.style.minHeight = "42px";
  const button = form.querySelector("button");
  const status = form.querySelector("[role=status]");
  const actor = currentAuth()?.user?.id;
  form.elements.area.value = lastArea;
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled || !actor || currentAuth()?.user?.id !== actor) return;
    button.disabled = true;
    status.textContent = "Отправляем…";
    try {
      const result = await send(form.elements.area.value,form.elements.kind.value);
      if (result === true) {
        form.elements.kind.value = "";
        status.textContent = "Спасибо! Отзыв учтён.";
      } else if (result === false) status.textContent = "Слишком много отзывов. Повторите через минуту.";
      else throw Error();
    } catch {
      status.textContent = "Отзыв не отправлен. Проверьте подключение и повторите.";
    } finally { button.disabled = false; }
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
