// Shortcut-facing To-Do routes (Reminders sync and Siri).
//
// Underscore prefix: Vercel does not deploy this as its own function.
// Hobby allows 12, and this app is already at 12. api/tasks.js calls this
// when the request is marked reminders=1 or siri=1. /api/reminders and
// /api/siri rewrite here.
//
// Auth is the same check as Health ingest: x-os-key, or HEALTH_INGEST_KEY
// as x-health-key / Bearer. Task titles are never written to the log.
//
// This file does not import api/tasks.js. That module already sits in a
// cycle with the pack logger, and a second cycle would load half-ready exports.
import { healthAuthorized } from './_home-route.js';
import { notionFetch } from './_notion-fetch.js';
import {
  cleanClientId, cleanDue, cleanTitle, collectChanges, completedToday,
  findByClientId, findByNotionId, isSyncable, notionWins, openTodos, readBody,
  reminderNotes, shortcutTodo, spokenAdded, spokenList, nid,
} from './_reminders.js';

const TASKS_DB = (process.env.TASKS_DB_ID || 'ac45a1773bfc4e3c96652745a1ea4c46').replace(/-/g, '');
const NOTION = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';
const TZ = 'Asia/Makassar';

const P = {
  name: 'Name', area: 'Area', section: 'Section', status: 'Status', done: 'Done',
  priority: '⏰ Priority', urgent: '🚨 Urgent', type: 'Type', notes: 'Notes',
  date: 'Date', completedOn: 'Completed on', order: 'Order',
};

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

function witaDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const plain = (arr) => (arr || []).map((x) => x.plain_text != null ? x.plain_text : ((x.text && x.text.content) || '')).join('');
const sel = (p) => (p && p.select && p.select.name) || null;
const chk = (p) => !!(p && p.checkbox);

function mapPage(pg) {
  const pr = pg.properties || {};
  const d = pr[P.date] && pr[P.date].date;
  const c = pr[P.completedOn] && pr[P.completedOn].date;
  return {
    id: nid(pg.id),
    name: plain(pr[P.name] && pr[P.name].title),
    area: sel(pr[P.area]),
    section: sel(pr[P.section]),
    status: sel(pr[P.status]) || 'To do',
    done: chk(pr[P.done]),
    priority: chk(pr[P.priority]),
    urgent: chk(pr[P.urgent]),
    type: sel(pr[P.type]) || 'Task',
    notes: plain(pr[P.notes] && pr[P.notes].rich_text),
    date: d ? { start: d.start, end: d.end || null } : null,
    completedOn: c ? String(c.start).slice(0, 10) : null,
    order: pr[P.order] && typeof pr[P.order].number === 'number' ? pr[P.order].number : null,
    created: pg.created_time,
    edited: pg.last_edited_time,
    url: pg.url,
  };
}

function rt(s) {
  s = String(s || '');
  const out = [];
  for (let i = 0; i < s.length; i += 1900) out.push({ text: { content: s.slice(i, i + 1900) } });
  return out;
}

function tokenOrThrow() {
  const token = process.env.NOTION_TOKEN;
  if (!token) {
    const e = new Error('NOTION_TOKEN env var is not set in Vercel');
    e.status = 500;
    throw e;
  }
  return token;
}

function headers() {
  return {
    Authorization: 'Bearer ' + tokenOrThrow(),
    'Notion-Version': VERSION,
    'Content-Type': 'application/json',
  };
}

