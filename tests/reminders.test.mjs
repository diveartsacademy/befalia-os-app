/* Reminders sync and Siri. Invented to-dos only. Run: node tests/reminders.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  cleanClientId, collectChanges, completedToday, findByClientId, isOpenSync,
  isSyncable, notionWins, openTodos, parseReminderId, reminderNotes, shortcutTodo,
  spokenAdded, spokenList, topOpen,
} from '../api/_reminders.js';
import { healthAuthorized } from '../api/_home-route.js';

process.env.OS_KEY = 'os-key';
process.env.HEALTH_INGEST_KEY = 'ingest-key';
process.env.NOTION_TOKEN = 'notion-token-test';
process.env.TASKS_DB_ID = 'ac45a1773bfc4e3c96652745a1ea4c46';

const { default: handler, isRemindersRequest, isSiriRequest } = await import('../api/_reminders-route.js');
const { default: tasksHandler } = await import('../api/tasks.js');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', n, name); };

const TODAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

function task(over) {
  return Object.assign({
    id: 'aaa111', name: 'Buy milk', area: 'Personal', section: null, status: 'To do',
    done: false, priority: false, urgent: false, type: 'Task', notes: '',
    date: null, completedOn: null, order: 10, created: '2026-12-01T00:00:00.000Z',
    edited: '2026-12-29T01:00:00.000Z', url: 'https://www.notion.so/aaa111',
  }, over);
}

await t('shortcut JSON keeps a stable Notion id and the match string', () => {
  const row = shortcutTodo(task({ priority: true, date: { start: '2026-12-30' } }));
  assert.equal(row.id, 'aaa111');
  assert.equal(row.title, 'Buy milk');
  assert.equal(row.due, '2026-12-30');
  assert.equal(row.priority, true);
  assert.equal(row.done, false);
  assert.equal(row.match, 'befalia:aaa111');
  assert.equal(row.notes, 'befalia:aaa111');
});

await t('sync skips parked, Focus, daily templates, and class events', () => {
  assert.equal(isSyncable(task()), true);
  assert.equal(isSyncable(task({ status: 'Parked' })), false);
  assert.equal(isSyncable(task({ area: 'Focus' })), false);
  assert.equal(isSyncable(task({ notes: 'daily-template:take-pills' })), false);
  assert.equal(isSyncable(task({ section: 'Classes', type: 'Event' })), false);
  assert.equal(isOpenSync(task({ done: true })), false);
  const open = openTodos([
    task({ id: '1', name: 'Keep' }),
    task({ id: '2', name: 'Parked', status: 'Parked' }),
    task({ id: '3', name: 'Done', done: true }),
  ]);
  assert.deepEqual(open.map((x) => x.id), ['1']);
});

await t('client ids and reminder markers stay strict', () => {
  assert.equal(cleanClientId(' rem-1 '), 'rem-1');
  assert.equal(cleanClientId('bad id'), '');
  assert.equal(parseReminderId(reminderNotes('rem-1')), 'rem-1');
  assert.equal(findByClientId([task({ notes: reminderNotes('rem-1') })], 'rem-1').id, 'aaa111');
});

await t('last-write-wins keeps the newer Notion edit', () => {
  assert.equal(notionWins('2026-12-29T12:00:00.000Z', '2026-12-29T11:00:00.000Z'), true);
  assert.equal(notionWins('2026-12-29T11:00:00.000Z', '2026-12-29T12:00:00.000Z'), false);
  assert.equal(notionWins('2026-12-29T12:00:00.000Z', ''), false);
});

await t('Siri reads the top five today and speaks Indonesian and English', () => {
  const rows = [
    task({ id: 'a', name: 'Future', date: { start: '2099-01-01' } }),
    task({ id: 'b', name: 'Overdue', date: { start: '2020-01-01' }, urgent: true }),
    task({ id: 'c', name: 'Today', date: { start: TODAY } }),
    task({ id: 'd', name: 'Undated one' }),
    task({ id: 'e', name: 'Undated two' }),
    task({ id: 'f', name: 'Undated three' }),
    task({ id: 'g', name: 'Undated four' }),
    task({ id: 'h', name: 'Done', done: true }),
  ];
  const top = topOpen(rows, TODAY, 5);
  assert.equal(top.length, 5);
  assert.equal(top[0].name, 'Overdue');
  assert.equal(top.some((x) => x.name === 'Future'), false);
  const speech = spokenList(rows, TODAY);
  assert.match(speech, /tugas/);
  assert.match(speech, /to-dos/);
  assert.match(speech, /Overdue/);
  assert.equal(spokenList([], TODAY), 'Tidak ada tugas terbuka. No open to-dos.');
  assert.match(spokenAdded('Beli susu', false), /Sudah ditambah/);
  assert.match(spokenAdded('Beli susu', true), /Already on the list/);
});

await t('completed today is listed for the Shortcut, and request flags match the rewrites', () => {
  const rows = completedToday([
    task({ id: 'z', done: true, completedOn: TODAY, name: 'Packed' }),
    task({ id: 'y', done: true, completedOn: '2020-01-01', name: 'Old' }),
  ], TODAY);
  assert.deepEqual(rows.map((x) => x.id), ['z']);
  assert.equal(isRemindersRequest({ query: { reminders: '1' }, url: '/api/tasks?reminders=1' }), true);
  assert.equal(isSiriRequest({ query: {}, url: '/api/siri', body: {} }), true);
  assert.equal(isRemindersRequest({ query: {}, url: '/api/tasks', body: {} }), false);
  const changes = collectChanges({ id: 'aaa111', done: true });
  assert.equal(changes.length, 1);
});

await t('ingest auth matches Health: x-health-key or Bearer, and x-os-key still works', () => {
  assert.equal(healthAuthorized({ headers: { 'x-health-key': 'ingest-key' } }), true);
  assert.equal(healthAuthorized({ headers: { authorization: 'Bearer ingest-key' } }), true);
  assert.equal(healthAuthorized({ headers: { 'x-os-key': 'os-key' } }), true);
  assert.equal(healthAuthorized({ headers: { 'x-health-key': 'nope' } }), false);
});

const DB = 'ac45a1773bfc4e3c96652745a1ea4c46';
let pages, calls;

function pageOf(id, over = {}) {
  const notes = over.notes || '';
  return {
    id,
    url: 'https://www.notion.so/' + id,
    archived: !!over.archived,
    in_trash: false,
    parent: { database_id: DB },
    created_time: over.created || '2026-12-01T00:00:00.000Z',
    last_edited_time: over.edited || '2026-12-29T01:00:00.000Z',
    properties: {
      Name: { title: [{ plain_text: over.name || 'Buy milk' }] },
      Area: { select: { name: over.area || 'Personal' } },
      Section: { select: over.section ? { name: over.section } : null },
      Status: { select: { name: over.status || (over.done ? 'Done' : 'To do') } },
      Done: { checkbox: !!over.done },
      '⏰ Priority': { checkbox: !!over.priority },
      '🚨 Urgent': { checkbox: !!over.urgent },
      Type: { select: { name: over.type || 'Task' } },
      Notes: { rich_text: notes ? [{ plain_text: notes }] : [] },
      Date: { date: over.due ? { start: over.due } : null },
      'Completed on': { date: over.completedOn ? { start: over.completedOn } : null },
      Order: { number: over.order == null ? 10 : over.order },
    },
  };
}

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ u, method: init.method || 'GET', body });
  if (u.includes('/query')) {
    return new Response(JSON.stringify({ results: pages, has_more: false }), { status: 200 });
  }
  if (u.endsWith('/pages') && init.method === 'POST') {
    const id = 'new' + (pages.length + 1);
    const title = body.properties.Name.title[0].text.content;
    const notes = (((body.properties.Notes || {}).rich_text || [])[0] || {}).text;
    const due = body.properties.Date && body.properties.Date.date && body.properties.Date.date.start;
    const pg = pageOf(id, {
      name: title,
      notes: notes ? notes.content : '',
      due,
      priority: !!(body.properties['⏰ Priority'] && body.properties['⏰ Priority'].checkbox),
    });
    pages.push(pg);
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  const patch = /\/pages\/([^/?]+)$/.exec(u);
  if (patch && init.method === 'PATCH') {
    const pg = pages.find((p) => p.id === patch[1]);
    if (!pg) return new Response(JSON.stringify({ object: 'error', message: 'missing' }), { status: 404 });
    if (body.archived) {
      pg.archived = true;
      return new Response(JSON.stringify(pg), { status: 200 });
    }
    if (body.properties) {
      if (body.properties.Done) pg.properties.Done.checkbox = !!body.properties.Done.checkbox;
      if (body.properties.Status) pg.properties.Status.select = body.properties.Status.select;
      if (body.properties['Completed on']) pg.properties['Completed on'] = body.properties['Completed on'];
      pg.last_edited_time = new Date().toISOString();
    }
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  return new Response('not faked: ' + u, { status: 500 });
};

const run = async (method, { query, url, headers, body } = {}) => {
  const res = {
    s: 0, j: null, h: {},
    setHeader(k, v) { this.h[k] = v; },
    status(s) { this.s = s; return this; },
    json(j) { this.j = j; return this; },
  };
  await handler({ method, headers: headers || {}, query: query || {}, url: url || '', body }, res);
  return res;
};

const reset = () => {
  pages = [pageOf('aaa111', { name: 'Buy milk', due: TODAY })];
  calls = [];
};

await t('no key means no Notion call', async () => {
  reset();
  const r = await run('GET', { query: { reminders: '1' }, url: '/api/reminders' });
  assert.equal(r.s, 401);
  assert.equal(calls.length, 0);
});

await t('GET open to-dos with the ingest key', async () => {
  reset();
  pages.push(pageOf('parked1', { name: 'Hidden', status: 'Parked' }));
  const r = await run('GET', {
    query: { reminders: '1' }, url: '/api/tasks?reminders=1',
    headers: { 'x-health-key': 'ingest-key' },
  });
  assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(r.j.todos.length, 1);
  assert.equal(r.j.todos[0].id, 'aaa111');
  assert.equal(r.j.todos[0].title, 'Buy milk');
  assert.equal(r.j.todos[0].done, false);
  assert.equal(r.j.conflict, 'last-write-wins');
  assert.equal(JSON.stringify(r.j).includes('Hidden'), false);
  assert.equal(JSON.stringify(r.j).includes('notion-token-test'), false);
});

await t('POST ticks a to-do and a stale Reminder loses to Notion', async () => {
  reset();
  const tick = await run('POST', {
    query: { reminders: '1' },
    headers: { 'x-health-key': 'ingest-key' },
    body: { id: 'aaa111', done: true, updated: '2026-12-29T02:00:00.000Z' },
  });
  assert.equal(tick.s, 200, JSON.stringify(tick.j));
  assert.equal(tick.j.results[0].op, 'done');
  pages[0].last_edited_time = '2026-12-29T12:00:00.000Z';
  pages[0].properties.Done.checkbox = true;
  const stale = await run('POST', {
    query: { reminders: '1' },
    headers: { authorization: 'Bearer ingest-key' },
    body: { id: 'aaa111', done: false, updated: '2026-12-29T11:00:00.000Z' },
  });
  assert.equal(stale.j.results[0].op, 'skipped');
  assert.equal(stale.j.results[0].reason, 'notion-newer');
  assert.equal(pages[0].properties.Done.checkbox, true);
});

await t('creating from a Reminder is idempotent on clientId', async () => {
  reset();
  const first = await run('POST', {
    query: { reminders: '1' },
    headers: { 'x-health-key': 'ingest-key' },
    body: { clientId: 'rem-99', title: 'Call Kai', due: TODAY },
  });
  assert.equal(first.s, 200, JSON.stringify(first.j));
  assert.equal(first.j.results[0].op, 'created');
  const second = await run('POST', {
    query: { reminders: '1' },
    headers: { 'x-health-key': 'ingest-key' },
    body: { clientId: 'rem-99', title: 'Call Kai', due: TODAY },
  });
  assert.equal(second.j.results[0].op, 'exists');
  assert.equal(pages.filter((p) => !p.archived && JSON.stringify(p).includes('befalia-reminder:rem-99')).length, 1);
});

await t('Siri list and tambah tugas speak short replies', async () => {
  reset();
  const list = await run('GET', {
    query: { siri: '1' }, url: '/api/siri',
    headers: { 'x-health-key': 'ingest-key' },
  });
  assert.equal(list.s, 200, JSON.stringify(list.j));
  assert.match(list.j.speech, /Buy milk/);
  assert.equal(list.j.say, list.j.speech);
  const add = await run('POST', {
    query: { siri: '1' },
    headers: { 'x-os-key': 'os-key' },
    body: { text: 'Beli susu' },
  });
  assert.equal(add.s, 200, JSON.stringify(add.j));
  assert.match(add.j.speech, /Sudah ditambah: Beli susu/);
  const again = await run('POST', {
    query: { siri: '1' },
    headers: { 'x-health-key': 'ingest-key' },
    body: { text: 'Beli susu' },
  });
  assert.equal(again.j.existed, true);
  assert.equal(pages.filter((p) => p.properties.Name.title[0].plain_text === 'Beli susu' || (p.properties.Name.title[0].text && p.properties.Name.title[0].text.content === 'Beli susu')).length, 1);
});

await t('plain GET /api/tasks stays a counts-only health check, and Hobby still has 12 functions', async () => {
  reset();
  const res = {
    s: 0, j: null,
    setHeader() {},
    status(s) { this.s = s; return this; },
    json(j) { this.j = j; return this; },
  };
  await tasksHandler({ method: 'GET', headers: {}, query: {}, url: '/api/tasks' }, res);
  assert.equal(res.s, 200);
  assert.equal(typeof res.j.total, 'number');
  assert.equal(JSON.stringify(res.j).includes('Buy milk'), false);
  const routed = fs.readdirSync(new URL('../api/', import.meta.url)).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
  assert.ok(routed.length <= 12, routed.join(', '));
  assert.equal(routed.includes('reminders.js'), false);
  const vercel = fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  assert.match(vercel, /\/api\/reminders/);
  assert.match(vercel, /\/api\/siri/);
  const docs = fs.readFileSync(new URL('../docs/apple-watch.md', import.meta.url), 'utf8');
  assert.match(docs, /<BASE_URL>/);
  assert.match(docs, /<KEY>/);
  assert.match(docs, /x-health-key/);
  assert.match(docs, /Get Contents of URL/);
  assert.match(docs, /Repeat with Each/);
  assert.match(docs, /Find Reminders/);
  assert.match(docs, /Add New Reminder/);
  assert.equal(/https:\/\/befalia-os-app\.vercel\.app/.test(docs), false);
  assert.equal(/HEALTH_INGEST_KEY\s*[:=]\s*['\"][^'\"]+['\"]/.test(docs), false);
});

console.log(n + ' reminders tests passed');
