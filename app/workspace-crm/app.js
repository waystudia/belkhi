import {documentStorage} from "./document-storage.js";
import {createPersonalSync} from "./personal-sync.js";
import {bindFilesOverview} from "../deal-files.js";
import {createCrewPreview} from "./crew-roles.js?v=20261220-units";
import {demoRequests,storeDemo} from "../demo-specialties.js";
import {drawWorkMap,releaseMap} from './work-map.js';
import './plan-picker.js?v=20261220-deal';
import {invitationForm, bindInvitation, requestTeam} from "./team-invite.js";
import {enhanceSelects as enhanceNativeSelects} from "./modern-select.js?v=20261215-crew";
import { statuses, initialData } from "./data.js?v=20261206-team-link-2";
import {
  serviceAreas as servicePlaces,
  serviceRegion,
} from "../service-places.js?v=20261111-2";
const root = document.querySelector("#app");
const detail = document.querySelector("#detail");
const scope = new URL(location.href).searchParams.get("scope") || "guest";
const storageKey = "belkhi-unified-crm-v1/" + scope;
let personalSync;
const documentFiles=documentStorage(scope, key => personalSync?.download(key));
const snapshotDate = new Date().toLocaleDateString("en-CA");
const url = new URL(location.href);
const memberOnly = url.searchParams.get("memberOnly") === "1";
const variant = {
  id: 1,
  title: "Работы",
  question: "Объекты, задачи и команда",
};
let archive = false;
let state = readSavedState();
let view = "projects";
let dayTab = "plan";
let taskMode = "board";
let taskListFilter = "all";
let documentKind = "all";
let projectFilter = "";
let personFilter = "all";
let teamMode = "people";
let expandedStatuses = new Set(["planned", "doing"]);
let day = snapshotDate;
let query = "";
let lastTrigger;
let publishedPeople = "";
let pendingSavedItem = null;
let canInviteTeam=false, teamInvitations=[];


