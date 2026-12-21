// Only the authenticated host has an access token. The channel belongs to a
// single iframe, account and mount. Keep personal notes separate from shared
// work, which uses its own role-checked APIs and revision history.
const personalProject = p => !p.cloud && !p.demo && !p.teamAccess && !p.agreement && !p.id.startsWith("agreement-");
const personalMember = p => !p.serverMember && !p.demoPortrait && !p.id.startsWith("contractor-");
const keys = ["projects", "people", "tasks", "documents", "journal"];
const idb = /^idb:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

export function personalSnapshot(state) {
  const projects = state.projects.filter(personalProject);
  const local = new Set(projects.map(p => p.id));
  const owned = row => local.has(row.project) && !row.agreement && !row.cloud;
  return {
    version: 1, projects, people: state.people.filter(personalMember),
    tasks: state.tasks.filter(owned), documents: state.documents.filter(owned), journal: state.journal.filter(owned),
    locations: Object.fromEntries(Object.entries(state.locations || {}).filter(([id]) => local.has(id))),
  };
}

export function mergePersonal(state, snapshot) {
  const remote = JSON.parse(snapshot);
  if (remote?.version !== 1 || !remote.locations || typeof remote.locations !== "object" || Array.isArray(remote.locations) ||
      !keys.every(key => Array.isArray(remote[key]) && remote[key].every(row => typeof row?.id === "string" && row.id)) ||
      remote.tasks.some(t => !["planned","doing","review","done"].includes(t.status)) ||
      JSON.stringify(personalSnapshot(remote)) !== snapshot) throw Error("snapshot");
  const old = personalSnapshot(state);
  const next = {...state, locations: {...state.locations, ...remote.locations}};
  for (const id of Object.keys(old.locations)) if (!Object.hasOwn(remote.locations,id)) delete next.locations[id];
  for (const key of keys) {
    const remove = new Set(old[key]);
    next[key] = [...state[key].filter(row => !remove.has(row)), ...remote[key]];
    if (new Set(next[key].map(row => row.id)).size !== next[key].length) throw Error("duplicate");
  }
  return next;
}

function requestChannel(port) {
  const requests = new Map();
  port.onmessage = ({data}) => {
    const request = requests.get(data.id);
    if (!request) return;
    clearTimeout(request.timer);
    requests.delete(data.id);
    if (data.ok) request.resolve(data.result);
    else request.reject(Object.assign(Error("sync"), {status: data.status}));
  };
  return (type, body) => new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => { requests.delete(id); reject(Error("timeout")); }, 45000);
    requests.set(id, {resolve, reject, timer});
    port.postMessage({id, type, body});
  });
}

function base64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function uploadFiles(snapshot, files, request) {
  const pending = new Set();
  JSON.parse(snapshot, (key, value) => {
    if (key === "url" && typeof value === "string" && idb.test(value)) pending.add(value.slice(4));
    return value;
  });
  const all = [...pending];
  for (let i=0; i<all.length; i+=500) {
    const result = await request("file", {action:"exists", ids:all.slice(i,i+500)});
    for (const id of result.ids) pending.delete(id);
  }
  for (const id of pending) {
    const blob = await files.read("idb:" + id);
    const saved = await request("file", {action:"save", id, mime:blob.type, data:await base64(blob)});
    if (saved?.id !== id) throw Error("file");
  }
}