async function notion(path, H, opts = {}) {
  const r = await notionFetch(NOTION + path, {
    method: opts.method || 'GET',
    headers: H,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.object === 'error') {
    const e = new Error(d.code === 'object_not_found'
      ? 'Notion says the Tasks database is not shared with the Befalia OS integration.'
      : 'Notion error: ' + ((d && d.message) || ('HTTP ' + r.status)));
    e.status = 502;
    throw e;
  }
  return d;
}

async function listAll(H) {
  const pages = [];
  let cursor;
  for (let i = 0; i < 30; i++) {
    const body = { page_size: 100, sorts: [{ timestamp: 'created_time', direction: 'ascending' }] };
    if (cursor) body.start_cursor = cursor;
    const d = await notion('/databases/' + TASKS_DB + '/query', H, { method: 'POST', body });
    for (const pg of d.results || []) pages.push(pg);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return pages.filter((p) => !p.archived && !p.in_trash).map(mapPage);
}

function queryFlag(req, name) {
  const q = (req && req.query) || {};
  if (q[name] === '1' || q[name] === 1 || q[name] === true) return true;
  const url = String((req && req.url) || '');
  return url.indexOf('/api/' + name) !== -1 || url.indexOf(name + '=1') !== -1;
}

export function isRemindersRequest(req) {
  if (queryFlag(req, 'reminders')) return true;
  const body = readBody(req);
  return body.reminders === true;
}

export function isSiriRequest(req) {
  if (queryFlag(req, 'siri')) return true;
  const body = readBody(req);
  return body.siri === true;
}

function doneProps(done, today) {
  if (done) {
    return {
      [P.done]: { checkbox: true },
      [P.status]: { select: { name: 'Done' } },
      [P.completedOn]: { date: { start: today } },
    };
  }
  return {
    [P.done]: { checkbox: false },
    [P.status]: { select: { name: 'To do' } },
    [P.completedOn]: { date: null },
  };
}

async function setDone(task, done, today, H) {
  const pg = await notion('/pages/' + nid(task.id), H, {
    method: 'PATCH',
    body: { properties: doneProps(!!done, today) },
  });
  return mapPage(pg);
}

function createProps(title, { clientId, due, priority }) {
  const props = {
    [P.name]: { title: rt(title) },
    [P.area]: { select: { name: 'Personal' } },
    [P.type]: { select: { name: 'Task' } },
    [P.status]: { select: { name: 'To do' } },
    [P.done]: { checkbox: false },
    [P.priority]: { checkbox: !!priority },
  };
  if (clientId) props[P.notes] = { rich_text: rt(reminderNotes(clientId)) };
  if (due) props[P.date] = { date: { start: due, end: null } };
  return props;
}

async function createFromReminder(change, pages, today, H) {
  const title = cleanTitle(change.title || change.text || change.name);
  if (!title) {
    const e = new Error('A reminder needs a title');
    e.status = 400;
    throw e;
  }
  const clientId = cleanClientId(change.clientId || change.reminderId || change.client_id);
  if (!clientId) {
    const e = new Error('Create needs a clientId so a repeated run cannot double-create');
    e.status = 400;
    throw e;
  }
  const existing = findByClientId(pages, clientId);
  if (existing) return { task: existing, created: false };
  const due = cleanDue(change.due);
  const pg = await notion('/pages', H, {
    method: 'POST',
    body: { parent: { database_id: TASKS_DB }, properties: createProps(title, { clientId, due, priority: change.priority }) },
  });
  let task = mapPage(pg);
  if (change.done) task = await setDone(task, true, today, H);
  const again = await listAll(H);
  const twins = again.filter((t) => findByClientId([t], clientId));
  if (twins.length > 1) {
    twins.sort((a, b) => String(a.created).localeCompare(String(b.created)));
    const keep = twins[0];
    for (const extra of twins.slice(1)) {
      await notion('/pages/' + nid(extra.id), H, { method: 'PATCH', body: { archived: true } });
    }
    return { task: keep, created: nid(keep.id) === nid(task.id) };
  }
  return { task, created: true };
}

async function applyChange(change, pages, today, H) {
  const id = nid(change.id || '');
  const clientId = cleanClientId(change.clientId || change.reminderId || change.client_id);
  if (!id && (change.create || clientId) && (change.title || change.text || change.name)) {
    const made = await createFromReminder(change, pages, today, H);
    return { op: made.created ? 'created' : 'exists', task: shortcutTodo(made.task) };
  }
  const current = (id && findByNotionId(pages, id)) || (clientId && findByClientId(pages, clientId));
  if (!current) {
    const e = new Error('That to-do was not found');
    e.status = 404;
    throw e;
  }
  if (!isSyncable(current)) {
    const e = new Error('That row is not a Reminders to-do');
    e.status = 403;
    throw e;
  }
  if (!('done' in change)) {
    return { op: 'noop', task: shortcutTodo(current) };
  }
  if (notionWins(current.edited, change.updated || change.modified)) {
    return { op: 'skipped', reason: 'notion-newer', task: shortcutTodo(current) };
  }
  const nextDone = !!change.done;
  if (!!current.done === nextDone) {
    return { op: 'unchanged', task: shortcutTodo(current) };
  }
  const saved = await setDone(current, nextDone, today, H);
  return { op: nextDone ? 'done' : 'undone', task: shortcutTodo(saved) };
}

async function handleReminders(req, res) {
  const today = witaDate();
  const H = headers();
  if (req.method === 'GET') {
    const pages = await listAll(H);
    send(res, 200, {
      ok: true,
      today,
      list: 'Befalia OS',
      conflict: 'last-write-wins',
      todos: openTodos(pages),
      completedToday: completedToday(pages, today),
    });
    return;
  }
  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'GET or POST only' });
    return;
  }
  const body = readBody(req);
  const changes = collectChanges(body);
  if (!changes.length) {
    send(res, 400, { ok: false, error: 'POST needs changes, done, undone, create, or one to-do' });
    return;
  }
  let pages = await listAll(H);
  const results = [];
  for (const change of changes) {
    const result = await applyChange(change, pages, today, H);
    results.push(result);
    pages = await listAll(H);
  }
  send(res, 200, {
    ok: true,
    today,
    conflict: 'last-write-wins',
    results,
    todos: openTodos(pages),
  });
}

async function handleSiri(req, res) {
  const today = witaDate();
  const H = headers();
  if (req.method === 'GET') {
    const pages = await listAll(H);
    const speech = spokenList(pages, today);
    send(res, 200, { ok: true, today, speech, say: speech });
    return;
  }
  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'GET or POST only' });
    return;
  }
  const body = readBody(req);
  const title = cleanTitle(body.text || body.title || body.input || body.dictation || body.name);
  if (!title) {
    send(res, 400, { ok: false, error: 'Say the task', speech: 'Tidak ada teks. No task text.' });
    return;
  }
  const pages = await listAll(H);
  const same = pages.find((t) => isSyncable(t) && !t.done && cleanTitle(t.name).toLowerCase() === title.toLowerCase());
  if (same) {
    const speech = spokenAdded(title, true);
    send(res, 200, { ok: true, existed: true, speech, say: speech, task: shortcutTodo(same) });
    return;
  }
  const pg = await notion('/pages', H, {
    method: 'POST',
    body: { parent: { database_id: TASKS_DB }, properties: createProps(title, { priority: false }) },
  });
  const speech = spokenAdded(title, false);
  send(res, 200, { ok: true, existed: false, speech, say: speech, task: shortcutTodo(mapPage(pg)) });
}

export default async function handler(req, res) {
  try {
    if (!healthAuthorized(req)) {
      send(res, 401, { ok: false, error: 'unauthorised', needKey: true });
      return;
    }
    if (isSiriRequest(req) && !isRemindersRequest(req)) {
      await handleSiri(req, res);
      return;
    }
    await handleReminders(req, res);
  } catch (e) {
    send(res, e.status || 500, { ok: false, error: String(e.message || e) });
  }
}
