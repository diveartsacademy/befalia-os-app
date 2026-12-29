// Food log (14 Dec 2026).
//
// This file starts with an underscore so Vercel does not deploy it as its
// own serverless function. The Hobby plan allows 12, and this app is already
// at 12. api/notion.js calls it when the request is marked food=1.
// /api/food is a rewrite to that, in vercel.json.
//
//   GET ?check=1   counts only. Does not create the database. No photos,
//                  notes, tags or urls.
//   GET ?day=      the day and its week strip. Needs the OS key.
//   POST meal      one meal: a still JPEG, a time, a note and tags. The
//                  first signed-in save creates the Meals database.
//
// Photos are uploaded with Notion's file upload API and stored on the Photo
// files property. The browser has already resized the long edge to about
// 1600 px and flattened a Live Photo to a still JPEG. After the photo is
// kept, the server estimates calories and nutrients when ANTHROPIC_API_KEY
// is set. A failed estimate still saves the meal.
//
// FOOD_DB_ID overrides find-or-create. The parent page is Health.
import { requireKey } from './_auth.js';
import {
  DB_TITLE, FOOD_PAGE, databaseSchema, chooseDb, witaDate, notionUrl,
  cleanMeal, decodeJpeg, toProperties, mapPage, viewModel, counts, parseViewDay,
  NUTRIENT_PROPS, cleanNutrients, historyView,
} from './_food.js';
import { estimateMealPhoto } from './vision.js';
import { notionFetch } from './_notion-fetch.js';

const NOTION = 'https://api.notion.com/v1';
// Database reads stay on the version the rest of this app uses.
const DB_VERSION = '2022-06-28';
// File upload and attaching a file_upload need a current Notion API version.
const FILE_VERSION = '2026-12-01';

let dbCache = null;
export function resetDbCache() { dbCache = null; }

function nid(s) { return String(s || '').replace(/-/g, ''); }

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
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

function headers(version, json) {
  const h = { Authorization: 'Bearer ' + tokenOrThrow(), 'Notion-Version': version };
  if (json) h['Content-Type'] = 'application/json';
  return h;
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
      ? 'Notion says the Health page or the Meals database is not shared with the Befalia OS integration.'
      : 'Notion error: ' + ((d && d.message) || ('HTTP ' + r.status)));
    e.status = 502;
    throw e;
  }
  return d;
}

async function listChildren(H) {
  const blocks = [];
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = '/blocks/' + FOOD_PAGE + '/children?page_size=100' + (cursor ? '&start_cursor=' + encodeURIComponent(cursor) : '');
    const d = await notion(url, H);
    for (const b of d.results || []) blocks.push(b);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return blocks;
}

async function resolveDb(H, { create }) {
  const envId = nid(process.env.FOOD_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const found = chooseDb(await listChildren(H));
  if (found) { dbCache = found; return found; }
  if (!create) return null;
  const d = await notion('/databases', H, {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: FOOD_PAGE },
      title: [{ type: 'text', text: { content: DB_TITLE } }],
      properties: databaseSchema(),
    },
  });
  dbCache = nid(d.id);
  await ensureNutrients(dbCache);
  return dbCache;
}

async function ensureNutrients(db) {
  try {
    const cur = await notion('/databases/' + db, headers(DB_VERSION, true));
    const have = (cur && cur.properties) || {};
    const missing = {};
    Object.keys(NUTRIENT_PROPS).forEach((k) => { if (!have[k]) missing[k] = NUTRIENT_PROPS[k]; });
    if (!Object.keys(missing).length) return;
    await notion('/databases/' + db, headers(DB_VERSION, true), { method: 'PATCH', body: { properties: missing } });
  } catch (e) { /* older meals still load */ }
}