export function createPersonalSync({port, storageKey, files, getState, apply, idle}) {
  const request = requestChannel(port);
  let busy = false, stamp, refresh = false, timer, problem, conflict;
  const panel = document.createElement("aside");
  panel.setAttribute("role","status");
  panel.className = "personal-sync";
  function display(text, choices = []) {
    panel.hidden = !text;
    panel.replaceChildren(text);
    for (const [label, action] of choices) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = label;
      button.onclick = action;
      panel.append(button);
    }
    const note = document.querySelector(".crm-storage-note p");
    if (note) note.textContent = text || "Личные объекты и их файлы синхронизированы с вашим аккаунтом. Доступ к общим работам зависит от вашей роли.";
  }
  function show() {
    if (conflict) {
      display("Личные работы изменились на двух устройствах. Выберите, какую версию оставить. Общие объекты не изменятся.", [
        ["С сервера", () => resolve(false)], ["С устройства", () => resolve(true)]]);
    } else if (problem) display(problem, [["Повторить", run]]);
    else if (getState().sync?.dirty) display("Изменения на устройстве. Идёт синхронизация…");
    else if (stamp) display("");
    else display("Проверяем обновления…");
  }
  const load = () => JSON.parse(localStorage.getItem(storageKey));
  const encode = state => JSON.stringify(personalSnapshot(state));
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(run, 250);
  }
  // Persist the pending flag and the exact data in the SAME localStorage write.
  // A crash, lost acknowledgement or reload will retry the same revision.
  function save(next) {
    const saved = load();
    if (saved && saved.sync?.change !== next.sync?.change) throw Error("stale");
    const value = personalSnapshot(next);
    const changed = saved?.sync ? encode(saved) !== JSON.stringify(value) : keys.some(k => value[k].length);
    const sync = changed ? {revision:saved?.sync?.revision || 0, dirty:true, change:crypto.randomUUID()} :
      saved?.sync || {revision:0, dirty:false, change:crypto.randomUUID()};
    localStorage.setItem(storageKey, JSON.stringify({...next, sync}));
    getState().sync = sync;
    if (changed) schedule();
  }
  function install(snapshot, revision) {
    const next = mergePersonal(getState(), snapshot);
    next.sync = {revision, dirty:false, change:crypto.randomUUID()};
    apply(next);
  }
  function resolve(local) {
    if (!conflict || busy || !idle()) return;
    if (!confirm(local ? "Заменить личные работы на сервере данными с этого устройства?" :
      "Заменить несохранённые в облаке изменения версией с сервера?")) return;
    const saved = load();
    if (saved.sync.change !== getState().sync.change) return;
    if (local) {
      saved.sync = {revision:conflict.revision, dirty:true, change:crypto.randomUUID()};
      localStorage.setItem(storageKey, JSON.stringify(saved));
      getState().sync = saved.sync;
    } else install(conflict.snapshot, conflict.revision);
    conflict = null;
    show();
    schedule();
  }
  async function run() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const start = load();
      if (!start?.sync || start.sync.change !== getState().sync.change) return;
      const snapshot = start.sync.dirty ? encode(start) : null;
      if (snapshot) await uploadFiles(snapshot, files, request);
      const result = await request("sync", {p_revision:start.sync.revision,p_snapshot:snapshot});
      if (!Number.isSafeInteger(result?.revision) || result.revision < start.sync.revision || !result.stamp) throw Error("version");
      refresh ||= Boolean(stamp && stamp !== result.stamp);
      stamp = result.stamp;
      problem = null;
      const latest = load();
      if (latest.sync.change !== getState().sync.change || latest.sync.revision !== start.sync.revision) return;
      if (result.accepted && snapshot) {
        latest.sync.revision = result.revision;
        latest.sync.dirty = start.sync.change !== latest.sync.change;
        localStorage.setItem(storageKey, JSON.stringify(latest));
        getState().sync = latest.sync;
        conflict = null;
        if (latest.sync.dirty) schedule();
      } else if (result.revision !== latest.sync.revision) {
        if (!result.snapshot) throw Error("snapshot");
        if (latest.sync.dirty) conflict = result;
        else if (idle()) install(result.snapshot, result.revision);
      }
      if (refresh && idle() && !latest.sync.dirty && !conflict) {
        refresh = false;
        port.postMessage({type:"refresh"});
      }
    } catch (error) {
      problem = error.status === 401 || error.status === 403 ?
        "Проверьте вход в аккаунт. Синхронизация приостановлена." :
        "Не удалось синхронизировать личные работы. Данные на устройстве сохранены. Повторим автоматически.";
    } finally { busy = false; show(); }
  }
  window.addEventListener("online", schedule);
  window.addEventListener("focus", schedule);
  document.addEventListener("visibilitychange", schedule);
  document.querySelector("#detail").addEventListener("close", schedule);
  setInterval(run, 15000);
  schedule();
  return {
    save,
    mount() { document.querySelector(".crm-content").prepend(panel); show(); },
    async download(key) {
      if (!idb.test(key)) throw Error("file");
      const {mime, data} = await request("file", {action:"read",id:key.slice(4)});
      if (!["image/jpeg","image/png","image/webp","application/pdf"].includes(mime)) throw Error("mime");
      return {type:mime, bytes:Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer};
    },
  };
}
