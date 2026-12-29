// Personal social desk (19 Nov 2026, auto-sync 29 Dec 2026).
//
// This file starts with an underscore so Vercel does not deploy it as its
// own serverless function. The Hobby plan allows 12, and this app already
// had 12. api/notion.js calls it when the request is marked social=1.
// /api/social is a rewrite to that, in vercel.json.
//
//   GET ?check=1   counts only, no key, no numbers, no handles. Does not
//                  create the database.
//   GET            the desk: personal accounts, logged snapshots, ideas,
//                  earnings, and which accounts still need Connect.
//                  Needs the OS key.
//   GET ?cron=1    daily platform sync. Needs Authorization: Bearer CRON_SECRET.
//   GET /tiktok-callback  TikTok Login Kit return. Signed state, no OS key.
//   POST snapshot  one dated reading. A blank stays blank. The same account,
//                  grain and date is refused (409) unless correct:true, which
//                  keeps the earlier row and adds this one.
//   POST idea      a hook and optional caption, newest first on the board.
//                  Also appends a line to the Content Ideas page.
//   POST earning   a date, a platform, and an amount or an outcome.
//   POST status    changes only the status of an idea already on the board.
//   POST sync      YouTube, Instagram and TikTok pull, then optional Zernio.
//                  Auto rows for today and this month are replaced. A Manual
//                  row for the same slot is left as it is.
//   POST tiktok-start  returns the TikTok authorize URL. Needs the OS key.
//
// Storage is a Notion database "Personal Social Tracker" under Social Media
// (SOCIAL_DB_ID overrides the find-or-create). Not DiveArts public.social_metrics.
// Platform keys and refreshed tokens never leave the server.
import { requireKey } from './_auth.js';
import { notionFetch } from './_notion-fetch.js';
import { cronAuthorized } from './_daily.js';
import {
  DB_TITLE, SOCIAL_PAGE, IDEAS_PAGE, databaseSchema, chooseDb, witaDate, notionUrl,
  cleanSnapshot, cleanIdea, cleanEarning, toProperties, mapPage, sameSlot,
  viewModel, ideaLine, counts, IDEA_STATUS, isAutoSource,
} from './_social.js';
import { pullZernio, zernioStatus } from './_zernio-sync.js';
import {
  SETUP_PATH, VAULT_TITLE, connectStatus, pullPlatforms, parseVaultText, vaultText,
  signTikTokState, checkTikTokState, tiktokRedirectUri, tiktokAuthorizeUrl,
  exchangeTikTokCode, envVal,
} from './_social-sync.js';

const NOTION = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';

let dbCache = null;
let vaultCache = null;
export function resetDbCache() { dbCache = null; vaultCache = null; }

function nid(s) { return String(s || '').replace(/-/g, ''); }

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

function redirect(res, url) {
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 302;
  res.setHeader('Location', url);
  res.end();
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
      ? 'Notion says the Social Media page or the tracker database is not shared with the Befalia OS integration.'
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
    const url = '/blocks/' + SOCIAL_PAGE + '/children?page_size=100' + (cursor ? '&start_cursor=' + encodeURIComponent(cursor) : '');
    const d = await notion(url, H);
    for (const b of d.results || []) blocks.push(b);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return blocks;
}

async function resolveDb(H, { create }) {
  const envId = nid(process.env.SOCIAL_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const found = chooseDb(await listChildren(H));
  if (found) { dbCache = found; return found; }
  if (!create) return null;
  const d = await notion('/databases', H, {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: SOCIAL_PAGE },
      title: [{ type: 'text', text: { content: DB_TITLE } }],
      properties: databaseSchema(),
    },
  });
  dbCache = nid(d.id);
  return dbCache;
}

async function ensureSourceOptions(db, H) {
  try {
    const d = await notion('/databases/' + db, H);
    const current = (((d.properties || {}).Source || {}).select || {}).options || [];
    const names = new Set(current.map((o) => o && o.name).filter(Boolean));
    const wanted = ['Manual', 'Zernio', 'YouTube', 'Instagram', 'TikTok'];
    if (wanted.every((n) => names.has(n))) return;
    const options = current.map((o) => ({ name: o.name }));
    for (const name of wanted) if (!names.has(name)) options.push({ name });
    await notion('/databases/' + db, H, { method: 'PATCH', body: { properties: { Source: { select: { options } } } } });
  } catch (e) { /* an older database still accepts Manual; auto rows retry next run */ }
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

async function assertRow(id, db, H) {
  const pg = await notion('/pages/' + nid(id), H);
  if (nid((pg.parent || {}).database_id) !== nid(db)) {
    const e = new Error('That row is not in the Personal Social Tracker');
    e.status = 403;
    throw e;
  }
  return mapPage(pg);
}

async function insertRow(row, db, H) {
  const pg = await notion('/pages', H, {
    method: 'POST',
    body: { parent: { database_id: db }, properties: toProperties(row) },
  });
  return mapPage(pg);
}

async function appendIdea(row, H) {
  const text = ideaLine(row);
  await notion('/blocks/' + IDEAS_PAGE + '/children', H, {
    method: 'PATCH',
    body: { children: [{ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ type: 'text', text: { content: text } }] } }] },
  });
}