function locateDemoProjects(workspace) {
  if(scope !== "workspace") return workspace;
  workspace.locations ||= {};
  for(const item of workspace.projects){
    if(!item.demo || item.cloud || !item.id.startsWith("crm-demo-")) continue;
    const finish=item.id.endsWith("-finish");
    workspace.locations[item.id] ??= {
      address:(finish?"Цоци-Юрт":"Грозный")+" · демонстрационная точка",
      point:finish?[43.325,46.006]:[43.318,45.695]
    };
    if(item.kind?.startsWith("Демо · ")) item.kind=finish?"Отделочные работы":"Фундамент";
  }
  return workspace;
}
// Agreed jobs and their documents are a projection of the current participant's
// server response. Do not persist them in a different demo persona's workspace.
const isAgreement=id=>typeof id==="string"&&id.startsWith("agreement-");
function withoutAgreements(data){
  return {...data,projects:data.projects.filter(p=>!isAgreement(p.id)),
    tasks:data.tasks.filter(t=>!isAgreement(t.project)),documents:data.documents.filter(d=>!d.agreement),
    people:data.people.filter(p=>!String(p.id).startsWith("contractor-"))};
}
function readSavedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (
      saved?.version === 1 &&
      ["projects", "people", "tasks", "documents", "journal"].every((key) =>
        Array.isArray(saved[key]),
      )
    )
      return locateDemoProjects(saved);
  } catch {}
  return structuredClone(initialData);
}
// A local rollback or change from another tab must keep the agreements supplied
// by the current signed-in session. Their personal files have separate records.
function readState() {
  const local=readSavedState();
  local.projects.unshift(...state.projects.filter(p=>isAgreement(p.id)));
  local.tasks.unshift(...state.tasks.filter(t=>isAgreement(t.project)));
  local.documents.unshift(...state.documents.filter(d=>d.agreement));
  local.people.unshift(...state.people.filter(p=>String(p.id).startsWith("contractor-")));
  return local;
}
function saveState(fromServer = false) {
  if(archive)return false;
  try {
    if (personalSync && !fromServer) personalSync.save(withoutAgreements(state));
    else localStorage.setItem(storageKey, JSON.stringify(withoutAgreements(state)));
    const people = state.people.filter(member=>!member.serverMember).map(member => ({id:member.id,name:member.name,role:member.role || member.job || ""}));
    const encodedPeople = JSON.stringify(people);
    if (parent !== window && publishedPeople !== encodedPeople) {
      parent.postMessage({type:"belkhi-crm-people",people},location.origin);
      publishedPeople = encodedPeople;
    }
    return true;
  } catch (error) {
    notify(
      error.message === "stale" ? "Работы изменились в другой вкладке. Откройте карточку заново." :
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
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  pencil: "M4 16 16 4l4 4L8 20H4zM13 7l4 4",
  layers: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  map: "M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15",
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
  images: "M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M16 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0",
  photo: "M3 7h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  filter: "M3 4h18l-7 8v6l-4 2v-8z",
  phone: "M5 3h4l2 5-3 2q2 4 6 6l2-3 5 2v4q0 2-3 2C10 20 4 14 3 6q0-3 2-3Z",
  message: "M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2Z",
  book: "M2 4q5-2 10 1 5-3 10-1v16q-5-2-10 0-5-2-10 0zM12 5v15",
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
  else notify("Откройте общий объект через раздел «Работы» в Строй Болх.");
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
  if (["stage-form", "edit-project-form", "project-manager-form"].includes(form.id)) return form.dataset.id;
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
const demoPortraits = {
  finish: ["Руслан Алиев","Отделочник","РА"],
  paint: ["Адам Умаров","Маляр","АУ"],
  concrete: ["Иса Исаев","Бетонщик","ИИ"],
  electric: ["Муса Абаев","Электрик","МА"]
};
// This value is local to the project owner's workspace. It is not a worker ID.
const projectOwner = {id:"@project-owner", name:"Я — руководитель"};
const projectManager = id => id === projectOwner.id ? projectOwner : person(id);
function managerOptions(selected) {
  return options([{id:"",name:"Не назначен"},projectOwner,...state.people],selected);
}
const avatar = (id) => {
  if (id === projectOwner.id) return '<span class="avatar" aria-hidden="true">Я</span>';
  const member = person(id);
  if (
    member?.photo?.url &&
    /^data:image\/(jpeg|png|webp);base64,/.test(member.photo.url)
  )
    return '<img class="avatar" src="' + esc(member.photo.url) + '" alt="">';
  if (member?.demoPortrait && Object.hasOwn(demoPortraits, member.demoPortrait)) {
    return `<span aria-hidden="true" class="avatar crew-portrait portrait-${member.demoPortrait}"></span>`;
  }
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
const crewPreview = scope === "workspace" && url.searchParams.has("crew")
  ? createCrewPreview({root,nav,icon,calendar,restoreCRM:restore}) : null;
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
  const item = project(id);
  const label = item?.dealLabel;
  const value = label?.role === "foreman" && label.tasks > 0
    ? {total:label.tasks, done:label.completed, percent:Math.round(100 * label.completed / label.tasks)}
    : progress(id);
  if (!value.total && label?.status==="closed") return '<span class="muted">Объект закрыт</span>';
  if (!value.total && item?.teamAccess) return '<span class="muted">Нет назначенных задач</span>';
  if(archive&&!value.total)return '<span class="muted">План не составлен</span>';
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
function scopeSummary() {
  const name = projectFilter && project(projectFilter)?.name;
  const label = "Фильтр по объекту" + (name ? " · " + esc(name) : "");
  return ["day","tasks","team"].includes(view)
    ? icon("filter") + '<span class="sr-only">' + label + '</span>' + (name ? '<i aria-hidden="true"></i>' : "")
    : label;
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
  return task.assignee ? (person(task.assignee)?.name || "Сотрудник недоступен") : (task.cloud ? "Вы (исполнитель)" : "Без исполнителя");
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
    (task.due ? "Завершить до " + date(task.due) : "Без срока") +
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
  return (!isAgreement(doc.project) || project(doc.project)) && (!projectFilter || doc.project === projectFilter) &&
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
  const single = items.length === 1;
  return '<button class="attention-trigger" ' + target + '>' + icon(items.length === 1 && first.kind === "document" ? "file" : "check") +
    '<span class="attention-copy">' + (single ? '<small>' + esc(title) + '</small>' : '') + '<strong>' + esc(single ? first.name : title) + '</strong>' + (single && first.project ? '<span>' + esc(first.project) + '</span>' : '') + '</span><span class="attention-cta">' + (single ? "Открыть" : "К списку") + '</span></button>';
}
function nextWork(tasks) {
  return tasks.filter(task => task.status !== "done").sort((a, b) => {
    const priority = task => task.status === "review" ? 0 : validDue(task.due) && task.due < snapshotDate ? 1 : task.status === "doing" ? 2 : 3;
    return priority(a) - priority(b) || (validDue(a.due) || "9999").localeCompare(validDue(b.due) || "9999");
  });
}
function objectTaskAction(item) {
  if(archive && item.price)return `<button class="object-next" data-project="${esc(item.id)}"><small>Согласовано</small><span>${money(item.price)}</span></button>`;
  const label = item.dealLabel;
  if (label?.status==="closed" || (item.teamAccess && !projectTasks(item.id).length)) {
    const title = label?.status==="closed" ? "Работы приняты" : label?.role==="foreman" ? "Задачи бригады" : "Команда";
    return `<button class="object-next" data-project="${esc(item.id)}"><small>${title}</small><span>Открыть объект</span></button>`;
  }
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
      <button class="object-heading" data-project="${esc(p.id)}">${projectImage(p)}<span><strong>${esc(p.name)}</strong><small>${esc(p.place)}${p.demo ? " · Демо" : ""}</small><span class="mobile-phase">${esc(({review:"На приёмке",closed:"Объект закрыт"})[p.dealLabel?.status]||p.phase)}</span>${archive ? `<small>${p.price?"Самостоятельный заказ":esc(person(state.viewer)?.role || "Заказчик")}</small>` : p.demo ? "" : `<small>${p.projectSkill ? esc(p.projectSkill) : p.cloud ? "Общий с заказчиком" : "Личный объект"}</small>`}</span></button>
      <span class="object-phase">${esc(({review:"На приёмке",closed:"Объект закрыт"})[p.dealLabel?.status]||p.phase)}</span>
      <button class="object-manager" data-project="${esc(p.id)}" data-project-tab="people">${archive && p.closed?`<span class="archive-avatars">${state.people.filter(m=>m.demoProject===p.id).map(m=>avatar(m.id)).join("")}</span><span>Команда</span>`:avatar(p.manager)}${archive && p.closed ? "" : `<span>${esc(projectManager(p.manager)?.name || (p.cloud ? (p.dealLabel?.role==="foreman"?"Я бригадир":p.teamAccess?"Я в команде":"Я руковожу") : "Выбрать ответственного"))}</span>`}</button>
      <div class="object-progress">${progressBar(p.id)}</div>
      <span class="object-due">${icon("calendar")}<span><small>${p.closed?"Закрыт":p.due ? "Завершить до" : "Срок завершения"}</small>${p.closed?date(p.closed):p.period|| (p.due ? `<time datetime="${esc(p.due)}">${date(p.due)}</time>` : "Не указан")}</span></span>
      ${objectTaskAction(p)}
    </article>`,
        )
        .join("") || (state.projects.length ? empty("Объектов по этому запросу нет. Измените поиск или выберите «Все объекты».") : memberOnly ? empty("Откройте личную ссылку от руководителя, чтобы присоединиться к объекту.") : empty('Добавьте объект — затем создайте этапы и задачи. <button class="text-button" data-action="new-project">Создать первый объект</button>'))
    }</section>${attention()}${attentionTrigger()}</div>`;
}
function weekStrip(tasks, day) {
  const counts = new Map();
  for (const task of tasks) {
    const due = task.completedOn || task.due;
    if (due) counts.set(due, (counts.get(due) || 0) + 1);
  }
  const current = new Date(day + "T12:00:00Z");
  const monday = new Date(current);
  monday.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7));
  return `<div class="week-strip"><button class="icon-button" data-day="-7" aria-label="Предыдущая неделя">${icon("back")}</button>${Array.from(
    { length: 7 },
    (_, i) => {
      const d = new Date(monday);
      d.setUTCDate(d.getUTCDate() + i);
      const value = d.toISOString().slice(0, 10);
      const count = counts.get(value) || 0;
      const badge = count ? `<b class="week-count" aria-hidden="true">${count > 99 ? "99+" : count}</b>` : "";
      return `<button data-date="${value}" aria-label="${fullDate(value)}, ${taskCount(count)}" ${value === crmToday() ? 'aria-current="date"' : ""} aria-pressed="${value === day}"><span>${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"][i]}</span><small>${d.getUTCDate()}</small>${badge}</button>`;
    },
  ).join(
    "",
  )}<button class="icon-button" data-day="7" aria-label="Следующая неделя">${icon("arrow")}</button></div>`;
}
// Keep the first image in the original slot, also used by task completion checks.
function taskPhotos(task) {
  const first = task.upload || (task.photo ? {url:"../media/" + task.photo + ".jpg"} : null);
  return first ? [first, ...(task.extraPhotos || [])] : [];
}
function appendPhotos(task, files) {
  const additions = [...files];
  if (!task.upload && !task.photo) task.upload = additions.shift();
  if (additions.length) (task.extraPhotos ||= []).push(...additions);
}
function taskGallery(task) {
  const photos = taskPhotos(task);
  const accept = "image/jpeg,image/png,image/webp";
  return `<details class="task-photo-fold" ${photos.length ? "open" : ""}>
    <summary>Фотоотчёт · ${photos.length || "нет фото"}</summary>
    <div class="task-gallery" data-gallery="${esc(task.id)}">
      ${photos.length ? `<div class="photo-tiles">${photos.map((file,index)=>`<div>
        <button type="button" class="view-shot" data-shot="${index}" aria-label="Открыть фото ${index+1}"><img src="${esc(file.url)}" alt="Фотоотчёт задачи" loading="lazy"></button>
        <button type="button" class="remove-shot" data-remove-photo="${esc(JSON.stringify(["task",task.id,index || null]))}" aria-label="Удалить фото ${index+1}">${icon("close")}<span class="sr-only">Удалить фото</span></button>
      </div>`).join("")}</div>` : ""}
      <div class="photo-picker">
        <label>${icon("images")}Медиатека<input type="file" multiple data-shots accept="${accept}" aria-label="Добавить фото из медиатеки"></label>
        <label>${icon("photo")}Камера<input type="file" capture="environment" data-shots accept="image/*" aria-label="Сделать фото"></label>
        <input type="file" hidden data-shots data-replace accept="${accept}">
      </div>
      <small role="status" hidden></small>
    </div>
  </details>`;
}
function previewShot(button) {
  const gallery = button.closest(".task-gallery");
  const viewer = document.createElement("dialog");
  viewer.className = "shot-viewer";
  viewer.setAttribute("aria-label",button.getAttribute("aria-label"));
  viewer.innerHTML = `<img alt="Фотоотчёт"><div><button type="button" class="secondary">Заменить фото</button><button type="button" class="primary" autofocus>Закрыть</button></div>`;
  viewer.querySelector("img").src = button.querySelector("img").src;
  viewer.querySelector(".secondary").onclick = () => {
    viewer.close();
    const input = gallery.querySelector("[data-replace]");
    input.dataset.replace = button.dataset.shot;
    input.click();
  };
  if(archive)viewer.querySelector(".secondary").remove();
  viewer.querySelector(".primary").onclick = () => viewer.close();
  viewer.onclose = () => viewer.remove();
  detail.append(viewer);
  viewer.showModal();
}
async function readShots(files) {
  const photos = [];
  for (const file of files) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error("Выберите JPG, PNG или WebP.");
    const image = new Image();
    image.src = URL.createObjectURL(file);
    try {
      await image.decode();
      const scale = Math.min(1, 1440 / Math.max(image.naturalWidth,image.naturalHeight));
      if (scale === 1 && file.size <= 220000) {
        photos.push(await readFile(file,true));
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
        canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        const url = canvas.toDataURL("image/jpeg",.8);
        if (!url.startsWith("data:image/jpeg")) throw Error();
        photos.push({name:file.name.replace(/\.[^.]*$/,"")+".jpg", type:"image/jpeg", url});
        canvas.width = 0;
      }
    } catch { throw Error("Не удалось открыть фото «"+file.name+"». Выберите другой файл."); }
    finally { URL.revokeObjectURL(image.src); }
  }
  return photos;
}
async function saveShots(input) {
  const gallery = input.closest(".task-gallery");
  const files = [...input.files];
  input.value = "";
  if (!files.length || gallery.inert) return;
  const message = gallery.querySelector("[role=status]");
  message.hidden = false;
  message.textContent = "Сохраняем фото…";
  gallery.inert = true;
  try {
    const photos = await readShots(files);
    if (!gallery.isConnected) return;
    const task = state.tasks.find(item => item.id === gallery.dataset.gallery);
    if (!task || project(task.project)?.cloud) throw Error("Задача недоступна.");
    const updated = {...task,extraPhotos:[...(task.extraPhotos || [])]};
    if (input.hasAttribute("data-replace")) {
      const index = Number(input.dataset.replace);
      if (index) updated.extraPhotos[index-1] = photos[0];
      else { updated.upload = photos[0]; delete updated.photo; }
    } else appendPhotos(updated,photos);
    const pos = state.tasks.indexOf(task);
    state.tasks[pos] = updated;
    if (!saveState()) {
      state.tasks[pos] = task;
      throw Error("Сохранить фото не удалось. Проверьте свободное место в браузере или выберите меньше снимков.");
    }
    gallery.closest("details").outerHTML = taskGallery(updated);
    const required = detail.querySelector("[name=reportPhoto]");
    if (required) required.required = false;
    notify("Фото сохранены.");
  } catch (error) { message.textContent = error.message; }
  finally { gallery.inert = false; }
}

function taskVolume(task) {
  if (task.type !== "Количество" || !(task.target > 0)) return "";
  const amount = Number(task.amount) || 0;
  const percent = Math.min(100, Math.round(amount / task.target * 100));
  return `<span class="task-meter">Выполнено ${amount} из ${esc(task.target)} ${esc(task.unit)}<b>${percent}%</b>
    <progress aria-label="Объём работ" max="${esc(task.target)}" value="${amount}"></progress></span>`;
}
function backlogTask(task) {
  const dated = validDue(task.due);
  const action = dated ? "Перенести" : "Назначить дату";
  const amount = Number(task.amount) || 0;
  const volume = task.type === "Количество" && task.target > 0
    ? `<span class="backlog-volume">${amount} из ${esc(task.target)} ${esc(task.unit)}
        <progress aria-label="Объём работ" max="${esc(task.target)}" value="${amount}"></progress></span>` : "";
  return `<div class="backlog-entry">
    <div class="backlog-meta"><small>${dated ? date(task.due) : "Без срока"}</small>
      ${project(task.project)?.cloud ? "" : `<details>
        <summary>${icon("calendar")}${action}</summary>
        <form class="quick-date" data-id="${esc(task.id)}">
          <input type="date" name="due" required aria-label="Срок задачи ${esc(task.name)}" value="${day}">
          <button type="submit" class="primary">Сохранить</button>
        </form></details>`}
    </div>
    <button class="backlog-open" data-task="${esc(task.id)}">
      <strong>${esc(task.name)}</strong>${status(task)}
      ${!dated && task.assignee ? `<small>${icon("people")}${esc(taskAssignee(task))}</small>` : ""}
      ${volume}
    </button>
  </div>`;
}
function backlogGroup(rows, late) {
  if (!rows.length) return "";
  return `<section class="day-backlog day-card ${late ? "late" : ""}">
    <h3>${icon(late ? "clock" : "calendar")}${late ? "Просрочено" : "Без срока"}<span>${rows.length}</span></h3>
    ${projectTaskGroups(rows, "backlog")}
  </section>`;
}
function projectTaskGroups(tasks, mode) {
  const groups = new Map();
  for (const task of tasks) {
    if (!groups.has(task.project)) groups.set(task.project, []);
    groups.get(task.project).push(task);
  }
  return Array.from(groups, ([id, rows]) => {
    const item = project(id);
    const heading = item ? `<button class="day-object" data-project="${esc(id)}">
      ${projectImage(item)}<span><strong>${esc(item.name)}</strong>
      ${item.place ? `<small>${icon("map")}${esc(item.place)}</small>` : ""}</span>${icon("arrow")}
    </button>` : "<h3>Без объекта</h3>";
    if (mode === "backlog") return `<section class="backlog-project">${heading}${rows.map(backlogTask).join("")}</section>`;
    return `<section class="day-card">${heading}${rows.map(task => `
      <button class="schedule-row" data-task="${esc(task.id)}">
        <span class="task-state ${esc(task.status)}">${task.status === "done" ? icon("check") : ""}</span>
        ${mode === "day" && task.time ? `<time>${esc(task.time)}</time>` : ""}
        <span class="day-task-info"><strong>${esc(task.name)}</strong><small>${icon("people")}${esc(taskAssignee(task))}</small></span>
        ${status(task)}
        ${mode === "list" && task.type === "Количество" ? `<small class="list-volume">${esc(task.amount || 0)} из ${esc(task.target)} ${esc(task.unit)}</small>` : ""}
      </button>`).join("")}</section>`;
  }).join("");
}
function calendar(filtered, day) {
  return `<div class="date-line"><label class="plan-date-control">${icon("calendar")}<span class="plan-date-display" aria-hidden="true">${fullDate(day)} ${day.slice(0,4)}</span><input id="plan-date" type="date" value="${day}" aria-label="Дата плана"></label>${day !== crmToday() ? `<button class="text-button" data-date="${crmToday()}">Сегодня</button>` : ""}</div>
      ${weekStrip(filtered,day)}`;
}
function dayView() {
  const today = crmToday();
  const filtered = activeTasks();
  const tasks = filtered.filter(t => (t.completedOn||t.due) === day).sort((a,b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
  const done = tasks.filter(t => t.status === "done").length;
  const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  const pending = nextWork(filtered);
  const overdue = pending.filter(t => validDue(t.due) && t.due < today && t.due !== day);
  const lastDay=archive && filtered.map(t=>t.completedOn).filter(Boolean).sort().at(-1);
  const create = archive ? (lastDay && day!==lastDay ? `<button class="secondary" data-date="${lastDay}">Выполненные задачи · ${fullDate(lastDay)} ${lastDay.slice(0,4)}</button>` : "") : `<button type="button" class="primary day-inline-create" data-action="new-task">${icon("plus")} Добавить задачу</button>`;
  const undated = pending.filter(t => !validDue(t.due));
  return `<div class="day-layout"><section class="day-plan">
    <section class="day-card day-calendar">
      ${calendar(filtered,day)}
      ${tasks.length ? `<div class="day-total" role="status"><b style="--done:${percent}%">${percent}%</b>Выполнено ${done} из ${tasks.length}</div>` :
        `<div class="day-empty" role="status">${query || projectFilter ? "По фильтру на этот день задач нет" : "На " + fullDate(day) + " задач нет"}</div>${create}`}
    </section>
    ${projectTaskGroups(tasks, "day")}
    ${tasks.length ? create : ""}
    ${overdue.length || undated.length ? `<details class="other-tasks" open><summary>Другие задачи</summary>
      ${backlogGroup(overdue,true)}${backlogGroup(undated,false)}
    </details>` : ""}
    </section><aside class="day-aside">${journalView(3)}<button class="secondary" data-day-tab="journal">Открыть журнал работ</button></aside></div>`;
}
function boardView() {
  const tasks = activeTasks();
  const today = crmToday();
  return Object.entries(statuses).map(([id,value]) => {
    const rows = tasks.filter(task => task.status === id);
    const open = expandedStatuses.has(id);
    return `<section class="task-group day-card">
      <button class="group-toggle" data-board="${id}" aria-expanded="${open}" aria-controls="group-${id}">
        ${esc(value.short)} <span>${rows.length}</span>${icon("back")}
      </button>
      <div id="group-${id}" ${open ? "" : "hidden"}>${rows.map(task => `
        <button class="kanban-task" data-task="${esc(task.id)}">
          <strong>${esc(task.name)}</strong>
          <small class="${id !== "done" && validDue(task.due) && task.due < today ? "late-date" : ""}">${icon("calendar")}${task.completedOn?date(task.completedOn):validDue(task.due) ? date(task.due) : "Без срока"}${task.time ? " · " + esc(task.time) : ""}</small>
          <small>${esc(project(task.project)?.name || "Без объекта")}</small>
          ${taskVolume(task)}
        </button>`).join("") || '<p class="form-note">В этой группе нет задач</p>'}</div>
    </section>`;
  }).join("");
}
function teamInvitationSection() {
  const rows=teamInvitations.filter(item=>!projectFilter || item.tender_id===projectFilter);
  if (!rows.length) return "";
  return '<section class="team-invitations"><h2>Участники и приглашения</h2>' + rows.map(item=>'<article class="team-invitation-row"><strong>'+esc(item.member_name || item.member_handle)+'</strong><span>@'+esc(item.member_handle)+'</span><small>'+esc(item.tender_title || project(item.tender_id)?.name || "Объект")+' · '+esc({pending:"Ждём ответа",accepted:"Приглашение принято",declined:"Приглашение отклонено",revoked:"Доступ отозван"}[item.status] || "Статус уточняется")+'</small></article>').join('') + '</section>';
}
function invitePersonPanel() {
  const projects=state.projects.filter(item=>item.cloud && item.canInviteTeam);
  if (!canInviteTeam || !projects.length) return panelHeader("Пригласить сотрудника") +
    (url.searchParams.get("inviteByLink")==="1" ? '<div class="detail-body"><p>Создайте объект, чтобы пригласить сотрудников по ссылке.</p></div>' : '<div class="detail-body"><p>Приглашать сотрудников могут заказчик и выбранный исполнитель общего объекта. Когда у вас появится такой объект, здесь можно будет найти сотрудника или создать ссылку.</p></div>');
  return panelHeader("Пригласить сотрудника") + '<div class="detail-body">' + invitationForm(options(projects, projectFilter)) + '</div>';
}
function contactNumber(member) {
  const number = String(member?.phone || "").replace(/[\s()-]/g, "");
  return /^\+?\d{10,15}$/.test(number) ? number : "";
}
function contactLinks(member, profile = false) {
  const phone = contactNumber(member);
  if (!phone) return "";
  const name = esc(member.name);
  return `<div class="crew-links crew-numbers">
    ${profile ? `<span>${esc(member.phone)}</span>` : ""}
    <a href="tel:${phone}"${profile ? ' class="phone-action"' : ''} title="Позвонить" aria-label="Позвонить: ${name}">${icon("phone")}${profile ? "Позвонить" : ""}</a>
    <a href="sms:${phone}" title="Написать SMS" aria-label="Написать SMS: ${name}">${icon("message")}${profile ? "Написать SMS" : ""}</a>
  </div>`;
}
function projectRoles(member) {
  if (!member) return [];
  if (member.demoPortrait && scope==="workspace") {
    const item=project(member.demoProject);
    if (!item) return [];
    const history=demoRequests().filter(r=>r.membership===member.id && r.tender_id===item.id);
    return [{membership:member.id,tender_id:item.id,demo:true,tender_title:[item.name,item.place].filter(Boolean).join(" · "),
      skills:[...new Set([member.role,"Маляр","Бетонщик","Каменщик"])],
      current:history.find(r=>r.status==="accepted")?.skill || member.role,
      skill:history.find(r=>r.status==="pending")?.skill}];
  }
  return teamInvitations.filter(i=>i.member_id===member.id && i.status==="accepted" && i.specialty).map(i=>i.specialty);
}
function projectRole(member,id) {
  const roles=projectRoles(member);
  return roles.find(row=>row.tender_id===id)?.current || (!id && roles.length===1 ? roles[0].current : member?.role);
}
function specialtyForms(member) {
  return projectRoles(member).filter(row=>!projectFilter || row.tender_id===projectFilter).map(row=>{
    const item=project(row.tender_id);
    const choices=row.skills.filter(skill=>typeof skill==="string" && skill.trim() && skill.length<=100);
    return `<section class="specialty-box">
      <div class="specialty-object">${item?projectImage(item):""}<span><strong>${esc(item?.name||row.tender_title)}</strong>
      ${item?.place?`<small>${esc(item.place)}</small>`:""}<small>Сейчас · ${esc(row.current)}</small></span></div>
      ${row.skill?`<p role="status">Ожидает ответа · ${esc(row.skill)}</p>`:!choices.some(s=>s!==row.current)?'<small>В профиле нет других специальностей</small>':`
      <details><summary>Предложить специальность</summary>
        <form class="specialty-form" data-member="${esc(member.id)}" data-membership="${esc(row.membership)}">
        <strong>Специальности из профиля</strong>
        ${choices.map(s=>`<label><input type="radio" name="skill" required value="${esc(s)}" ${s===row.current?"disabled":""}>${esc(s)}${s===row.current?" · сейчас":""}</label>`).join("")}
        <small>Только для этого объекта. Изменение вступит в силу после подтверждения сотрудником.</small>
        <button class="primary" type="submit">Отправить запрос</button><span role="status"></span></form>
      </details>`}
    </section>`;
  }).join("");
}
document.addEventListener("submit",async event=>{
  const form=event.target;
  if (!form.matches(".specialty-form")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const row=projectRoles(person(form.dataset.member)).find(r=>r.membership===form.dataset.membership);
  const skill=new FormData(form).get("skill");
  const button=form.querySelector("button");
  if (!row || button.disabled || row.skill || !row.skills.includes(skill)) return;
  button.disabled=true;
  try {
    if (row.demo) {
      storeDemo({...row,skill,id:crypto.randomUUID(),created_at:new Date().toISOString(),status:"pending",specialty:true,inviter_name:"Демо · Руководитель"});
      sessionStorage.setItem("belkhi-demo-session","1");
    } else {
      const response=await requestTeam("belkhi-specialty",{membership:row.membership,skill});
      if(!response.ok)throw Error(response.error);
      row.skill=skill;
    }
    form.closest("details").outerHTML=`<p role="status">Ожидает ответа · ${esc(skill)}</p>`;
  } catch(error) {
    form.querySelector('[role="status"]').textContent=error.message;
    button.disabled=false;
  }
},true);
function teamIdentity(member,objectId=projectFilter) {
  return `<button class="person-identity" data-person="${esc(member.id)}">
    ${avatar(member.id)}<span><strong>${esc(member.name)}</strong><small>${esc(projectRole(member,objectId) || member.job || "Специальность не указана")}</small></span>
  </button>`;
}
function teamAssign(member) {
  return `<button class="secondary" data-assign="${esc(member.id)}">Назначить задачу</button>`;
}
function employeeCard({member, projects, count}) {
  return `<article class="person-row${member.demoPortrait ? " demo-worker" : ""}">
    ${teamIdentity(member)}
    ${contactLinks(member) || (member.demoPortrait ? `<div class="crew-links">
      <button disabled aria-disabled="true" aria-label="Звонок недоступен в демо">${icon("phone")}</button>
      <button disabled aria-disabled="true" aria-label="SMS недоступно в демо">${icon("message")}</button>
    </div>` : "")}
    <div class="person-tasks">${projects.map(item => `<button data-project="${esc(item.id)}">${icon("home")}${esc(item.name)}</button>`).join("")}</div>
    <div class="person-load"><span class="team-task-count${count ? "" : " idle"}">${archive ? "Завершено · "+state.tasks.filter(t=>t.assignee===member.id&&t.status==="done").length : count ? taskCount(count) : "Без задач"}</span>${teamAssign(member)}</div>
  </article>`;
}
function crewProjects(rows) {
  const groups = new Map();
  for (const row of rows) {
    for (const item of row.projects.length ? row.projects : [null]) {
      if (!groups.has(item)) groups.set(item, []);
      groups.get(item).push(row);
    }
  }
  return Array.from(groups, ([item, members]) => `<section class="day-card">
    ${item ? `<button class="day-object" data-project="${esc(item.id)}">${projectImage(item)}
      <span><strong>${esc(item.name)}</strong>${item.place ? `<small>${icon("map")}${esc(item.place)}</small>` : ""}</span>${icon("arrow")}</button>`
      : "<h3>Без объекта</h3>"}
    ${members.map(({member,counts}) => `<div class="crew-line">${teamIdentity(member,item?.id)}
      <span>${counts.get(item?.id) ? taskCount(counts.get(item.id)) : "Без задач"}</span></div>`).join("")}
  </section>`).join("");
}
function crewLoad(rows) {
  const max = rows.reduce((n,row) => Math.max(n,row.count),1);
  return [true,false].map(busy => {
    const group = rows.filter(row => Boolean(row.count) === busy).sort((a,b) => b.count-a.count);
    if (!group.length) return "";
    return `<details class="day-card crew-load" open><summary>${busy ? "Есть задачи" : "Без задач"} · ${group.length}</summary>
      ${group.map(({member,count}) => `<div class="crew-line">${teamIdentity(member)}
        ${busy ? `<span>${taskCount(count)}</span><progress aria-label="Задачи: ${esc(member.name)}" max="${max}" value="${count}"></progress>` : teamAssign(member)}
      </div>`).join("")}</details>`;
  }).join("");
}
function teamView() {
  const members = state.people.filter(member => [member.name,member.role,member.job,member.phone].join(" ")
    .toLocaleLowerCase("ru").includes(query.toLocaleLowerCase("ru"))).map(member => {
    const ids = new Set(teamInvitations.filter(i => i.status === "accepted" && i.member_id === member.id).map(i => i.tender_id));
    if (member.demoProject) ids.add(member.demoProject);
    if(archive)for(const p of state.projects)if(p.manager===member.id)ids.add(p.id);
    const counts = new Map();
    let count = 0;
    for (const task of state.tasks) {
      if (task.assignee !== member.id || (projectFilter && task.project !== projectFilter)) continue;
      ids.add(task.project);
      if (task.status !== "done") {
        counts.set(task.project,(counts.get(task.project) || 0)+1);
        count++;
      }
    }
    const projects = state.projects.filter(item => ids.has(item.id) && (!projectFilter || projectFilter === item.id));
    return {member,projects,counts,count};
  });
  const scoped = teamMode === "projects" && projectFilter ? members.filter(row => row.projects.length) : members;
  const rows = scoped.filter(row => personFilter === "all" || (personFilter === "free" ? !row.count : row.count));
  const busy = scoped.filter(row => row.count).length;
  const modes = [["people","Сотрудники"],["projects","Объекты"],["load","Загрузка"]];
  const filters = [["all","Все"],["busy","Есть задачи"],["free","Без задач"]];
  const content = teamMode === "projects" ? crewProjects(rows) : teamMode === "load" ? crewLoad(rows) : rows.map(employeeCard).join("");
  return `<div class="crew-switch segmented" role="group" aria-label="Вид команды">
    ${modes.map(([id,label]) => `<button data-team-mode="${id}" aria-pressed="${teamMode === id}">${label}</button>`).join("")}</div>
    ${teamMode === "people" ? `<h2 class="crew-title">Сотрудники <span>${rows.length}</span></h2>` : ""}
    ${teamMode === "load" ? `<div class="crew-stats day-card"><span><b>${scoped.length}</b>В команде</span><span><b>${busy}</b>Заняты</span><span><b>${scoped.length-busy}</b>${plural(scoped.length-busy,"Свободен","Свободны","Свободны")}</span></div>` : ""}
    <div class="segmented team-task-filter" role="group" aria-label="Назначенные задачи">
    ${filters.map(([id,label]) => `<button data-people="${id}" aria-pressed="${personFilter === id}">${label}</button>`).join("")}</div>
    ${teamInvitationSection()}
    <div class="team-layout"><section class="team-roster">
    ${content || (state.people.length ? '<div class="team-empty"><h3>Работники не найдены</h3><button class="secondary" data-team-reset>Сбросить поиск и фильтр</button></div>' : memberOnly ? empty("Список доступен после присоединения к объекту.") : '<div class="team-empty"><h3>Добавьте первого работника</h3><button class="primary" data-action="new-person">Добавить работника</button></div>')}
    ${!memberOnly && state.people.length ? '<button type="button" class="text-button" data-action="new-person">Добавить запись в справочник</button>' : ""}
    </section><aside class="team-side panel"${memberOnly?" hidden":""}>${sectionTitle("Назначить существующую задачу")}${assignmentForm("",true)}</aside></div>`;
}

function documentsView() {
  if(archive && !state.documents.length)return archiveExpenses(state.projects[0]);
  const matched = state.documents.filter(documentMatches);
  const rows = matched.filter(doc => documentKind === "all" || doc.kind === documentKind);
  const contracts = rows.filter(doc => doc.kind === "Договор" && !doc.agreement);
  const sum = contracts.reduce((total,doc)=>total + Number(doc.amount || 0),0);
  const paid = contracts.reduce((total,doc)=>total + Number(doc.paid || 0),0);
  const title = documentKind === "all" ? "Все документы" : {"Договор":"Договоры","Акт":"Акты","Смета":"Сметы"}[documentKind];
  const finance = sum > 0 ? `<details class="document-finances" aria-label="Ручной учёт оплат" ${innerWidth >= 1000 ? "open" : ""}><summary><span><strong>Учёт оплат по договорам</strong><small>Ручные записи · ${contracts.length} ${plural(contracts.length,"договор","договора","договоров")}</small></span><span class="finance-expand">Показать</span><span class="finance-collapse">Скрыть</span></summary><div class="finance-strip"><div><span>Сумма договоров</span><strong>${money(sum)}</strong></div><div><span>Записано оплат</span><strong>${money(paid)}</strong></div><div><span>Осталось получить</span><strong>${money(Math.max(0,sum-paid))}</strong></div></div><p>Ручной учёт по показанным договорам. Переводы здесь не выполняются.</p></details>` : "";
  return `<div data-shared-files></div><div class="segmented document-types" role="group" aria-label="Тип документа">${[["all","Все"],["Договор","Договоры"],["Акт","Акты"],["Смета","Сметы"]].map(([value,label])=>`<button type="button" data-document-kind="${value}" aria-pressed="${documentKind === value}">${label}<span>${value === "all" ? matched.length : matched.filter(doc=>doc.kind===value).length}</span></button>`).join("")}</div>${finance}
    <section class="document-ledger documents-collection" aria-label="Документы">${sectionTitle(title,'<span class="muted">'+rows.length+' '+plural(rows.length,"документ","документа","документов")+'</span>')}
    ${rows.map(doc=>`<button type="button" class="document-row document-record" data-document="${esc(doc.id)}"><span class="document-name">${icon("file")}<span><small>${esc(doc.kind)}</small><strong>${esc(doc.name)}</strong><small>${esc(project(doc.project)?.name || "Объект не выбран")}</small><small>Дата документа: ${date(doc.date)}</small></span></span><span class="document-summary"><span class="status ${doc.status === "waiting" ? "review" : "done"}">${doc.status === "waiting" ? "Получение не подтверждено" : "Получен"}</span><small>${documentFileLabel(doc)}</small>${doc.agreement ? '<strong>'+money(doc.amount)+'</strong>' : doc.kind === "Договор" ? '<strong>'+ (Number(doc.amount)>0 ? money(doc.amount) : 'Сумма не указана')+'</strong><small>'+ (Number(doc.amount)>0 ? 'Записано оплат: '+money(doc.paid || 0) : 'Оплаты пока не учитываются')+'</small>' : ""}<span class="document-open">Открыть документ</span></span></button>`).join("") || `<div class="document-empty"><h3>${archive?"Документов по фильтру нет":query || projectFilter ? "Документы не найдены" : "Добавьте первый документ"}</h3><p>${archive || query || projectFilter ? "Измените поиск или выберите другой объект." : "Сохраните договор, акт или смету вместе с файлом. У договора можно записывать полученные оплаты."}</p><button type="button" class="secondary" data-action="new-document">Добавить документ</button></div>`}</section>${archive && !query && documentKind==="all" && (!projectFilter||projectFilter===state.projects[0].id)?archiveExpenses(state.projects[0]):""}`;
}

function journalView(limit = 8) {
  const entries = state.journal.filter(entry => (!projectFilter || entry.project === projectFilter) && (!query || [entry.text,project(entry.project)?.name].join(" ").toLocaleLowerCase("ru").includes(query.toLocaleLowerCase("ru")))).slice().sort((a,b) => (b.atMs || 0) - (a.atMs || 0)).slice(0,limit);
  return '<section class="journal panel"><div class="section-title">' + (limit === 1000 ? '' : '<h2>Журнал работ</h2>') + '<span class="muted">'+entries.length+' '+plural(entries.length,"запись","записи","записей")+'</span></div><p class="section-help">История отчётов и изменений по объектам. Новые записи — сверху.</p>' + (entries.map(entry => `<article class="journal-entry"><time>${esc(entry.at || "Дата не указана")}</time><p>${esc(entry.text)}</p><small>Объект: ${esc(project(entry.project)?.name || "Не указан")}</small>${entry.photo?.url ? `<button type="button" class="journal-photo-button" data-log-photo="${esc(entry.id)}"><img class="journal-photo" src="${esc(entry.photo.url)}" alt="Фото записи"><span>Открыть фото и запись</span></button>` : ""}</article>`).join("") || empty("Записей пока нет. Отчёты из задач появятся здесь автоматически; отдельную заметку можно добавить кнопкой вверху.")) + '</section>';
}
function journalEntryPanel(entry) {
  const mime = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(entry.photo?.url || "")?.[1];
  const photo = archive ? entry.photo : mime ? {...entry.photo,type:mime,name:entry.photo.name || "Фото отчёта." + (mime === "image/jpeg" ? "jpg" : mime.split("/")[1])} : null;
  return panelHeader("Запись о работе") + `<div class="detail-body journal-detail"><time>${esc(entry.at || "Дата не указана")}</time><p>${esc(entry.text)}</p><small>Объект: ${esc(project(entry.project)?.name || "Не указан")}</small>${photo ? `<img class="report-image" src="${esc(photo.url)}" alt="Фото отчёта">${archive?"":attachment(photo)}${removePhotoButton("journal",entry.id)}` : ""}</div>`;
}
function tasksView() {
  const all = activeTasks();
  const tasks = all.filter(task => taskListFilter === "all" || (taskListFilter === "done" ? task.status === "done" : task.status !== "done"));
  tasks.sort((a,b) => Number(a.status === "done") - Number(b.status === "done") || (validDue(a.due) || "9999").localeCompare(validDue(b.due) || "9999"));
  const filters = [["all","Все",all.length],["active","Не завершены",all.filter(task => task.status !== "done").length],["done","Выполнены",all.filter(task => task.status === "done").length]];
  const done = filters[2][2];
  const percent = all.length ? Math.round(done / all.length * 100) : 0;
  return `<details class="list-summary" ${taskListFilter !== "all" ? "open" : ""}>
    <summary class="day-total"><b style="--done:${percent}%">${percent}%</b>
      <span>Выполнено<strong>${done} из ${all.length}</strong></span>${icon("filter")}
    </summary>
    <div class="task-list-filters segmented" role="group" aria-label="Выполнение задач">
      ${filters.map(([id,label,count]) => `<button data-task-filter="${id}" aria-pressed="${taskListFilter === id}">${label}<span>${count}</span></button>`).join("")}
    </div>
  </details><section class="tasks-list">${projectTaskGroups(tasks,"list") || empty("Нет задач по выбранным условиям.")}</section>`;
}
function currentContent() {
  if (view === "day")
    return (
      '<div class="segmented day-switch"><button data-day-tab="plan" aria-pressed="' +
      (dayTab === "plan") +
      '">План дня</button><button data-day-tab="journal" aria-pressed="' +
      (dayTab === "journal") +
      '">Журнал работ</button></div>' +
      (dayTab === "journal"
        ? journalView(1000)
        : dayView())
    );
  if (view === "tasks")
    return (
      '<div class="segmented task-switch"><button data-task-mode="board" aria-pressed="' +
      (taskMode === "board") +
      '">По статусам</button><button data-task-mode="list" aria-pressed="' +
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
  if (crewPreview && history.state?.crewDemo && location.hash === "#crew-demo") return;
  const storageNote = state.projects.some(item => item.cloud) ? "План и отчёты общих объектов обновляются с сервера при открытии раздела. Нажмите на объект или задачу, чтобы продолжить работу с общим прогрессом. Локальные объекты, команда и документы хранятся в этом браузере." : "Данные сохраняются в этом браузере. Облачная синхронизация не подключена.";
  document.title = "Работы · Строй Болх";
  document.body.dataset.variant = "1";
  document.body.dataset.section = view;
  document.body.dataset.dayMode = dayTab;
  const action =
    view === "day" && dayTab === "journal"
      ? ["Запись", "new-journal"]
      : view === "projects"
      ? ["Объект", "new-project"]
      : view === "team"
        ? ["Пригласить", "invite-person"]
        : view === "documents"
          ? ["Документ", "new-document"]
          : ["Задача", "new-task"];
  if (view === "projects") projectFilter = "";
  root.innerHTML =
    '<div class="crm-shell"><header class="crm-heading"><h1>Работы</h1>' +
    (archive ? '<select aria-label="Тестовый пользователь" id="archive-role">'+options(state.roles,state.viewer)+'</select>' : '') +
    (crewPreview ? '<button data-show-crew>'+icon("people")+'Роли · Демо</button>' : '') +
    '</header><nav class="crm-nav" aria-label="Разделы CRM">' +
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
      day: dayTab === "journal" ? "Журнал работ" : "План на день",
      tasks: "Задачи",
      team: "Команда",
      documents: "Документы и оплаты",
    }[view] +
    "</h2>" +
    (view==="projects"?'<div class="map-title-actions"><button class="primary" data-action="work-map">'+icon("map")+'Карта</button>'+(memberOnly?'':primary(...action))+'</div>':primary(...action)) +
    '</div><p class="view-description">' + {projects: memberOnly?'Откройте объект, чтобы посмотреть свои задачи.':'Откройте объект, составьте план и отмечайте выполненную работу.', day: dayTab === "journal" ? 'Отчёты из задач и отдельные заметки о ходе работ.' : 'Проверьте сроки и откройте задачу, чтобы записать выполненную работу.', tasks: 'Откройте задачу, чтобы посмотреть условия и записать результат.', team: memberOnly?'Состав команды назначает руководитель объекта.':'Пригласите сотрудника на объект, чтобы назначать ему задачи и получать отчёты.', documents: personalSync ? 'Личные записи по своим объектам доступны на ваших устройствах.' : 'Кнопка «Документ» добавляет запись только в этом браузере.'}[view] + '</p>' + (["day","tasks","team"].includes(view) ? '<div class="day-search">' : "") + '<div class="search-row"><label class="search">' +
    icon("search") +
    '<span class="sr-only">Поиск в разделе</span><input id="workspace-search" type="search" placeholder="' +
    {
      projects: "Поиск по объектам",
      day: dayTab === "journal" ? "Поиск записей" : "Поиск задач",
      tasks: "Поиск задач",
      team: "Поиск по команде",
      documents: "Поиск по документам",
    }[view] +
    '" value="' +
    esc(query) +
    '"></label></div>' +
    (view !== "projects" ? '<details class="scope-options"><summary>' + scopeSummary() + '</summary>' + projectSelect() + '</details>' : '') +
    (["day","tasks","team"].includes(view) ? '</div>' : '') +
    '<div id="work-content">' +
    currentContent() +
    '</div>' + (view === 'projects' ? '<p><a href="work-guide.html">Справочник этапов и задач</a></p>' : '') + '<details class="crm-storage-note"><summary>Хранение данных</summary><p>' + storageNote + '</p></details></main></div>';
  if (view === "tasks" || view === "team") {
    const title = root.querySelector(".page-title");
    title.querySelector("button").innerHTML = icon("plus") + (view === "team" ? " Пригласить сотрудника" : " Добавить задачу");
    root.querySelector("#work-content").after(title);
    if (memberOnly && view==="team") title.hidden=true;
  }
  layoutCrew();
  personalSync?.mount();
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
function layoutCrew() {
  if(archive){
    root.querySelectorAll(".map-title-actions,.view-description,.crm-storage-note,.crm-content>p,.team-side,[data-action],[data-assign],.crew-links").forEach(el=>el.remove());
    if(view!=="projects")root.querySelector(".page-title")?.remove();
  }
  if(view==="documents" && scope.startsWith("workspace/"))bindFilesOverview(
    root.querySelector("[data-shared-files]"),state.projects.filter(p=>!projectFilter||p.id===projectFilter)
  );
  if (view !== "team") return;
  const search = root.querySelector(".day-search");
  root.querySelectorAll(".crm-content > :is(.crew-title,.crew-stats)").forEach(el => el.remove());
  const heading = root.querySelector("#work-content :is(.crew-title,.crew-stats)");
  if (heading) search.before(heading);
}
function renderContent() {
  document.querySelector("#work-content").innerHTML = currentContent();
  layoutCrew();
  enhanceSelects(document.querySelector("#work-content"));
}
function snapshot(trigger) {
  return {
    scope, view, projectFilter, personFilter, teamMode, expandedStatuses: [...expandedStatuses], day, query,
    dayTab, taskMode, taskListFilter, documentKind, scroll: window.scrollY,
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
// Keep read-only navigation snapshots in memory. Writing them on every
// tap can hit WebKit's history rate limit while switching participants.
const archivePositions = new Map();
let archiveIndex = 0;
function remember(trigger) {
  const crm = snapshot(trigger);
  if(archive){
    archivePositions.set(history.state?.archiveIndex || 0, crm);
    return;
  }
  history.replaceState({ ...history.state, crm }, "");
  try { sessionStorage.setItem(storageKey + "/navigation", JSON.stringify(crm)); } catch {}
}
function revealSavedItem(item) {
  if (!item) return "";
  if (item.kind === "task") {
    const task = state.tasks.find(task => task.id === item.id);
    if (!task || !["tasks","day"].includes(view)) return "";
    if (projectFilter && projectFilter !== task.project) projectFilter = task.project;
    query = "";
    if (view === "tasks") {
      expandedStatuses.add(task.status);
      if (taskListFilter !== "all") taskListFilter = task.status === "done" ? "done" : "active";
    } else if (dayTab === "plan" && validDue(task.due)) day = task.due;
    return '[data-task="' + CSS.escape(task.id) + '"]';
  }
  if (item.kind === "document" && view === "documents") {
    const doc = state.documents.find(doc => doc.id === item.id);
    if (!doc) return "";
    if (projectFilter && projectFilter !== doc.project) projectFilter = doc.project;
    if (documentKind !== "all" && documentKind !== doc.kind) documentKind = doc.kind;
    query = "";
    return '.document-record[data-document="' + CSS.escape(doc.id) + '"]';
  }
  if (item.kind === "person" && view === "team") {teamMode="people";if(personFilter === "busy")personFilter="all";query="";return '[data-person="' + CSS.escape(item.id) + '"]';}
  if (item.kind === "journal" && view === "day" && dayTab === "journal") {query="";const entry=state.journal.find(entry=>entry.id===item.id);if(projectFilter && entry && projectFilter!==entry.project)projectFilter=entry.project;return '.journal-entry';}
  return "";
}
function focusSavedItem(selector) {
  const item = selector && root.querySelector(selector);
  if (!item) return;
  item.scrollIntoView({block:"center"});
  if (item.matches("button,a,input")) item.focus({preventScroll:true});
}
function restore() {
  if (crewPreview?.restore()) return;
  if (skipDeletedNavigation()) return;
  let v = (archive && archivePositions.get(history.state?.archiveIndex || 0)) || history.state?.crm;
  if (!v && !archive) { try { v = JSON.parse(sessionStorage.getItem(storageKey + "/navigation")); } catch {} }
  if (v && (!v.scope || v.scope === scope)) {
    view = nav.some(([id])=>id===v.view) ? v.view : "projects";
    projectFilter = project(v.projectFilter) ? v.projectFilter : "";
    teamMode = ["people","projects","load"].includes(v.teamMode) ? v.teamMode : "people";
    personFilter = ["all","busy","free"].includes(v.personFilter) ? v.personFilter : "all";
    if (Array.isArray(v.expandedStatuses)) expandedStatuses = new Set(v.expandedStatuses.filter(id => Object.hasOwn(statuses,id)));
    day = validDue(v.day) || crmToday(); query = typeof v.query === "string" ? v.query.slice(0,300) : "";
    dayTab = v.dayTab === "journal" ? "journal" : "plan";
    taskMode = v.taskMode === "list" ? "list" : "board";
    taskListFilter = ["all","active","done"].includes(v.taskListFilter) ? v.taskListFilter : "all";
    documentKind = ["all","Договор","Акт","Смета"].includes(v.documentKind) ? v.documentKind : "all";
  } else v = null;
  const revealSelector = revealSavedItem(pendingSavedItem);
  pendingSavedItem = null;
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
      syncDocumentFields(form);
      if (form.matches(".assignment-form")) filterAssignment(form);
      if (form.elements.stage && values.has("stage")) form.elements.stage.value = values.get("stage");
    }
    enhanceSelects(detail);
    const inviteForm = detail.querySelector("#team-invite-form");
    if (inviteForm) bindInvitation(inviteForm);
    // Values must be restored before the form becomes interactive. A deferred draft
    // could overwrite an input typed immediately after returning from its editor.
    // Restore scrolling before touch targets become interactive as well: mobile
    // taps do not always focus a control, so a deferred scroll could move it.
    if (revealSelector) {focusSavedItem(revealSelector);remember();}
    else {
      if (detail.open) detail.scrollTop = Math.max(0,Number(v.panelScroll)||0);
      window.scrollTo(0,Number(v.scroll)||0); restoreFocus(v.focus);
    }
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
    ...(archive ? {archiveIndex:++archiveIndex} : {}),
    localTaskStage: kind === "new-task" ? trigger?.dataset.taskStage || "" : "",
    localDocumentProject: kind === "new-document" && location.hash.startsWith("#project=") ? decodeURIComponent(location.hash.slice(9).split("?")[0]) : "",
    localTaskProject: kind === "new-task" && location.hash.startsWith("#project=")
      ? decodeURIComponent(location.hash.slice(9).split("?")[0]) : ""
  }, "", target);
  paintPanel();
}
function closePanel() {
  if (history.state?.noticeEntry && parent!==window) {
    parent.postMessage({type:"belkhi-notice-back"},location.origin);
    return;
  }
  if (history.state?.conceptPanel) {remember();history.back();}
  else {
    const target = new URL(location.href);
    target.hash = "";
    history.replaceState(null, "", target);
    paintPanel();
  }
}
function panelHeader(title, actions = "") {
  return `<div class="detail-heading"><button type="button" class="icon-button" data-close-panel aria-label="Назад">${icon("back")}</button><h2 id="detail-title" tabindex="-1">${esc(title)}</h2>${actions}</div>`;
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
let deletedNavigation = null;
function deletionSpec(kind, id, source = state) {
  let item, owner, tasks = [], name;
  if (kind === "task") {item = source.tasks.find(task => task.id === id);owner = source.projects.find(project => project.id === item?.project);tasks = item ? [item] : [];name = item?.name;}
  if (kind === "project") {item = source.projects.find(project => project.id === id);owner = item;tasks = source.tasks.filter(task => task.project === id);name = item?.name;}
  if (kind === "stage") {
    let pair;try {pair = JSON.parse(id);} catch {return null;}
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    owner = source.projects.find(project => project.id === pair[0]);name = pair[1];
    tasks = source.tasks.filter(task => task.project === owner?.id && task.stage === name);
    item = owner?.stages?.find(stage => stage.name === name) || (tasks.length ? {name} : null);
  }
  if (!item || !owner || owner.cloud) return null;
  const docs = kind === "project" ? source.documents.filter(doc => doc.project === owner.id) : [];
  const revision = JSON.stringify([kind,name,owner.id,tasks.map(task=>[task.id,task.name]).sort(),docs.map(doc=>doc.id).sort()]);
  return {kind,id,name,owner,tasks,docs,revision};
}
function deletionPanel(kind, id) {
  const spec = deletionSpec(kind,id);
  if (!spec) return "";
  const noun = {task:"задачу",stage:"этап",project:"объект"}[kind];
  const description = kind === "project" ? `Вместе с объектом будут удалены его этапы, задачи (${spec.tasks.length}), фотоотчёты, журнал и документы (${spec.docs.length}) с записями об оплате. Работники останутся в команде.` : kind === "stage" ? `Будет удалён этап и все его задачи: ${spec.tasks.length}. Записи журнала объекта сохранятся.` : "Будут удалены задача, её фото и комментарии. Записи журнала объекта сохранятся.";
  return panelHeader("Удалить " + noun + "?") + `<div class="detail-body deletion-confirmation"><h3>${esc(spec.name)}</h3><p>${description}</p><p>После подтверждения восстановить данные нельзя.</p><form id="delete-record-form" data-kind="${kind}" data-id="${esc(id)}" data-revision="${esc(spec.revision)}"><div class="form-actions"><button type="button" class="secondary" data-close-panel data-delete-cancel>Отмена</button><button type="submit" class="danger-button">Удалить ${noun}</button></div></form></div>`;
}
function skipDeletedNavigation() {
  if (!deletedNavigation) return false;
  const [route,param=""] = location.hash.slice(1).split("=");
  let id;try {id=decodeURIComponent(param.split("?")[0]);} catch {return false;}
  const missing = (["task","edit-task","status"].includes(route) && deletedNavigation.tasks.has(id)) || (["project","edit-project"].includes(route) && deletedNavigation.projects.has(id));
  if (missing && history.state?.conceptPanel) {history.back();return true;}
  if (missing) {const url=new URL(location.href);url.hash="";history.replaceState({...history.state,conceptPanel:false},"",url);}
  deletedNavigation=null;return false;
}
function savedPhotoTarget(value, source = state) {
  let kind,id,paymentId;try {[kind,id,paymentId]=JSON.parse(value);} catch {return null;}
  const record = (kind === "task" ? source.tasks : kind === "worker" ? source.people : kind === "journal" ? source.journal : source.documents).find(item=>item.id===id);
  if (!record) return null;
  const owner = source.projects.find(item=>item.id===record.project);
  if (owner?.cloud && ["task","journal"].includes(kind)) return null;
  const holder = kind === "receipt" ? record.payments?.find(item=>item.id===paymentId) : record;
  const key = kind === "task" ? "upload" : kind === "worker" || kind === "journal" ? "photo" : kind === "receipt" ? "receipt" : "file";
  const index = kind === "task" && Number.isInteger(paymentId) ? paymentId : 0;
  const image = index ? record.extraPhotos?.[index-1] : holder?.[key];
  if (index && !image) return null;
  if (!image && !(kind === "task" && record.photo)) return null;
  if (image && !(image.url?.startsWith("idb:") && image.type?.startsWith("image/")) && !/^data:image\/(jpeg|png|webp);base64,/.test(image.url || "")) return null;
  return {kind,record,holder,key,image,index,name:record.name || record.text || "Фото отчёта"};
}
function removePhotoButton(kind,id,paymentId) {
  const value=JSON.stringify([kind,id,paymentId]);
  return savedPhotoTarget(value) ? `<button type="button" class="text-button danger-text" data-remove-photo="${esc(value)}">Удалить фото</button>` : "";
}
function savedPhotoVersion(target) {
  const value = target.image?.url || target.record.photo || "";
  let hash=0;for(let index=0;index<value.length;index++)hash=(Math.imul(hash,31)+value.charCodeAt(index))|0;
  return value.length+":"+hash;
}
function removePhotoPanel(id) {
  const target=savedPhotoTarget(id);if(!target)return "";
  const note=target.kind === "task" && target.record.type === "Фото" && taskPhotos(target.record).length === 1 ? "Фото будет удалено. Задача снова станет незавершённой — для сдачи потребуется новое фото." : "Будет удалена только фотография. Сама запись и её остальные данные сохранятся.";
  return panelHeader("Удалить фото?")+`<div class="detail-body deletion-confirmation"><h3>${esc(target.name)}</h3><p>${note}</p><p>Восстановить фотографию после подтверждения нельзя.</p><form id="remove-photo-form" data-target="${esc(id)}" data-photo-version="${savedPhotoVersion(target)}"><div class="form-actions"><button type="button" class="secondary" data-close-panel data-delete-cancel>Отмена</button><button type="submit" class="danger-button">Удалить фото</button></div></form></div>`;
}
function taskPhotoPreview(task, selected = []) {
  const files = selected.length ? selected : taskPhotos(task || {});
  return files.map(file => `<figure><img src="${esc(file.url)}" alt="${selected.length ? "Выбранное фото результата" : "Сохранённый фотоотчёт"}"><figcaption>${selected.length ? "Выбрано: " + esc(file.name) : "Сохранённое фото"}</figcaption></figure>`).join("") +
    (selected.length ? '<button type="button" class="text-button" data-clear-task-photo>Отменить выбор</button>' : "");
}
async function previewTaskPhoto(input) {
  const form = input.form, file = input.files[0];
  const host = form.querySelector("[data-task-photo-preview]"), error = form.querySelector("[data-task-photo-error]");
  const task = state.tasks.find(task => task.id === decodeURIComponent(location.hash.slice(11)));
  error.hidden = true;
  if (!file) {host.innerHTML = taskPhotoPreview(task);return;}
  try {
    const selected = await readShots(input.files);
    if (!input.isConnected || input.files[0] !== file) return;
    host.innerHTML = taskPhotoPreview(task, selected);
    return selected;
  } catch (problem) {
    if (!input.isConnected || input.files[0] !== file) return;
    input.value = "";
    host.innerHTML = taskPhotoPreview(task);
    error.textContent = problem instanceof DOMException ? "Не удалось открыть фото. Выберите другой JPG, PNG или WebP." : problem.message;
    error.hidden = false;
  }
}
function taskForm(task = {}, assigned = "") {
  const editableProjects = state.projects.filter(item => !item.cloud);
  const editing = Boolean(task.id), projectId = task.project || (project(localTaskProject())?.cloud ? "" : localTaskProject()) || editableProjects[0]?.id;
  const selectedType = task.type || "Галочка";
  const fromProject = !editing && projectId && history.state?.localTaskProject === projectId;
  const contextFields = fromProject
      ? `<input type="hidden" name="project" value="${esc(projectId)}"><input type="hidden" name="status" value="planned">`
      : `<div class="form-pair task-context-fields">
      ${editing ? `<input type="hidden" name="project" value="${esc(projectId)}"><div class="fixed-project"><small>Объект</small><strong>${esc(project(projectId)?.name)}</strong></div>` : `<label>Объект<select name="project" aria-label="Объект" required>${options(editableProjects,projectId)}</select></label>`}
      <label>Статус<select name="status" aria-label="Статус">${Object.entries(statuses).map(([id,value])=>'<option value="'+id+'" '+((task.status || 'planned')===id?'selected':'')+'>'+value.label+'</option>').join("")}</select></label>
    </div>
    ${!editing && state.projects.some(item => item.cloud) ? '<p class="form-note">Задачи общих объектов добавляются через их карточки.</p>' : ""}
    `;
  return `<form id="task-form" class="task-compose">
    ${contextFields}
    <label>Название<input name="name" required maxlength="120" value="${esc(task.name)}" placeholder="Например, уложить пол"></label>
    <div class="form-pair">
      <label>Этап<select name="stage" aria-label="Этап работ">${taskStageOptions(projectId,task.stage || (!editing && history.state?.localTaskStage) || "")}</select></label>
      <label>Исполнитель<select name="assignee" aria-label="Ответственный"><option value="">Не назначен</option>${options(state.people,task.assignee || assigned)}</select></label>
    </div>
    <div class="form-pair"><label>Срок<input name="due" type="date" value="${esc(task.due || "")}"></label><label>Время<input type="time" name="time" value="${esc(task.time || "")}"></label></div>
    <section class="task-proof-fields">
      <label>Подтверждение<select name="type" aria-label="Как подтвердить выполнение" aria-describedby="proof-help">${["Галочка","Количество","Фото","Текст"].map(type=>'<option '+(selectedType===type?'selected':'')+'>'+type+'</option>').join("")}</select></label>
      <p class="sr-only" id="proof-help" data-task-type-help></p>
      <div class="form-pair task-volumes">
        <label data-task-quantity>План<input type="number" name="target" min="1" step="any" max="1000000000" value="${task.target || 1}" required></label>
        <label data-task-quantity>Ед. изм.<input name="unit" maxlength="12" value="${esc(task.unit || "м²")}" placeholder="м², шт., м"></label>
        ${editing ? `<label data-task-amount>Выполнено<input name="amount" type="number" min="0" step="any" max="${task.target || 1}" value="${task.amount || 0}" required></label>` : ""}
      </div>
      <label data-task-text-report>Результат работы<textarea name="textReport" maxlength="1000" rows="3" placeholder="Заполните при сдаче задачи">${esc(task.textReport || "")}</textarea></label>
      <label data-task-upload>${icon("photo")} Фото <span>+ Фото</span><input type="file" multiple name="upload" accept="image/jpeg,image/png,image/webp"></label>
      <div class="task-photo-preview" data-task-photo-preview>${taskPhotoPreview(task)}</div>${editing && (task.upload || task.photo) ? '<small class="form-note">Удалить или заменить снимок можно в фотоотчёте задачи.</small>' : ""}<p class="task-photo-error" data-task-photo-error role="alert" hidden></p>
    </section>
    <details class="task-advanced" ${task.note || task.checklist?.length ? "open" : ""}><summary>Дополнительно</summary><div class="task-advanced-content">
    <fieldset class="priority-field"><legend>Приоритет</legend><div class="priority-choices">${["Низкий","Обычный","Высокий"].map(v=>'<label><input type="radio" name="priority" value="'+v+'" '+((task.priority || "Обычный")===v?'checked':'')+'>'+v+'</label>').join("")}</div></fieldset>
    <label>Инструкции исполнителю<textarea name="note" rows="2" maxlength="1000" placeholder="Требования к работе, материалы и важные детали">${esc(task.note)}</textarea></label>
    <div class="checklist-items">${(task.checklist || []).map(c=>'<label><input type="checkbox" name="completedItem" value="'+esc(c.text)+'" '+(c.done?'checked':'')+'>'+esc(c.text)+'</label>').join("")}</div>
    <label>Чек-лист · один пункт на строку<textarea name="checklist" maxlength="1500" rows="2">${esc((task.checklist || []).map(c=>c.text).join("\n"))}</textarea></label>
    <label>Комментарий к изменению<textarea name="comment" maxlength="1000" rows="2"></textarea></label>
    </div></details>
    <div class="form-actions task-form-submit"><button class="primary" type="submit">${editing ? "Сохранить" : "Создать"}</button></div>${editing ? `<button type="button" class="text-button danger-text" data-delete-task="${esc(task.id)}">Удалить задачу</button>` : ""}</form>`;
}
function projectTaskRow(task) {
  const volume = task.type === "Количество" ? `${esc(task.amount || 0)} / ${esc(task.target || 0)} ${esc(task.unit)}` : esc(task.type || "Галочка");
  return `<button type="button" class="task-row project-task-row" data-task="${esc(task.id)}"><span class="task-state ${esc(task.status)}">${task.status === "done" ? icon("check") : ""}</span><span class="task-copy"><strong>${esc(task.name)}</strong><small>${esc(taskAssignee(task))}</small><small>${task.completedOn?"Выполнено "+date(task.completedOn):task.due ? "Завершить до " + date(task.due) : "Срок не задан"} · ${volume}</small></span><span class="task-tail">${status(task)}</span></button>`;
}
function projectStages(item, tasks) {
  const names = [...new Set([...(item.stages || []).map(stage => stage.name), ...tasks.map(task => task.stage)].filter(Boolean))];
  const groups = names.map(name => ({name,tasks:tasks.filter(task => task.stage === name)}));
  const unassigned = tasks.filter(task => !task.stage);
  if (unassigned.length) groups.push({name:"",tasks:unassigned});
  return '<div class="project-stages">' + (groups.map(group => {
    const done = group.tasks.filter(task => task.status === "done").length;
    return `<section class="project-stage"><header><div><h3>${esc(group.name || "Без этапа")}</h3><p>${group.tasks.length ? "Выполнено " + done + " из " + group.tasks.length : "Пока нет задач"}</p></div><button type="button" class="text-button" data-action="new-task" data-task-stage="${esc(group.name)}">${icon("plus")} Задача</button>${group.name ? `<button type="button" class="text-button danger-text" data-delete-stage="${esc(group.name)}" data-delete-project-id="${esc(item.id)}" aria-label="Удалить этап ${esc(group.name)}">${icon("close")}</button>` : ""}</header>${group.tasks.map(projectTaskRow).join("") || '<p class="project-stage-empty">Добавьте задачу, чтобы начать этот этап.</p>'}</section>`;
  }).join("") || '<div class="project-plan-empty"><h3>Составьте план работ</h3><p>Добавьте первую задачу. Если работ много, объедините их в этапы.</p></div>') +
    `<details class="stage-add"><summary>Добавить этап работ</summary><form id="stage-form" data-id="${esc(item.id)}"><label>Название этапа<input name="name" required maxlength="100" placeholder="Например, подготовка стен"></label><button type="submit" class="secondary">Добавить этап</button></form></details></div>`;
}
function mapPreview(item){
  const tasks=projectTasks(item.id);
  const task=tasks.find(t=>t.status==='doing') || tasks.find(t=>t.status!=='done');
  const members=[person(task?.assignee),person(item.manager),item.mapContractor,...tasks.map(t=>person(t.assignee)),...state.people.filter(m=>m.demoProject===item.id)].filter(Boolean);
  const contacts=[...new Map(members.map(m=>[m.id||m.name,m])).values()].map(m=>{
    const phone=String(m.phone||'').replace(/[ ()-]/g,'');
    const actions=/^\+?\d{10,15}$/.test(phone)?`<div class="map-contact-actions"><a href="sms:${phone}">Написать SMS</a><a href="tel:${phone}">Позвонить</a></div>`:'<small>Телефон не указан</small>';
    return `<div class="map-contact"><span class="map-initial" aria-hidden="true">${esc((m.name||"М").replace(/^Демо · /,"").slice(0,1))}</span><div><strong>${esc(m.name)}</strong>${actions}</div></div>`;
  }).join('');
  const done=tasks.filter(t=>t.status==='done').length;
  return {image:projectImage(item),body:`<header class="map-object-head">${projectImage(item)}<div><small>${esc(item.kind||'Объект')}</small><h2>${esc(item.name)}</h2><p>${esc(state.locations?.[item.id]?.address||item.place)}</p></div></header>
    <section class="map-work-status"><small>Этап · ${esc(task?.stage||item.phase||'Не указан')}</small><h3>${esc(task?.name||(tasks.length?'Все задачи завершены':'Задач пока нет'))}</h3>
    ${tasks.length?`<div><progress value="${done}" max="${tasks.length}"></progress><small>Готово ${done} из ${tasks.length}</small></div>`:''}</section>
    <section class="map-crew"><h3>Исполнители</h3>${contacts||'<p>Мастер пока не назначен</p>'}</section>`};

}
function projectTeam(item, workers, tasks) {
  const manager = projectManager(item.manager);
  const crew = workers.filter(id => id !== manager?.id);
  const row = id => {
    const member = person(id);
    const count = tasks.filter(task => task.assignee === id && task.status !== "done").length;
    const info = archive ? [item.price?"Самостоятельный подрядчик":member.role,id===state.viewer?"Вы":"",tasks.some(t=>t.assignee===id)?"Выполнено · "+tasks.filter(t=>t.assignee===id&&t.status==="done").length:""].filter(Boolean).join(" · ") : [projectRole(member,item.id), count ? taskCount(count) + " в работе" : "Нет активных задач"].filter(Boolean).join(" · ");
    const self=history.state?.noticeEntry && url.searchParams.get("member")===id && member?.demoProject===item.id;
    const identity = `<button class="person-detail-row${self?" role-confirmed":""}" data-person="${esc(id)}">${avatar(id)}<span><strong>${esc(member?.name || "Работник")}${self?" · Вы":""}</strong><small>${esc(info)}</small></span></button>`;
    const links = self ? "" : contactLinks(member);
    return links ? `<div class="project-member-contacts">${identity}${links}</div>` : identity;
  };
  return `${archive?`<p class="form-note">Заказчик · ${state.viewer==="sample-customer"?"Вы":esc(item.customer)}</p>`:""}<section class="project-lead">
    <h3>Ответственный за объект</h3>
    ${manager === projectOwner ? `<div class="person-detail-row">${avatar(manager.id)}<strong>${manager.name}</strong></div>` : manager ? row(manager.id) : '<p>Не назначен</p>'}
    ${!item.cloud ? `<details>
      <summary>${manager ? "Сменить" : "Назначить"} ответственного</summary>
      <form id="project-manager-form" data-id="${esc(item.id)}">
        <select name="manager" aria-label="Ответственный за объект">${managerOptions(item.manager)}</select>
        <button type="submit" class="primary">Сохранить</button>
      </form>
    </details>` : ""}
    ${!item.cloud && !state.people.length ? '<button class="text-button" data-action="new-person">Добавить работника</button>' : ""}
  </section>
  ${crew.length ? `<h3 class="project-crew-title">Исполнители · ${crew.length}</h3>${crew.map(row).join("")}` : ""}`;
}
function projectPanel(item) {
  const requested = new URLSearchParams(location.hash.split("?")[1] || "").get("tab");
  const tab = ["tasks","people","photos","documents"].includes(requested) ? requested : "tasks";
  const tasks = projectTasks(item.id), done = tasks.filter(task => task.status === "done").length;
  const workers = [...new Set([projectManager(item.manager)?.id, ...tasks.map(task => task.assignee), ...state.people.filter(m => m.demoProject === item.id).map(m => m.id)].filter(Boolean))];
  if(archive)workers.sort((a,b)=>state.people.indexOf(person(a))-state.people.indexOf(person(b)));
  const photos = tasks.flatMap(task => taskPhotos(task).map(file => ({task,file})));
  const documents = state.documents.filter(doc => doc.project === item.id);
  const tabs = [["tasks","Задачи",tasks.length],["people","Команда",workers.length],["photos","Фото",photos.length],["documents","Документы",documents.length]];
  let content = "";
  if (tab === "tasks") content = item.price && archive ? `<h3>Самостоятельный заказ</h3><p>Бюджет · ${money(item.budget)}</p><p>Согласовано · ${money(item.price)}</p><p>Срок · ${item.period}</p><p>План работ пока не составлен.</p>` : projectStages(item,tasks);
  if (tab === "people") content = projectTeam(item, workers, tasks);
  if (tab === "photos") content = '<div class="project-gallery">' + (photos.map(({task,file}) => `<button data-task="${esc(task.id)}"><img alt="Фотоотчёт задачи" loading="lazy" src="${esc(file.url)}"><span>${esc(task.name)}</span></button>`).join("") || empty("Фотографии появятся здесь после добавления фотоотчётов к задачам.")) + '</div>';
  if (tab === "documents") content = (archive && item.expenses?.length ? `<button class="archive-jump" data-expense-jump>Расходы и доплаты · ${item.expenses.length} ${icon("arrow")}</button>` : "") + documents.map(doc => `<button class="attention-row project-document-row" data-document="${esc(doc.id)}">${icon("file")}<span><strong>${esc(doc.name)}</strong><small>${esc(doc.kind)} · ${doc.status === "waiting" ? "Ожидается получение" : "Получен"}</small></span><span>Открыть</span></button>`).join("") + expensePanel(item);
  const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  const settings = `<button class="icon-button" aria-label="Настройки объекта" popovertarget="project-options">${icon("more")}</button>
    <div id="project-options" popover>
      <button class="text-button" data-edit-project="${esc(item.id)}">Название, сроки и этапы</button>
      <button class="text-button danger-text" data-delete-project="${esc(item.id)}">Удалить объект</button>
    </div>`;
  return panelHeader(item.name,archive?"":settings) + `<div class="detail-body project-workspace">
    <section class="project-detail-intro">
      ${projectImage(item)}
      ${archive?`<span data-address>${icon("map")}${esc(item.place)} · ${item.closed?"Объект закрыт":"В работе"}</span>`:`<button class="text-button" data-address="${esc(item.id)}">${icon("map")}${esc(state.locations?.[item.id]?.address || item.place || "Указать адрес на карте")}</button>`}
      <strong>${esc(item.phase || "План работ")}</strong>
      <div class="project-metrics">
        ${archive?`<span>${icon("calendar")}${item.closed?"Закрыт "+item.closed.split("-").reverse().join("."):item.period}</span>`:`<button type="button" class="project-due" aria-expanded="false" aria-controls="project-deadline" aria-label="${item.due ? "Изменить срок объекта, " + fullDate(item.due) : "Задать срок объекта"}">${icon("calendar")}<span>${item.due ? fullDate(item.due) : "Задать срок"}</span></button>`}
        <div class="project-progress"><b style="--done:${percent}%">${percent}%</b>${tasks.length ? "Выполнено " + done + " из " + tasks.length + (tasks.length === 1 ? " задачи" : " задач") : "Нет задач"}</div>
      </div>
      <form hidden id="project-deadline" data-id="${esc(item.id)}">
        <label>Срок завершения объекта<input type="date" name="due" required value="${validDue(item.due) || ""}"></label>
        <div>${item.due ? '<button class="text-button" type="button" data-clear-deadline>Убрать срок</button>' : ''}
          <button type="button" class="text-button" data-cancel-deadline>Отмена</button>
          <button type="submit" class="primary">Сохранить</button>
        </div>
      </form>
    </section>
    <div class="detail-tabs project-tabs" role="group" aria-label="Сведения об объекте">${tabs.map(([id,label,count]) => `<button type="button" data-project-tab-choice="${id}" data-id="${esc(item.id)}" aria-pressed="${tab === id}">${label}<span>${count}</span></button>`).join("")}</div>
    <section class="project-panel">${!archive && tab==='tasks'? `<details class="project-guide"><summary>${icon("book")} Справочник</summary><form id="add-guide-plan" data-id="${esc(item.id)}"><work-plan-picker data-kind="${esc(item.kind||'')}" data-terms="${esc(item.winningTerms||'')}"></work-plan-picker><button class="primary">Добавить в план</button></form></details>`:''}<div class="project-tab-content">${content}</div>${!archive && tab === "tasks" ? `<div class="project-actions">${primary("Добавить задачу","new-task")}</div>` : ""}</section>${item.legacy && !item.demo ? '<button class="text-button" data-legacy="' + esc(item.id) + '">Тендер и субподряд</button>' : ""}</div>`;
}
function archiveItems(doc){
  if(!doc.items)return "";
  return `<section class="expense-panel"><h3>Смета работ</h3>
    ${doc.items.map(i=>`<div class="expense-row"><span>${esc(i.name)}<small>${i.qty} ${esc(i.unit)}</small></span><b>${money(i.cost)}</b></div>`).join("")}
    <div class="expense-row"><strong>По договору</strong><b>${money(doc.base)}</b></div>
    <div class="expense-row"><span>Доплата</span><b>${money(doc.extra)}</b></div></section>`;
}
function archiveExpenses(item){
  if(item.price)return empty("Документов по заказу пока нет.");
  if(!item.expenses.length)return empty("Финансовые документы доступны руководителю, бригадиру и заказчику.");
  const purchases=item.expenses.filter(e=>e.state==="recorded").reduce((n,e)=>n+e.amount,0);
  const contract=state.documents.find(d=>d.project===item.id&&d.kind==="Договор");
  return `<section class="expense-panel"><h3>Расходы и доплаты</h3>
    ${item.expenses.slice().reverse().map(e=>{
      const proof=e.state==="approved"?"change":e.kind==="materials"&&e.purpose.startsWith("Арматура")?"purchase":"";
      const label={approved:"Согласовано",rejected:"Отклонено · в итог не входит",recorded:"Учтено"}[e.state];
      return `<details class="archive-cost"><summary><span>${esc(e.purpose)}<small>${label}</small></span><b>${money(e.amount)}</b>${icon("back")}</summary>
        <p>${esc({materials:"Материалы",delivery:"Доставка",extra:"Дополнительные работы"}[e.kind])} · ${fullDate(e.date)}</p>
        ${e.kind==="extra"?"<p>После ливня траншею затопило. Потребовались выезд и аренда помпы.</p>":""}
        ${proof?`<a href="../example/${proof}-test.png" target="_blank" rel="noopener"><img loading="lazy" src="../example/${proof}-test.png" alt="Открыть подтверждение расхода"></a>`:""}</details>`;
    }).join("")}
    <div class="expense-row"><span>Материалы и доставка</span><b>${money(purchases)}</b></div>
    <div class="expense-row"><span>Работы с доплатой</span><b>${money(contract.amount)}</b></div>
    <div class="expense-row"><strong>Всего</strong><b>${money(purchases+contract.amount)}</b></div>
    ${item.offers.length?`<details><summary>Предложения · ${item.offers.length}</summary>${item.offers.map(o=>`<h4>${esc(o.name)} ${o.name===person(item.manager).name?"· выбран":""}</h4><p>${money(o.price)} · ${esc(o.period)}</p><p>${esc(o.terms)}</p>`).join("")}</details>`:""}</section>`;
}
function expensePanel(item) {
  if(archive)return archiveExpenses(item);
  const rows = item.expenses || [];
  const total = rows.reduce((sum, row) => sum + row.cents, 0);
  return `<div class="expense-panel">
    <button type="button" class="secondary project-add-document" data-action="new-document">Добавить документ</button>
    <details class="expense-add"><summary>＋ Добавить расход</summary>
      <form id="expense-form" data-id="${esc(item.id)}">
        <label>Назначение<input name="purpose" required maxlength="120" placeholder="Например, доставка песка"></label>
        <label>Сумма, ₽<input name="amount" required inputmode="decimal" placeholder="0,00" maxlength="14"></label>
        ${inputFile("Фото · по желанию","photo","image/jpeg,image/png,image/webp")}
        <button type="submit" class="primary">Сохранить расход</button>
      </form>
    </details>
    ${rows.length ? `<div class="expense-row"><strong>Расходы</strong><b>${money(total/100)}</b></div>` : ""}
    ${rows.map(row => `<div class="expense-row"><span>${esc(row.purpose)}<small>${esc(row.date)}</small></span>
      <b>${money(row.cents/100)}</b>
      ${row.photo ? `<details><summary>Фото расхода</summary><img alt="Фото расхода" loading="lazy" ${row.photo.url.startsWith("idb:") ? `data-idb="${esc(row.photo.url)}"`:`src="${esc(storedAttachmentURL(row.photo))}"`}></details>` : ""}
    </div>`).join("")}
    <p class="form-note">${personalSync ? "Документы, оплаты и расходы синхронизируются с вашим аккаунтом." : "Документы, оплаты и расходы хранятся в этом браузере."}</p>
  </div>`;
}
function documentPanel(doc) {
  const item = project(doc.project), contract = doc.kind === "Договор";
  const amount = Number(doc.amount || 0), paid = Number(doc.paid || 0), remaining = Math.max(0,amount-paid);
  const payments = doc.payments || [];
  return panelHeader(doc.name) + `<div class="detail-body document-detail"><div class="document-detail-heading"><span>${esc(doc.kind)}</span><span class="status ${doc.status === "waiting" ? "review" : "done"}">${doc.status === "waiting" ? "Получение не подтверждено" : "Документ получен"}</span></div>
    <button type="button" class="document-project-link" data-project="${esc(doc.project)}">${icon("home")}<span><small>Объект</small><strong>${esc(item?.name || "Объект не найден")}</strong></span></button>
    <dl class="document-facts"><div><dt>Дата документа</dt><dd>${fullDate(doc.date)}</dd></div><div><dt>Файл</dt><dd>${documentFileLabel(doc)}</dd></div></dl>
    ${doc.status === "waiting" ? '<div class="document-receipt-prompt"><p>Когда получите документ, подтвердите это здесь. Статус получения не означает оплату.</p><button type="button" class="primary" data-receive="'+esc(doc.id)+'">Подтвердить получение</button></div>' : '<p class="document-received-note">'+(doc.file ? 'Получение подтверждено. Файл и учётная карточка доступны ниже.' : 'Получение подтверждено. Файл в эту карточку не прикреплён.')+'</p>'}
    ${archive ? attachment(doc.file)+archiveItems(doc) : `<section class="document-file-section"><h3>Файл документа</h3>${doc.file ? attachment(doc.file)+removePhotoButton('document',doc.id)+'<button type="button" class="secondary" data-share-file="'+esc(doc.id)+'">Поделиться файлом</button><details class="document-replace-file"><summary>Заменить файл</summary>' : '<p>Файл не добавлен. Прикрепите его, когда получите цифровую копию.</p>'}<form id="document-file-form" data-id="${esc(doc.id)}"><label>${doc.file ? "Новый файл документа" : "Файл документа"}<input name="file" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp"><small>PDF, JPG, PNG или WebP · до 5 МБ.</small></label><button type="submit" class="secondary">${doc.file ? "Заменить файл" : "Прикрепить файл"}</button></form>${doc.file ? '</details>' : ''}</section>`}
    ${contract ? `<section class="document-payments"><h3>Оплаты по договору</h3>${amount > 0 ? '<dl class="document-payment-totals"><div><dt>Сумма договора</dt><dd>'+money(amount)+'</dd></div><div><dt>Записано оплат</dt><dd>'+money(paid)+'</dd></div><div><dt>Осталось получить</dt><dd>'+money(remaining)+'</dd></div></dl>' : '<p>Сумма договора не указана. Оплаты можно записывать для договора с указанной суммой.</p>'}${amount > 0 && remaining > 0 ? '<button type="button" class="primary" data-payment="'+esc(doc.id)+'">Записать полученную оплату</button>' : amount > 0 ? '<p class="document-paid-note">Вся сумма договора отмечена полученной.</p>' : ''}<p class="form-note">Это ручной учёт. Запись не выполняет перевод и не подтверждает его в банке.</p><section class="payment-history"><h3>История записей об оплате</h3>${payments.map(payment=>'<article><div><strong>'+money(payment.amount)+'</strong><span>'+esc(payment.method)+'</span></div><p>Дата оплаты: '+fullDate(payment.date)+'</p>'+(payment.note?'<p>'+esc(payment.note)+'</p>':'')+attachment(payment.receipt)+removePhotoButton('receipt',doc.id,payment.id)+'</article>').join('') || '<p>Записей пока нет. Добавьте оплату, когда фактически её получите.</p>'}</section></section>` : ""}
    <details class="document-card-export"><summary>Учётная карточка</summary><p>Скачать текстовую запись для своего учёта. Это не файл договора и не подписанный документ.</p><button type="button" class="secondary" data-download="${esc(doc.id)}">Скачать учётную карточку · TXT</button></details>
    <p class="document-storage-note">${personalSync && item && !item.cloud ? "Карточка, файлы и записи об оплатах доступны только вашему аккаунту." : "Карточка, файлы и записи об оплатах хранятся только в этом браузере. Заказчик и другие устройства их не увидят."}</p></div>`;
}
function documentFileLabel(doc) {
  if(doc.agreement)return "Согласовано в Строй Болх";
  return doc.file ? "Файл прикреплён" : "Файл не прикреплён";
}
function syncDocumentFields(form) {
  if (form?.id !== "document-form") return;
  const label = form.querySelector("[data-contract-amount]");
  if (!label) return;
  const contract = form.elements.kind.value === "Договор";
  label.hidden = !contract;
  form.elements.amount.disabled = !contract;
}
document.addEventListener("change",event=>syncDocumentFields(event.target.form));
function newDocumentForm() {
  return panelHeader("Личный документ") + `<div class="detail-body document-compose"><form id="document-form"><label>Название документа<input name="name" required maxlength="120" placeholder="Например, договор на отделку"></label><div class="form-pair"><label>Объект<select name="project" aria-label="Объект" required>${options(state.projects,history.state?.localDocumentProject || projectFilter)}</select></label><label>Тип документа<select name="kind" aria-label="Тип документа"><option>Договор</option><option>Акт</option><option>Смета</option></select></label></div><div class="form-pair"><label>Дата документа<input type="date" name="date" required value="${crmToday()}"></label><label data-contract-amount>Сумма договора, ₽<input name="amount" type="number" min="0" max="1000000000" step="0.01" value="0"><small>Если сумма неизвестна, оставьте 0.</small></label></div><label>Файл документа · по желанию<input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp"><small>PDF, JPG, PNG или WebP · до 5 МБ.</small></label><p class="form-note">${personalSync ? "Для личных объектов записи синхронизируются. Для общих объектов личная запись останется в этом браузере." : "Запись останется только в этом браузере."} Для обмена используйте «Общие документы и оплаты» в карточке сделки.</p><div class="form-actions"><button type="submit" class="primary">Сохранить документ</button></div></form></div>`;
}
function measureProject() {
  const intro = detail.querySelector(".project-detail-intro");
  if (!intro) return;
  const heading = detail.querySelector(".detail-heading");
  detail.style.setProperty("--project-heading", heading.offsetHeight + "px");
  const gap = parseFloat(getComputedStyle(intro.parentElement).rowGap);
  const pinAt = intro.getBoundingClientRect().bottom + gap - heading.getBoundingClientRect().bottom + detail.scrollTop;
  detail.style.setProperty("--pinned-height", detail.clientHeight - heading.offsetHeight + pinAt + "px");
  return pinAt;
}
const projectSize = new ResizeObserver(measureProject);
function paintPanel() {
  if (crewPreview && history.state?.crewDemo && location.hash === "#crew-demo") return;
  projectSize.disconnect();
  releaseMap();
  revokeAttachmentURLs();
  const [route, param = ""] = location.hash.slice(1).split("=");
  let id;try{id=decodeURIComponent(param.split("?")[0]);}catch{notify("Ссылка на запись повреждена. Вернитесь к списку.");if(detail.open)detail.close();return;}
  if(archive && !["","project","task","person","document","journal-entry"].includes(route)){closePanel();return}
  if (openSharedProject(sharedRouteProject(route, id))) { if (detail.open) detail.close(); return; }
  let body = "";
  const locations=state.locations || {};
  const mappedProjects=state.projects.filter(item=>!projectFilter || item.id===projectFilter);
  if(route==="work-map"){
    body=panelHeader("Карта объектов")+'<div class="detail-body map-canvas"><div class="work-map" aria-label="Карта объектов"></div></div>';
  }
  if(route==="address" && project(id)){
    body=panelHeader("Адрес объекта")+`<div class="detail-body"><form id="address-form" data-id="${esc(id)}"><strong>${esc(project(id).name)}</strong><label>Адрес<input name="address" maxlength="240" placeholder="Город, улица, дом" value="${esc(locations[id]?.address||'')}"></label><p>Нажмите на карту в месте проведения работ.</p><div class="work-map" aria-label="Выбор точки"></div><small role="status">${locations[id]?.point?'Точка выбрана':''}</small><button class="primary">Сохранить адрес и точку</button><small>${personalSync && !project(id).cloud ? "Синхронизируется с вашим аккаунтом." : "Сохраняется в этом браузере."}</small></form></div>`;
  }
  if (route === "edit-task") {
    const task = state.tasks.find((item) => item.id === id);
    if (task)
      body =
        panelHeader("Изменить задачу") +
        '<div class="detail-body">' +
        taskForm(task) +
        "</div>";
  }
  if (route === "journal-entry") {const entry = state.journal.find(item => item.id === id);if(entry)body = journalEntryPanel(entry);}
  if (route === "new-task")
    body =
      panelHeader("Новая задача") +
      '<div class="detail-body">' +
      taskForm(view === "day" && dayTab === "plan" && !id ? {due:day} : {}, id) +
      "</div>";
  if (route === "project") {
    const item = project(id);
    if (item) body = projectPanel(item);
  }
  if (route === "document") {
    const doc = state.documents.find((item) => item.id === id);
    if (doc && !doc.agreement && (!isAgreement(doc.project) || project(doc.project))) body = documentPanel(doc);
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
      '<p class="form-note">' + (personalSync ? "Работник сохранится в вашем аккаунте для личных задач." : "Работник сохранится в этом браузере для локальных задач.") + ' Это не приглашение в аккаунт Строй Болх.</p><div class="form-actions"><button class="primary">Добавить работника</button></div></form></div>';
  if (route === "new-project")
    body =
      panelHeader("Новый объект") +
      '<div class="detail-body"><form id="project-form"><label>Название<input name="name" required maxlength="90" placeholder="Например, отделка дома"></label><label>Город или село<input name="place" required maxlength="90"></label><label>Срок<input name="due" type="date" required value="' +
      crmToday() +
      '"></label><label>Ответственный<select name="manager" aria-label="Ответственный">' +
      managerOptions("") +
      '</select></label><div class="form-actions"><button class="primary">Создать объект</button></div></form></div>';
  if (route === "reset")
    body =
      panelHeader("Сбросить тестовые объекты?") +
      '<div class="detail-body"><p>Будут восстановлены только тестовые объекты с их задачами и документами. Ваши отдельные локальные объекты останутся.</p><div class="form-actions"><button class="secondary" data-close-panel>Отмена</button><button class="primary" data-reset-confirm>Сбросить демо</button></div></div>';
  if (["delete-task","delete-stage","delete-project"].includes(route)) body = deletionPanel(route.slice(7),id);
  if (route === "remove-photo") body=removePhotoPanel(id);
  if (route === "invite-person") body=invitePersonPanel();
  body = extendPanel(route, id, body);
  if (route === "new-task" && state.projects.length && state.projects.every(item => item.cloud)) {
    body = panelHeader("Выберите объект для задачи") + '<div class="detail-body shared-task-choices"><p class="form-note">На общем объекте задачи добавляют в план работ — их прогресс виден заказчику. Выберите объект, затем добавьте задачу в нужный этап.</p>' + state.projects.map(item => '<button type="button" class="secondary shared-task-choice" data-project="' + esc(item.id) + '"><strong>' + esc(item.name) + '</strong><small>Открыть план работ</small></button>').join("") + '</div>';
  }
  if (["new-task","new-document","new-journal"].includes(route) && !state.projects.length) {
    body=panelHeader(route==="new-task"?"Новая задача":route==="new-document"?"Добавить документ":"Запись в журнал")+
      '<div class="detail-body"><p>Сначала создайте объект, чтобы связать с ним задачи, документы и отчёты.</p><button type="button" class="primary" data-action="new-project">Создать объект</button></div>';
  }
  if (memberOnly && (["new-project","invite-person","new-person"].includes(route) ||
      (!state.projects.length && ["new-task","new-document","new-journal"].includes(route)))) {
    body=panelHeader("Работа в команде")+'<div class="detail-body"><p>Для участия в объекте откройте личную ссылку от руководителя.</p></div>';
  }
  if (!body && route && !["reset"].includes(route)) body=panelHeader("Запись не найдена")+'<div class="detail-body"><p>Эта запись больше недоступна. Вернитесь к списку и выберите другую.</p><button type="button" class="secondary" data-close-panel>К списку</button></div>';
  detail.dataset.presentation = ["status", "payment"].includes(route)
    ? "sheet"
    : "page";
  detail.dataset.route = route;
  if (body) {
    detail.innerHTML = body;
    if(archive){
      detail.querySelectorAll("#project-deadline,.project-stage header button,.stage-add,.project-lead details,.member-main-actions,.member-active,.member-local-note,.member-phone-empty,.photo-picker,.remove-shot,.task-secondary-actions,.task-discussion,[data-edit-task],.document-storage-note,.document-received-note,.document-card-export,.document-payments .form-note").forEach(el=>el.remove());
      const statusButton=detail.querySelector(".task-change");
      if(statusButton)statusButton.replaceWith(statusButton.firstElementChild);
      const completed=detail.querySelector(".completed-tasks");
      if(completed)completed.open=true;
    }
    hydrateFiles();
    detail.querySelectorAll("form").forEach(form => {syncTaskFields(form);syncDocumentFields(form);});
    enhanceSelects(detail);
    if (!memberOnly && personalSync && route==="new-project") {
      const local=detail.querySelector("#project-form");
      local.insertAdjacentHTML("beforebegin",`
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px" data-project-modes>
          <button type="button" class="primary" aria-pressed="true">Для команды</button>
          <button type="button" class="secondary" aria-pressed="false">Личный</button>
        </div>
        <form id="company-project-form">
          <p class="form-note">Вы руководите объектом. После создания пригласите сотрудников по ссылке. Тендер не публикуется.</p>
          <label>Название<input name="name" required maxlength="90" placeholder="Например, дом 120 м²"></label>
          <label>Город или село<input name="place" list="crm-places" required maxlength="90"></label>
          <label>Первый этап<input name="stage" required maxlength="90" value="Подготовка"></label>
          <label>Срок объекта · по желанию<input name="due" type="date"></label>
          <button class="primary" type="submit">Создать объект</button>
        </form>`);
      local.insertAdjacentHTML("afterbegin",'<p class="form-note">Только для вашего учёта. Приглашать сотрудников в личный объект нельзя.</p>');
      const company=detail.querySelector("#company-project-form");
      const buttons=detail.querySelectorAll("[data-project-modes] button");
      function chooseMode(index) {
        local.style.display=index===0?"none":"";
        company.style.display=index!==0?"none":"";
        buttons.forEach((b,i)=>{ b.className=i===index?"primary":"secondary"; b.setAttribute("aria-pressed",String(i===index)); });
      }
      buttons.forEach((b,i)=>b.onclick=()=>chooseMode(i));
      chooseMode(0);
    }
    const inviteForm = detail.querySelector("#team-invite-form");
    if (inviteForm) bindInvitation(inviteForm);
    if (!detail.open) detail.showModal();
    else detail.querySelector("#detail-title").focus({ preventScroll: true });
    if (detail.querySelector(".project-detail-intro")) {
      measureProject();
      projectSize.observe(detail);
      projectSize.observe(detail.querySelector(".detail-heading"));
      projectSize.observe(detail.querySelector(".project-detail-intro"));
    }
    const map=detail.querySelector('.work-map');
    if(map)drawWorkMap(map,route==='address'?[project(id)]:mappedProjects,locations,route==='address'?{id,form:detail.querySelector('form')}:null,id=>openPanel('project',id),mapPreview);
    detail.querySelector("[data-delete-cancel]")?.focus({preventScroll:true});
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
function commitChange(message, savedItem = null) {
  if (!saveState()) {
    state = readState();
    return false;
  }
  const scroll = window.scrollY;
  const returnsToPrevious = Boolean(history.state?.conceptPanel);
  let selector = "";
  if (returnsToPrevious) pendingSavedItem = savedItem;
  else selector = revealSavedItem(savedItem);
  render();
  window.scrollTo(0, scroll);
  closePanel();
  if (selector) {focusSavedItem(selector);remember();}
  notify(message);
  return true;
}
document.addEventListener("input",event=>{if(["target","type","status"].includes(event.target.name))syncTaskFields(event.target.form);});
document.addEventListener("change", (event) => {
  if (event.target.matches("[data-shots]")) { saveShots(event.target); return; }
  syncTaskFields(event.target.form);
  if (event.target.name === "upload" && event.target.form?.id === "task-form") event.target.previewPending = previewTaskPhoto(event.target);
  if (event.target.name === "task" && ["assign-form","assign-inline-form"].includes(event.target.form?.id)) syncAssignmentFields(event.target.form);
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
  if(archive && event.target.id==="archive-role"){
    parent.postMessage({type:"archive-role",id:event.target.value},location.origin);
    return;
  }
  if (event.target.id === "project-filter") {
    projectFilter = event.target.value;
    event.target.closest("details").querySelector("summary").innerHTML = scopeSummary();
    renderContent();
    remember();
  }
});
document.addEventListener("click", (event) => {
  if (event.target.id === "plan-date") {try {event.target.showPicker?.();} catch {} return;}
  const button = event.target.closest("button");
  if (!button) return;
  if (crewPreview && button.hasAttribute("data-show-crew")) {
    remember(button);
    crewPreview.choose(nav.findIndex(([key]) => key === view));
    return;
  }
  if (button.hasAttribute("data-close-panel")) {
    closePanel();
    return;
  }
  if (button.hasAttribute("data-clear-task-photo")) {
    const input = button.closest("form").elements.upload;
    input.value = ""; input.previewPending = previewTaskPhoto(input); input.focus({preventScroll:true}); return;
  }
  if (extraClick(button)) return;
  if (button.dataset.view) {
    remember();
    view = button.dataset.view;
    query = "";
    history.pushState(
      { crm: snapshot(), ...(archive ? {archiveIndex:++archiveIndex} : {}) },
      "",
      location.pathname + location.search,
    );
    render();
    window.scrollTo(0, 0);
    remember();
    return;
  }
  if (button.dataset.board) {
    const id = button.dataset.board;
    const open = !expandedStatuses.has(id);
    if (open) expandedStatuses.add(id);
    else expandedStatuses.delete(id);
    button.setAttribute("aria-expanded", String(open));
    document.getElementById("group-" + id).hidden = !open;
    remember();
    return;
  }
  if (button.dataset.teamMode) {
    teamMode = button.dataset.teamMode;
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
  if(button.dataset.address){openPanel('address',button.dataset.address,button);return;}
  if (button.hasAttribute("data-clear-deadline")) {
    saveProjectDeadline(button.form, "");
    return;
  }
  if (button.matches(".project-due, [data-cancel-deadline]")) {
    const form = detail.querySelector("#project-deadline");
    const trigger = detail.querySelector(".project-due");
    form.hidden = !form.hidden;
    trigger.setAttribute("aria-expanded", String(!form.hidden));
    if (form.hidden) {
      form.reset();
      trigger.focus({preventScroll:true});
    } else {
      const field = form.elements.due;
      field.focus({preventScroll:true});
      try { field.showPicker?.(); } catch { /* The date field stays available. */ }
    }
    return;
  }
  if(button.hasAttribute("data-expense-jump")){
    const summary=detail.querySelector(".archive-cost summary");
    summary?.focus({preventScroll:true});
    summary?.scrollIntoView({block:"center"});
    return;
  }
  if (button.dataset.projectTabChoice) {
    const tabs = button.closest(".project-tabs");
    const pinned = tabs.getBoundingClientRect().top <= detail.querySelector(".detail-heading").getBoundingClientRect().bottom + 1;
    const previousScroll = detail.scrollTop;
    history.replaceState(
      history.state,
      "",
      "#project=" +
        button.dataset.id +
        "?tab=" +
        button.dataset.projectTabChoice,
    );
    paintPanel();
    const workspace = detail.querySelector(".project-workspace");
    if (pinned) workspace.classList.add("keep-tabs");
    detail.scrollTop = pinned ? measureProject() : previousScroll;
    workspace.querySelector('[aria-pressed="true"][data-project-tab-choice]').focus({preventScroll:true});
    return;
  }
  if (button.dataset.task) {
    openPanel("task", button.dataset.task, button);
    return;
  }
  if (button.dataset.document) {
    const doc=state.documents.find(d=>d.id===button.dataset.document);
    if(doc?.agreement){
      remember(button);
      parent.postMessage({type:"belkhi-crm-legacy",id:doc.project,document:true},location.origin);
      return;
    }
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
        "Строй Болх · Учётная карточка\n\n" +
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
    anchor.download = "Строй Болх — " + doc.name + ".txt";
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
function saveProjectDeadline(form, due) {
  const item = project(form.dataset.id);
  if (!item || item.cloud) return;
  if (due === null) return notify("Проверьте дату.");
  const previous = item.due;
  item.due = due;
  if (!saveState()) { item.due = previous; return; }
  renderContent();
  paintPanel();
  detail.querySelector(".project-due").focus({preventScroll:true});
  notify(!due ? "Срок объекта убран." : "Срок объекта сохранён.");
}
function appendPlanTasks(projectId,plan) {
  for (const stage of plan) for (const task of stage.tasks) {
    state.tasks.push({...task,project:projectId,stage:stage.name,status:"planned",note:"",time:""});
  }
}
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.closest(".cr-preview,.crew-contact-sheet")) return;
  if (form.id === "project-deadline") {
    saveProjectDeadline(form, validDue(form.elements.due.value));
    return;
  }
  if(form.dataset.saving === "1" || !form.reportValidity())return;
  const data = Object.fromEntries(new FormData(form));
  if (form.matches(".quick-date")) {
    const task = state.tasks.find(t => t.id === form.dataset.id);
    if (!task || task.status === "done" || openSharedProject(task.project)) return;
    if (!validDue(data.due)) return notify("Проверьте дату.");
    task.due = data.due;
    addLog("Срок задачи · " + task.name + " · " + date(task.due), task.project);
    if (!saveState()) { state = readState(); return; }
    day = task.due;
    renderContent();
    remember();
    const row = document.querySelector('.schedule-row[data-task="' + CSS.escape(task.id) + '"]');
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:"center"});
    notify("Срок сохранён · " + fullDate(day));
    return;
  }
  if (openSharedProject(sharedFormProject(form, data))) return;
  form.dataset.saving="1";form.dataset.submitRoute=location.hash;
  const submit=event.submitter || form.querySelector('button[type="submit"],button.primary');
  if(submit)submit.disabled=true;
  try {
  const id = crypto.randomUUID();
  const name = String(data.name || "").trim();
  if(form.elements.name && !name){notify(form.id === "person-form" ? "Укажите имя работника." : form.id === "journal-form" ? "Опишите, что сделано." : "Введите название, а не только пробелы.");return;}
  if(form.id==="person-form" && !String(data.role||"").trim()){notify("Укажите специальность работника.");return;}
  if(["task-form","document-form","journal-form"].includes(form.id) && !project(data.project)){notify("Сначала выберите существующий объект.");return;}
  for(const key of ["due","date"]){if(data[key] && !validDue(data[key])){notify("Укажите существующую дату.");return;}}
  if(["document-form","project-form","edit-project-form"].includes(form.id) && (!Number.isFinite(Number(data.amount??data.budget??0)) || Number(data.amount??data.budget??0)<0)){notify("Укажите корректную сумму.");return;}
  if(form.id==="company-project-form"){
    const city=data.place.trim(),stage=data.stage.trim();
    if(!city||!stage)return notify("Укажите населённый пункт и первый этап.");
    await requestTeam("belkhi-company-create",{title:name,city,stage,due:data.due});
    if(formStillActive(form))notify("Не удалось подтвердить создание. Проверьте подключение и список объектов.");
    return;
  }
  if(form.id==='address-form'){
    const item=project(form.dataset.id);
    if(!item)return;
    const point=form.dataset.point?JSON.parse(form.dataset.point):state.locations?.[item.id]?.point;
    if(!point){notify('Укажите точку на карте.');return;}
    state.locations ||= {};
    state.locations[item.id]={address:data.address.trim(),point};
    commitChange("Адрес объекта сохранён.");
    return;
  }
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
    const picker=form.querySelector("work-plan-picker");
    const plan=picker.plan;
    state.projects.push({
      kind:picker.querySelector("select").value,
      id,
      name,
      place: String(data.place || "").trim(),
      due: data.due,
      manager: data.manager,
      image: "site",
      phase: plan[0]?.name || "Подготовка",
      budget: Number(data.budget) || 0,
      stages: plan.map(({id,name})=>({id,name})).concat(String(data.stages || (plan.length ? "" : "Подготовка"))
        .split("\n")
        .map((name) => ({ id: crypto.randomUUID(), name: name.trim() }))
        .filter((s) => s.name)),
    });
    appendPlanTasks(id,plan);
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
  if (!archive && event.key === storageKey && !detail.open) {
    state=readState();
    render();
  }
});
// Upgrade only the built-in local sample. Preserve edits and existing task progress.
function seedDemoCrew(jobs) {
  if (scope !== "workspace" || state.demoEnrichmentVersion !== 1 || jobs.some(job => job.cloud)) return;
  const samples = jobs.filter(job => job.demo && job.id.startsWith("crm-demo-")).map(job => project(job.id)).filter(item => item?.demo && !item.cloud);
  const flat = samples.find(item => item.id.endsWith("-finish"));
  const house = samples.find(item => flat?.id === item.id + "-finish");
  if (!flat || !house) return;
  const ids = {};
  for (const [key,[name,role,initials]] of Object.entries(demoPortraits)) {
    const id = "crm-demo-person-" + key;
    const existing = person(id);
    if (existing && !existing.demoPortrait && existing.name !== "Демо · " + role && existing.name !== name) continue;
    if (existing?.demoPortrait) { ids[key] = id; continue; }
    const worker = existing || {id};
    Object.assign(worker,{name,role,initials,demoPortrait:key,demoProject:["finish","paint"].includes(key) ? flat.id : house.id});
    ids[key] = id;
    if (!existing) {
      const before = state.people.findIndex(m => m.id === "crm-demo-person-concrete");
      if (key === "paint" && before >= 0) state.people.splice(before,0,worker);
      else state.people.push(worker);
    }
  }
  for (const [item,key,slug,name,stage] of [
    [flat,"finish","skirting","Установить плинтусы","Чистовая отделка"],
    [flat,"paint","ceiling","Покрасить потолок","Чистовая отделка"],
    [house,"concrete","forms","Собрать опалубку","Фундамент"]
  ]) {
    const id = item.id + "/" + slug;
    if (!ids[key] || state.tasks.some(t => t.id === id) || !item.stages.some(s => s.name === stage)) continue;
    state.tasks.push({id,name,project:item.id,stage,assignee:ids[key],status:"planned",type:"Галочка",due:"",time:"",comments:[],checklist:[]});
  }
  state.demoEnrichmentVersion = 2;
}
function applyWorkspaceInput(input) {
  canInviteTeam=input.canInviteTeam===true;
  teamInvitations=Array.isArray(input.teamInvitations)?input.teamInvitations.filter(item=>item && typeof item.id==="string" && ["pending","accepted","declined","revoked"].includes(item.status)):[];
  const saved = localStorage.getItem(storageKey);
  if (!saved) state = {version: 1, projects: [], people: [], tasks: [], documents: [], journal: []};
  state=withoutAgreements(state);
  state.offers = Array.isArray(input.offers) ? input.offers : [];
  state.imported ||= [];
  // Employee copies are never an offline authority for access to shared work.
  const teamProjects=new Set((input.jobs || []).filter(item=>item.teamAccess===true).map(item=>item.id));
  const revokedTeamIds=new Set(state.projects.filter(item=>item.teamAccess && (input.authoritativeTeamProjects!==true || !teamProjects.has(item.id))).map(item=>item.id));
  if(revokedTeamIds.size){
    state.projects=state.projects.filter(item=>!revokedTeamIds.has(item.id));
    state.tasks=state.tasks.filter(item=>!revokedTeamIds.has(item.project));
    state.journal=state.journal.filter(item=>!revokedTeamIds.has(item.project));
  }
  const deletedIds = new Set((Array.isArray(input.deletedProjectIds) ? input.deletedProjectIds : []).filter(id=>typeof id === "string" && id.length<=200));
  if (deletedIds.size) {
    state.projects=state.projects.filter(item=>item.cloud || !deletedIds.has(item.id));
    const retained = new Set(state.projects.map(item=>item.id));
    state.tasks=state.tasks.filter(item=>!deletedIds.has(item.project) || retained.has(item.project));
    state.documents=state.documents.filter(item=>!deletedIds.has(item.project) || retained.has(item.project));
    state.journal=state.journal.filter(item=>!deletedIds.has(item.project) || retained.has(item.project));
    for (const id of deletedIds)if(!state.imported.includes(id))state.imported.push(id);
  }
  state.people=state.people.filter(member=>!member.serverMember);
  for(const member of input.serverPeople || []){
    if(!member || typeof member.id!=="string" || typeof member.name!=="string")continue;
    state.people=state.people.filter(existing=>existing.id!==member.id);
    state.people.push({...member,serverMember:true,role:member.job || "Сотрудник команды",initials:member.name.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase(),color:"green"});
  }
  for (const member of input.people || [])
    if (!state.people.some((p) => p.id === member.id))
      state.people.push({
        ...member, role: member.job,
        initials: String(member.name || "").split(/\s+/).map(x => x[0]).slice(0, 2).join(""),
        color: "green"
      });
  for (const item of input.jobs || []) {
    if(item.teamAccess && input.authoritativeTeamProjects!==true)continue;
    if (!item.cloud && state.imported.includes(item.id)) {
      const existing = project(item.id);
      if (existing) {existing.thumbnailUrl = safeThumbnail(item.thumbnailUrl); existing.mapContractor=item.mapContractor; existing.winningTerms=item.winningTerms||"";}
      continue;
    }
    if (!item.agreement && !state.imported.includes(item.id)) state.imported.push(item.id);
    const phases = Array.isArray(item.plan) ? item.plan : [];
    const currentPhase = phases.find(stage => !stage.tasks?.length || stage.tasks.some(task => !task.done));
    const next = {
      id: item.id,
      name: item.title || String(item.kind || "Объект").replace(/^Демо · /, ""),
      mapContractor:item.mapContractor, winningTerms:item.winningTerms || "", kind: item.kind || "", place: item.district || "",
      image: item.photo || (item.cloud ? "" : "site"),
      thumbnailUrl: safeThumbnail(item.thumbnailUrl), manager: "",
      due: validDue(item.dealLabel?.due||item.due), closed:validDue(item.dealLabel?.closedOn),
      phase: item.cloud ? currentPhase?.name || (phases.length ? "План выполнен" : "План ещё не создан") : phases.find(x => x.tasks?.some(t => !t.done))?.name || "Подготовка",
      budget: Number(item.cloud ? item.bids?.find(bid => bid.id === item.winner)?.price || item.budget : item.budget) || 0, legacy: true, cloud: !!item.cloud, demo: !!item.demo,
      internal:item.internal===true, projectSkill:item.projectSkill, dealLabel:item.dealLabel, projectRevision: item.projectRevision, canInviteTeam: item.canInviteTeam === true, teamAccess: item.teamAccess === true,
      stages: phases.map(stage => ({id: stage.id, name: stage.name}))
    };
    if (item.agreement) {
      next.manager=phases[0].tasks[0].assignee;
      for(const kind of ["Договор","Смета"])state.documents.push({
        id:item.id+"/"+kind,project:item.id,agreement:true,kind,name:kind+" № "+item.agreement.slice(0,8).toUpperCase(),
        status:"received",date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(item.created),amount:item.budget,paid:0
      });
      state.projects.unshift(next);
    } else if (item.cloud) {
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
          amount: Number(task.count) || 0, time: task.time || ""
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
  seedDemoCrew(input.jobs || []);
  if (scope === "workspace" && !state.demoTaskStatusVersion) {
    for (const task of state.tasks) {
      if (project(task.project)?.demo && task.type === "Количество" && task.status === "planned" && Number(task.amount) > 0) task.status = "doing";
    }
    state.demoTaskStatusVersion = 1;
  }
  locateDemoProjects(state);
  state.imported = [...new Set(state.imported)];
  saveState();
}
async function initializeWorkspace() {
  if (window.parent === window) return;
  let initialized = false;
  const input = await new Promise(resolve => {
    window.addEventListener("message", function receive(e) {
      if (e.source !== parent || e.origin !== location.origin || e.data?.type !== "belkhi-crm-init") return;
      if (initialized && archive) return;
      if (!initialized) {initialized = true; resolve({...e.data, port:e.ports[0]}); return;}
      applyWorkspaceInput(e.data);
      render();
      paintPanel();
    });
    parent.postMessage({type: "belkhi-crm-ready"}, location.origin);
  });
  if(input.archive && input.archive.viewer===scope && scope.startsWith("sample-")){
    archive=true;
    archiveIndex=history.state?.archiveIndex || 0;
    state=input.archive;
    expandedStatuses=new Set(["done"]);
    document.body.classList.add("archive");
    return;
  }
  if (input.port && scope.startsWith("workspace/")) {
    personalSync = createPersonalSync({
      port: input.port, storageKey, files: documentFiles, getState: () => state,
      idle: () => !detail.open && !document.querySelector("dialog[open], input:focus, textarea:focus, select:focus"),
      apply(next) {
        const previous = state;
        state = next;
        if (!saveState(true)) { state = previous; throw Error("storage"); }
        if (projectFilter && !project(projectFilter)) projectFilter = "";
        render();
      },
    });
  }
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
async function readFile(file, imagesOnly = false, store = false) {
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
  if(store)return documentFiles.write(file);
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
async function localAttachmentURL(key) {
  if(!attachmentURLs.has(key)){
    const blob=await documentFiles.read(key);
    if(!attachmentURLs.has(key))attachmentURLs.set(key,URL.createObjectURL(blob));
  }
  return attachmentURLs.get(key);
}
function hydrateFiles(){
  detail.querySelectorAll("[data-idb]").forEach(async node=>{
    try{
      const url=await localAttachmentURL(node.dataset.idb);
      if(!node.isConnected)return;
      if(node.tagName==="IMG")node.src=url;
      else {
        for(const link of node.querySelectorAll("a"))link.href=url;
        node.hidden=false;
      }
    }catch{node.replaceWith(personalSync ? "Файл недоступен. Проверьте подключение и откройте карточку заново." : "Файл недоступен в этом браузере.");}
  });
}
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
  const key=file?.url?.startsWith("idb:")?file.url:"";
  if(key)return '<div class="form-actions" data-idb="'+esc(key)+'" hidden><a class="secondary file-link" target="_blank" rel="noopener">Открыть · '+esc(file.name)+'</a><a class="secondary file-link" download="'+esc(file.name)+'">Скачать файл</a></div>';
  const url=archive && /^\.\.\/example\/[a-z]+-test\.pdf$/.test(file?.url) ? file.url : storedAttachmentURL(file);
  return url ? '<div class="form-actions"><a class="secondary file-link" href="'+esc(url)+'" target="_blank" rel="noopener">Открыть · '+esc(file.name)+
    '</a><a class="secondary file-link" href="'+esc(url)+'" download="'+esc(file.name)+'">Скачать файл</a></div>' : "";
}
detail.addEventListener("toggle", event => {
  const panel = event.target;
  if (panel.open && panel.matches(".task-report-panel,.task-discussion,.task-photo-fold,.task-advanced") &&
      panel.querySelector("summary")?.matches(":focus")) {
    panel.scrollIntoView({block:"nearest"});
  }
}, true);
function taskReportForm(t) {
  if (t.status === "done") return '<section class="task-completed" role="status">' + icon("check") + '<span><strong>Задача выполнена</strong>' + (t.textReport ? '<p>' + esc(t.textReport) + '</p>' : '') + '</span></section>';
  const quantity = t.type === "Количество";
  const remaining = quantity ? Math.max(0,Number(t.target) - Number(t.amount || 0)) : 0;
  const title = quantity ? "Добавить выполненный объём" : t.type === "Фото" ? "Добавить фото результата" : t.type === "Текст" ? "Описать результат работы" : "Завершить задачу";
  const input = quantity && remaining === 0 ? '<p class="task-report-hint">Плановый объём уже выполнен. Подтвердите завершение задачи.</p>' : quantity ? '<label>Сделано за этот раз, ' + esc(t.unit) + '<input name="reportAmount" type="number" min="0.000001" step="any" max="' + remaining + '" required inputmode="decimal" placeholder="Например, 10"></label>' :
    t.type === "Текст" ? '<label>Что выполнено<textarea name="reportText" rows="3" required maxlength="1000" placeholder="Кратко опишите результат">' + esc(t.textReport || '') + '</textarea></label>' :
    t.type === "Фото" ? '<label>Фото выполненной работы<input name="reportPhoto" multiple type="file" accept="image/jpeg,image/png,image/webp" ' + (!t.upload && !t.photo ? "required" : "") + '></label>' : '<p class="task-report-hint">Подтвердите, что работа выполнена.</p>';
  const button = quantity && remaining === 0 ? "Завершить задачу" : quantity ? "Записать объём" : t.type === "Фото" ? "Сохранить фото и завершить" : t.type === "Текст" ? "Сохранить отчёт и завершить" : "Отметить выполненной";
  const direct = t.type === "Галочка" || (quantity && !remaining);
  const start = direct ? '<section class="task-report-panel">' :
    '<details class="task-report-panel"><summary>Добавить отчёт</summary><h3>' + title + '</h3>';
  return start + (quantity ? '<p class="task-report-hint">Осталось выполнить: <b>' + remaining + ' ' + esc(t.unit) + '</b></p>' : '') +
    '<form id="task-report-form" class="' + (quantity ? 'task-report-quantity' : '') + '" data-id="' + esc(t.id) + '">' + input + '<button type="submit" class="primary">' + button + '</button></form>' + (direct ? '</section>' : '</details>');
}
function taskDetail(t) {
  const quantity = t.type === "Количество";
  const fact = (symbol,label,value) => `<div>${icon(symbol)}<dt>${label}</dt><dd>${esc(value)}</dd></div>`;
  return panelHeader("Задача") +
    `<div class="detail-body task-detail task-focus">
    <div class="task-headline"><h3 class="task-title">${esc(t.name)}</h3>
      <button class="icon-button" aria-label="Изменить задачу" data-edit-task="${esc(t.id)}">${icon("pencil")}</button>
      <button class="task-change" aria-label="Изменить статус" data-status-task="${esc(t.id)}">${status(t)}</button>
    </div>
    <dl class="task-grid">
      <div>${icon("home")}<dt>Объект</dt><dd><button class="task-project-link" data-project="${esc(t.project)}">${esc(project(t.project)?.name)}</button></dd></div>
      ${fact("layers","Этап",t.stage || "Без этапа")}
      ${fact("people","Исполнитель",taskAssignee(t))}
      ${fact("calendar","Срок",[t.due ? fullDate(t.due) : "",t.time].filter(Boolean).join(" · ") || "Не задан")}
      ${fact("check","Подтверждение",t.type)}
      ${quantity ? fact("board","План",t.target+" "+t.unit) : fact("board","Приоритет",t.priority || "Обычный")}
    </dl>
    ${quantity ? `<div class="quantity-detail"><strong>Прогресс</strong><span><b>${t.amount || 0} из ${t.target} ${esc(t.unit)}</b><b>${Math.round(100*(t.amount || 0)/t.target)}%</b></span><progress aria-label="Выполненный объём" value="${t.amount || 0}" max="${t.target}"></progress></div>` : ""}
    ${t.note ? `<section class="task-instructions"><h3>Что нужно сделать</h3><p class="task-note">${esc(t.note)}</p></section>` : ""}
    ${(t.checklist || []).length ? `<section class="detail-section"><h3>Проверить перед завершением · ${t.checklist.filter(c => c.done).length} из ${t.checklist.length}</h3><div class="checklist-items">${t.checklist.map((c, i) => `<label><input type="checkbox" data-task-check="${esc(t.id)}" data-index="${i}" ${c.done ? "checked" : ""}>${esc(c.text)}</label>`).join("")}</div></section>` : ""}
    ${taskGallery(t)}
    <details class="detail-section task-discussion"><summary>Комментарии${t.comments?.length ? " · " + t.comments.length : ""}</summary><div class="task-comments">${(t.comments || []).map(c => `<p>${esc(c.text)}<small>${esc(c.at)}</small></p>`).join("")}</div><form id="comment-form" data-id="${esc(t.id)}" class="comment-entry"><label><span class="sr-only">Комментарий</span><input name="comment" required maxlength="1000" placeholder="Написать комментарий"></label><button class="icon-button" aria-label="Отправить комментарий">${icon("arrow")}</button></form></details>
    ${taskReportForm(t)}
    <div class="task-secondary-actions"><button class="text-button" data-status-task="${esc(t.id)}">Изменить статус</button><button type="button" class="text-button danger-text" data-delete-task="${esc(t.id)}">Удалить задачу</button></div></div>`;
}
function workerForm(member = {}) {
  const editing = Boolean(member.id);
  return panelHeader(editing ? "Изменить работника" : "Добавить работника") + '<div class="detail-body person-editor"><form id="person-form"' + (editing ? ' data-id="' + esc(member.id) + '"' : "") + '><p class="form-note">Запись нужна для назначения задач. Человек не получит приглашение или уведомление.</p><label>Имя и фамилия<input name="name" required maxlength="100" autocomplete="name" value="' + esc(member.name) + '" placeholder="Как обращаться к работнику"></label><label>Специальность<input name="role" required maxlength="100" value="' + esc(member.role) + '" placeholder="Например, отделочник"></label><label>Телефон · необязательно<input name="phone" type="tel" maxlength="25" inputmode="tel" autocomplete="tel" value="' + esc(member.phone) + '" placeholder="+7 999 123-45-67"></label>' + inputFile("Фото работника · необязательно","photo","image/jpeg,image/png,image/webp") +
    (member.photo?.url && /^data:image\/(jpeg|png|webp);base64,/.test(member.photo.url) ? '<img class="worker-form-photo" src="' + esc(member.photo.url) + '" alt="Сохранённое фото работника">' : "") + removePhotoButton('worker',member.id) + '<div class="form-actions"><button class="primary" type="submit">' + (editing ? "Сохранить изменения" : "Добавить работника") + '</button></div></form></div>';
}
function enhanceSelects(container) {
  enhanceNativeSelects(container, decoratePicker);
}
function decoratePicker(select, option, text, control) {
  control.removeAttribute("aria-description");
  if (!option?.value) return;
  const inMenu = control.getAttribute("role") === "option";
  if (select.name === "assignee" || select.name === "manager") {
    const member = select.name === "manager" ? projectManager(option.value) : person(option.value);
    if (!member || (!inMenu && select.closest(".task-compose"))) return;
    if (inMenu) control.setAttribute("aria-label", option.label);
    if (member.role) control.setAttribute("aria-description", member.role);
    text.innerHTML = `<span class="picker-person">${avatar(member.id)}<span><strong>${esc(member.name)}</strong>${member.role ? `<small>${esc(member.role)}</small>` : ""}</span></span>`;
  }
}
function assignmentTasks() {
  return state.tasks.filter(task => task.status !== "done" && !project(task.project)?.cloud && (!projectFilter || task.project === projectFilter)).sort((a,b) => Number(Boolean(a.assignee)) - Number(Boolean(b.assignee)));
}
document.addEventListener("input", event => {
  if (event.target.matches(".assignment-search input")) filterAssignment(event.target.form);
});
document.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.target.matches(".assignment-search input")) {
    event.preventDefault();
    event.target.blur();
  }
});
function syncAssignmentFields(form, resetDate = true) {
  const id = form.querySelector("[name=task]:checked")?.value;
  const task = state.tasks.find(item => item.id === id);
  if (resetDate || !task) form.elements.due.value = validDue(task?.due) || "";
  form.elements.due.disabled = !task;
  form.querySelector("button.primary").disabled = !task;
  form.querySelector("[data-assignment-current]").textContent = assignmentHint(task);
}
function assignmentForm(id = "", inline = false) {
  const available = assignmentTasks();
  const shared = state.projects.filter(item => item.cloud && (!projectFilter || item.id === projectFilter));
  if (!available.length && shared.length) return '<div class="assignment-empty"><p class="form-note">' + esc(id && person(id) ? "Откройте общий объект, выберите задачу и назначьте работника «" + person(id).name + "»." : "Исполнителей общих задач назначают в плане объекта — он доступен заказчику.") + '</p>' + shared.map(item => '<button type="button" class="secondary" data-project="' + esc(item.id) + '">' + esc(item.name) + ' · открыть задачи</button>').join("") + '</div>';
  if (!available.length) return '<div class="assignment-empty"><h3>Пока нет задач для назначения</h3><p>Создайте задачу и сразу выберите её исполнителя.</p><button type="button" class="primary" data-action="new-task" data-assignee="' + esc(id) + '">Создать задачу</button></div>';
  if (!state.people.length) return '<div class="assignment-empty"><h3>Добавьте работника</h3><p>После этого можно будет назначить ему существующую задачу.</p><button type="button" class="primary" data-action="new-person">Добавить работника</button></div>';
  const selected = available[0];
  const groups = new Map();
  for (const task of available) {
    if (!groups.has(task.project)) groups.set(task.project, new Map());
    const stages = groups.get(task.project);
    const stage = task.stage || "";
    if (!stages.has(stage)) stages.set(stage, []);
    stages.get(stage).push(task);
  }
  return `<form class="assignment-form" id="${inline ? "assign-inline-form" : "assign-form"}">
    <select name="assignee" required aria-label="Исполнитель">${options(state.people,id)}</select>
    <label class="assignment-search">${icon("search")}<input type="search" name="lookup" autocomplete="off" placeholder="Поиск задач" aria-label="Поиск по задаче, объекту, адресу или этапу"></label>
    <div class="assignment-cards" role="radiogroup" aria-label="Выберите задачу">
      ${[...groups].map(([key,stages]) => {
        const item = project(key) || {};
        const order = [...new Set([...(item.stages || []).map(s => s.name), ...stages.keys()].filter(Boolean))];
        const address = state.locations?.[key]?.address || item.place || "Адрес не указан";
        return `<section class="assignment-card">
          <div class="assignment-object">${projectImage(item)}<div><strong>${esc(item.name || "Объект")}</strong><small>${icon("pin")}${esc(address)}</small></div></div>
          ${[...order,""].filter(stage => stages.has(stage)).map(stage=>`<section class="assignment-stage">
            <h4>${stage ? `<span>Этап ${order.indexOf(stage)+1}</span> ${esc(stage)}` : "Без этапа"}</h4>
            ${stages.get(stage).map(task=>`<label class="assignment-choice">
              <strong>${esc(task.name)}</strong>
              <input type="radio" name="task" required value="${esc(task.id)}" ${selected === task ? 'checked' : ''} aria-label="${esc([task.name,stage || "Без этапа",item.name,address].join(", "))}">
              <span aria-hidden="true">${icon("check")}</span>
            </label>`).join("")}
          </section>`).join("")}
        </section>`;
      }).join("")}
      <p class="assignment-empty" role="status" hidden>Задач не найдено</p>
    </div>
    <p class="assignment-current" data-assignment-current>${esc(assignmentHint(selected))}</p>
    <label class="assignment-due">${icon("calendar")} Срок<input type="date" name="due" value="${validDue(selected.due) || ""}"></label>
    <button class="primary" type="submit">Назначить задачу</button>
  </form>`;
}
function assignmentHint(task) {
  if (!task) return "Выберите задачу для назначения.";
  return task.assignee ? "Сейчас выполняет " + taskAssignee(task) + ". Назначение сменит исполнителя." : "У задачи пока нет исполнителя.";
}
function filterAssignment(form) {
  const words = form.elements.lookup.value.toLowerCase().replaceAll("ё","е").trim().split(/\s+/);
  const choices = form.querySelectorAll(".assignment-choice");
  for (const row of choices) {
    const text = row.querySelector("input").getAttribute("aria-label").toLowerCase().replaceAll("ё","е");
    row.hidden = !words.every(word => text.includes(word));
  }
  for (const group of form.querySelectorAll(".assignment-stage,.assignment-card"))
    group.hidden = !group.querySelector(".assignment-choice:not([hidden])");
  form.querySelector(".assignment-empty").hidden = !!form.querySelector(".assignment-card:not([hidden])");
  const checked = form.querySelector("[name=task]:checked");
  if (checked?.closest("[hidden]")) checked.checked = false;
  syncAssignmentFields(form, false);
}
function extendPanel(route, id, body) {
  if (route === "attention")
    return (
      panelHeader("Проверка и документы") +
      '<div class="detail-body">' +
      attention() +
      "</div>"
    );
  if (route === "new-person") return workerForm();
  if (route === "edit-person") {
    const member = person(id);
    return (member?.serverMember || member?.demoPortrait) ? panelHeader("Сотрудник команды")+'<div class="detail-body"><p>Профиль сотрудника обновляется из его аккаунта. Изменить имя или фотографию может сам сотрудник.</p></div>' : member ? workerForm(member) : "";
  }
  if (route === "person") {
    const m = person(id);
    if (!m) return "";
    const tasks = state.tasks.filter(task => task.assignee === id && (!projectFilter || task.project === projectFilter));
    const active = tasks.filter(task => task.status !== "done"), done = tasks.filter(task => task.status === "done");
    const scope = projectFilter ? "Задачи объекта «" + project(projectFilter)?.name + "»" : "Задачи на всех объектах";
    return panelHeader(m.name) + `<div class="detail-body person-profile"><div class="member-intro">${avatar(id)}<div><strong>${esc(m.role || "Специальность не указана")}</strong><small>${m.serverMember ? "Сотрудник с принятым приглашением" : m.demoPortrait ? "Демо · профиль специалиста" : "Локальная запись"}</small></div>${m.serverMember || m.demoPortrait ? "" : `<button class="text-button" data-edit-person="${esc(id)}">Изменить</button>`}</div>${contactLinks(m, true) || '<p class="member-phone-empty">' + (m.phone ? 'Телефон нужно уточнить. Проверьте данные работника.' : m.serverMember || m.demoPortrait ? 'Телефон не указан.' : 'Телефон не добавлен. Его можно указать в данных работника.') + '</p>'}${specialtyForms(m)}<p class="member-scope">${esc(scope)} · активных: ${active.length}</p><div class="member-main-actions"><button class="primary" data-action="new-task" data-assignee="${esc(id)}">Создать задачу</button><button class="secondary" data-assign="${esc(id)}">Назначить существующую</button></div><section class="member-active"><h3>Незавершённые задачи</h3><p class="member-task-help">Откройте задачу, чтобы посмотреть условия или записать результат.</p>${active.map(task => taskRow(task)).join("") || empty("Незавершённых задач нет. Создайте новую или назначьте существующую.")}</section><details class="completed-tasks"><summary>Выполненные задачи (${done.length})</summary>${done.map(task => taskRow(task)).join("") || '<p class="form-note">Завершённых задач пока нет.</p>'}</details><p class="member-local-note">${m.serverMember ? "Сотрудник видит только назначенные ему задачи тех объектов, на которые он принял приглашение." : "Это запись для назначения задач. Для доступа к аккаунту пригласите сотрудника по нику на общий объект."}</p></div>`;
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
      '"></label><label>Ответственный<select name="manager">' +
      managerOptions(p.manager) +
      '</select></label><label>Бюджет, ₽<input name="budget" type="number" min="0" value="' +
      (p.budget || 0) +
      '"></label>'+ (p.stages||[]).map(stage=>'<label>Название этапа<input data-stage-name="'+esc(stage.id)+'" required maxlength="120" value="'+esc(stage.name)+'"></label>').join('') +'<button class="primary">Сохранить объект</button></form></div>'
    );
  }
  if (route === "new-journal") {
    const localProjects = state.projects.filter(item => !item.cloud);
    if (!localProjects.length && state.projects.length) return panelHeader("Отчёт по общему объекту") + '<div class="detail-body shared-task-choices"><p class="form-note">Отчёт по общему объекту добавляется в его задаче. Выберите объект и откройте нужную задачу.</p>' + state.projects.map(item => '<button type="button" class="secondary shared-task-choice" data-project="' + esc(item.id) + '"><strong>' + esc(item.name) + '</strong><small>Открыть задачи объекта</small></button>').join("") + '</div>';
    return panelHeader("Запись в журнал") + '<div class="detail-body"><form id="journal-form"><label>Объект<select name="project" required>' + options(localProjects,projectFilter) + '</select></label><label>Что сделано<textarea name="name" required maxlength="1500" rows="4" placeholder="Кратко опишите работу или важное изменение"></textarea></label>' + inputFile("Фото · по желанию","photo","image/jpeg,image/png,image/webp") + '<p class="form-note">' + (personalSync ? "Запись сохранится в вашем аккаунте." : "Эта отдельная заметка сохранится в этом браузере.") + ' Общие отчёты заказчику добавляются через задачи общего объекта.</p><button type="submit" class="primary">Добавить запись</button></form></div>';
  }
  if (route === "payment") {
    const doc = state.documents.find(item=>item.id === id);
    if (!doc || doc.agreement || (isAgreement(doc.project) && !project(doc.project)) || doc.kind !== "Договор" || Number(doc.amount) <= Number(doc.paid || 0)) return "";
    const remaining = Math.max(0,Number(doc.amount)-Number(doc.paid || 0));
    return panelHeader("Записать полученную оплату") + `<div class="detail-body document-payment-form"><p class="payment-document-name">${esc(doc.name)}</p><p class="form-note">Введите уже полученную сумму. Осталось получить по договору: <strong>${money(remaining)}</strong>.</p><form id="payment-form" data-id="${esc(id)}"><label>Полученная сумма, ₽<input name="amount" type="number" required min="0.01" step="0.01" max="${remaining.toFixed(2)}" inputmode="decimal"></label><div class="form-pair"><label>Дата получения оплаты<input name="date" type="date" required value="${crmToday()}"></label><label>Как получили<select name="method"><option>Перевод</option><option>Наличные</option></select></label></div><label>Комментарий · по желанию<textarea name="note" maxlength="500" rows="2" placeholder="Например, аванс за первый этап"></textarea></label>${inputFile("Квитанция · по желанию","receipt","image/jpeg,image/png,image/webp,application/pdf")}<p class="form-note">Сохраняется запись для вашего учёта. Деньги через Строй Болх не переводятся.</p><button type="submit" class="primary">Сохранить запись об оплате</button></form></div>`;
  }
  if (route === "document" || route === "new-document") return body;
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
        '<work-plan-picker></work-plan-picker><label>Свои этапы · один на строку<textarea name="stages" maxlength="1500" placeholder="Подготовка&#10;Фундамент&#10;Коробка"></textarea></label><label>Бюджет, ₽<input name="budget" type="number" min="0" value="0"></label><div class="form-actions">',
      );
  return body;
}
function extraClick(b) {
  if (b.dataset.removePhoto) {openPanel("remove-photo",b.dataset.removePhoto,b);return true;}
  if (b.hasAttribute("data-delete-task")) {const task=state.tasks.find(task=>task.id===b.dataset.deleteTask);if(task && !openSharedProject(task.project,b))openPanel("delete-task",task.id,b);return true;}
  if (b.hasAttribute("data-delete-project")) {if(!openSharedProject(b.dataset.deleteProject,b))openPanel("delete-project",b.dataset.deleteProject,b);return true;}
  if (b.hasAttribute("data-delete-stage")) {if(!openSharedProject(b.dataset.deleteProjectId,b))openPanel("delete-stage",JSON.stringify([b.dataset.deleteProjectId,b.dataset.deleteStage]),b);return true;}
  if (b.dataset.taskFilter) {taskListFilter = ["all","active","done"].includes(b.dataset.taskFilter) ? b.dataset.taskFilter : "all"; renderContent(); remember(); return true;}
  if (b.dataset.logPhoto) {openPanel("journal-entry",b.dataset.logPhoto,b);return true;}
  if (b.dataset.editPerson) {openPanel("edit-person",b.dataset.editPerson,b);return true;}
  if (b.hasAttribute("data-team-reset")) {if(teamMode==="projects")projectFilter="";query="";personFilter="all";render();remember();return true;}

  if (b.dataset.date) {
    day = b.dataset.date;
    renderContent();
    remember();
    return true;
  }
  if (b.hasAttribute("data-shot")) { previewShot(b); return true; }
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
      enhanceSelects(inline);
      inline.querySelector(".modern-select-trigger")?.focus();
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
  if (b.dataset.dayTab) {
    dayTab = b.dataset.dayTab;
    query = "";
    render();
    root.querySelector('.day-switch [data-day-tab="' + dayTab + '"]')?.focus({preventScroll:true});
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
    const fileURL=d.file.url?.startsWith("idb:")?await localAttachmentURL(d.file.url):storedAttachmentURL(d.file);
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
    if (form.id === "project-manager-form") {
      const item = project(form.dataset.id);
      if (!item || item.cloud || (data.manager && !projectManager(data.manager))) throw Error("Проверьте объект и сотрудника.");
      const previous = item.manager;
      item.manager = data.manager;
      if (!saveState()) { item.manager = previous; return true; }
      renderContent();
      paintPanel();
      detail.querySelector(".project-lead summary")?.focus();
      notify(data.manager ? "Ответственный назначен." : "Ответственный снят.");
      return true;
    }
    if (form.id === "expense-form") {
      const item = project(form.dataset.id);
      if (!item || item.cloud) throw Error("Объект недоступен.");
      const purpose = data.purpose.trim();
      const amount = data.amount.trim().replace(/\s/g, "").replace(",", ".");
      if (!purpose) throw Error("Укажите назначение расхода.");
      if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
        throw Error("Введите сумму больше нуля с точностью до копейки.");
      const photo = await readFile(form.elements.photo.files[0], true, true);
      if (!formStillActive(form)) {documentFiles.remove(photo?.url);return true;}
      const rows = item.expenses ||= [];
      rows.unshift({purpose, cents:Math.round(Number(amount)*100), photo, date:crmToday().split("-").reverse().join(".")});
      if (!saveState()) { rows.shift(); documentFiles.remove(photo?.url); return true; }
      form.closest(".expense-panel").outerHTML = expensePanel(item);
      hydrateFiles();
      detail.querySelector(".expense-row").scrollIntoView({block:"nearest"});
      notify("Расход сохранён.");
      return true;
    }
    if(form.id === "team-invite-form") {
      const handle=String(data.handle || "").trim().replace(/^@/,"").toLowerCase(), projectId=data.projectId;
      if(!canInviteTeam || !state.projects.some(item=>item.cloud && item.canInviteTeam && item.id===projectId))throw Error("Выберите доступный общий объект.");
      if(!/^[a-z0-9._]{3,30}$/.test(handle))throw Error("Введите ник: от 3 до 30 латинских букв, цифр, точек или подчёркиваний.");
      const response = await requestTeam("belkhi-team-invite", {projectId, handle});
      if(!formStillActive(form))return true;
      if(!response.ok){const error=form.querySelector("[data-invite-error]");error.textContent=response.error || "Не удалось отправить приглашение.";error.hidden=false;return true;}
      if(response.invitation && typeof response.invitation.id==="string"){teamInvitations=teamInvitations.filter(item=>item.id!==response.invitation.id);teamInvitations.push(response.invitation);}
      renderContent();closePanel();notify(response.invitation?.status === "accepted" ? "Сотрудник уже в команде этого объекта." : "Приглашение отправлено. Ждём ответа сотрудника.");return true;
    }
    if (form.id === "remove-photo-form") {
      const fresh=readState(),target=savedPhotoTarget(form.dataset.target,fresh);
      if(!target)throw Error("Фотография больше недоступна. Вернитесь к записи.");
      if(form.dataset.photoVersion !== savedPhotoVersion(target)){state=fresh;paintPanel();notify("Фотография изменилась. Проверьте новое подтверждение.");return true;}
      if (target.kind === "task") {
        const task = target.record;
        if (target.index) task.extraPhotos.splice(target.index-1,1);
        else {
          delete task.photo;
          delete task.upload;
          if (task.extraPhotos?.length) task.upload = task.extraPhotos.shift();
        }
        if (!task.upload && task.type === "Фото" && ["done","review"].includes(task.status)) task.status="doing";
      } else delete target.holder[target.key];
      state=fresh;if(!saveState()){state=readState();return true;}
      if(target.image?.url?.startsWith("idb:"))documentFiles.remove(target.image.url);
      closePanel();notify("Фотография удалена.");return true;
    }
    if (form.id === "delete-record-form") {
      const fresh = readState(), spec = deletionSpec(form.dataset.kind,form.dataset.id,fresh);
      if (!spec) throw Error("Запись больше недоступна. Вернитесь к списку.");
      if (spec.revision !== form.dataset.revision) {state=fresh;paintPanel();notify("Состав данных изменился. Проверьте новое подтверждение.");return true;}
      state = fresh;
      const taskIds = new Set(spec.tasks.map(task=>task.id));
      state.tasks = state.tasks.filter(task=>!taskIds.has(task.id));
      if (spec.kind === "stage") spec.owner.stages=(spec.owner.stages || []).filter(stage=>stage.name!==spec.name);
      if (spec.kind === "project") {
        state.projects=state.projects.filter(project=>project.id!==spec.owner.id);
        state.documents=state.documents.filter(doc=>doc.project!==spec.owner.id);
        state.journal=state.journal.filter(entry=>entry.project!==spec.owner.id);
        state.imported ||= [];if(!state.imported.includes(spec.owner.id))state.imported.push(spec.owner.id);
      }
      if (!saveState()) {state=readState();return true;}
      if (spec.kind === "project") {
        for(const doc of spec.docs){
          documentFiles.remove(doc.file?.url);
          for(const row of doc.payments||[])documentFiles.remove(row.receipt?.url);
        }
        for(const row of spec.owner.expenses||[])documentFiles.remove(row.photo?.url);
      }
      deletedNavigation={tasks:taskIds,projects:new Set(spec.kind === "project" ? [spec.owner.id] : [])};
      closePanel();notify({task:"Задача удалена.",stage:"Этап удалён.",project:"Объект удалён."}[spec.kind]);return true;
    }

  try {
    if (form.id === "task-report-form") {
      let task = state.tasks.find(item => item.id === form.dataset.id);
      if (!task || !project(task.project)) throw Error("Задача больше недоступна. Вернитесь к списку.");
      if (project(task.project)?.cloud) {openSharedProject({id:task.project,taskId:task.legacyId});return true;}
      if (task.status === "done") throw Error("Задача уже выполнена. Обновите её карточку.");
      const uploads = task.type === "Фото" ? await readShots(form.elements.reportPhoto.files) : [];
      const upload = uploads[0];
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
        if (upload) appendPhotos(task, uploads);
        result = "Фото результата добавлено";
      } else if (task.type && task.type !== "Галочка") throw Error("Выберите поддерживаемый тип отчёта в настройках задачи.");
      Object.assign(task, update);
      addLog("Отчёт · " + task.name + " · " + result, task.project);
      if (upload) state.journal[0].photo = upload;
      if (!saveState()) {state = readState();return true;}
      const commentDraft = detail.querySelector('#comment-form [name="comment"]')?.value || "";
      const discussionOpen = detail.querySelector('.task-discussion')?.open;
      const photoWasOpen = detail.querySelector('.task-photo-fold')?.open;
      const panelScroll = detail.scrollTop;
      renderContent();paintPanel();
      const comment = detail.querySelector('#comment-form [name="comment"]');
      if (comment) {
        comment.value = commentDraft;
        comment.closest('details').open = discussionOpen;
      }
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
      if (!saveState()) { state = readState(); return true; }
      const thread = form.previousElementSibling;
      thread.insertAdjacentHTML("beforeend", `<p>${esc(data.comment.trim())}<small>${esc(t.comments.at(-1).at)}</small></p>`);
      form.closest("details").querySelector("summary").textContent = "Комментарии · " + t.comments.length;
      form.reset();
      remember();
      return true;
    }
    if (form.id === "assign-form" || form.id === "assign-inline-form") {
      const t = assignmentTasks().find(t => t.id === data.task);
      if (!t || !person(data.assignee))
        throw Error("Выберите задачу и работника.");
      if (data.due && !validDue(data.due)) throw Error("Укажите корректный срок задачи.");
      t.assignee = data.assignee;
      t.due = validDue(data.due) || "";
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
    if(form.id==="add-guide-plan"){
      const updated=project(form.dataset.id);
      const picker=form.querySelector("work-plan-picker");
      if (picker) {
        const plan=picker.plan;
        for(const stage of plan){
          if(!updated.stages.some(existing=>existing.name===stage.name))updated.stages.push({id:stage.id,name:stage.name});
          stage.tasks=stage.tasks.filter(task=>!state.tasks.some(existing=>existing.project===updated.id && existing.stage===stage.name && existing.name===task.name));
        }
        appendPlanTasks(updated.id,plan);
      }
      commitChange("План объекта сохранён.");
      return true;
    }
    if (form.id === "edit-project-form") {
      if (
        ![{ name: serviceRegion }, ...servicePlaces].some(
          (p) => p.name === String(data.place).trim(),
        )
      )
        throw Error("Выберите территорию из списка.");
      const item=project(form.dataset.id);
      const names=new Map();
      for(const input of form.querySelectorAll('[data-stage-name]')){
        const stage=item.stages.find(stage=>stage.id===input.dataset.stageName);
        if(stage)names.set(stage.name,input.value.trim());
      }
      if([...names.values()].includes('') || new Set(names.values()).size!==names.size)throw Error('Укажите разные названия этапов.');
      for(const task of state.tasks.filter(task=>task.project===item.id))task.stage=names.get(task.stage)||task.stage;
      for(const stage of item.stages||[])stage.name=names.get(stage.name)||stage.name;
      Object.assign(project(form.dataset.id), {
        name: data.name.trim(),
        place: data.place,
        phase: names.get(data.phase)||data.phase,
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
      const doc = state.documents.find(item=>item.id === form.dataset.id);
      const amount = Number(data.amount), cents = Math.round(amount*100);
      const remainingCents = doc ? Math.round((Number(doc.amount)-Number(doc.paid || 0))*100) : 0;
      if (!doc || doc.kind !== "Договор" || !Number.isFinite(amount) || !Number.isSafeInteger(cents) || !Number.isSafeInteger(remainingCents) || remainingCents < 0 || cents <= 0 || Math.abs(amount*100-cents) > 0.000001 || cents > remainingCents) throw Error("Введите сумму с точностью до копейки и не больше остатка договора.");
      if (!validDue(data.date) || !["Перевод","Наличные"].includes(data.method)) throw Error("Укажите дату получения и способ оплаты.");
      const receipt = await readFile(form.elements.receipt.files[0], false, true);
      if (!formStillActive(form)) {documentFiles.remove(receipt?.url);return true;}
      doc.payments ||= [];
      doc.payments.push({id:crypto.randomUUID(),amount:cents/100,date:data.date,method:data.method,note:String(data.note || "").trim(),receipt});
      doc.paid = (Math.round(Number(doc.paid || 0)*100)+cents)/100;
      addLog("Записана полученная оплата · " + doc.name,doc.project);
      if(!commitChange("Запись об оплате сохранена."))documentFiles.remove(receipt?.url);
      return true;
    }
    if (form.id === "journal-form") {
      if (!project(data.project) || !String(data.name || "").trim()) throw Error("Выберите объект и опишите, что сделано.");
      const photo = await readFile(form.elements.photo.files[0], true);
      if(!formStillActive(form))return true;
      addLog(String(data.name).trim(), data.project);
      state.journal[0].photo = photo;
      commitChange("Запись добавлена.",{kind:"journal",id:state.journal[0].id});
      return true;
    }
    if (form.id === "task-form") {
      const id = location.hash.startsWith("#edit-task=")
        ? decodeURIComponent(location.hash.slice(11))
        : "";
      let t = state.tasks.find((t) => t.id === id);
      const uploads = await form.elements.upload.previewPending || [];
      const upload = uploads[0];
      if(!formStillActive(form))return true;
      const update = {
        name: String(data.name).trim(),
        project: t?.project || data.project,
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
      if (upload) {
        update.upload = t?.upload;
        update.photo = t?.photo;
        update.extraPhotos = [...(t?.extraPhotos || [])];
        appendPhotos(update, uploads);
      }
      const created = !t;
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
      commitChange("Задача сохранена.",created ? {kind:"task",id:t.id} : null);
      return true;
    }
    if (form.id === "document-file-form") {
      const doc = state.documents.find(item=>item.id === form.dataset.id);
      if (!doc) throw Error("Документ больше недоступен. Вернитесь к списку.");
      const file = await readFile(form.elements.file.files[0], false, true);
      if (!formStillActive(form)) {documentFiles.remove(file?.url);return true;}
      if (!file) throw Error("Выберите файл документа.");
      const old=doc.file;
      doc.file = file;
      addLog("Прикреплён файл документа · " + doc.name,doc.project);
      if (!saveState()) {documentFiles.remove(file.url);state = readState();return true;}
      documentFiles.remove(old?.url);
      paintPanel();
      notify("Файл документа сохранён.");
      return true;
    }
    if (form.id === "document-form") {
      if (!["Договор","Акт","Смета"].includes(data.kind) || !validDue(data.date)) throw Error("Выберите тип документа и укажите дату документа.");
      const amount = data.kind === "Договор" ? Number(data.amount || 0) : 0;
      const cents = Math.round(amount*100);
      if (!Number.isFinite(amount) || amount < 0 || amount > 1000000000 || Math.abs(amount*100-cents) > 0.000001) throw Error("Укажите сумму договора с точностью до копейки, не больше 1 млрд ₽.");
      const file = await readFile(form.elements.file.files[0], false, true);
      if (!formStillActive(form)) {documentFiles.remove(file?.url);return true;}
      const documentId = crypto.randomUUID();
      state.documents.push({id:documentId,name:String(data.name).trim(),project:data.project,kind:data.kind,amount:cents/100,paid:0,payments:[],status:"waiting",date:data.date,file});
      addLog("Добавлен документ · " + String(data.name).trim(),data.project);
      if(!commitChange("Документ сохранён.",{kind:"document",id:documentId}))documentFiles.remove(file?.url);
      return true;
    }
    if (form.id === "person-form") {
      const name = String(data.name || "").trim(), role = String(data.role || "").trim(), phone = String(data.phone || "").trim();
      if (!name || name.length > 100) throw Error("Укажите имя работника длиной до 100 символов.");
      if (!role || role.length > 100) throw Error("Укажите специальность длиной до 100 символов.");
      const digits = phone.replace(/\D/g, "");
      if (phone && (!/^\+?[\d\s()-]+$/.test(phone) || digits.length < 10 || digits.length > 15)) throw Error("Проверьте телефон: укажите от 10 до 15 цифр, например +7 999 123-45-67.");
      const existing = form.dataset.id ? person(form.dataset.id) : null;
      if (existing?.serverMember || existing?.demoPortrait) throw Error("Данные профиля может менять только сам специалист.");
      if (form.dataset.id && !existing) throw Error("Работник больше недоступен. Вернитесь к списку.");
      const photo = await readFile(form.elements.photo.files[0], true);
      if (!formStillActive(form)) return true;
      const updated = {name,role,phone,photo:photo || existing?.photo || null,initials:name.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase(),color:existing?.color || "green"};
      const memberId = existing?.id || crypto.randomUUID();
      if (existing) Object.assign(existing,updated);
      else state.people.push({id:memberId,...updated});
      commitChange(existing ? "Данные работника сохранены." : "Работник добавлен. Теперь можно назначить задачу.",existing ? null : {kind:"person",id:memberId});
      return true;
    }
  } catch (error) {
    notify(error.message);
    return true;
  }
  return false;
}

await initializeWorkspace();
if(url.searchParams.has("notice") && location.hash && !history.state?.crm){
  history.replaceState({noticeEntry:true,crm:{scope,view:"projects"}},"",location.href);
}
const signedTarget=url.searchParams.get("agreement");
if(signedTarget && project("agreement-"+signedTarget) && !history.state?.crm){
  state.projects.sort((a,b)=>Number(b.id==="agreement-"+signedTarget)-Number(a.id==="agreement-"+signedTarget));
  history.replaceState({crm:{view:"projects",scope}},"",location.href);
}
const teamTarget=url.searchParams.get("team");
if(teamTarget && project(teamTarget) && !history.state?.crm){
  history.replaceState({crm:{view:"team",teamMode:"projects",projectFilter:teamTarget,scope}},"",location.href);
}
if (history.state || location.hash || !crewPreview?.resume(url.searchParams)) restore();
if(teamTarget && url.searchParams.get("invite")==="1" && project(teamTarget)?.canInviteTeam && !location.hash){
  projectFilter=teamTarget;
  openPanel("invite-person");
}
if(history.state?.noticeEntry && url.searchParams.has("member")){
  requestAnimationFrame(()=>detail.querySelector(".role-confirmed")?.scrollIntoView({block:"center"}));
}
