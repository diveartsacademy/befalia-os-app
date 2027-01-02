// Befa's Kitchen pantry (2 Jan 2027).
//
// Underscore prefix: Vercel does not deploy this as its own function.
// api/notion.js calls this when the request is marked pantry=1.
// /api/pantry rewrites to /api/notion?pantry=1.
//
// The Pantry database is discovered under the same Health page as
// Befa's Kitchen, created on the first signed-in write or list when missing,
// and its id is cached. Photos are sent to Claude and then dropped.
// Pantry names are not written to the log.

import { requireKey } from './_auth.js';
import { KITCHEN_PAGE, chooseDb, fail, witaDate, notionUrl } from './_kitchen.js';
import { notionFetch } from './_notion-fetch.js';
import { readDeskCache, writeDeskCache, clearDeskCache } from './_desk-cache.js';
import {
  PANTRY_TITLE, CATEGORIES, AMOUNTS, pantrySchema, normalizeItem, readBulk,
  dedupeAgainst, expiringSoon, readPhotos, scanSystemPrompt, scanUserPrompt,
  parseScan, cookCriteria, cookSystemPrompt, cookUserPrompt, parseCook, inStock,
} from './_pantry.js';

const NOTION = 'https://api.notion.com/v1';
const DB_VERSION = '2022-06-28';
const MODEL = 'claude-haiku-4-5-20251001';
const FRESH_MS = 30000;

let dbCache = null;
export function resetPantryCache() { dbCache = null; }

function nid(s) { return String(s || '').replace(/-/g, ''); }

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.status(status).json(body);
}

function publicError(e) {
  if (e && e.public && e.message) return e.message;
  return 'Something went wrong.';
}

function tokenOrThrow() {
  const token = process.env.NOTION_TOKEN;
  if (!token) throw fail('NOTION_TOKEN env var is not set in Vercel', 500);
  return token;
}

function headers() {
  return {
    Authorization: 'Bearer ' + tokenOrThrow(),
    'Notion-Version': DB_VERSION,
    'Content-Type': 'application/json',
  };
}

function logNotion(path, status, d) {
  const code = d && d.code ? String(d.code) : '';
  const msg = d && d.message ? String(d.message).slice(0, 180) : '';
  console.log('pantry-notion', status, code, msg, String(path || '').split('?')[0]);
}