function headers() {
  const token = process.env.NOTION_TOKEN;
  if (!token) {
    const e = new Error('NOTION_TOKEN env var is not set in Vercel');
    e.status = 500;
    throw e;
  }
  return { Authorization: 'Bearer ' + token, 'Notion-Version': VERSION, 'Content-Type': 'application/json' };
}

function pageTitle(block) {
  return (block && block.child_page && block.child_page.title) || '';
}

function richPlain(arr) {
  return (arr || []).map((x) => (x && x.plain_text != null ? x.plain_text : ((x && x.text && x.text.content) || ''))).join('');
}

async function readVault(H) {
  if (vaultCache) return vaultCache;
  const children = await listChildren(H);
  const page = children.find((b) => b && b.type === 'child_page' && pageTitle(b) === VAULT_TITLE && b.id);
  if (!page) {
    vaultCache = { id: null, data: { instagram: {}, tiktok: null } };
    return vaultCache;
  }
  const blocks = await notion('/blocks/' + nid(page.id) + '/children?page_size=20', H);
  let text = '';
  for (const b of blocks.results || []) {
    if (b.type === 'code') text += richPlain(b.code && b.code.rich_text);
    else if (b.type === 'paragraph') text += richPlain(b.paragraph && b.paragraph.rich_text);
  }
  vaultCache = { id: nid(page.id), data: parseVaultText(text) };
  return vaultCache;
}

async function writeVault(H, data) {
  const text = vaultText(data);
  const chunks = [];
  for (let i = 0; i < text.length; i += 1900) chunks.push({ type: 'text', text: { content: text.slice(i, i + 1900) } });
  const code = { object: 'block', type: 'code', code: { language: 'json', rich_text: chunks.length ? chunks : [{ type: 'text', text: { content: '{}' } }] } };
  const current = await readVault(H);
  if (!current.id) {
    const created = await notion('/pages', H, {
      method: 'POST',
      body: {
        parent: { type: 'page_id', page_id: SOCIAL_PAGE },
        properties: { title: { title: [{ type: 'text', text: { content: VAULT_TITLE } }] } },
        children: [code],
      },
    });
    vaultCache = { id: nid(created.id), data };
    return;
  }
  const blocks = await notion('/blocks/' + current.id + '/children?page_size=20', H);
  for (const b of blocks.results || []) {
    try { await notionFetch(NOTION + '/blocks/' + nid(b.id), { method: 'DELETE', headers: H }); } catch (e) {}
  }
  await notion('/blocks/' + current.id + '/children', H, { method: 'PATCH', body: { children: [code] } });
  vaultCache = { id: current.id, data };
}

function desk(rows, today, db, vault) {
  const view = viewModel(rows, today);
  view.zernio = zernioStatus();
  view.connect = connectStatus(process.env, (vault && vault.data) || {});
  view.setup = SETUP_PATH;
  view.notion.database = db ? notionUrl(db) : null;
  return view;
}

async function saveSnapshot(body, rows, db, H, today) {
  const row = cleanSnapshot(body, today);
  row.recordedAt = new Date().toISOString();
  const existing = rows.find((r) => sameSlot(r, row));
  if (existing && !body.correct) {
    const e = new Error('A snapshot for this account and date is already kept. It was not overwritten.');
    e.status = 409;
    e.existing = { id: existing.id, when: existing.when, grain: existing.grain, source: existing.source, recordedAt: existing.recordedAt };
    throw e;
  }
  let kept = null;
  if (existing && body.correct) {
    await assertRow(existing.id, db, H);
    await notion('/pages/' + nid(existing.id), H, { method: 'PATCH', body: { properties: { Active: { checkbox: false } } } });
    kept = existing.id;
  }
  const saved = await insertRow(row, db, H);
  return { saved, kept };
}

async function upsertAuto(row, rows, db, H) {
  const existing = rows.find((r) => sameSlot(r, row));
  if (existing && !isAutoSource(existing.source)) return { saved: 0, kept: 1 };
  if (existing && isAutoSource(existing.source)) {
    await notion('/pages/' + nid(existing.id), H, { method: 'PATCH', body: { properties: { Active: { checkbox: false } } } });
    existing.active = false;
  }
  const inserted = await insertRow(row, db, H);
  rows.push(inserted);
  return { saved: 1, kept: 0 };
}

