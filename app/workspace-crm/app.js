import {enhanceSelects} from "./modern-select.js?v=20261206-details-3";
import { statuses, initialData } from "./data.js?v=20261111-crm-1";
import {
  serviceAreas as servicePlaces,
  serviceRegion,
} from "../service-places.js?v=20261111-2";
const root = document.querySelector("#app");
const detail = document.querySelector("#detail");
const scope = new URL(location.href).searchParams.get("scope") || "guest";
const storageKey = "belkhi-unified-crm-v1/" + scope;
const snapshotDate = new Date().toLocaleDateString("en-CA");
const url = new URL(location.href);
const variant = {
  id: 1,
  title: "Работы",
  question: "Объекты, задачи и команда",
};
let state = readState();
let view = "projects";
let dayTab = "plan";
let taskMode = "board";
let documentKind = "all";
let projectFilter = "";
let personFilter = "all";
let boardFilter = "doing";
let day = snapshotDate;
let query = "";
let lastTrigger;
let publishedPeople = "";

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (
      saved?.version === 1 &&
      ["projects", "people", "tasks", "documents", "journal"].every((key) =>
        Array.isArray(saved[key]),
      )
    )
      return saved;
  } catch {}
  return structuredClone(initialData);
}
function saveState() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    const people = state.people.map(member => ({id:member.id,name:member.name,role:member.role || member.job || ""}));
    const encodedPeople = JSON.stringify(people);
    if (parent !== window && publishedPeople !== encodedPeople) {
      parent.postMessage({type:"belkhi-crm-people",people},location.origin);
      publishedPeople = encodedPeople;
    }
    return true;
  } catch {
    notify(
      "Не удалось сохранить изменения. Проверьте доступ к хранилищу браузера.",
    );
    return false;
  }
}
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
const money = (value) => new Intl.NumberFormat("ru-RU").format(value) + " ₽";
const project = (id) => state.projects.find((item) => item.id === id);
const person = (id) => state.people.find((item) => item.id === id);
const projectTasks = (id) => state.tasks.filter((task) => task.project === id);
function validDue(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(value + "T12:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}
const date = (value) => validDue(value)
  ? new Intl.DateTimeFormat("ru-RU", {day: "numeric", month: "short", timeZone: "UTC"}).format(new Date(value + "T12:00:00Z"))
  : "Не указан";
const fullDate = (value) => validDue(value)
  ? new Intl.DateTimeFormat("ru-RU", {day: "numeric", month: "long", timeZone: "UTC"}).format(new Date(value + "T12:00:00Z"))
  : "Не указан";
const paths = {
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3z",
  calendar: "M5 5h14v16H5zM8 2v6m8-6v6M5 10h14",
  board: "M3 4h18v16H3zM9 4v16m6-16v16",
  people:
    "M16 21v-2a5 5 0 0 0-10 0v2M14 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm4 5a5 5 0 0 1 3 5v4",
  file: "M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6",
  plus: "M12 4v16M4 12h16",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  back: "m14 5-7 7 7 7",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1 5 6 6",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12M6 18 18 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2",
  photo: "M3 7h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
};
const icon = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  paths[name] +
  '"/></svg>';
function safeThumbnail(value) {
  if (typeof value !== "string" || !value) return "";
  try {
    const parsed = new URL(value, location.href);
    return ["blob:", "http:", "https:"].includes(parsed.protocol) && parsed.origin === location.origin && !parsed.username && !parsed.password ? parsed.href : "";
  } catch { return ""; }
}
function projectImage(item) {
  const thumbnail = safeThumbnail(item.thumbnailUrl);
  const image = typeof item.image === "string" && /^[a-z0-9_-]+$/i.test(item.image) ? item.image : "";
  if (thumbnail || image)
    return '<img src="' + esc(thumbnail || "../media/" + image + ".jpg") + '" alt="">';
  const symbol = item.kind === "Электромонтаж" ? "file" : item.kind === "Фундамент" ? "board" : item.kind === "Отделочные работы" ? "photo" : "home";
  return '<span class="object-placeholder" aria-label="Фото объекта не добавлено">' + icon(symbol) + '</span>';
}
function openSharedProject(intent, trigger) {
  const id = typeof intent === "string" ? intent : intent?.id;
  const item = project(id);
  if (!item?.cloud) return false;
  const task = typeof intent?.taskId === "string"
    ? state.tasks.find(task => task.project === item.id && task.legacyId === intent.taskId) : null;
  remember(trigger);
  if (parent !== window) parent.postMessage({type: "belkhi-crm-legacy", id: item.id,
    ...(task ? {taskId: task.legacyId} : {})}, location.origin);
  else notify("Откройте общий объект через раздел «Работы» в Белхи.");
  return true;
}
function sharedRouteProject(kind, id) {
  if (["project", "edit-project"].includes(kind)) return id;
  if (["task", "edit-task", "status", "assign"].includes(kind)) {
    const task = state.tasks.find(task => task.id === id);
    return task ? {id: task.project, taskId: task.legacyId} : "";
  }
  if (["new-task", "new-journal"].includes(kind)) return projectFilter;
  return "";
}
function sharedFormProject(form, data) {
  if (["stage-form", "edit-project-form"].includes(form.id)) return form.dataset.id;
  if (form.id === "task-report-form") {
    const task = state.tasks.find(task => task.id === form.dataset.id);
    return task ? {id:task.project,taskId:task.legacyId} : "";
  }
  if (["comment-form", "status-form"].includes(form.id)) return state.tasks.find(task => task.id === form.dataset.id)?.project;
  if (["assign-form", "assign-inline-form"].includes(form.id)) return state.tasks.find(task => task.id === data.task)?.project;
  if (["task-form", "journal-form"].includes(form.id)) {
    const existingId = location.hash.startsWith("#edit-task=") ? decodeURIComponent(location.hash.slice(11).split("?")[0]) : "";
    return state.tasks.find(task => task.id === existingId)?.project || data.project;
  }
  return "";
}
const avatar = (id) => {
  const member = person(id);
  if (
    member?.photo?.url &&
    /^data:image\/(jpeg|png|webp);base64,/.test(member.photo.url)
  )
    return '<img class="avatar" src="' + esc(member.photo.url) + '" alt="">';
  return (
    '<span class="avatar ' +
    esc(member?.color || "slate") +
    '" aria-hidden="true">' +
    esc(member?.initials || "—") +
    "</span>"
  );
};
const mark =
  '<svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true"><path fill="currentColor" d="M2 15 20 2l18 13v8L20 11 9 19v18H2zM14 22l6-5 18 12v8H14z"/></svg>';
const nav = [
  ["projects", "Обзор", "home"],
  ["day", "Сегодня", "calendar"],
  ["tasks", "Задачи", "board"],
  ["team", "Команда", "people"],
  ["documents", "Документы", "file"],
];
function plural(count, one, few, many) {
  const end = count % 10;
  const lastTwo = count % 100;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  return end === 1 ? one : end >= 2 && end <= 4 ? few : many;
}
function taskCount(count) {
  return count + " " + plural(count, "задача", "задачи", "задач");
}
function progress(id) {
  const tasks = projectTasks(id);
  const done = tasks.filter((task) => task.status === "done").length;
  return {
    done,
    total: tasks.length,
    percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
  };
}
function progressBar(id) {
  const value = progress(id);
  if (!value.total) return '<span class="muted">Добавьте задачи в план</span>';
  return (
    '<div class="progress-copy"><span>' +
    value.done +
    " из " +
    value.total +
    " задач</span><b>" +
    value.percent +
    '%</b></div><progress aria-label="Готовность объекта" max="100" value="' +
    value.percent +
    '">' +
    value.percent +
    "%</progress>"
  );
}
function status(task) {
  return (
    '<span class="status ' +
    task.status +
    '">' +
    esc(statuses[task.status]?.label || "Запланировано") +
    "</span>"
  );
}
function activeTasks() {
  return state.tasks.filter(
    (task) =>
      (!projectFilter || task.project === projectFilter) &&
      [task.name, project(task.project)?.name, person(task.assignee)?.name]
        .join(" ")
        .toLocaleLowerCase("ru")
        .includes(query.toLocaleLowerCase("ru")),
  );
}
function primary(label, action) {
  return (
    '<button class="primary" data-action="' +
    action +
    '">' +
    icon("plus") +
    "<span>" +
    label +
    "</span></button>"
  );
}
function sectionTitle(title, action = "", content = "") {
  return (
    '<div class="section-title"><h2>' +
    title +
    "</h2>" +
    action +
    "</div>" +
    content
  );
}
function projectSelect() {
  return (
    '<label class="project-filter"><span class="sr-only">Объект</span><select id="project-filter" aria-label="Объект"><option value="">Все объекты</option>' +
    state.projects
      .map(
        (item) =>
          '<option value="' +
          item.id +
          '" ' +
          (projectFilter === item.id ? "selected" : "") +
          ">" +
          esc(item.name) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function toolBar(extra = "") {
  return extra ? '<div class="toolbar">' + extra + "</div>" : "";
}
function taskAssignee(task) {
  return person(task.assignee)?.name || (task.cloud ? "Вы (исполнитель)" : "Без исполнителя");
}
function taskRow(task, showProject = true) {
  const member = person(task.assignee);
  return (
    '<button class="task-row" data-task="' +
    task.id +
    '"><span class="task-state ' +
    task.status +
    '" aria-hidden="true">' +
    (task.status === "done" ? icon("check") : "") +
    '</span><span class="task-copy"><strong>' +
    esc(task.name) +
    "</strong><small>" +
    esc(showProject ? project(task.project)?.name + " · " : "") +
    esc(taskAssignee(task)) +
    '</small></span><span class="task-tail">' +
    status(task) +
    "<small>" +
    date(task.due) +
    "</small></span></button>"
  );
}
function smallTask(task) {
  return (
    '<button class="small-task" data-task="' +
    task.id +
    '"><span class="task-state ' +
    task.status +
    '" aria-hidden="true">' +
    (task.status === "done" ? icon("check") : "") +
    "</span><span><strong>" +
    esc(task.name) +
    "</strong><small>" +
    esc(taskAssignee(task)) +
    " · " +
    date(task.due) +
    "</small></span>" +
    icon("arrow") +
    "</button>"
  );
}
function empty(message) {
  return '<div class="empty">' + message + "</div>";
}
function documentMatches(doc) {
  return (!projectFilter || doc.project === projectFilter) &&
    (doc.name + " " + (project(doc.project)?.name || "")).toLocaleLowerCase("ru").includes(query.toLocaleLowerCase("ru"));
}
function attentionItems() {
  return [
    ...activeTasks().filter(task => task.status === "review").map(task => ({
      kind:"task", id:task.id, title:"Проверьте результат работы", name:task.name,
      project:project(task.project)?.name || "", action:"Открыть задачу"
    })),
    ...state.documents.filter(doc => doc.status === "waiting" && documentMatches(doc)).map(doc => ({
      kind:"document", id:doc.id, title:"Ожидается документ", name:doc.name,
      project:project(doc.project)?.name || "", action:"Открыть документ"
    }))
  ];
}
function attention() {
  return '<aside class="attention panel">' + sectionTitle("Проверка и документы") +
    (attentionItems().map(item => '<button class="attention-row" data-' + item.kind + '="' + esc(item.id) + '">' + icon(item.kind === "document" ? "file" : "check") +
      '<span><small>' + esc(item.title) + '</small><strong>' + esc(item.name) + '</strong><small>' + esc(item.project) + '</small><small class="attention-row-action">' + esc(item.action) + '</small></span></button>').join("") ||
      '<p class="muted">Нет результатов на проверке и ожидаемых документов.</p>') + '</aside>';
}
function attentionTrigger() {
  const items = attentionItems();
  if (!items.length) return "";
  const first = items[0];
  const review = items.filter(item => item.kind === "task").length;
  const documents = items.length - review;
  const title = items.length === 1 ? first.title : [
    review ? review + " " + plural(review,"результат","результата","результатов") + " на проверке" : "",
    documents ? (documents === 1 ? "Ожидается " : "Ожидаются ") + documents + " " + plural(documents,"документ","документа","документов") : ""
  ].filter(Boolean).join(" · ");
  const target = items.length === 1 ? 'data-' + first.kind + '="' + esc(first.id) + '"' : 'data-action="attention"';
  const detail = items.length === 1 ? first.name + " · " + first.project : "Откройте список и выберите, что проверить.";
  return '<button class="attention-trigger" ' + target + '>' + icon(items.length === 1 && first.kind === "document" ? "file" : "check") +
    '<span class="attention-copy"><strong>' + esc(title) + '</strong><small>' + esc(detail) + '</small></span><span class="attention-cta">' + (items.length === 1 ? "Открыть" : "Посмотреть") + '</span></button>';
}
function nextWork(tasks) {
  return tasks.filter(task => task.status !== "done").sort((a, b) => {
    const priority = task => task.status === "review" ? 0 : validDue(task.due) && task.due < snapshotDate ? 1 : task.status === "doing" ? 2 : 3;
    return priority(a) - priority(b) || (validDue(a.due) || "9999").localeCompare(validDue(b.due) || "9999");
  });
}
function objectTaskAction(item) {
  const task = nextWork(projectTasks(item.id))[0];
  return task ? '<button class="object-next" data-task="' + esc(task.id) + '" aria-label="Открыть задачу: ' + esc(task.name) + '"><small>Следующая задача</small><span>' + esc(task.name) + '</span></button>' :
    '<button class="object-next" data-project="' + esc(item.id) + '"><small>' + (projectTasks(item.id).length ? "План выполнен" : "План ещё не создан") + '</small><span>' + (projectTasks(item.id).length ? "Открыть объект" : "Добавить задачи") + '</span></button>';
}
function projectsView() {
  const items = state.projects.filter(
    (p) =>
      (!projectFilter || p.id === projectFilter) &&
      (p.name + " " + p.place)
        .toLocaleLowerCase("ru")
        .includes(query.toLocaleLowerCase("ru")),
  );
  return `<div class="objects-layout"><section class="object-list" aria-label="Объекты">
    <div class="object-table-head"><span>Объект</span><span>Этап</span><span>Ответственный</span><span>Прогресс</span><span>Срок</span></div>
    ${
      items
        .map(
          (p) => `<article class="object-card">
      <button class="object-heading" data-project="${esc(p.id)}">${projectImage(p)}<span><strong>${esc(p.name)}</strong><small>${esc(p.place)}${p.demo ? " · Демо" : ""}</small><span class="mobile-phase">${esc(p.phase)}</span>${p.demo ? "" : `<small>${p.cloud ? "Общий с заказчиком" : "Личный объект"}</small>`}</span></button>
      <span class="object-phase">${esc(p.phase)}</span>
      <button class="object-manager" data-project="${esc(p.id)}" data-project-tab="people">${avatar(p.manager)}<span>${esc(person(p.manager)?.name || (p.cloud ? "Вы — исполнитель" : "Выбрать ответственного"))}</span></button>
      <div class="object-progress">${progressBar(p.id)}</div>
      <span class="object-due">${icon("calendar")}<span><small>${p.due ? "Завершить до" : "Срок завершения"}</small>${p.due ? `<time datetime="${esc(p.due)}">${date(p.due)}</time>` : "Не указан"}</span></span>
      ${objectTaskAction(p)}
    </article>`,
        )
        .join("") || (state.projects.length ? empty("Объектов по этому запросу нет. Измените поиск или выберите «Все объекты».") : empty('Добавьте объект — затем создайте этапы и задачи. <button class="text-button" data-action="new-project">Создать первый объект</button>'))
    }</section>${attention()}${attentionTrigger()}</div>`;
}
function weekStrip() {
  const current = new Date(day + "T12:00:00Z");
  const monday = new Date(current);
  monday.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7));
  return `<div class="week-strip"><button class="icon-button" data-day="-7" aria-label="Предыдущая неделя">${icon("back")}</button>${Array.from(
    { length: 7 },
    (_, i) => {
      const d = new Date(monday);
      d.setUTCDate(d.getUTCDate() + i);
      const value = d.toISOString().slice(0, 10);
      return `<button data-date="${value}" aria-pressed="${value === day}"><span>${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"][i]}</span><small>${d.getUTCDate()}</small></button>`;
    },
  ).join(
    "",
  )}<button class="icon-button" data-day="7" aria-label="Следующая неделя">${icon("arrow")}</button></div>`;
}
function taskPhoto(t) {
  const url = t.upload?.url || (t.photo ? "../media/" + t.photo + ".jpg" : "");
  return url
    ? `<img src="${esc(url)}" alt="Фотоотчёт задачи" loading="lazy">`
    : "";
}
function dayView() {
  const tasks = activeTasks().filter(t => t.due === day).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const overdue = nextWork(activeTasks()).filter(t => validDue(t.due) && t.due < day);
  const undated = nextWork(activeTasks()).filter(t => !validDue(t.due));
  return `<div class="day-layout"><section class="day-plan">
    <div class="date-line">${icon("calendar")}<label><span class="sr-only">Дата плана</span><input id="plan-date" type="date" value="${day}"></label><span class="muted">${taskCount(tasks.length)}</span>${day !== snapshotDate ? `<button class="text-button" data-date="${snapshotDate}">Сегодня</button>` : ""}<button class="primary day-mobile-action" data-action="new-task">${icon("plus")} Задача</button></div>
    ${weekStrip()}
    ${tasks.map(t => `<button class="schedule-row" data-task="${esc(t.id)}"><span class="task-state ${t.status}">${t.status === "done" ? icon("check") : ""}</span><time class="schedule-time">${esc(t.time || "—")}</time><span class="schedule-item"><strong>${esc(t.name)}</strong><small>${icon("people")}${esc(taskAssignee(t))}</small><small>${icon("home")}${esc(project(t.project)?.name)}</small></span><span class="schedule-result">${status(t)}${taskPhoto(t) || `<small>${esc(t.type || "Галочка")}</small>`}</span></button>`).join("") || empty("На выбранный день задач нет. Ниже — незавершённые дела; новый срок можно указать в задаче.")}
    ${overdue.length ? `<section class="day-backlog"><h3>${day === snapshotDate ? "Срок прошёл" : "Ранее выбранной даты"} · ${overdue.length}</h3>${overdue.map(t => smallTask(t)).join("")}</section>` : ""}
    ${undated.length ? `<section class="day-backlog"><h3>Без срока · ${undated.length}</h3>${undated.map(t => smallTask(t)).join("")}</section>` : ""}
    </section><aside class="day-aside">${journalView(4)}<button class="text-button" data-day-tab="journal">Все записи ${icon("arrow")}</button></aside></div>`;
}
function boardView() {
  const tasks = activeTasks();
  return (
    toolBar(
      '<span class="toolbar-note">' + taskCount(tasks.length) + "</span>",
    ) +
    '<div class="board-tabs" role="group" aria-label="Статус задач">' +
    Object.entries(statuses)
      .map(
        ([id, value]) =>
          '<button data-board="' +
          id +
          '" aria-pressed="' +
          (boardFilter === id) +
          '">' +
          value.short +
          " <span>" +
          tasks.filter((task) => task.status === id).length +
          "</span></button>",
      )
      .join("") +
    "</div>" +
    '<div class="board" aria-label="Доска задач">' +
    Object.entries(statuses)
      .map(([id, value]) => {
        const column = tasks.filter((task) => task.status === id);
        return (
          '<section class="board-column ' +
          (boardFilter === id ? "mobile-active" : "") +
          '"><div class="column-title"><h2><span class="status-dot ' +
          id +
          '"></span>' +
          value.label +
          "</h2><span>" +
          column.length +
          "</span></div>" +
          (column
            .map(
              (task) =>
                '<button class="kanban-task" data-task="' +
                task.id +
                '"><small>' +
                esc(project(task.project)?.name) +
                "</small><strong>" +
                esc(task.name) +
                "</strong>" +
                (task.type === "Количество"
                  ? '<div class="quantity-track"><progress max="' +
                    task.target +
                    '" value="' +
                    (task.amount || 0) +
                    '"></progress><span>' +
                    (task.amount || 0) +
                    " / " +
                    task.target +
                    " " +
                    esc(task.unit) +
                    "</span></div>"
                  : "") +
                '<div class="kanban-foot">' +
                avatar(task.assignee) +
                "<span>" +
                esc(taskAssignee(task)) +
                "</span><time>" +
                date(task.due) +
                "</time></div></button>",
            )
            .join("") ||
            '<p class="column-empty">Задач в этом статусе нет.</p>') +
          "</section>"
        );
      })
      .join("") +
    "</div>"
  );
}
function teamView() {
  const tasks = state.tasks.filter(
    (task) =>
      task.status !== "done" &&
      (!projectFilter || task.project === projectFilter),
  );
  const members = state.people.filter((member) => {
    const count = tasks.filter((task) => task.assignee === member.id).length;
    return (
      (personFilter === "all" ||
        (personFilter === "free" ? count === 0 : count > 0)) &&
      (member.name + " " + member.role)
        .toLocaleLowerCase("ru")
        .includes(query.toLocaleLowerCase("ru"))
    );
  });
  return (
    toolBar(
      '<div class="segmented" role="group" aria-label="Загрузка работников">' +
        [
          ["all", "Все"],
          ["busy", "Есть задачи"],
          ["free", "Без задач"],
        ]
          .map(
            ([id, label]) =>
              '<button data-people="' +
              id +
              '" aria-pressed="' +
              (personFilter === id) +
              '">' +
              label +
              "</button>",
          )
          .join("") +
        "</div>",
    ) +
    '<div class="team-layout"><section class="team-roster panel">' +
    sectionTitle(
      "Работники",
      '<span class="muted">' + members.length + " человек</span>",
    ) +
    '<div class="roster-header"><span>Работник</span><span>Объект</span><span>Загрузка</span></div>' +
    (members
      .map((member) => {
        const assigned = tasks.filter((task) => task.assignee === member.id);
        const locations = [
          ...new Set(assigned.map((task) => project(task.project)?.place)),
        ];
        return (
          '<article class="person-row"><button class="person-identity" data-person="' +
          member.id +
          '">' +
          avatar(member.id) +
          "<span><strong>" +
          esc(member.name) +
          "</strong><small>" +
          esc(member.role) +
          "</small></span></button>" +
          '<div class="person-tasks">' +
          ([...new Set(assigned.map((t) => t.project))]
            .map(
              (id) =>
                '<button data-project="' +
                esc(id) +
                '">' +
                icon("home") +
                " " +
                esc(project(id)?.name) +
                "</button>",
            )
            .join("") || '<span class="muted">Без объекта</span>') +
          "<small>" +
          esc(locations.join(" · ")) +
          "</small></div>" +
          '<div class="person-load"><strong>' +
          assigned.length +
          " <small>" +
          plural(assigned.length, "задача", "задачи", "задач") +
          '</small></strong><div class="load-markers" aria-hidden="true">' +
          Array.from(
            { length: Math.max(3, assigned.length) },
            (_, index) =>
              '<i class="' +
              (index < assigned.length ? "filled" : "") +
              '"></i>',
          ).join("") +
          '</div><button class="text-button" data-assign="' +
          member.id +
          '">Назначить</button></div></article>'
        );
      })
      .join("") || empty("Работников с такой загрузкой нет.")) +
    '</section><aside class="team-side panel">' +
    sectionTitle("Назначение задачи") +
    assignmentForm("", true) +
    "</aside></div>"
  );
}

function documentsView() {
  const contracts = state.documents.filter(
    (doc) =>
      doc.kind === "Договор" && documentMatches(doc),
  );
  const sum = contracts.reduce((total, doc) => total + Number(doc.amount), 0);
  const paid = contracts.reduce((total, doc) => total + Number(doc.paid), 0);
  const rows = state.documents.filter(
    (doc) =>
      (documentKind === "all" || doc.kind === documentKind) &&
      documentMatches(doc),
  );
  return (
    toolBar() +
    '<div class="segmented document-types">' +
    ["all", "Договор", "Акт", "Смета"]
      .map(
        (k) =>
          '<button data-document-kind="' +
          k +
          '" aria-pressed="' +
          (documentKind === k) +
          '">' +
          (k === "all" ? "Все" : k) +
          "</button>",
      )
      .join("") +
    "</div>" +
    '<div class="finance-strip"><div><span>По договорам</span><strong>' +
    money(sum) +
    "</strong></div><div><span>Получено</span><strong>" +
    money(paid) +
    "</strong></div><div><span>Осталось получить</span><strong>" +
    money(sum - paid) +
    '</strong></div><div class="finance-progress"><span>Оплаты по договорам<b>' +
    (sum ? Math.round((paid / sum) * 100) : 0) +
    '%</b></span><progress aria-label="Оплаты по договорам" value="' +
    paid +
    '" max="' +
    Math.max(1, sum) +
    '"></progress></div></div>' +
    '<div class="documents-layout"><section class="document-ledger panel">' +
    sectionTitle(
      "Документы",
      '<span class="muted">' + rows.length + " документов</span>",
    ) +
    '<div class="document-header"><span>Документ и объект</span><span>Сумма</span><span>Состояние</span></div>' +
    (rows
      .map(
        (doc) =>
          '<button class="document-row" data-document="' +
          doc.id +
          '"><span class="document-name">' +
          icon("file") +
          "<span><strong>" +
          esc(doc.name) +
          "</strong><small>" +
          esc(project(doc.project)?.name) +
          " · " +
          date(doc.date) +
          "</small></span></span>" +
          '<span class="document-money">' +
          (doc.kind === "Договор" ? money(doc.amount) : "—") +
          "<small>" +
          (doc.kind === "Договор"
            ? "Оплачено " + money(doc.paid)
            : esc(doc.kind)) +
          "</small></span>" +
          '<span class="document-status"><span class="status ' +
          (doc.status === "waiting" ? "review" : "done") +
          '">' +
          (doc.status === "waiting" ? "Ожидается" : "Получен") +
          "</span>" +
          icon("arrow") +
          "</span></button>",
      )
      .join("") || empty("Документов по этому запросу нет.")) +
    '</section><aside class="paper-preview">' +
    (rows.length
      ? `<div class="document-paper"><span class="paper-mark">${icon("file")} ${esc(rows[0].kind)}</span><h3>${esc(rows[0].name)}</h3><dl><div><dt>Объект</dt><dd>${esc(project(rows[0].project)?.name)}</dd></div><div><dt>Дата документа</dt><dd>${fullDate(rows[0].date)}</dd></div>${rows[0].kind === "Договор" ? `<div><dt>Сумма договора</dt><dd>${money(rows[0].amount)}</dd></div>` : ""}</dl><button class="secondary" data-document="${esc(rows[0].id)}">Открыть документ ${icon("arrow")}</button></div>`
      : empty("Здесь появится карточка документа.")) +
    "</aside></div>"
  );
}

function journalView(limit = 8) {
  const entries = state.journal
    .filter(
      (j) =>
        (!projectFilter || j.project === projectFilter) &&
        (!query || j.text.toLowerCase().includes(query.toLowerCase())),
    )
    .slice().sort((a, b) => (b.atMs || 0) - (a.atMs || 0))
    .slice(0, limit);
  return `<section class="journal panel">${sectionTitle("Журнал работ")}${entries.map((j) => `<div><p>${j.photo ? `<img class="journal-photo" src="${esc(j.photo.url)}" alt="Фото записи">` : ""}<small class="journal-time">${esc(j.at)}</small>${esc(j.text)}<small>${icon("home")} ${esc(project(j.project)?.name || "Команда")}</small></p></div>`).join("") || empty("Пока нет записей. Добавьте первый отчёт о работе.")}</section>`;
}
function tasksView() {
  const tasks = activeTasks();
  return (
    toolBar() +
    '<section class="tasks-list panel">' +
    sectionTitle(
      "Все задачи",
      '<span class="muted">' + taskCount(tasks.length) + "</span>",
    ) +
    (tasks.map((task) => taskRow(task)).join("") ||
      empty("Задачи не найдены. Измените поиск или добавьте задачу.")) +
    "</section>"
  );
}
function currentContent() {
  if (view === "day")
    return (
      '<div class="segmented day-switch"><button data-day-tab="plan" aria-pressed="' +
      (dayTab === "plan") +
      '">План</button><button data-day-tab="journal" aria-pressed="' +
      (dayTab === "journal") +
      '">Журнал</button></div>' +
      (dayTab === "journal"
        ? toolBar(primary("Запись", "new-journal")) + journalView(1000)
        : dayView())
    );
  if (view === "tasks")
    return (
      '<div class="segmented task-switch"><button data-task-mode="board" aria-pressed="' +
      (taskMode === "board") +
      '">Доска</button><button data-task-mode="list" aria-pressed="' +
      (taskMode === "list") +
      '">Список</button></div>' +
      (taskMode === "board" ? boardView() : tasksView())
    );
  if (view === "projects")
    return (
      projectsView() +
      ((state.offers || []).length ? '<details class="offers-list"><summary>Отправленные отклики · ' +
      (state.offers || []).length +
      "</summary>" +
      (state.offers || [])
        .map(
          (o) =>
            '<button class="attention-row" data-offer="' +
            esc(o.id) +
            '">' +
            esc(o.name) +
            "<small>" +
            esc(o.status) +
            "</small></button>",
        )
        .join("") +
      "</details>" : "")
    );
  return { projects: projectsView, team: teamView, documents: documentsView }[
    view
  ]();
}
function render() {
  const storageNote = state.projects.some(item => item.cloud) ? "План и отчёты общих объектов обновляются с сервера при открытии раздела. Нажмите на объект или задачу, чтобы продолжить работу с общим прогрессом. Локальные объекты, команда и документы хранятся в этом браузере." : "Данные сохраняются в этом браузере. Облачная синхронизация не подключена.";
  document.title = "Работы · Белхи";
  document.body.dataset.variant = "1";
  document.body.dataset.section = view;
  const action =
    view === "projects"
      ? ["Объект", "new-project"]
      : view === "team"
        ? ["Работник", "new-person"]
        : view === "documents"
          ? ["Документ", "new-document"]
          : ["Задача", "new-task"];
  root.innerHTML =
    '<div class="crm-shell"><header class="crm-heading"><h1>Работы</h1>' +
    projectSelect() +
    '<button class="icon-button" data-menu aria-label="Все разделы CRM">' +
    icon("more") +
    '</button></header><p class="workspace-purpose">' + (state.projects.length && state.projects.every(p => p.demo) ? 'Учебный пример CRM. Попробуйте задачи и отчёты или добавьте свой объект.' : 'Ведите объекты: планируйте задачи и фиксируйте результат.') + '</p><nav class="crm-nav" aria-label="Разделы CRM">' +
    nav
      .map(
        ([id, label, symbol]) =>
          '<button data-view="' +
          id +
          '" aria-current="' +
          (view === id ? "page" : "false") +
          '">' +
          icon(symbol) +
          "<span>" +
          label +
          "</span></button>",
      )
      .join("") +
    '</nav><main class="crm-content"><div class="page-title"><h2>' +
    {
      projects: "Объекты",
      day: "План на день",
      tasks: "Задачи",
      team: "Команда",
      documents: "Документы и оплаты",
    }[view] +
    "</h2>" +
    primary(...action) +
    '</div><p class="view-description">' + {projects: 'Откройте объект, составьте план и отмечайте выполненную работу.', day: 'Задачи на выбранную дату, просроченные дела и работы без срока.', tasks: 'Откройте задачу, назначьте исполнителя и добавьте результат работы.', team: 'Ваш список работников и их задач. Добавление работника не отправляет приглашение; список хранится в этом браузере.', documents: 'Прикрепляйте файлы и учитывайте оплаты вручную. Эти записи хранятся в этом браузере.'}[view] + '</p><div class="search-row"><label class="search">' +
    icon("search") +
    '<span class="sr-only">Поиск в разделе</span><input id="workspace-search" type="search" placeholder="' +
    {
      projects: "Поиск по объектам",
      day: "Поиск задач",
      tasks: "Поиск задач",
      team: "Поиск по сотрудникам",
      documents: "Поиск по документам",
    }[view] +
    '" value="' +
    esc(query) +
    '"></label></div><div id="work-content">' +
    currentContent() +
    '</div><details class="crm-storage-note"><summary>Хранение данных</summary><p>' + storageNote + '</p></details></main></div>';
  enhanceSelects(root);
  document.querySelector("#workspace-search").oninput = (e) => {
    query = e.target.value;
    renderContent();
    remember();
  };
  const active = document.querySelector('.crm-nav [aria-current="page"]');
  const menu = active?.parentElement;
  if (active && menu)
    menu.scrollLeft = Math.max(0, active.offsetLeft - menu.offsetLeft - 12);
}
function renderContent() {
  document.querySelector("#work-content").innerHTML = currentContent();
  enhanceSelects(document.querySelector("#work-content"));
}
function snapshot(trigger) {
  return {
    scope, view, projectFilter, personFilter, boardFilter, day, query,
    dayTab, taskMode, documentKind, scroll: window.scrollY,
    focus: captureFocus(trigger || document.activeElement),
    panelScroll: detail.open ? detail.scrollTop : 0,
    rootExpanded: [...root.querySelectorAll("details")].map(node => node.open),
    panelExpanded: [...detail.querySelectorAll("details")].map(node => node.open),
    drafts: [...detail.querySelectorAll("form[id]")].map(form => ({id: form.id,
      values: [...new FormData(form)].filter(([,value]) => typeof value === "string")}))
  };
}
function captureFocus(node) {
  if (!(node instanceof Element) || node === document.body) return null;
  const area = detail.contains(node) ? detail : root;
  if (!area.contains(node)) return null;
  let selector = node.tagName.toLowerCase();
  if (node.id) selector = "#" + CSS.escape(node.id);
  else {
    selector += [...node.classList].map(name => "." + CSS.escape(name)).join("");
    for (const attribute of node.attributes) {
      if (attribute.name.startsWith("data-") || ["name","value","aria-label"].includes(attribute.name))
        selector += "[" + attribute.name + "=" + JSON.stringify(attribute.value) + "]";
    }
  }
  return {area: area === detail ? "detail" : "app", selector,
    index: [...area.querySelectorAll(selector)].indexOf(node)};
}
function restoreFocus(saved) {
  if (!saved?.selector) return;
  try {
    const area = saved.area === "detail" ? detail : root;
    const target = area.querySelectorAll(saved.selector)[Math.max(0,saved.index || 0)];
    if (target && !target.disabled) target.focus({preventScroll:true});
  } catch {}
}
function crmToday() {
  const now = new Date();
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
}
function remember(trigger) {
  const crm = snapshot(trigger);
  history.replaceState({ ...history.state, crm }, "");
  try { sessionStorage.setItem(storageKey + "/navigation", JSON.stringify(crm)); } catch {}
}
function restore() {
  let v = history.state?.crm;
  if (!v) { try { v = JSON.parse(sessionStorage.getItem(storageKey + "/navigation")); } catch {} }
  if (v && (!v.scope || v.scope === scope)) {
    view = nav.some(([id])=>id===v.view) ? v.view : "projects";
    projectFilter = project(v.projectFilter) ? v.projectFilter : "";
    personFilter = ["all","busy","free"].includes(v.personFilter) ? v.personFilter : "all";
    boardFilter = Object.hasOwn(statuses,v.boardFilter) ? v.boardFilter : "planned";
    day = validDue(v.day) || crmToday(); query = typeof v.query === "string" ? v.query.slice(0,300) : "";
    dayTab = v.dayTab === "journal" ? "journal" : "plan";
    taskMode = v.taskMode === "list" ? "list" : "board";
    documentKind = ["all","Договор","Акт","Смета"].includes(v.documentKind) ? v.documentKind : "all";
  } else v = null;
  render(); paintPanel();
  if (v) {
    (v.rootExpanded || []).forEach((open,index)=>{const node=root.querySelectorAll("details")[index];if(node)node.open=Boolean(open);});
    (v.panelExpanded || []).forEach((open,index)=>{const node=detail.querySelectorAll("details")[index];if(node)node.open=Boolean(open);});
    for (const draft of v.drafts || []) {
      const form = document.getElementById(draft.id);
      if (!form || !detail.contains(form)) continue;
      const values = new URLSearchParams(draft.values);
      for (const field of form.elements) {
        if (!field.name || field.name === "stage" || field.type === "file" || field.readOnly) continue;
        if (["checkbox","radio"].includes(field.type)) field.checked = values.getAll(field.name).includes(field.value);
        else if (values.has(field.name)) field.value = values.get(field.name);
      }
      syncTaskFields(form);
      if (form.elements.stage && values.has("stage")) form.elements.stage.value = values.get("stage");
    }
    enhanceSelects(detail);
    // Values must be restored before the form becomes interactive. A deferred draft
    // could overwrite an input typed immediately after returning from its editor.
    const restoredActive = document.activeElement;
    requestAnimationFrame(() => {
      if (document.activeElement !== restoredActive) return;
      if (detail.open) detail.scrollTop = Math.max(0,Number(v.panelScroll)||0);
      window.scrollTo(0,Number(v.scroll)||0); restoreFocus(v.focus);
    });
  }
}
function notify(message) {
  const notice = document.querySelector("#notice");
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(notify.timeout);
  notify.timeout = setTimeout(() => {
    notice.hidden = true;
  }, 3500);
}
function openPanel(kind, id = "", trigger, tab = "") {
  if (openSharedProject(sharedRouteProject(kind, id), trigger)) return;
  remember(trigger);
  lastTrigger = trigger?.dataset.task
    ? '[data-task="' + trigger.dataset.task + '"]'
    : trigger?.dataset.project
      ? '[data-project="' + trigger.dataset.project + '"]'
      : null;
  const target = new URL(location.href);
  target.hash =
    kind +
    (id ? "=" + encodeURIComponent(id) : "") +
    (tab ? "?tab=" + encodeURIComponent(tab) : "");
  history.pushState({ conceptPanel: true, crm: snapshot(),
    localTaskStage: kind === "new-task" ? trigger?.dataset.taskStage || "" : "",
    localDocumentProject: kind === "new-document" && location.hash.startsWith("#project=") ? decodeURIComponent(location.hash.slice(9).split("?")[0]) : "",
    localTaskProject: kind === "new-task" && location.hash.startsWith("#project=")
      ? decodeURIComponent(location.hash.slice(9).split("?")[0]) : ""
  }, "", target);
  paintPanel();
}
function closePanel() {
  if (history.state?.conceptPanel) history.back();
  else {
    const target = new URL(location.href);
    target.hash = "";
    history.replaceState(null, "", target);
    paintPanel();
  }
}
function panelHeader(title) {
  return `<div class="detail-heading"><button type="button" class="icon-button" data-close-panel aria-label="Назад">${icon("back")}</button><h2 id="detail-title" tabindex="-1">${esc(title)}</h2></div>`;
}
function options(items, value) {
  return items
    .map(
      (item) =>
        '<option value="' +
        esc(item.id) +
        '" ' +
        (item.id === value ? "selected" : "") +
        ">" +
        esc(item.name) +
        "</option>",
    )
    .join("");
}
function localTaskProject() {
  const source = history.state?.localTaskProject;
  return project(source) ? source : projectFilter;
}
function syncTaskFields(form) {
  if (!form || !["task-form","status-form"].includes(form.id)) return;
  if (form.id === "task-form" && form.elements.stage && form.dataset.stageProject !== form.elements.project.value) {
    const stage = form.elements.stage, previous = stage.value;
    stage.innerHTML = taskStageOptions(form.elements.project.value, form.dataset.stageProject ? "" : previous);
    form.dataset.stageProject = form.elements.project.value;
    stage.dispatchEvent(new Event("change", {bubbles:true}));
  }
  const quantity = form.elements.type?.value === "Количество";
  const help = form.querySelector("[data-task-type-help]");
  if (help) help.textContent = {"Галочка":"Исполнитель отметит задачу выполненной.","Количество":"Укажите общий объём. Выполненное можно добавлять по частям.","Фото":"Для завершения понадобится фотография результата.","Текст":"Для завершения понадобится короткий письменный отчёт."}[form.elements.type.value] || "";
  const uploadLabel = form.querySelector("[data-task-upload]");
  if (uploadLabel) uploadLabel.hidden = !["Фото"].includes(form.elements.type.value) && !location.hash.startsWith("#edit-task=");
  for (const label of form.querySelectorAll("[data-task-amount], [data-task-quantity]")) {
    label.hidden = !quantity;
    for (const input of label.querySelectorAll("input")) input.disabled = !quantity;
  }
  if (form.elements.amount) form.elements.amount.max = form.elements.target?.value || "1";
  const taskId = form.dataset.id || (location.hash.startsWith("#edit-task=") ? decodeURIComponent(location.hash.slice(11).split("?")[0]) : "");
  const textType = (form.elements.type?.value || state.tasks.find(task=>task.id===taskId)?.type) === "Текст";
  const report = form.querySelector("[data-task-text-report]");
  if (report) {
    report.hidden = !textType;
    const input = report.querySelector("textarea");
    input.disabled = !textType;
    input.required = textType && ["review","done"].includes(form.elements.status?.value);
  }
}
function taskStageOptions(projectId, value = "") {
  const names = [...new Set([...(project(projectId)?.stages || []).map(stage=>stage.name), value].filter(Boolean))];
  return '<option value="">Без этапа</option>' + names.map(name=>'<option value="'+esc(name)+'" '+(name===value?'selected':'')+'>'+esc(name)+'</option>').join("");
}
function taskForm(task = {}, assigned = "") {
  const editableProjects = state.projects.filter(item => !item.cloud);
  const editing = Boolean(task.id), projectId = task.project || (project(localTaskProject())?.cloud ? "" : localTaskProject()) || editableProjects[0]?.id;
  const selectedType = task.type || "Галочка";
  return `<form id="task-form" class="task-compose">
    <p class="task-form-intro">${editing ? "Измените задание или уточните условия работы." : "Что нужно сделать, кто отвечает и как подтвердить результат."}</p>
    <label>Что нужно сделать<input name="name" required maxlength="120" value="${esc(task.name)}" placeholder="Например, уложить пол в гостиной"></label>
    <div class="form-pair task-context-fields"><label>Объект<select name="project" aria-label="Объект" required>${options(editableProjects,projectId)}</select></label><label>Этап работ<select name="stage" aria-label="Этап работ">${taskStageOptions(projectId,task.stage || history.state?.localTaskStage || "")}</select></label></div>
    ${state.projects.some(item => item.cloud) ? '<p class="form-note">Задачи общих объектов добавляются через их карточки в разделе «Работы».</p>' : ""}
    <div class="form-pair"><label>Кто выполняет<select name="assignee" aria-label="Ответственный"><option value="">Пока не назначен</option>${options(state.people,task.assignee || assigned)}</select></label><label>Завершить до<input name="due" type="date" value="${esc(task.due || "")}"><small class="task-field-hint">Можно оставить без срока</small></label></div>
    <section class="task-proof-fields"><label>Как подтвердить выполнение<select name="type" aria-label="Как подтвердить выполнение">${["Галочка","Количество","Фото","Текст"].map(type=>'<option '+(selectedType===type?'selected':'')+'>'+type+'</option>').join("")}</select></label>
    <p class="task-type-help" data-task-type-help></p>
    <div class="form-pair"><label data-task-quantity>Плановый объём<input type="number" name="target" min="1" step="any" max="1000000000" value="${task.target || 1}"></label><label data-task-quantity>Единица измерения<input name="unit" maxlength="12" value="${esc(task.unit || "м²")}" placeholder="м², шт., м"></label></div>
    <label data-task-amount>Уже выполнено<input name="amount" type="number" min="0" step="any" max="${task.target || 1}" value="${task.amount || 0}" required></label>
    <label data-task-text-report>Результат работы<textarea name="textReport" maxlength="1000" rows="3" placeholder="Заполните при сдаче задачи">${esc(task.textReport || "")}</textarea></label>
    <label data-task-upload>Фото результата<input type="file" name="upload" accept="image/jpeg,image/png,image/webp"></label>
    ${task.upload ? '<img class="report-image" src="'+esc(task.upload.url)+'" alt="Сохранённый фотоотчёт">' : task.photo ? '<img class="report-image" src="../media/'+esc(task.photo)+'.jpg" alt="Сохранённый фотоотчёт">' : ""}
    </section>
    <details class="task-advanced" ${editing ? "open" : ""}><summary>Дополнительно · статус, инструкции, чек-лист</summary><div class="task-advanced-content">
    <div class="form-pair"><label>Статус<select name="status" aria-label="Статус">${Object.entries(statuses).map(([id,value])=>'<option value="'+id+'" '+((task.status || 'planned')===id?'selected':'')+'>'+value.label+'</option>').join("")}</select></label><label>Время выполнения<input type="time" name="time" value="${esc(task.time || "")}"></label></div>
    <fieldset class="priority-field"><legend>Приоритет</legend><div class="priority-choices">${["Низкий","Обычный","Высокий"].map(v=>'<label><input type="radio" name="priority" value="'+v+'" '+((task.priority || "Обычный")===v?'checked':'')+'>'+v+'</label>').join("")}</div></fieldset>
    <label>Инструкции исполнителю<textarea name="note" rows="2" maxlength="1000" placeholder="Требования к работе, материалы и важные детали">${esc(task.note)}</textarea></label>
    <div class="checklist-items">${(task.checklist || []).map(c=>'<label><input type="checkbox" name="completedItem" value="'+esc(c.text)+'" '+(c.done?'checked':'')+'>'+esc(c.text)+'</label>').join("")}</div>
    <label>Чек-лист · один пункт на строку<textarea name="checklist" maxlength="1500" rows="2">${esc((task.checklist || []).map(c=>c.text).join("\n"))}</textarea></label>
    <label>Комментарий к изменению<textarea name="comment" maxlength="1000" rows="2"></textarea></label>
    </div></details>
    <div class="form-actions task-form-submit"><button class="primary" type="submit">${editing ? "Сохранить изменения" : "Создать задачу"}</button></div></form>`;
}
function projectTaskRow(task) {
  const volume = task.type === "Количество" ? `${esc(task.amount || 0)} / ${esc(task.target || 0)} ${esc(task.unit)}` : esc(task.type || "Галочка");
  return `<button type="button" class="task-row project-task-row" data-task="${esc(task.id)}"><span class="task-state ${esc(task.status)}">${task.status === "done" ? icon("check") : ""}</span><span class="task-copy"><strong>${esc(task.name)}</strong><small>${esc(taskAssignee(task))}</small><small>${task.due ? "Завершить до " + date(task.due) : "Срок не задан"} · ${volume}</small></span><span class="task-tail">${status(task)}<small>Открыть задачу</small></span></button>`;
}
function projectStages(item, tasks) {
  const names = [...new Set([...(item.stages || []).map(stage => stage.name), ...tasks.map(task => task.stage)].filter(Boolean))];
  const groups = names.map(name => ({name,tasks:tasks.filter(task => task.stage === name)}));
  const unassigned = tasks.filter(task => !task.stage);
  if (unassigned.length) groups.push({name:"",tasks:unassigned});
  return '<div class="project-stages">' + (groups.map(group => {
    const done = group.tasks.filter(task => task.status === "done").length;
    return `<section class="project-stage"><header><div><h3>${esc(group.name || "Без этапа")}</h3><p>${group.tasks.length ? "Выполнено " + done + " из " + group.tasks.length : "Пока нет задач"}</p></div><button type="button" class="text-button" data-action="new-task" data-task-stage="${esc(group.name)}">${icon("plus")} Задача</button></header>${group.tasks.map(projectTaskRow).join("") || '<p class="project-stage-empty">Добавьте задачу, чтобы начать этот этап.</p>'}</section>`;
  }).join("") || '<div class="project-plan-empty"><h3>Составьте план работ</h3><p>Добавьте первую задачу. Если работ много, объедините их в этапы.</p></div>') +
    `<details class="stage-add"><summary>Добавить этап работ</summary><form id="stage-form" data-id="${esc(item.id)}"><label>Название этапа<input name="name" required maxlength="100" placeholder="Например, подготовка стен"></label><button type="submit" class="secondary">Добавить этап</button></form></details></div>`;
}
function projectPanel(item) {
  const requested = new URLSearchParams(location.hash.split("?")[1] || "").get("tab");
  const tab = ["tasks","people","photos","documents"].includes(requested) ? requested : "tasks";
  const tasks = projectTasks(item.id), done = tasks.filter(task => task.status === "done").length;
  const workers = [...new Set(tasks.map(task => task.assignee).filter(Boolean))];
  const photos = tasks.filter(task => task.upload || task.photo);
  const documents = state.documents.filter(doc => doc.project === item.id);
  const tabs = [["tasks","Задачи",tasks.length],["people","Команда",workers.length],["photos","Фото",photos.length],["documents","Документы",documents.length]];
  let content = "";
  if (tab === "tasks") content = projectStages(item,tasks);
  if (tab === "people") content = workers.map(id => `<button class="person-detail-row" data-person="${esc(id)}">${avatar(id)}<span><strong>${esc(person(id)?.name || "Работник")}</strong><small>${esc(person(id)?.role || "")} · ${taskCount(tasks.filter(task => task.assignee === id && task.status !== "done").length)} в работе</small></span></button>`).join("") || '<div class="project-plan-empty"><h3>Исполнители пока не назначены</h3><p>Откройте задачу и выберите, кто её выполняет.</p></div>';
  if (tab === "photos") content = '<div class="project-gallery">' + (photos.map(task => `<button data-task="${esc(task.id)}">${taskPhoto(task)}<span>${esc(task.name)}</span></button>`).join("") || empty("Фотографии появятся здесь после добавления фотоотчётов к задачам.")) + '</div>';
  if (tab === "documents") content = documents.map(doc => `<button class="attention-row project-document-row" data-document="${esc(doc.id)}">${icon("file")}<span><strong>${esc(doc.name)}</strong><small>${esc(doc.kind)} · ${doc.status === "waiting" ? "Ожидается получение" : "Получен"}</small></span><span>Открыть</span></button>`).join("") + '<button type="button" class="secondary project-add-document" data-action="new-document">Добавить документ</button>' + '<p class="form-note">Документы и оплаты этого объекта хранятся в этом браузере.</p>';
  return panelHeader(item.name) + `<div class="detail-body project-workspace"><div class="project-detail-intro">${projectImage(item)}<div><small>${esc(item.place)}</small><strong>${esc(item.phase || "План работ")}</strong><span>${item.due ? "Завершить до " + fullDate(item.due) : "Срок завершения не задан"}</span></div></div>
    <div class="project-progress"><div><span>${tasks.length ? "Выполнено " + done + " из " + tasks.length + (tasks.length === 1 ? " задачи" : " задач") : "Задачи пока не добавлены"}</span>${tasks.length ? '<strong>' + Math.round(done / tasks.length * 100) + '%</strong>' : ""}</div>${tasks.length ? '<progress aria-label="Выполнено задач" max="' + tasks.length + '" value="' + done + '"></progress>' : ""}</div>
    <div class="project-actions">${primary("Добавить задачу","new-task")}<button class="secondary" data-edit-project="${esc(item.id)}">Изменить объект</button></div>
    <div class="detail-tabs project-tabs" role="group" aria-label="Сведения об объекте">${tabs.map(([id,label,count]) => `<button type="button" data-project-tab-choice="${id}" data-id="${esc(item.id)}" aria-pressed="${tab === id}">${label}<span>${count}</span></button>`).join("")}</div>
    <div class="project-tab-content">${content}</div>${item.legacy && !item.demo ? '<button class="text-button" data-legacy="' + esc(item.id) + '">Тендер и субподряд</button>' : ""}</div>`;
}
function documentPanel(doc) {
  const item = project(doc.project);
  return (
    panelHeader(doc.name) +
    '<div class="detail-body"><div class="document-paper"><span class="paper-mark">' +
    icon("file") +
    " Белхи</span><h3>" +
    esc(doc.kind) +
    "</h3><p>" +
    esc(doc.name) +
    "</p><dl><div><dt>Объект</dt><dd>" +
    esc(item?.name) +
    "</dd></div><div><dt>Место</dt><dd>" +
    esc(item?.place) +
    "</dd></div><div><dt>Дата</dt><dd>" +
    fullDate(doc.date) +
    "</dd></div>" +
    (doc.kind === "Договор"
      ? "<div><dt>Стоимость работ</dt><dd>" +
        money(doc.amount) +
        "</dd></div><div><dt>Получено</dt><dd>" +
        money(doc.paid) +
        "</dd></div><div><dt>Остаток</dt><dd>" +
        money(doc.amount - doc.paid) +
        "</dd></div>"
      : "") +
    "<div><dt>Состояние</dt><dd>" +
    (doc.status === "waiting" ? "Ожидается документ" : "Документ получен") +
    '</dd></div></dl><p class="paper-disclaimer">Учётная карточка. Не заменяет подписанный договор.</p></div>' +
    '<div class="form-actions"><button class="secondary" data-download="' +
    doc.id +
    '">Скачать карточку · TXT</button>' +
    (doc.status === "waiting"
      ? '<button class="primary" data-receive="' +
        doc.id +
        '">Отметить полученным</button>'
      : "") +
    "</div></div>"
  );
}
function newDocumentForm() {
  return (
    panelHeader("Добавить документ") +
    '<div class="detail-body"><form id="document-form"><label>Название<input name="name" required maxlength="120" placeholder="Например, акт по фундаменту"></label><label>Объект<select name="project" aria-label="Объект">' +
    options(state.projects, history.state?.localDocumentProject || projectFilter) +
    '</select></label><label>Тип<select name="kind" aria-label="Тип"><option>Договор</option><option>Акт</option><option>Смета</option></select></label><label>Сумма договора, ₽<input name="amount" type="number" min="0" max="1000000000" value="0" required></label><label>Дата документа<input type="date" name="date" required value="' +
    crmToday() +
    '"></label><p class="form-note">Карточка и файл сохранятся только в этом браузере. Заказчик и другие устройства их не увидят.</p><div class="form-actions"><button class="primary">Добавить документ</button></div></form></div>'
  );
}
function paintPanel() {
  revokeAttachmentURLs();
  const [route, param = ""] = location.hash.slice(1).split("=");
  let id;try{id=decodeURIComponent(param.split("?")[0]);}catch{notify("Ссылка на запись повреждена. Вернитесь к списку.");if(detail.open)detail.close();return;}
  if (openSharedProject(sharedRouteProject(route, id))) { if (detail.open) detail.close(); return; }
  let body = "";
  if (route === "edit-task") {
    const task = state.tasks.find((item) => item.id === id);
    if (task)
      body =
        panelHeader("Задача") +
        '<div class="detail-body"><p class="detail-context">' +
        esc(project(task.project)?.name) +
        " · " +
        status(task) +
        "</p>" +
        taskForm(task) +
        "</div>";
  }
  if (route === "new-task")
    body =
      panelHeader("Новая задача") +
      '<div class="detail-body">' +
      taskForm({}, id) +
      "</div>";
  if (route === "project") {
    const item = project(id);
    if (item) body = projectPanel(item);
  }
  if (route === "document") {
    const doc = state.documents.find((item) => item.id === id);
    if (doc) body = documentPanel(doc);
  }
  if (route === "new-document") body = newDocumentForm();
  if (route === "person") {
    const member = person(id);
    if (member)
      body =
        panelHeader(member.name) +
        '<div class="detail-body"><div class="member-intro">' +
        avatar(id) +
        "<div><strong>" +
        esc(member.role) +
        "</strong><small>Назначенные задачи</small></div></div>" +
        (state.tasks
          .filter((task) => task.assignee === id)
          .map((task) => taskRow(task))
          .join("") || empty("Задач пока нет.")) +
        '<div class="form-actions">' +
        primary("Назначить задачу", "new-task") +
        "</div></div>";
  }
  if (route === "new-person")
    body =
      panelHeader("Добавить работника") +
      '<div class="detail-body"><form id="person-form"><label>Имя и фамилия<input name="name" required maxlength="70"></label><label>Специальность<input name="role" required maxlength="70" placeholder="Например, штукатур"></label>' +
      inputFile("Фото работника", "photo", "image/jpeg,image/png,image/webp") +
      '<p class="form-note">Работник сохранится в этом браузере для локальных задач. Это не приглашение в аккаунт Белхи.</p><div class="form-actions"><button class="primary">Добавить работника</button></div></form></div>';
  if (route === "new-project")
    body =
      panelHeader("Новый объект") +
      '<div class="detail-body"><form id="project-form"><label>Название<input name="name" required maxlength="90" placeholder="Например, отделка дома"></label><label>Город или село<input name="place" required maxlength="90"></label><label>Срок<input name="due" type="date" required value="' +
      crmToday() +
      '"></label><label>Ответственный<select name="manager" aria-label="Ответственный">' +
      options(state.people, "musa") +
      '</select></label><div class="form-actions"><button class="primary">Создать объект</button></div></form></div>';
  if (route === "reset")
    body =
      panelHeader("Сбросить тестовые объекты?") +
      '<div class="detail-body"><p>Будут восстановлены только тестовые объекты с их задачами и документами. Ваши отдельные локальные объекты останутся.</p><div class="form-actions"><button class="secondary" data-close-panel>Отмена</button><button class="primary" data-reset-confirm>Сбросить демо</button></div></div>';
  body = extendPanel(route, id, body);
  if (route === "new-task" && state.projects.length && state.projects.every(item => item.cloud)) {
    body = panelHeader("Выберите объект для задачи") + '<div class="detail-body shared-task-choices"><p class="form-note">На общем объекте задачи добавляют в план работ — их прогресс виден заказчику. Выберите объект, затем добавьте задачу в нужный этап.</p>' + state.projects.map(item => '<button type="button" class="secondary shared-task-choice" data-project="' + esc(item.id) + '"><strong>' + esc(item.name) + '</strong><small>Открыть план работ</small></button>').join("") + '</div>';
  }
  if (["new-task","new-document","new-journal"].includes(route) && !state.projects.length) {
    body=panelHeader(route==="new-task"?"Новая задача":route==="new-document"?"Добавить документ":"Запись в журнал")+
      '<div class="detail-body"><p>Сначала создайте объект, чтобы связать с ним задачи, документы и отчёты.</p><button type="button" class="primary" data-action="new-project">Создать объект</button></div>';
  }
  if (!body && route && !["reset"].includes(route)) body=panelHeader("Запись не найдена")+'<div class="detail-body"><p>Эта запись больше недоступна. Вернитесь к списку и выберите другую.</p><button type="button" class="secondary" data-close-panel>К списку</button></div>';
  detail.dataset.presentation = ["menu", "status", "payment"].includes(route)
    ? "sheet"
    : "page";
  detail.dataset.route = route;
  if (body) {
    detail.innerHTML = body;
    detail.querySelectorAll("form").forEach(syncTaskFields);
    enhanceSelects(detail);
    if (!detail.open) detail.showModal();
    else detail.querySelector("#detail-title").focus({ preventScroll: true });
  } else if (detail.open) {
    detail.close();
    if (lastTrigger)
      document.querySelector(lastTrigger)?.focus({ preventScroll: true });
  }
}
function addLog(text, projectId) {
  state.journal.unshift({
    id: crypto.randomUUID(),
    text,
    project: projectId,
    at: new Date().toLocaleString("ru-RU"), atMs: Date.now(),
  });
}
function commitChange(message) {
  if (!saveState()) {
    state = readState();
    return;
  }
  const scroll = window.scrollY;
  render();
  window.scrollTo(0, scroll);
  closePanel();
  notify(message);
}
document.addEventListener("input",event=>{if(["target","type","status"].includes(event.target.name))syncTaskFields(event.target.form);});
document.addEventListener("change", (event) => {
  syncTaskFields(event.target.form);
  if (event.target.name === "project" && ["task-form", "journal-form"].includes(event.target.form?.id) && openSharedProject(event.target.value)) return;
  if (event.target.id === "plan-date") {
    if (event.target.value) day = event.target.value;
    renderContent();
    remember();
  }
  if (event.target.dataset.taskCheck) {
    const t = state.tasks.find((t) => t.id === event.target.dataset.taskCheck);
    if (t && openSharedProject(t.project)) {event.target.checked = !event.target.checked; return;}
    if (!t) return;
    t.checklist[Number(event.target.dataset.index)].done = event.target.checked;
    if (!saveState()) state = readState();
    paintPanel();
  }
  if (event.target.id === "project-filter") {
    projectFilter = event.target.value;
    renderContent();
    remember();
  }
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.hasAttribute("data-close-panel")) {
    closePanel();
    return;
  }
  if (extraClick(button)) return;
  if (button.dataset.view) {
    remember();
    view = button.dataset.view;
    query = "";
    history.pushState(
      { crm: snapshot() },
      "",
      location.pathname + location.search,
    );
    render();
    window.scrollTo(0, 0);
    remember();
    return;
  }
  if (button.dataset.board) {
    boardFilter = button.dataset.board;
    remember();
    renderContent();
    return;
  }
  if (button.dataset.people) {
    personFilter = button.dataset.people;
    remember();
    renderContent();
    return;
  }
  if (button.dataset.day) {
    const next = new Date(day + "T12:00:00Z");
    next.setUTCDate(next.getUTCDate() + Number(button.dataset.day));
    day = next.toISOString().slice(0, 10);
    remember();
    renderContent();
    return;
  }
  if (button.dataset.projectTabChoice) {
    history.replaceState(
      history.state,
      "",
      "#project=" +
        button.dataset.id +
        "?tab=" +
        button.dataset.projectTabChoice,
    );
    paintPanel();
    return;
  }
  if (button.dataset.task) {
    openPanel("task", button.dataset.task, button);
    return;
  }
  if (button.dataset.document) {
    openPanel("document", button.dataset.document, button);
    return;
  }
  if (button.dataset.project) {
    openPanel(
      "project",
      button.dataset.project,
      button,
      button.dataset.projectTab || "",
    );
    return;
  }
  if (button.dataset.person) {
    openPanel("person", button.dataset.person, button);
    return;
  }
  if (button.dataset.action) {
    const assignee =
      button.dataset.assignee ||
      (location.hash.startsWith("#person=") ? location.hash.slice(8) : "");
    openPanel(
      button.dataset.action,
      button.dataset.action === "new-task" ? assignee : "",
      button,
    );
    return;
  }
  if (button.dataset.receive) {
    const doc = state.documents.find(
      (item) => item.id === button.dataset.receive,
    );
    doc.status = "received";
    addLog("Получен документ · " + doc.name, doc.project);
    commitChange("Документ отмечен полученным.");
  }
  if (button.dataset.download) {
    const doc = state.documents.find(
      (item) => item.id === button.dataset.download,
    );
    const file = new Blob(
      [
        "Белхи · Учётная карточка\n\n" +
          doc.name +
          "\nОбъект: " +
          project(doc.project)?.name +
          "\nДата: " +
          doc.date +
          (doc.kind === "Договор"
            ? "\nСтоимость: " +
              money(doc.amount) +
              "\nПолучено: " +
              money(doc.paid)
            : "") +
          "\nСостояние: " +
          (doc.status === "waiting" ? "Ожидается" : "Получен"),
      ],
      { type: "text/plain;charset=utf-8" },
    );
    const anchor = document.createElement("a");
    const objectURL = URL.createObjectURL(file);
    anchor.href = objectURL;
    anchor.download = "Белхи — " + doc.name + ".txt";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
  }
  if (button.hasAttribute("data-reset-confirm")) {
    if(scope!=="workspace" || state.projects.some(item=>item.cloud)){notify("Сброс доступен только для тестового режима.");return;}
    const demoIds=new Set(state.projects.filter(item=>item.demo).map(item=>item.id));
    state.projects=state.projects.filter(item=>!demoIds.has(item.id));
    state.tasks=state.tasks.filter(task=>!demoIds.has(task.project));
    state.documents=state.documents.filter(doc=>!demoIds.has(doc.project));
    state.journal=state.journal.filter(entry=>!demoIds.has(entry.project));
    state.imported=(state.imported||[]).filter(id=>!demoIds.has(id));
    delete state.demoEnrichmentVersion;
    delete state.demoTaskStatusVersion;
    if(!saveState()){state=readState();return;}
    location.reload();
  }
});
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  if(form.dataset.saving === "1" || !form.reportValidity())return;
  const data = Object.fromEntries(new FormData(form));
  if (openSharedProject(sharedFormProject(form, data))) return;
  form.dataset.saving="1";form.dataset.submitRoute=location.hash;
  const submit=event.submitter || form.querySelector('button[type="submit"],button.primary');
  if(submit)submit.disabled=true;
  try {
  const id = crypto.randomUUID();
  const name = String(data.name || "").trim();
  if(form.elements.name && !name){notify("Введите название без пробелов.");return;}
  if(form.id==="person-form" && !String(data.role||"").trim()){notify("Укажите специальность работника.");return;}
  if(["task-form","document-form","journal-form"].includes(form.id) && !project(data.project)){notify("Сначала выберите существующий объект.");return;}
  for(const key of ["due","date"]){if(data[key] && !validDue(data[key])){notify("Укажите существующую дату.");return;}}
  if(["document-form","project-form","edit-project-form"].includes(form.id) && (!Number.isFinite(Number(data.amount??data.budget??0)) || Number(data.amount??data.budget??0)<0)){notify("Укажите корректную сумму.");return;}
  if (await extraSubmit(form, data)) return;
  if (!name) {
    notify("Введите название.");
    return;
  }
  if (form.id === "task-form") {
    const existingId = location.hash.startsWith("#task=")
      ? decodeURIComponent(location.hash.slice(6))
      : "";
    const task = state.tasks.find((item) => item.id === existingId);
    const updates = {
      name,
      project: data.project,
      assignee: data.assignee,
      due: data.due,
      status: data.status,
      note: String(data.note || "").trim(),
    };
    if (task?.type === "Количество")
      updates.amount =
        data.status === "done" ? task.target : Number(data.amount);
    if (task) Object.assign(task, updates);
    else state.tasks.push({ id, type: "Галочка", time: "09:00", ...updates });
    addLog(
      (task ? "Обновлена задача · " : "Добавлена задача · ") + name,
      data.project,
    );
    commitChange("Задача сохранена.");
  }
  if (form.id === "document-form") {
    state.documents.push({
      id,
      name,
      project: data.project,
      kind: data.kind,
      amount: data.kind === "Договор" ? Number(data.amount) : 0,
      paid: 0,
      status: "waiting",
      date: snapshotDate,
    });
    addLog("Добавлен документ · " + name, data.project);
    commitChange("Документ добавлен.");
  }
  if (form.id === "person-form") {
    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
    state.people.push({
      id,
      name,
      role: String(data.role || "").trim(),
      initials,
      color: ["green", "blue", "sand", "slate", "rose"][
        state.people.length % 5
      ],
    });
    commitChange("Работник добавлен.");
  }
  if (form.id === "project-form") {
    state.projects.push({
      id,
      name,
      place: String(data.place || "").trim(),
      due: data.due,
      manager: data.manager,
      image: "site",
      phase: "Подготовка",
      budget: Number(data.budget) || 0,
      stages: String(data.stages || "Подготовка")
        .split("\n")
        .map((name) => ({ id: crypto.randomUUID(), name: name.trim() }))
        .filter((s) => s.name),
    });
    commitChange("Объект создан.");
  }
  } catch(error){notify(error.message || "Не удалось сохранить изменения.");}
  finally{delete form.dataset.saving;delete form.dataset.submitRoute;if(submit?.isConnected)submit.disabled=false;}
});
detail.addEventListener("cancel", (event) => {
  event.preventDefault();
  closePanel();
});
detail.addEventListener("click", (event) => {
  if (event.target === detail) closePanel();
});
let restoredHistoryURL = "";
window.addEventListener("popstate", () => {
  restoredHistoryURL = location.href;
  restore();
});
window.addEventListener("hashchange", event => {
  // Back across a fragment emits both events. Repainting twice would erase
  // the draft that popstate has just restored.
  if (restoredHistoryURL === event.newURL) { restoredHistoryURL = ""; return; }
  restoredHistoryURL = "";
  paintPanel();
});
window.addEventListener("storage", (event) => {
  if (event.key === storageKey && !detail.open) {
    state = readState();
    render();
  }
});
function applyWorkspaceInput(input) {
  const saved = localStorage.getItem(storageKey);
  if (!saved) state = {version: 1, projects: [], people: [], tasks: [], documents: [], journal: []};
  state.offers = Array.isArray(input.offers) ? input.offers : [];
  state.imported ||= [];
  for (const member of input.people || [])
    if (!state.people.some((p) => p.id === member.id))
      state.people.push({
        ...member, role: member.job,
        initials: String(member.name || "").split(/\s+/).map(x => x[0]).slice(0, 2).join(""),
        color: "green"
      });
  for (const item of input.jobs || []) {
    if (!item.cloud && state.imported.includes(item.id)) {
      const existing = project(item.id);
      if (existing) existing.thumbnailUrl = safeThumbnail(item.thumbnailUrl);
      continue;
    }
    if (!state.imported.includes(item.id)) state.imported.push(item.id);
    const phases = Array.isArray(item.plan) ? item.plan : [];
    const currentPhase = phases.find(stage => !stage.tasks?.length || stage.tasks.some(task => !task.done));
    const next = {
      id: item.id,
      name: item.title || String(item.kind || "Объект").replace(/^Демо · /, ""),
      kind: item.kind || "", place: item.district || "",
      image: item.photo || (item.cloud ? "" : "site"),
      thumbnailUrl: safeThumbnail(item.thumbnailUrl), manager: "",
      due: validDue(item.due),
      phase: item.cloud ? currentPhase?.name || (phases.length ? "План выполнен" : "План ещё не создан") : phases.find(x => x.tasks?.some(t => !t.done))?.name || "Подготовка",
      budget: Number(item.cloud ? item.bids?.find(bid => bid.id === item.winner)?.price || item.budget : item.budget) || 0, legacy: true, cloud: !!item.cloud, demo: !!item.demo,
      projectRevision: item.projectRevision,
      stages: phases.map(stage => ({id: stage.id, name: stage.name}))
    };
    if (item.cloud) {
      const existing = state.projects.findIndex(project => project.id === item.id);
      state.projects = state.projects.filter(project => project.id !== item.id);
      state.projects.splice(existing < 0 ? state.projects.length : existing, 0, next);
      // Imported progress is a read-only mirror. Replace this project's old shadow only.
      // Local people, documents and every other project's records remain untouched.
      state.tasks = state.tasks.filter(task => task.project !== item.id);
      state.journal = state.journal.filter(entry => entry.project !== item.id);
    } else state.projects.push(next);
    for (const stage of phases)
      for (const task of stage.tasks || [])
        state.tasks.push({
          ...task, id: item.id + "/" + task.id, legacyId: task.id, project: item.id,
          cloud: !!item.cloud, stage: stage.name,
          status: task.done ? "done" : Number(task.count) > 0 ? "doing" : "planned",
          assignee: task.assignee || "", due: validDue(task.due),
          amount: Number(task.count) || 0, time: item.cloud ? task.time || "" : "09:00"
        });
    for (const [index, log] of (item.log || []).entries())
      state.journal.push({
        id: item.cloud ? item.id + "/log/" + index : crypto.randomUUID(),
        project: item.id, cloud: !!item.cloud, text: log.text,
        photo: /^data:image\/(jpeg|png|webp);base64,/.test(log.photo || "") ? {url: log.photo, name: "Фото отчёта"} : null,
        atMs: Number.isFinite(new Date(log.at).getTime()) ? new Date(log.at).getTime() : 0,
        at: Number.isFinite(new Date(log.at).getTime()) ? new Date(log.at).toLocaleString("ru-RU") : "Дата не указана"
      });
  }
  if(scope === "workspace" && !state.demoEnrichmentVersion && (input.jobs||[]).some(job=>job.demo) && !(input.jobs||[]).some(job=>job.cloud)) {
    const demoProjects=(input.jobs||[]).filter(job=>job.demo).map(job=>project(job.id)).filter(Boolean);
    const workers=[{id:"crm-demo-person-finish",name:"Демо · Отделочник",role:"Отделочник",initials:"ДО",color:"green"},
      {id:"crm-demo-person-concrete",name:"Демо · Бетонщик",role:"Бетонщик",initials:"ДБ",color:"sand"}];
    for(const worker of workers)if(!state.people.some(person=>person.id===worker.id))state.people.push(worker);
    const active=[];
    for(const [index,item]of demoProjects.entries()){
      const worker=workers[index%workers.length];item.manager=worker.id;
      for(const task of projectTasks(item.id)){task.assignee=worker.id;if(task.status!=="done")active.push(task);}
    }
    if(active[0]){active[0].due=crmToday();active[0].status="planned";}
    if(active[1])active[1].due=null;
    const sample=demoProjects[0];
    if(sample){
      if(!state.documents.some(doc=>doc.id==="crm-demo-contract"))state.documents.push({id:"crm-demo-contract",name:"Демо · Договор на работы",project:sample.id,kind:"Договор",amount:240000,paid:60000,status:"received",date:crmToday(),demo:true,payments:[{id:"crm-demo-payment",amount:60000,date:crmToday(),method:"Перевод",note:"Демонстрационная запись ручного учёта"}]});
      if(!state.documents.some(doc=>doc.id==="crm-demo-act"))state.documents.push({id:"crm-demo-act",name:"Демо · Ожидаемый акт приёмки",project:sample.id,kind:"Акт",amount:0,paid:0,status:"waiting",date:crmToday(),demo:true,payments:[]});
    }
    state.demoEnrichmentVersion=1;
  }
  if (scope === "workspace" && !state.demoTaskStatusVersion) {
    for (const task of state.tasks) {
      if (project(task.project)?.demo && task.type === "Количество" && task.status === "planned" && Number(task.amount) > 0) task.status = "doing";
    }
    state.demoTaskStatusVersion = 1;
  }
  state.imported = [...new Set(state.imported)];
  if (!activeTasks().some(task => task.status === boardFilter)) boardFilter = ["doing", "planned", "review", "done"].find(status => activeTasks().some(task => task.status === status)) || "planned";
  saveState();
}
async function initializeWorkspace() {
  if (window.parent === window) return;
  let initialized = false;
  const input = await new Promise(resolve => {
    window.addEventListener("message", function receive(e) {
      if (e.source !== parent || e.origin !== location.origin || e.data?.type !== "belkhi-crm-init") return;
      if (!initialized) {initialized = true; resolve(e.data); return;}
      applyWorkspaceInput(e.data);
      render();
      paintPanel();
    });
    parent.postMessage({type: "belkhi-crm-ready"}, location.origin);
  });
  applyWorkspaceInput(input);
}
function inputFile(label, name, accept) {
  return (
    "<label>" +
    label +
    '<input type="file" name="' +
    name +
    '" accept="' +
    accept +
    '"></label>'
  );
}
async function readFile(file, imagesOnly = false) {
  if (!file?.size) return null;
  if (imagesOnly && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw Error("Для фотографии выберите JPG, PNG или WebP.");
  if (
    !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(
      file.type,
    )
  )
    throw Error("Выберите JPG, PNG, WebP или PDF.");
  if (file.size > 5 * 1024 * 1024)
    throw Error("Файл слишком большой. Максимум 5 МБ.");
  return {
    name: file.name,
    type: file.type,
    url: await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(Error("Не удалось прочитать файл."));
      r.readAsDataURL(file);
    }),
  };
}
const attachmentURLs = new Map();
function storedAttachmentURL(file) {
  const match = typeof file?.url === "string" && file.url.match(/^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]*={0,2})$/);
  if (!match) return "";
  if (!attachmentURLs.has(file.url)) {
    try {
      const bytes=Uint8Array.from(atob(match[2]),character=>character.charCodeAt(0));
      attachmentURLs.set(file.url,URL.createObjectURL(new Blob([bytes],{type:match[1]})));
    } catch { return ""; }
  }
  return attachmentURLs.get(file.url);
}
function revokeAttachmentURLs() {
  for(const url of attachmentURLs.values()) URL.revokeObjectURL(url);
  attachmentURLs.clear();
}
function attachment(file) {
  const url=storedAttachmentURL(file);
  return url ? '<div class="form-actions"><a class="secondary file-link" href="'+esc(url)+'" target="_blank" rel="noopener">Открыть · '+esc(file.name)+
    '</a><a class="secondary file-link" href="'+esc(url)+'" download="'+esc(file.name)+'">Скачать файл</a></div>' : "";
}
function taskReportForm(t) {
  if (t.status === "done") return '<section class="task-completed" role="status">' + icon("check") + '<span><strong>Задача выполнена</strong>' + (t.textReport ? '<p>' + esc(t.textReport) + '</p>' : '') + '</span></section>';
  const quantity = t.type === "Количество";
  const remaining = quantity ? Math.max(0,Number(t.target) - Number(t.amount || 0)) : 0;
  const title = quantity ? "Добавить выполненный объём" : t.type === "Фото" ? "Добавить фото результата" : t.type === "Текст" ? "Описать результат работы" : "Завершить задачу";
  const input = quantity && remaining === 0 ? '<p class="task-report-hint">Плановый объём уже выполнен. Подтвердите завершение задачи.</p>' : quantity ? '<label>Сделано за этот раз, ' + esc(t.unit) + '<input name="reportAmount" type="number" min="0.000001" step="any" max="' + remaining + '" required inputmode="decimal" placeholder="Например, 10"></label>' :
    t.type === "Текст" ? '<label>Что выполнено<textarea name="reportText" rows="3" required maxlength="1000" placeholder="Кратко опишите результат">' + esc(t.textReport || '') + '</textarea></label>' :
    t.type === "Фото" ? '<label>Фото выполненной работы<input name="reportPhoto" type="file" accept="image/jpeg,image/png,image/webp" ' + (!t.upload && !t.photo ? "required" : "") + '></label>' : '<p class="task-report-hint">Подтвердите, что работа выполнена.</p>';
  const button = quantity && remaining === 0 ? "Завершить задачу" : quantity ? "Записать объём" : t.type === "Фото" ? "Сохранить фото и завершить" : t.type === "Текст" ? "Сохранить отчёт и завершить" : "Отметить выполненной";
  return '<section class="task-report-panel"><h3>' + title + '</h3>' + (quantity ? '<p class="task-report-hint">Осталось выполнить: <b>' + remaining + ' ' + esc(t.unit) + '</b></p>' : '') +
    '<form id="task-report-form" class="' + (quantity ? 'task-report-quantity' : '') + '" data-id="' + esc(t.id) + '">' + input + '<button type="submit" class="primary">' + button + '</button></form></section>';
}
function taskDetail(t) {
  return panelHeader("Задача") +
    `<div class="detail-body task-detail task-focus"><h3 class="task-title">${esc(t.name)}</h3>
    <button class="detail-link task-project-link" data-project="${esc(t.project)}">${icon("home")}<span><small>Объект</small><strong>${esc(project(t.project)?.name)}</strong></span></button>
    <div class="task-state-line">${status(t)}<button class="text-button" data-status-task="${esc(t.id)}">Изменить статус</button></div>
    <dl class="detail-facts task-key-facts"><div><dt>Кто выполняет</dt><dd>${esc(taskAssignee(t))}</dd></div><div><dt>Выполнить до</dt><dd>${t.due ? fullDate(t.due) : "Срок не задан"}</dd></div></dl>
    ${t.stage ? `<p class="task-stage-line">Этап: <strong>${esc(t.stage)}</strong></p>` : ""}
    ${t.type === "Количество" ? `<div class="quantity-detail"><span>Выполнено <b>${t.amount || 0} из ${t.target} ${esc(t.unit)}</b></span><progress aria-label="Выполненный объём" value="${t.amount || 0}" max="${t.target}"></progress></div>` : ""}
    ${taskReportForm(t)}
    ${t.note ? `<section class="task-instructions"><h3>Что нужно сделать</h3><p class="task-note">${esc(t.note)}</p></section>` : ""}
    ${(t.checklist || []).length ? `<section class="detail-section"><h3>Проверить перед завершением · ${t.checklist.filter(c => c.done).length} из ${t.checklist.length}</h3><div class="checklist-items">${t.checklist.map((c, i) => `<label><input type="checkbox" data-task-check="${esc(t.id)}" data-index="${i}" ${c.done ? "checked" : ""}>${esc(c.text)}</label>`).join("")}</div></section>` : ""}
    <details class="task-photo-fold" ${t.upload || t.photo ? "open" : ""}><summary>Фото результата${t.upload || t.photo ? " · 1" : " · нет фото"}</summary><div class="task-gallery">${taskPhoto(t) || '<p class="muted">Фотография необязательна для этой задачи.</p>'}<button class="secondary" data-edit-task="${esc(t.id)}">Добавить фото</button></div></details>
    <section class="detail-section task-discussion"><h3>Комментарии${t.comments?.length ? " · " + t.comments.length : ""}</h3><div class="task-comments">${(t.comments || []).map(c => `<p>${esc(c.text)}<small>${esc(c.at)}</small></p>`).join("")}</div><form id="comment-form" data-id="${esc(t.id)}" class="comment-entry"><label><span class="sr-only">Комментарий</span><input name="comment" required maxlength="1000" placeholder="Написать комментарий"></label><button class="icon-button" aria-label="Отправить комментарий">${icon("arrow")}</button></form></section>
    <div class="detail-actions task-secondary-actions"><button class="secondary" data-edit-task="${esc(t.id)}">Изменить задачу</button><button class="secondary" data-status-task="${esc(t.id)}">Выбрать статус</button></div></div>`;
}
function assignmentForm(id = "", inline = false) {
  const available = state.tasks.filter(
    (t) =>
      t.status !== "done" && !project(t.project)?.cloud && (!projectFilter || t.project === projectFilter),
  );
  const shared = state.projects.filter(item => item.cloud && (!projectFilter || item.id === projectFilter));
  if (!available.length && shared.length) return '<p class="form-note">Исполнителей общих задач назначают в карточке объекта.</p>' + shared.map(item => '<button type="button" class="secondary" data-project="' + esc(item.id) + '">' + esc(item.name) + ' · открыть задачи</button>').join("");
  return `<form class="assignment-form" id="${inline ? "assign-inline-form" : "assign-form"}"><label>Задача<select name="task" required aria-label="Задача">${available.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} · ${esc(project(t.project)?.name)}</option>`).join("")}</select></label><label>Ответственный<select name="assignee" required aria-label="Ответственный">${options(state.people, id)}</select></label><label>Срок выполнения<input type="date" name="due" value="${day}" required></label><button class="primary" ${!available.length || !state.people.length ? "disabled" : ""}>Назначить задачу</button>${!available.length ? (state.projects.some(item=>item.cloud) ? '<p class="form-note">Задачи общего объекта назначаются в его карточке. Локальную задачу можно создать для отдельного объекта.</p>' : '<p class="form-note">Сначала создайте задачу для объекта.</p>') : ""}${!state.people.length ? '<p class="form-note">Добавьте работника для назначения.</p><button type="button" class="secondary" data-action="new-person">Добавить работника</button>' : ''}</form>`;
}
function extendPanel(route, id, body) {
  if (route === "attention")
    return (
      panelHeader("Проверка и документы") +
      '<div class="detail-body">' +
      attention() +
      "</div>"
    );
  if (route === "person") {
    const m = person(id);
    if (!m) return "";
    const tasks = state.tasks.filter((t) => t.assignee === id),
      active = tasks.filter((t) => t.status !== "done"),
      done = tasks.filter((t) => t.status === "done");
    return (
      panelHeader(m.name) +
      `<div class="detail-body"><div class="member-intro">${avatar(id)}<div><strong>${esc(m.name)}</strong><small>${esc(m.role)}</small></div></div>${m.phone ? `<a class="secondary phone-action" href="tel:${esc(m.phone.replace(/[^+0-9]/g, ""))}">Позвонить · ${esc(m.phone)}</a>` : ""}<div class="member-workload"><span>Текущие объекты<strong>${esc([...new Set(active.map((t) => project(t.project)?.name))].join(", ") || "Не назначены")}</strong></span><span>Занятость<strong>${taskCount(active.length)}</strong></span></div><h3 class="member-section">Активные задачи (${active.length})</h3>${active.map((t) => taskRow(t)).join("") || empty("Нет активных задач.")}<details class="completed-tasks"><summary>Выполненные (${done.length})</summary>${done.map((t) => taskRow(t)).join("")}</details><button class="primary assign-wide" data-assign="${esc(id)}">Назначить задачу</button></div>`
    );
  }
  if (route === "task") {
    const t = state.tasks.find((t) => t.id === id);
    return t ? taskDetail(t) : "";
  }
  if (route === "assign")
    return (
      panelHeader("Назначение задачи") +
      '<div class="detail-body">' +
      assignmentForm(id) +
      "</div>"
    );
  if (route === "status") {
    const t = state.tasks.find((t) => t.id === id);
    if (!t) return "";
    return (
      panelHeader("Статус задачи") +
      `<div class="detail-body"><form id="status-form" data-id="${esc(id)}"><fieldset class="status-options"><legend class="sr-only">Статус</legend>${Object.entries(
        statuses,
      )
        .map(
          ([key, v]) =>
            `<label><input type="radio" name="status" value="${key}" ${t.status === key ? "checked" : ""}>${v.label}</label>`,
        )
        .join(
          "",
        )}</fieldset>${t.type === "Текст" ? '<label data-task-text-report>Результат работы<textarea name="textReport" maxlength="1000" rows="3">'+esc(t.textReport || '')+'</textarea></label>' : ''}<button class="primary" type="submit">Применить</button></form></div>`
    );
  }
  if (route === "edit-project") {
    const p = project(id);
    if (!p) return "";
    return (
      panelHeader("Редактировать объект") +
      '<div class="detail-body"><form id="edit-project-form" data-id="' +
      esc(id) +
      '"><label>Название<input name="name" required maxlength="100" value="' +
      esc(p.name) +
      '"></label><label>Город или село<input name="place" required list="crm-places" value="' +
      esc(p.place) +
      '"></label><datalist id="crm-places">' +
      [{ name: serviceRegion }, ...servicePlaces]
        .map((p) => '<option value="' + esc(p.name) + '"></option>')
        .join("") +
      '</datalist><label>Текущий этап<input name="phase" value="' +
      esc(p.phase) +
      '" maxlength="100"></label><label>Срок<input name="due" type="date" required value="' +
      esc(p.due) +
      '"></label><label>Ответственный<select name="manager"><option value="">Не назначен</option>' +
      options(state.people, p.manager) +
      '</select></label><label>Бюджет, ₽<input name="budget" type="number" min="0" value="' +
      (p.budget || 0) +
      '"></label><button class="primary">Сохранить объект</button></form></div>'
    );
  }
  if (route === "menu")
    return (
      panelHeader("Разделы CRM") +
      '<div class="detail-body section-menu">' +
      nav
        .map(
          ([v, n, i]) =>
            '<button data-navigate="' +
            v +
            '">' +
            icon(i) +
            n +
            icon("arrow") +
            "</button>",
        )
        .join("") +
      "</div>"
    );
  if (route === "new-journal")
    return (
      panelHeader("Запись в журнал") +
      '<div class="detail-body"><form id="journal-form"><label>Объект<select name="project">' +
      options(state.projects, projectFilter) +
      '</select></label><label>Что сделано<textarea name="name" required maxlength="1500" rows="4"></textarea></label>' +
      inputFile("Фото", "photo", "image/jpeg,image/png,image/webp") +
      '<button class="primary">Добавить запись</button></form></div>'
    );
  if (route === "payment") {
    const d = state.documents.find((d) => d.id === id);
    if (!d) return "";
    return (
      panelHeader("Добавить оплату") +
      '<div class="detail-body"><p>' +
      esc(d.name) +
      " · остаток " +
      money(d.amount - d.paid) +
      '</p><form id="payment-form" data-id="' +
      esc(id) +
      '"><label>Сумма, ₽<input name="amount" required type="number" min="0.01" step="0.01" max="' +
      (d.amount - d.paid) +
      '"></label><label>Дата<input type="date" name="date" required value="' +
      crmToday() +
      '"></label><label>Способ<select name="method"><option>Перевод</option><option>Наличные</option></select></label><label>Комментарий<textarea name="note" maxlength="500"></textarea></label>' +
      inputFile("Квитанция", "receipt", "image/*,application/pdf") +
      '<button class="primary">Сохранить оплату</button></form></div>'
    );
  }
  if (route === "document") {
    const d = state.documents.find((d) => d.id === id);
    if(!d)return "";
    return body.replace(
      '<div class="form-actions">',
      '<section class="payment-history"><h3>История оплат</h3>' +
        (d.payments || [])
          .map(
            (p) =>
              "<p>" +
              money(p.amount) +
              " · " +
              fullDate(p.date) +
              " · " +
              esc(p.method) +
              (p.note?"<small>"+esc(p.note)+"</small>":"") +
              attachment(p.receipt) +
              "</p>",
          )
          .join("") +
        "</section>" +
        attachment(d.file) +
        (d.file
          ? '<button class="secondary" data-share-file="' +
            esc(id) +
            '">Поделиться файлом</button>'
          : "") +
        '<div class="form-actions">' +
        (d.kind === "Договор" && d.paid < d.amount
          ? '<button class="primary" data-payment="' +
            esc(id) +
            '">Добавить оплату</button>'
          : ""),
    );
  }
  if (route === "new-document")
    return body.replace(
      '<p class="form-note">',
      inputFile(
        "Файл документа",
        "file",
        "application/pdf,image/jpeg,image/png",
      ) + '<p class="form-note">',
    );
  if (route === "new-project")
    return body
      .replace('name="place"', 'name="place" list="crm-places"')
      .replace(
        "</form>",
        '<datalist id="crm-places">' +
          [{ name: serviceRegion }, ...servicePlaces]
            .map((p) => '<option value="' + esc(p.name) + '"></option>')
            .join("") +
          "</datalist></form>",
      )
      .replace(
        '<div class="form-actions">',
        '<label>Этапы · один на строку<textarea name="stages" maxlength="1500" placeholder="Подготовка&#10;Фундамент&#10;Коробка"></textarea></label><label>Бюджет, ₽<input name="budget" type="number" min="0" value="0"></label><div class="form-actions">',
      );
  if (route === "new-person")
    return body.replace(
      '<p class="form-note">',
      '<label>Телефон<input name="phone" type="tel" maxlength="25"></label><p class="form-note">',
    );
  return body;
}
function extraClick(b) {
  if (b.dataset.date) {
    day = b.dataset.date;
    renderContent();
    remember();
    return true;
  }
  if (b.dataset.editTask) {
    openPanel("edit-task", b.dataset.editTask, b);
    return true;
  }
  if (b.dataset.statusTask) {
    openPanel("status", b.dataset.statusTask, b);
    return true;
  }
  if (b.dataset.assign) {
    const inline = document.querySelector("#assign-inline-form");
    if (inline && innerWidth >= 1000 && !detail.open) {
      inline.elements.assignee.value = b.dataset.assign;
      inline.elements.task.focus();
      return true;
    }
    openPanel("assign", b.dataset.assign, b);
    return true;
  }
  if (b.dataset.offer) {
    parent.postMessage(
      { type: "belkhi-crm-offer", id: b.dataset.offer },
      location.origin,
    );
    return true;
  }
  if (
    b.dataset.action === "new-task" &&
    location.hash.startsWith("#project=")
  ) {
    // The object context is captured by openPanel without changing the list filter.
  }
  if (b.hasAttribute("data-menu")) {
    openPanel("menu", "", b);
    return true;
  }
  if (b.dataset.navigate) {
    view = b.dataset.navigate;
    const u = new URL(location.href);
    u.hash = "";
    history.replaceState({ crm: snapshot() }, "", u);
    detail.close();
    render();
    remember();
    return true;
  }
  if (b.dataset.dayTab) {
    dayTab = b.dataset.dayTab;
    renderContent();
    remember();
    return true;
  }
  if (b.dataset.taskMode) {
    taskMode = b.dataset.taskMode;
    renderContent();
    remember();
    return true;
  }
  if (b.dataset.shareFile) {
    shareDocument(b.dataset.shareFile);
    return true;
  }
  if (b.dataset.editProject) {
    openPanel("edit-project", b.dataset.editProject, b);
    return true;
  }
  if (b.dataset.documentKind) {
    documentKind = b.dataset.documentKind;
    remember();
    renderContent();
    return true;
  }
  if (b.dataset.payment) {
    openPanel("payment", b.dataset.payment, b);
    return true;
  }
  if (b.dataset.legacy) {
    parent.postMessage(
      { type: "belkhi-crm-legacy", id: b.dataset.legacy },
      location.origin,
    );
    return true;
  }
  return false;
}
async function shareDocument(id) {
  try {
    const d = state.documents.find((d) => d.id === id);
    if (!d?.file) return;
    const fileURL=storedAttachmentURL(d.file);
    if(!fileURL)throw Error("Файл недоступен.");
    const blob = await (await fetch(fileURL)).blob();
    const file = new File([blob], d.file.name, { type: d.file.type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: d.name });
    } else {
      const a = document.createElement("a");
      a.href = fileURL;
      a.download = d.file.name;
      document.body.append(a);a.click();a.remove();
      notify("Файл скачан — его можно отправить получателю.");
    }
  } catch (e) {
    if (e.name !== "AbortError")
      notify("Не удалось отправить файл. Воспользуйтесь скачиванием.");
  }
}
function formStillActive(form) {
  return form.isConnected && form.dataset.submitRoute === location.hash;
}
async function extraSubmit(form, data) {
  try {
    if (form.id === "task-report-form") {
      let task = state.tasks.find(item => item.id === form.dataset.id);
      if (!task || !project(task.project)) throw Error("Задача больше недоступна. Вернитесь к списку.");
      if (project(task.project)?.cloud) {openSharedProject({id:task.project,taskId:task.legacyId});return true;}
      if (task.status === "done") throw Error("Задача уже выполнена. Обновите её карточку.");
      const upload = task.type === "Фото" ? await readFile(form.elements.reportPhoto?.files[0], true) : null;
      if (!formStillActive(form)) return true;
      task = state.tasks.find(item => item.id === form.dataset.id);
      if (!task || task.status === "done") throw Error("Задача уже выполнена или больше недоступна.");
      const update = {status:"done"};
      let result = "Выполнено";
      if (task.type === "Количество") {
        const target = Number(task.target), previous = Number(task.amount || 0);
        const amount = previous === target && data.reportAmount === undefined ? 0 : Number(data.reportAmount);
        const tolerance = Number.EPSILON * Math.max(1,target,previous,amount) * 8;
        if (!Number.isFinite(amount) || !Number.isFinite(target) || !Number.isFinite(previous) || (amount <= 0 && !(amount === 0 && previous === target)) || target <= 0 || previous < 0 || previous > target || amount > target - previous + tolerance) throw Error("Укажите объём больше нуля и не больше остатка.");
        let next = Math.min(target, previous + amount);
        if (target - next <= tolerance) next = target;
        update.amount = next;
        update.status = next === target ? "done" : "doing";
        result = "+" + amount + " " + (task.unit || "");
      } else if (task.type === "Текст") {
        const report = String(data.reportText || "").trim();
        if (!report || report.length > 1000) throw Error("Опишите результат работы: от 1 до 1000 символов.");
        update.textReport = report;
        result = report;
      } else if (task.type === "Фото") {
        if (!upload && !task.upload && !task.photo) throw Error("Добавьте фотографию выполненной работы.");
        if (upload) update.upload = upload;
        result = "Фото результата добавлено";
      } else if (task.type && task.type !== "Галочка") throw Error("Выберите поддерживаемый тип отчёта в настройках задачи.");
      Object.assign(task, update);
      addLog("Отчёт · " + task.name + " · " + result, task.project);
      if (upload) state.journal[0].photo = upload;
      if (!saveState()) {state = readState();return true;}
      const commentDraft = detail.querySelector('#comment-form [name="comment"]')?.value || "";
      const photoWasOpen = detail.querySelector('.task-photo-fold')?.open;
      const panelScroll = detail.scrollTop;
      renderContent();paintPanel();
      const comment = detail.querySelector('#comment-form [name="comment"]');
      if (comment) comment.value = commentDraft;
      const photos = detail.querySelector('.task-photo-fold');
      if (photos && !upload && photoWasOpen !== undefined) photos.open = photoWasOpen;
      detail.scrollTop = panelScroll;
      remember();
      notify(update.status === "done" ? "Задача выполнена. Прогресс объекта обновлён." : "Объём записан. Остаток обновлён.");
      return true;
    }
    if (form.id === "status-form") {
      const t = state.tasks.find((t) => t.id === form.dataset.id);
      if (
        t.type === "Фото" &&
        ["review", "done"].includes(data.status) &&
        !t.photo &&
        !t.upload
      )
        throw Error("Добавьте фотоотчёт перед сдачей задачи.");
      if (!t || !Object.hasOwn(statuses,data.status)) throw Error("Выберите существующую задачу и статус.");
      if (t.type === "Текст") {
        const report=String(data.textReport || t.textReport || "").trim();
        if (["review","done"].includes(data.status) && !report) throw Error("Опишите результат работы перед сдачей текстовой задачи.");
        t.textReport=report;
      }
      t.status = data.status;
      if (t.type === "Количество" && data.status === "done")
        t.amount = t.target;
      addLog(
        "Статус задачи · " + t.name + " · " + statuses[t.status].label,
        t.project,
      );
      commitChange("Статус обновлён.");
      return true;
    }
    if (form.id === "comment-form") {
      const t = state.tasks.find((t) => t.id === form.dataset.id);
      if (!String(data.comment).trim()) return true;
      t.comments ||= [];
      t.comments.push({
        text: data.comment.trim(),
        at: new Date().toLocaleString("ru-RU"), atMs: Date.now(),
      });
      if (!saveState()) state = readState();
      paintPanel();
      return true;
    }
    if (form.id === "assign-form" || form.id === "assign-inline-form") {
      const t = state.tasks.find((t) => t.id === data.task);
      if (!t || !person(data.assignee))
        throw Error("Выберите задачу и работника.");
      t.assignee = data.assignee;
      t.due = data.due;
      addLog("Назначена задача · " + t.name, t.project);
      if (detail.open) commitChange("Задача назначена.");
      else {
        if (!saveState()) {
          state = readState();
          render();
          return true;
        }
        render();
        notify("Задача назначена.");
      }
      return true;
    }
    if (form.id === "edit-project-form") {
      if (
        ![{ name: serviceRegion }, ...servicePlaces].some(
          (p) => p.name === String(data.place).trim(),
        )
      )
        throw Error("Выберите территорию из списка.");
      Object.assign(project(form.dataset.id), {
        name: data.name.trim(),
        place: data.place,
        phase: data.phase,
        due: data.due,
        manager: data.manager,
        budget: Number(data.budget),
      });
      commitChange("Объект сохранён.");
      return true;
    }
    if (
      form.id === "project-form" &&
      ![{ name: serviceRegion }, ...servicePlaces].some(
        (p) => p.name === String(data.place).trim(),
      )
    )
      throw Error("Выберите город, село или район из списка.");
    if (form.id === "stage-form") {
      const p = project(form.dataset.id);
      p.stages ||= [];
      const stageName=String(data.name||" ").trim();
      if(!stageName)throw Error("Введите название этапа.");
      if(p.stages.some(stage=>stage.name.toLocaleLowerCase("ru")===stageName.toLocaleLowerCase("ru")))throw Error("Такой этап уже есть в объекте.");
      p.stages.push({
        id: crypto.randomUUID(),
        name: stageName,
      });
      if(!saveState()){state=readState();return true;}
      paintPanel();
      return true;
    }
    if (form.id === "payment-form") {
      const doc = state.documents.find((d) => d.id === form.dataset.id);
      const amount = Number(data.amount);
      if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > doc.amount - doc.paid
      )
        throw Error("Укажите сумму в пределах остатка договора.");
      const receipt = await readFile(form.elements.receipt.files[0]);
      if(!formStillActive(form))return true;
      doc.payments ||= [];
      doc.payments.push({
        id: crypto.randomUUID(),
        amount,
        date: data.date,
        method: data.method,
        note: data.note,
        receipt,
      });
      doc.paid = Number((doc.paid + amount).toFixed(2));
      addLog("Оплата " + money(amount) + " · " + doc.name, doc.project);
      commitChange("Оплата сохранена.");
      return true;
    }
    if (form.id === "journal-form") {
      const photo = await readFile(form.elements.photo.files[0], true);
      if(!formStillActive(form))return true;
      addLog(String(data.name).trim(), data.project);
      state.journal[0].photo = photo;
      commitChange("Запись добавлена.");
      return true;
    }
    if (form.id === "task-form") {
      const id = location.hash.startsWith("#edit-task=")
        ? decodeURIComponent(location.hash.slice(11))
        : "";
      let t = state.tasks.find((t) => t.id === id);
      const upload = await readFile(form.elements.upload.files[0], true);
      if(!formStillActive(form))return true;
      const update = {
        name: String(data.name).trim(),
        project: data.project,
        assignee: data.assignee,
        due: data.due,
        status: data.status,
        note: data.note,
        priority: data.priority || "Обычный",
        stage: data.stage,
        time: data.time,
        type: data.type,
        target: Number(data.target) || 1,
        unit: data.unit,
        checklist: String(data.checklist || "")
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => ({
            done: [
              ...form.querySelectorAll('[name="completedItem"]:checked'),
            ].some((c) => c.value === x.replace(/^\[x\] /, "")),
            text: x.replace(/^\[x\] /, ""),
          })),
      };
      if (!Object.hasOwn(statuses,update.status) || !["Галочка","Количество","Фото","Текст"].includes(update.type)) throw Error("Выберите тип и статус задачи.");
      if (update.type === "Текст") {
        update.textReport=String(data.textReport || "").trim();
        if (["review","done"].includes(update.status) && !update.textReport) throw Error("Опишите результат работы перед сдачей текстовой задачи.");
      }
      if (update.type === "Количество") {
        update.amount =
          update.status === "done"
            ? update.target
            : Number(data.amount || t?.amount || 0);
        if (!Number.isFinite(update.target) || update.target < 1 || update.target > 1000000000 || !Number.isFinite(update.amount) || update.amount < 0 || update.amount > update.target)
          throw Error("Выполненный объём больше планового.");
        if (update.amount > 0 && update.status === "planned") update.status = "doing";
      }
      if (
        update.type === "Фото" &&
        ["done", "review"].includes(update.status) &&
        !upload &&
        !t?.upload &&
        !t?.photo
      )
        throw Error("Добавьте фотоотчёт перед сдачей задачи.");
      if (upload) update.upload = upload;
      if (!t) {
        t = { id: crypto.randomUUID(), comments: [] };
        state.tasks.push(t);
      }
      if (update.stage && !project(update.project).stages?.some(stage=>stage.name===update.stage.trim())) {
        project(update.project).stages ||= [];
        project(update.project).stages.push({id:crypto.randomUUID(),name:update.stage.trim()});
      }
      Object.assign(t, update);
      if (String(data.comment || "").trim()) {
        t.comments ||= [];
        t.comments.push({
          text: data.comment,
          at: new Date().toLocaleString("ru-RU"), atMs: Date.now(),
        });
      }
      addLog("Задача · " + t.name, t.project);
      commitChange("Задача сохранена.");
      return true;
    }
    if (form.id === "document-form") {
      const file = await readFile(form.elements.file.files[0]);
      if(!formStillActive(form))return true;
      state.documents.push({
        id: crypto.randomUUID(),
        name: String(data.name).trim(),
        project: data.project,
        kind: data.kind,
        amount: data.kind === "Договор" ? Number(data.amount) : 0,
        paid: 0,
        payments: [],
        status: "waiting",
        date: data.date || snapshotDate,
        file,
      });
      commitChange("Документ добавлен.");
      return true;
    }
    if (form.id === "person-form") {
      const photo = await readFile(form.elements.photo.files[0], true);
      if(!formStillActive(form))return true;
      const name = String(data.name).trim();
      state.people.push({
        id: crypto.randomUUID(),
        name,
        role: data.role,
        phone: data.phone,
        photo,
        initials: name
          .split(/\s+/)
          .slice(0, 2)
          .map((x) => x[0])
          .join(""),
        color: "green",
      });
      commitChange("Работник добавлен.");
      return true;
    }
  } catch (error) {
    notify(error.message);
    return true;
  }
  return false;
}

await initializeWorkspace();
restore();