async function notion(path, H, opts = {}) {
  let last = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    let r;
    try {
      r = await notionFetch(NOTION + path, {
        method: opts.method || 'GET',
        headers: H,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (e) {
      throw fail('Notion could not be reached', 502);
    }
    let d = {};
    try { d = await r.json(); } catch (e) { d = {}; }
    last = d;
    if (r.ok && d.object !== 'error') return d;
    logNotion(path, r.status, d);
    if (r.status === 429 || d.code === 'rate_limited') {
      const wait = parseInt(r.headers.get('retry-after') || '1', 10);
      await new Promise((resolve) => setTimeout(resolve, Math.max(1, wait) * 1000));
      continue;
    }
    throw fail(d.code === 'object_not_found'
      ? 'Notion says the Health page or the Pantry database is not shared with the Befalia OS integration.'
      : 'Notion could not keep that. Nothing else was changed.', 502);
  }
  throw fail('Notion could not keep that. Nothing else was changed.', 502);
}

async function runtimeCache() {
  try {
    const mod = await import('@vercel/functions');
    return mod.getCache();
  } catch (e) {
    return null;
  }
}

async function rememberDbId(id) {
  const clean = nid(id);
  if (!clean) return;
  dbCache = clean;
  const cache = await runtimeCache();
  if (!cache) return;
  try { await cache.set('pantry-db-id', clean, { ttl: 86400, name: 'pantry-db-id' }); } catch (e) { /* next lookup can find it */ }
}

async function cachedDbId() {
  const envId = nid(process.env.PANTRY_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const cache = await runtimeCache();
  if (!cache) return '';
  try {
    const hit = await cache.get('pantry-db-id');
    const id = nid(typeof hit === 'string' ? hit : '');
    if (id) dbCache = id;
    return id;
  } catch (e) { return ''; }
}

async function listChildren(H) {
  const blocks = [];
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = '/blocks/' + KITCHEN_PAGE + '/children?page_size=100' + (cursor ? '&start_cursor=' + encodeURIComponent(cursor) : '');
    const d = await notion(url, H);
    for (const b of d.results || []) blocks.push(b);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return blocks;
}

async function resolveDb(H, { create }) {
  const cached = await cachedDbId();
  if (cached) return cached;
  const found = chooseDb(await listChildren(H), PANTRY_TITLE);
  if (found) { await rememberDbId(found); return found; }
  if (!create) return null;
  const d = await notion('/databases', H, {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: KITCHEN_PAGE },
      title: [{ type: 'text', text: { content: PANTRY_TITLE } }],
      properties: pantrySchema(),
    },
  });
  await rememberDbId(d.id);
  return dbCache;
}

function plain(prop) {
  if (!prop) return '';
  if (prop.type === 'title') return (prop.title || []).map((x) => x.plain_text || '').join('');
  if (prop.type === 'rich_text') return (prop.rich_text || []).map((x) => x.plain_text || '').join('');
  if (prop.type === 'select') return (prop.select && prop.select.name) || '';
  if (prop.type === 'number') return prop.number;
  if (prop.type === 'date') return (prop.date && prop.date.start) || '';
  return '';
}

function mapItem(page) {
  const p = page.properties || {};
  return {
    id: nid(page.id),
    notionId: nid(page.id),
    name: plain(p.Name) || 'Item',
    category: plain(p.Category) || 'Other',
    qty: plain(p.Qty) == null || plain(p.Qty) === '' ? null : Number(plain(p.Qty)),
    amount: plain(p.Amount) || 'Full',
    expiry: String(plain(p.Expiry) || '').slice(0, 10),
    notes: plain(p.Notes) || '',
    updated: String(plain(p.Updated) || '').slice(0, 10),
  };
}

async function readItems(db, H) {
  const out = [];
  let cursor;
  for (let i = 0; i < 20; i++) {
    const body = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const d = await notion('/databases/' + db + '/query', H, { method: 'POST', body });
    for (const pg of d.results || []) {
      if (pg.archived || pg.in_trash) continue;
      if (nid((pg.parent || {}).database_id) && nid(pg.parent.database_id) !== nid(db)) continue;
      out.push(mapItem(pg));
    }
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

function propsOf(item) {
  const today = witaDate();
  const properties = {
    Name: { title: [{ type: 'text', text: { content: item.name } }] },
    Category: { select: { name: item.category || 'Other' } },
    Amount: { select: { name: item.amount || 'Full' } },
    Qty: { number: item.qty == null ? null : item.qty },
    Notes: { rich_text: item.notes ? [{ type: 'text', text: { content: item.notes } }] : [] },
    Updated: { date: { start: today } },
    Expiry: item.expiry ? { date: { start: item.expiry } } : { date: null },
  };
  return properties;
}

async function writeItem(db, H, item, existing) {
  if (existing && existing.notionId) {
    const pg = await notion('/pages/' + existing.notionId, H);
    if (nid((pg.parent || {}).database_id) !== nid(db)) throw fail('That page is not in the Pantry', 403);
    const next = Object.assign({}, existing, item, { name: item.name || existing.name });
    await notion('/pages/' + existing.notionId, H, { method: 'PATCH', body: { properties: propsOf(next) } });
    return next;
  }
  const created = await notion('/pages', H, {
    method: 'POST',
    body: { parent: { database_id: db }, properties: propsOf(item) },
  });
  return mapItem(created);
}

function cacheKey(db) { return 'pantry-desk:' + db; }

async function listPayload(db, H, { fresh } = {}) {
  if (!fresh) {
    const cached = await readDeskCache(cacheKey(db));
    if (cached && cached.payload && Date.now() - cached.at < FRESH_MS) {
      return Object.assign({}, cached.payload, { cached: true });
    }
  }
  const items = db ? await readItems(db, H) : [];
  const today = witaDate();
  const payload = {
    ok: true,
    items,
    categories: CATEGORIES,
    amounts: AMOUNTS,
    today,
    expiring: items.filter((item) => item.amount !== 'Out' && expiringSoon(item, today)).map((item) => item.id),
    notion: db ? { database: notionUrl(db) } : { database: '' },
    ai: !!process.env.ANTHROPIC_API_KEY,
  };
  if (db) await writeDeskCache(cacheKey(db), payload, 'pantry-desk');
  return payload;
}

async function clearPantryCache(db) {
  if (db) await clearDeskCache(cacheKey(db), 'pantry-desk');
}

function aiCap() {
  const n = parseInt(process.env.PANTRY_AI_DAILY_CAP || '20', 10);
  if (!Number.isFinite(n)) return 20;
  return Math.max(1, Math.min(40, n));
}

async function takeAiSlot() {
  if (!process.env.ANTHROPIC_API_KEY) throw fail('ANTHROPIC_API_KEY is not set, so photo reading and menu ideas are off.', 503);
  const day = witaDate();
  const key = 'pantry-ai:' + day;
  const cache = await runtimeCache();
  let used = 0;
  if (cache) {
    try {
      const hit = await cache.get(key);
      used = Number(hit && hit.used) || 0;
    } catch (e) { used = 0; }
  }
  if (used >= aiCap()) throw fail('Pantry AI limit reached for today. It resets at midnight WITA.', 429);
  if (cache) {
    try { await cache.set(key, { used: used + 1 }, { ttl: 90000, name: key }); } catch (e) { /* cap is best effort across instances */ }
  }
}

async function callClaude(system, content, maxTokens) {
  await takeAiSlot();
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content }],
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw fail('Claude could not read that just now. Nothing was saved.', 502);
  return (((d.content || [])[0] || {}).text) || '';
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
  return body || {};
}

export default async function handler(req, res) {
  const check = req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1);
  try {
    if (check) {
      if (!process.env.NOTION_TOKEN) { send(res, 200, { ok: false, error: 'NOTION_TOKEN is not set' }); return; }
      const H = headers();
      const db = await resolveDb(H, { create: false });
      if (!db) { send(res, 200, { ok: true, database: false, items: 0 }); return; }
      const items = await readItems(db, H);
      send(res, 200, { ok: true, database: true, items: items.length });
      return;
    }

    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) {
      send(res, 405, { ok: false, error: 'GET, POST, PATCH, or DELETE only' });
      return;
    }
    if (!requireKey(req, res)) return;
    const H = headers();

    if (req.method === 'GET') {
      const db = await resolveDb(H, { create: true });
      send(res, 200, await listPayload(db, H));
      return;
    }

    const body = parseBody(req);
    const action = body.action || (req.method === 'PATCH' ? 'patch' : req.method === 'DELETE' ? 'delete' : 'upsert');

    if (action === 'scan') {
      const photos = readPhotos(body);
      const content = photos.map((photo) => ({
        type: 'image',
        source: { type: 'base64', media_type: photo.mime, data: photo.data },
      }));
      content.push({ type: 'text', text: scanUserPrompt(photos.length) });
      const text = await callClaude(scanSystemPrompt(), content, 1200);
      send(res, 200, { ok: true, items: parseScan(text), stored: false });
      return;
    }

    const db = await resolveDb(H, { create: action !== 'cook' });
    if (!db && action !== 'cook') throw fail('The Pantry database could not be opened.');

    if (action === 'cook') {
      const listDb = db || await resolveDb(H, { create: false });
      const items = listDb ? (await listPayload(listDb, H)).items : [];
      const criteria = cookCriteria(body);
      if (!inStock(items).length) {
        send(res, 200, { ok: true, ideas: [], note: 'The pantry has nothing marked in stock, so there is no honest meal to suggest yet.', criteria });
        return;
      }
      const text = await callClaude(cookSystemPrompt(criteria), cookUserPrompt(items, criteria), 1600);
      const parsed = parseCook(text, criteria, items);
      send(res, 200, { ok: true, ideas: parsed.ideas, note: parsed.note, criteria });
      return;
    }

    if (action === 'upsert' || action === 'add' || action === 'bulk') {
      const incoming = dedupeAgainst(await readItems(db, H), readBulk(body));
      const existing = await readItems(db, H);
      const saved = [];
      for (const item of incoming) {
        const hit = existing.find((row) => row.id === item.notionId || row.notionId === item.notionId);
        saved.push(await writeItem(db, H, item, hit));
      }
      await clearPantryCache(db);
      const payload = await listPayload(db, H, { fresh: true });
      send(res, 200, Object.assign(payload, { saved: saved.length, message: saved.length === 1 ? 'Pantry item saved.' : saved.length + ' pantry items saved.' }));
      return;
    }

    if (action === 'patch') {
      const id = nid(body.id || (body.item && body.item.id));
      if (!id) throw fail('Name the pantry item to update.');
      const items = await readItems(db, H);
      const hit = items.find((row) => row.id === id);
      if (!hit) throw fail('That pantry item is not here.', 404);
      const patch = normalizeItem(Object.assign({}, body.item || body, { name: hit.name }), { partial: true });
      const next = Object.assign({}, hit);
      if (patch.amount) next.amount = patch.amount;
      if (patch.qty !== undefined) next.qty = patch.qty;
      if (patch.category) next.category = patch.category;
      if (patch.expiry !== undefined) next.expiry = patch.expiry;
      if (patch.notes !== undefined) next.notes = patch.notes;
      if (body.delta != null) {
        const delta = Number(body.delta);
        if (!Number.isFinite(delta)) throw fail('Quantity change must be a number.');
        next.qty = Math.max(0, (Number(hit.qty) || 0) + delta);
      }
      await writeItem(db, H, next, hit);
      await clearPantryCache(db);
      send(res, 200, await listPayload(db, H, { fresh: true }));
      return;
    }

    if (action === 'delete' || action === 'out') {
      const id = nid(body.id);
      if (!id) throw fail('Name the pantry item to remove.');
      const items = await readItems(db, H);
      const hit = items.find((row) => row.id === id);
      if (!hit) throw fail('That pantry item is not here.', 404);
      if (action === 'out' || body.markOut) {
        await writeItem(db, H, Object.assign({}, hit, { amount: 'Out' }), hit);
      } else {
        const pg = await notion('/pages/' + hit.notionId, H);
        if (nid((pg.parent || {}).database_id) !== nid(db)) throw fail('That page is not in the Pantry', 403);
        await notion('/pages/' + hit.notionId, H, { method: 'PATCH', body: { archived: true } });
      }
      await clearPantryCache(db);
      send(res, 200, Object.assign(await listPayload(db, H, { fresh: true }), { message: action === 'out' || body.markOut ? 'Marked out.' : 'Removed from the pantry.' }));
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown pantry action' });
  } catch (e) {
    const status = (e && e.status) || 500;
    if (check) { send(res, 200, { ok: false, error: publicError(e) }); return; }
    send(res, status === 200 ? 200 : status, { ok: false, error: publicError(e) });
  }
}