async function runSync(H, today) {
  const vault = await readVault(H);
  const pulled = await pullPlatforms({ env: process.env, vault: vault.data, fetchImpl: fetch, today });
  const zernio = await pullZernio({ env: process.env });
  const snapshots = [].concat(pulled.snapshots || [], zernio.snapshots || []);
  const needDb = snapshots.length > 0;
  const db = await resolveDb(H, { create: needDb });
  if (db && needDb) await ensureSourceOptions(db, H);
  let rows = db ? await readRows(db, H) : [];
  let saved = 0;
  let kept = 0;
  if (db && snapshots.length) {
    for (const row of snapshots) {
      const result = await upsertAuto(row, rows, db, H);
      saved += result.saved;
      kept += result.kept;
    }
  }
  const vaultChanged = JSON.stringify(pulled.vault || {}) !== JSON.stringify(vault.data || {});
  if (vaultChanged && pulled.vault && (pulled.vault.tiktok || Object.keys(pulled.vault.instagram || {}).length)) {
    try { await writeVault(H, pulled.vault); } catch (e) { /* next run retries the refresh */ }
  }
  const nextVault = vaultChanged ? { data: pulled.vault } : vault;
  if (db) rows = await readRows(db, H);
  const view = desk(rows, today, db, nextVault);
  const skipped = pulled.skipped && zernio.skipped;
  return {
    ok: pulled.ok && (zernio.skipped || zernio.ok),
    skipped,
    saved,
    kept,
    fallback: (!pulled.ok || (!zernio.skipped && !zernio.ok) || kept) ? 'manual' : null,
    errors: (pulled.errors || []).map((e) => ({ account: e.account, error: e.error })),
    message: skipped
      ? 'No platform credentials are set yet. Connect each account, or log a snapshot by hand.'
      : (pulled.ok ? '' : 'One or more platforms did not answer. Logged numbers were left as they are.'),
    view,
  };
}

function queryOf(req) {
  return (req && req.query) || {};
}

function isCron(req) {
  const q = queryOf(req);
  if (q.cron === '1' || q.cron === 1) return true;
  return String((req && req.url) || '').indexOf('social-cron') !== -1;
}

