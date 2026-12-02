import {api, currentAuth} from './auth.js';

const table = '/rest/v1/belkhi_project_progress';
const projection = 'tender_id,plan,log,revision,updated_at,updated_by';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const maximumBytes = 12 * 1024 * 1024;
const conflictMessage = 'План объекта уже изменён в другой вкладке или на другом устройстве. Обновите объект и повторите изменение.';
const failure = (message, status = 400) => Object.assign(new Error(message), {status});
function text(value, maximum, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string' || value.length > maximum || (required && !value.trim())) {
    throw failure('Проверьте названия и параметры этапов, задач и отчётов.');
  }
  return value;
}
function object(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    throw failure('План объекта содержит неподдерживаемые данные. Обновите страницу.');
  }
}
function due(value) {
  const result = text(value, 10);
  if (result && !/^\d{4}-\d{2}-\d{2}$/.test(result)) throw failure('Проверьте срок выполнения задачи или этапа.');
  return result;
}
function integer(value, maximum, fallback = 0) {
  value ??= fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw failure('Проверьте объём выполненных работ.');
  }
  return value;
}
function payload(source) {
  const stages = source.plan ?? [], entries = source.log ?? [];
  if (!Array.isArray(stages) || stages.length > 200 || !Array.isArray(entries) || entries.length > 1000) {
    throw failure('В объекте слишком много этапов или записей журнала.');
  }
  const stageIds = new Set(), taskIds = new Set();
  const plan = stages.map(stage => {
    object(stage, ['id','name','due','tasks']);
    const id = text(stage.id, 90, true);
    if (stageIds.has(id) || !Array.isArray(stage.tasks) || stage.tasks.length > 500) throw failure('Проверьте список этапов и задач объекта.');
    stageIds.add(id);
    const tasks = stage.tasks.map(task => {
      object(task, ['id','name','due','assignee','type','target','unit','count','done']);
      const taskId = text(task.id, 90, true);
      if (taskIds.has(taskId) || taskIds.size >= 2000) throw failure('Проверьте список задач объекта.');
      taskIds.add(taskId);
      const type = text(task.type, 20, true);
      if (!['Галочка','Количество','Текст','Фото'].includes(type) || typeof task.done !== 'boolean') throw failure('Проверьте форму отчёта и статус задачи.');
      const target = integer(task.target, 1000000000), count = integer(task.count, 1000000000);
      const unit = text(task.unit, 24);
      if (type === 'Количество' && (!target || !unit.trim() || count > target || task.done !== (count === target))) {
        throw failure('Проверьте плановый и выполненный объём задачи.');
      }
      return {id: taskId, name: text(task.name, 120, true), due: due(task.due),
        assignee: text(task.assignee, 90), type, target, unit, count, done: task.done};
    });
    return {id, name: text(stage.name, 120, true), due: due(stage.due), tasks};
  });
  const log = entries.map(entry => {
    object(entry, ['at','text','photo']);
    const at = integer(entry.at, 8640000000000000);
    const photo = entry.photo || null;
    if (photo !== null && (typeof photo !== 'string' || photo.length > 7 * 1024 * 1024 ||
      !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$/.test(photo))) {
      throw failure('Фотоотчёт должен быть изображением JPEG, PNG или WebP до 5 МБ.');
    }
    return {at, text: text(entry.text, 2000, true), photo};
  });
  if (new TextEncoder().encode(JSON.stringify({plan, log})).byteLength > maximumBytes) {
    throw failure('Общий размер плана и фотоотчётов превышает 12 МБ. Уменьшите изображения перед сохранением.');
  }
  return {plan, log};
}
function row(value) {
  const revision = Number(value?.revision);
  if (!value || !uuid.test(String(value.tender_id)) || !Number.isSafeInteger(revision) || revision < 1) {
    throw failure('Не удалось загрузить актуальный план объекта. Обновите страницу.');
  }
  return {tender_id: value.tender_id, ...payload(value), revision,
    updated_at: value.updated_at, updated_by: value.updated_by};
}
function sameAccount(accountId) {
  if (currentAuth()?.user?.id !== accountId) throw failure('Аккаунт изменился. Откройте объект ещё раз.', 401);
}

/** RLS returns only projects owned by this account or awarded to this specialist. */
export async function loadProjectProgress() {
  const accountId = currentAuth()?.user?.id;
  if (!accountId) return [];
  const rows = await api(table + '?select=' + projection);
  sameAccount(accountId);
  if (!Array.isArray(rows)) throw failure('Не удалось загрузить планы объектов. Попробуйте ещё раз.');
  return rows.map(row);
}

/**
 * Save one closed tender's plan with optimistic concurrency.
 * t.projectRevision is the last server revision; t.revision is accepted as an alias.
 * A missing revision performs INSERT only, never an unconditional upsert.
 */
export async function saveProjectProgress(t) {
  const accountId = currentAuth()?.user?.id;
  if (!accountId) throw failure('Войдите в аккаунт, чтобы сохранить план объекта.', 401);
  if (!t || !uuid.test(String(t.id))) throw failure('Объект не найден.');
  if (t.winner !== accountId) throw failure('План объекта может менять только выбранный исполнитель.', 403);
  const body = payload(t);
  const previous = t.projectRevision ?? t.revision;
  const firstSave = previous === undefined || previous === null;
  if (!firstSave && (!Number.isSafeInteger(Number(previous)) || Number(previous) < 1)) {
    throw failure('Версия плана устарела. Обновите объект перед сохранением.');
  }
  let rows;
  try {
    rows = await api(table + (firstSave ? '' : '?tender_id=eq.' + encodeURIComponent(t.id) + '&revision=eq.' + Number(previous)), {
      method: firstSave ? 'POST' : 'PATCH', body: firstSave ? {tender_id: t.id, ...body} : body,
      representation: true
    });
  } catch (error) {
    if (error.status === 409 || error.code === '23505') throw failure(conflictMessage, 409);
    throw error;
  }
  sameAccount(accountId);
  if (!Array.isArray(rows) || rows.length !== 1) throw failure(conflictMessage, 409);
  const saved = row(rows[0]);
  if (saved.tender_id !== t.id) throw failure('Ответ сервера относится к другому объекту. Обновите страницу.', 403);
  return {plan: saved.plan, log: saved.log, revision: saved.revision};
}