async function readRows(db, H) {
  const out = [];
  let cursor;
  for (let i = 0; i < 20; i++) {
    const body = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const d = await notion('/databases/' + db + '/query', H, { method: 'POST', body });
    for (const pg of d.results || []) {
      if (pg.archived || pg.in_trash) continue;
      if (nid((pg.parent || {}).database_id) && nid(pg.parent.database_id) !== nid(db)) continue;
      out.push(mapPage(pg));
    }
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return out;
}

async function uploadJpeg(bytes) {
  const H = headers(FILE_VERSION, true);
  const created = await notion('/file_uploads', H, {
    method: 'POST',
    body: { mode: 'single_part', filename: 'meal.jpg', content_type: 'image/jpeg' },
  });
  const id = created && created.id;
  if (!id) {
    const e = new Error('Notion did not start the photo upload');
    e.status = 502;
    throw e;
  }
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }), 'meal.jpg');
  const r = await notionFetch(NOTION + '/file_uploads/' + id + '/send', {
    method: 'POST',
    headers: headers(FILE_VERSION, false),
    body: form,
  });
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.object === 'error' || d.status !== 'uploaded') {
    const e = new Error('Notion did not keep the photo' + (d.message ? ': ' + d.message : ''));
    e.status = 502;
    throw e;
  }
  return id;
}

async function insertRow(row, uploadId, db) {
  const pg = await notion('/pages', headers(FILE_VERSION, true), {
    method: 'POST',
    body: { parent: { database_id: db }, properties: toProperties(row, uploadId) },
  });
  return mapPage(pg);
}

function desk(rows, today, day, db) {
  const view = viewModel(rows, today, day);
  view.notion.database = db ? notionUrl(db) : null;
  return view;
}

function requestedDay(q, today) {
  const raw = q && (q.day || q.date);
  if (raw == null || raw === '') return today;
  return parseViewDay(String(raw));
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1)) {
      if (!process.env.NOTION_TOKEN) { send(res, 200, { ok: false, error: 'NOTION_TOKEN is not set' }); return; }
      const H = headers(DB_VERSION, true);
      const db = await resolveDb(H, { create: false });
      if (!db) { send(res, 200, { ok: true, database: false, meals: 0 }); return; }
      const c = counts(await readRows(db, H));
      send(res, 200, { ok: true, database: true, meals: c.meals });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'GET or POST only' }); return; }
    if (!requireKey(req, res)) return;
    const today = witaDate();

    if (req.method === 'GET') {
      const day = requestedDay(req.query, today);
      const H = headers(DB_VERSION, true);
      const db = await resolveDb(H, { create: false });
      const rows = db ? await readRows(db, H) : [];
      const view = desk(rows, today, day, db);
      if (req.query && req.query.range) view.history = historyView(rows, today, String(req.query.range));
      send(res, 200, view);
      return;
    }

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
    body = body || {};
    const action = body.action || 'list';

    if (action === 'list') {
      const day = requestedDay(body, today);
      const H = headers(DB_VERSION, true);
      const db = await resolveDb(H, { create: false });
      const rows = db ? await readRows(db, H) : [];
      send(res, 200, desk(rows, today, day, db));
      return;
    }

    if (action === 'meal') {
      const row = cleanMeal(body, today);
      const bytes = decodeJpeg(body.photo);
      const H = headers(DB_VERSION, true);
      const db = await resolveDb(H, { create: true });
      await ensureNutrients(db);
      let estimate = null;
      try {
        const b64 = String(body.photo || '').replace(/^data:image\/jpeg;base64,/, '');
        estimate = await estimateMealPhoto(b64, 'image/jpeg', row.note);
      } catch (e) { estimate = null; }
      if (estimate && !estimate.error) row.nutrients = cleanNutrients(estimate);
      const uploadId = await uploadJpeg(bytes);
      const saved = await insertRow(row, uploadId, db);
      const rows = await readRows(db, H);
      send(res, 200, {
        ok: true,
        meal: saved,
        estimate: estimate && !estimate.error ? cleanNutrients(estimate) : null,
        estimateError: estimate && estimate.error ? estimate.error : (estimate ? null : 'Nutrition estimate is waiting on ANTHROPIC_API_KEY.'),
        view: desk(rows, today, row.day, db),
      });
      return;
    }

    if (action === 'history') {
      const H = headers(DB_VERSION, true);
      const db = await resolveDb(H, { create: false });
      const rows = db ? await readRows(db, H) : [];
      send(res, 200, { ok: true, history: historyView(rows, today, body.range || 'week') });
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown action' });
  } catch (e) {
    const check = req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1);
    if (check) { send(res, 200, { ok: false, error: String(e.message || e) }); return; }
    send(res, e.status || 500, { ok: false, error: String(e.message || e) });
  }
}