function isTikTokCallback(req) {
  const q = queryOf(req);
  if (q.tiktok === 'callback') return true;
  return String((req && req.url) || '').indexOf('tiktok-callback') !== -1;
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1)) {
      const token = process.env.NOTION_TOKEN;
      if (!token) { send(res, 200, { ok: false, error: 'NOTION_TOKEN is not set' }); return; }
      const H = headers();
      const db = await resolveDb(H, { create: false });
      const status = connectStatus(process.env, {});
      const ready = {
        youtube: status.youtube.ready,
        instagram: Object.values(status.instagram).filter((x) => x.ready).length,
        tiktok: status.tiktok.ready,
      };
      if (!db) {
        send(res, 200, { ok: true, accounts: 4, database: false, snapshots: 0, ideas: 0, earnings: 0, zernioConfigured: zernioStatus().configured, platformsReady: ready });
        return;
      }
      const c = counts(await readRows(db, H));
      send(res, 200, { ok: true, accounts: 4, database: true, zernioConfigured: zernioStatus().configured, platformsReady: ready, ...c });
      return;
    }

    if (req.method === 'GET' && isTikTokCallback(req)) {
      const q = queryOf(req);
      const secret = envVal(process.env, 'OS_KEY') || envVal(process.env, 'CRON_SECRET');
      const home = '/?social=tiktok';
      if (q.error) { redirect(res, home + '&tiktok=denied'); return; }
      if (!secret || !checkTikTokState(secret, q.state)) { redirect(res, home + '&tiktok=bad-state'); return; }
      if (!process.env.NOTION_TOKEN) { redirect(res, home + '&tiktok=notion'); return; }
      const exchanged = await exchangeTikTokCode({
        env: process.env, code: q.code, redirectUri: tiktokRedirectUri(req, process.env),
      });
      if (!exchanged.ok) { redirect(res, home + '&tiktok=token'); return; }
      const H = headers();
      const vault = await readVault(H);
      const next = { instagram: vault.data.instagram || {}, tiktok: exchanged.tokens };
      await writeVault(H, next);
      try { await runSync(H, witaDate()); } catch (e) {}
      redirect(res, home + '&tiktok=connected');
      return;
    }

    if (req.method === 'GET' && isCron(req)) {
      const secret = process.env.CRON_SECRET;
      if (!secret) { send(res, 500, { ok: false, error: 'CRON_SECRET env var is not set in Vercel, so the social sync refuses every request' }); return; }
      const header = req.headers.authorization || req.headers.Authorization || '';
      if (!cronAuthorized(header, secret)) { send(res, 401, { ok: false, error: 'unauthorised' }); return; }
      if (!process.env.NOTION_TOKEN) { send(res, 500, { ok: false, error: 'NOTION_TOKEN env var is not set in Vercel' }); return; }
      const H = headers();
      const ran = await runSync(H, witaDate());
      send(res, 200, {
        ok: ran.ok, skipped: ran.skipped, saved: ran.saved, kept: ran.kept,
        errors: (ran.errors || []).length, today: witaDate(),
      });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'GET or POST only' }); return; }
    if (!requireKey(req, res)) return;
    const H = headers();
    const today = witaDate();

    if (req.method === 'GET') {
      const db = await resolveDb(H, { create: false });
      const rows = db ? await readRows(db, H) : [];
      let vault = { data: { instagram: {}, tiktok: null } };
      try { vault = await readVault(H); } catch (e) {}
      send(res, 200, desk(rows, today, db, vault));
      return;
    }

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
    body = body || {};
    const action = body.action || 'list';

    if (action === 'list') {
      const db = await resolveDb(H, { create: false });
      const rows = db ? await readRows(db, H) : [];
      let vault = { data: { instagram: {}, tiktok: null } };
      try { vault = await readVault(H); } catch (e) {}
      send(res, 200, desk(rows, today, db, vault));
      return;
    }

    if (action === 'tiktok-start') {
      const redirectUri = tiktokRedirectUri(req, process.env);
      const secret = envVal(process.env, 'OS_KEY') || envVal(process.env, 'CRON_SECRET');
      if (!envVal(process.env, 'TIKTOK_CLIENT_KEY') || !envVal(process.env, 'TIKTOK_CLIENT_SECRET')) {
        send(res, 400, { ok: false, error: 'Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in Vercel first.', setup: SETUP_PATH });
        return;
      }
      if (!secret) { send(res, 500, { ok: false, error: 'OS_KEY is not set, so TikTok connect cannot start' }); return; }
      const state = signTikTokState(secret);
      send(res, 200, { ok: true, url: tiktokAuthorizeUrl({ env: process.env, redirectUri, state }) });
      return;
    }

    if (action === 'sync') {
      const ran = await runSync(H, today);
      send(res, 200, ran);
      return;
    }

    const db = await resolveDb(H, { create: true });
    let rows = await readRows(db, H);

    if (action === 'snapshot') {
      const { saved, kept } = await saveSnapshot(body, rows, db, H, today);
      rows = await readRows(db, H);
      let vault = { data: { instagram: {}, tiktok: null } };
      try { vault = await readVault(H); } catch (e) {}
      send(res, 200, { ok: true, snapshot: saved, kept, view: desk(rows, today, db, vault) });
      return;
    }

    if (action === 'idea') {
      const row = cleanIdea(body, today);
      row.recordedAt = new Date().toISOString();
      const saved = await insertRow(row, db, H);
      let pageWarning = '';
      try { await appendIdea(saved.hook ? saved : row, H); } catch (e) {
        pageWarning = 'The ideas page could not be updated. The board has the idea.';
      }
      rows = await readRows(db, H);
      let vault = { data: { instagram: {}, tiktok: null } };
      try { vault = await readVault(H); } catch (e) {}
      send(res, 200, { ok: true, idea: saved, pageWarning, view: desk(rows, today, db, vault) });
      return;
    }

    if (action === 'earning') {
      const row = cleanEarning(body, today);
      row.recordedAt = new Date().toISOString();
      const saved = await insertRow(row, db, H);
      rows = await readRows(db, H);
      let vault = { data: { instagram: {}, tiktok: null } };
      try { vault = await readVault(H); } catch (e) {}
      send(res, 200, { ok: true, earning: saved, view: desk(rows, today, db, vault) });
      return;
    }

    if (action === 'status') {
      if (!IDEA_STATUS.includes(body.status)) { send(res, 400, { ok: false, error: 'Unknown status' }); return; }
      const current = await assertRow(body.id, db, H);
      if (current.kind !== 'Idea') { send(res, 400, { ok: false, error: 'Status belongs to an idea' }); return; }
      await notion('/pages/' + nid(current.id), H, { method: 'PATCH', body: { properties: { Status: { select: { name: body.status } } } } });
      rows = await readRows(db, H);
      let vault = { data: { instagram: {}, tiktok: null } };
      try { vault = await readVault(H); } catch (e) {}
      send(res, 200, { ok: true, view: desk(rows, today, db, vault) });
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown action' });
  } catch (e) {
    const check = req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1);
    if (check) { send(res, 200, { ok: false, error: String(e.message || e) }); return; }
    const status = e.status || 500;
    const body = { ok: false, error: String(e.message || e) };
    if (e.existing) body.existing = e.existing;
    if (status === 409) body.conflict = true;
    send(res, status, body);
  }
}
