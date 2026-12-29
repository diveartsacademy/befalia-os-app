// Apple Reminders and Siri helpers for the To-Do.
//
// Pure rules only. The HTTP route lives in api/_reminders-route.js.
// Notes may carry `befalia-reminder:<clientId>` so a repeated Shortcut run
// finds the same Notion page instead of creating a second one.
import { isDailyTemplate } from './_daily.js';
import { isFuture, scheduledDay } from './_todo-today.js';

export const REMINDER_LIST = 'Befalia OS';
export const REMINDER_MARK = 'befalia-reminder:';
export const MATCH_PREFIX = 'befalia:';

const CLIENT_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}:\d{2}|Z)?)?$/;

export function nid(s) {
  return String(s || '').replace(/-/g, '');
}

export function reminderNotes(clientId) {
  return REMINDER_MARK + clientId;
}

export function parseReminderId(notes) {
  const m = /(?:^|\n)befalia-reminder:([A-Za-z0-9._:-]{1,80})(?:\n|$)/.exec(String(notes || ''));
  return m ? m[1] : '';
}

export function cleanClientId(value) {
  const s = String(value || '').trim();
  return CLIENT_RE.test(s) ? s : '';
}

export function cleanTitle(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function cleanDue(value) {
  if (value == null || value === '') return null;
  const s = String(value).trim();
  if (!DATE_RE.test(s)) return null;
  return s;
}

export function parseWhen(value) {
  if (value == null || value === '') return null;
  const t = Date.parse(String(value));
  return Number.isFinite(t) ? t : null;
}

// Last-write-wins: if Notion was edited after the client's timestamp, Notion
// keeps the current done state. A missing client timestamp applies the change.
export function notionWins(notionEdited, clientUpdated) {
  const n = parseWhen(notionEdited);
  const c = parseWhen(clientUpdated);
  if (n == null || c == null) return false;
  return n > c;
}

export function isClassEvent(task) {
  return !!(task && task.section === 'Classes' && task.type === 'Event');
}

// Rows the Reminders list may hold: open or done work that the To-Do itself
// would keep, minus parked rows, Focus, daily templates, and class events.
export function isSyncable(task) {
  if (!task || !task.name) return false;
  if (task.status === 'Parked') return false;
  if (task.area === 'Focus') return false;
  if (isDailyTemplate(task.notes)) return false;
  if (isClassEvent(task)) return false;
  return true;
}

export function isOpenSync(task) {
  return isSyncable(task) && !task.done;
}

export function shortcutTodo(task) {
  const due = task.date && task.date.start ? String(task.date.start) : null;
  return {
    id: nid(task.id),
    title: task.name,
    due,
    priority: !!(task.priority || task.urgent),
    done: !!task.done,
    updated: task.edited || task.created || null,
    match: MATCH_PREFIX + nid(task.id),
    notes: MATCH_PREFIX + nid(task.id),
    url: task.url || '',
  };
}

export function openTodos(tasks) {
  return (tasks || []).filter(isOpenSync).map(shortcutTodo);
}

export function completedToday(tasks, today) {
  return (tasks || []).filter((t) => isSyncable(t) && t.done && t.completedOn === today).map(shortcutTodo);
}

export function findByClientId(tasks, clientId) {
  const id = cleanClientId(clientId);
  if (!id) return null;
  return (tasks || []).find((t) => parseReminderId(t.notes) === id) || null;
}

export function findByNotionId(tasks, id) {
  const want = nid(id);
  if (!want) return null;
  return (tasks || []).find((t) => nid(t.id) === want) || null;
}

function dueRank(task, today) {
  const day = scheduledDay(task.date && task.date.start);
  if (day && today && day < today) return 0;
  if (day && today && day === today) return 1;
  if (!day) return 2;
  return 3;
}

export function todayOpen(tasks, today) {
  return (tasks || []).filter((t) => isOpenSync(t) && !isFuture(t, today));
}

export function topOpen(tasks, today, n = 5) {
  return todayOpen(tasks, today).slice().sort((a, b) => {
    const hotA = a.urgent || a.priority || a.status === 'Doing' ? 0 : 1;
    const hotB = b.urgent || b.priority || b.status === 'Doing' ? 0 : 1;
    return dueRank(a, today) - dueRank(b, today) || hotA - hotB
      || ((a.order == null ? 1e9 : a.order) - (b.order == null ? 1e9 : b.order))
      || String(a.name).localeCompare(String(b.name));
  }).slice(0, n);
}

export function spokenList(tasks, today) {
  const top = topOpen(tasks, today, 5);
  if (!top.length) return 'Tidak ada tugas terbuka. No open to-dos.';
  const names = top.map((t, i) => (i + 1) + '. ' + t.name);
  const head = top.length === 1
    ? 'Satu tugas. One to-do. '
    : top.length + ' tugas. ' + top.length + ' to-dos. ';
  return head + names.join('. ') + '.';
}

export function spokenAdded(title, existed) {
  const name = cleanTitle(title);
  if (existed) return 'Sudah ada: ' + name + '. Already on the list.';
  return 'Sudah ditambah: ' + name + '. Added.';
}

export function readBody(req) {
  let body = req && req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch (e) { body = { text: body }; }
  }
  return body && typeof body === 'object' ? body : {};
}

export function collectChanges(body) {
  const out = [];
  const push = (row) => { if (row && typeof row === 'object') out.push(row); };
  if (Array.isArray(body.changes)) body.changes.forEach(push);
  if (Array.isArray(body.done)) body.done.forEach((row) => push(Object.assign({ done: true }, typeof row === 'string' ? { id: row } : row)));
  if (Array.isArray(body.undone)) body.undone.forEach((row) => push(Object.assign({ done: false }, typeof row === 'string' ? { id: row } : row)));
  if (Array.isArray(body.create)) body.create.forEach((row) => push(Object.assign({ create: true }, row)));
  if (body.id || body.clientId || body.title || body.text) push(body);
  return out;
}
