// Befa's Kitchen (28 Dec 2026).
//
// Underscore prefix: Vercel does not deploy this as its own function.
// Hobby allows 12, and this app is already at 12. api/notion.js calls this
// when the request is marked kitchen=1. /api/kitchen rewrites here.
//
//   GET ?check=1   counts only. Does not create the database. No recipe text.
//   GET            the kitchen desk. Needs the OS key. Does not create.
//   POST bootstrap first signed-in setup: creates the database and seeds
//                  the starter recipes as To Try. Does not invent history.
//
// Kitchen text is not written to the log. AI uses ANTHROPIC_API_KEY.
// A missing key leaves Ask My Chef on the local rules.
import { requireKey } from './_auth.js';
import {
  DB_TITLE, KITCHEN_PAGE, databaseSchema, chooseDb, witaDate, witaStamp, notionUrl,
  fail, clip, uid, toProperties, mapPage, blocksFromBody, textFromBlocks, parseBody,
  defaultPrefs, cleanPrefs, seedHumanRecipes, seedKaiRecipes, presentRecipe,
  scaleRecipe, estimateNutrition, healthBadges, sugarAwareness, kaiScreen,
  kaiPortionAdvice, buildShoppingList, shoppingWhatsApp, cookbookHtml, recipeHtml,
  canPromoteToMaster, applyStatus, snapshotVersion, compareVersions, cleanLog,
  parseNaturalLanguage, dailyRecommendations, whatCanICook, dashboardStats,
  humanNutritionTotal, kaiNutritionTotal, lighterVersion, emptyKaiProfile, counts,
  STATUSES,
} from './_kitchen.js';
import { needsPhoto, photoSeed, pollinationsUrl, displayPhoto, isDurablePhoto } from './_kitchen-photo.js';
import { decodeJpeg } from './_food.js';
import { notionFetch } from './_notion-fetch.js';

const NOTION = 'https://api.notion.com/v1';
const DB_VERSION = '2022-06-28';
const FILE_VERSION = '2026-12-01';
const MODEL = 'claude-haiku-4-5-20251001';

let dbCache = null;
let deskMem = null;
let photoBusy = false;
const DESK_FRESH_MS = 45000;
export function resetDbCache() { dbCache = null; deskMem = null; photoBusy = false; deskRefresh = null; }

export async function prewarmDesk() {
  if (!process.env.NOTION_TOKEN) return false;
  const H = headers(true);
  const db = await resolveDb(H, { create: false });
  if (!db) return false;
  await rememberDbId(db);
  const cached = await readDeskCache(db);
  if (cached && cached.payload) return true;
  const { state } = await loadState(db, H);
  await writeDeskCache(db, deskPayload(state, db));
  return true;
}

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

function headers(json) {
  const h = { Authorization: 'Bearer ' + tokenOrThrow(), 'Notion-Version': DB_VERSION };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

function aiOn() { return !!process.env.ANTHROPIC_API_KEY; }
// Pollinations is the default photo provider and needs no key.
function imageOn() { return true; }

function fileHeaders(json) {
  const h = { Authorization: 'Bearer ' + tokenOrThrow(), 'Notion-Version': FILE_VERSION };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

function imageCap() {
  const n = parseInt(process.env.KITCHEN_IMAGE_DAILY_CAP || '30', 10);
  if (!Number.isFinite(n)) return 30;
  return Math.max(1, Math.min(80, n));
}

function capLimit() {
  const n = parseInt(process.env.KITCHEN_DAILY_CAP || '20', 10);
  if (!Number.isFinite(n)) return 20;
  return Math.max(1, Math.min(50, n));
}

function logNotion(path, status, d) {
  const code = d && d.code ? String(d.code) : '';
  const msg = d && d.message ? String(d.message).slice(0, 180) : '';
  console.log('kitchen-notion', status, code, msg, String(path || '').split('?')[0]);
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
      ? 'Notion says the Health page or the Kitchen database is not shared with the Befalia OS integration.'
      : 'Notion could not keep that. Nothing else was changed.', 502);
  }
  throw fail('Notion could not keep that. Nothing else was changed.', 502);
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
  const envId = nid(process.env.KITCHEN_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const found = chooseDb(await listChildren(H));
  if (found) { dbCache = found; return found; }
  if (!create) return null;
  const d = await notion('/databases', H, {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: KITCHEN_PAGE },
      title: [{ type: 'text', text: { content: DB_TITLE } }],
      properties: databaseSchema(),
    },
  });
  dbCache = nid(d.id);
  return dbCache;
}

async function readRows(db, H) {
  const out = [];
  let cursor;
  for (let i = 0; i < 30; i++) {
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

async function readBlocks(id, H) {
  const blocks = [];
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = '/blocks/' + id + '/children?page_size=100' + (cursor ? '&start_cursor=' + encodeURIComponent(cursor) : '');
    const d = await notion(url, H);
    for (const b of d.results || []) blocks.push(b);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return blocks;
}

async function clearChildren(id, H) {
  const blocks = await readBlocks(id, H);
  for (const b of blocks) {
    if (!b.id || b.type === 'child_page' || b.type === 'child_database' || b.type === 'image') continue;
    await notion('/blocks/' + b.id, H, { method: 'DELETE' });
  }
}

async function appendChildren(id, blocks, H) {
  for (let i = 0; i < blocks.length; i += 90) {
    await notion('/blocks/' + id + '/children', H, { method: 'PATCH', body: { children: blocks.slice(i, i + 90) } });
  }
}

async function writeBody(id, obj, H, fresh) {
  const blocks = blocksFromBody(obj);
  if (!fresh) await clearChildren(id, H);
  if (blocks.length) await appendChildren(id, blocks, H);
}

async function createRow(row, body, db, H) {
  const pg = await notion('/pages', H, {
    method: 'POST',
    body: {
      parent: { database_id: db },
      properties: toProperties(row),
      children: blocksFromBody(body).slice(0, 90),
    },
  });
  const summary = mapPage(pg);
  const rest = blocksFromBody(body).slice(90);
  if (rest.length) await appendChildren(summary.notionId, rest, H);
  return summary;
}

async function updateRow(summary, row, body, db, H) {
  const pg = await notion('/pages/' + summary.notionId, H);
  const parent = nid((pg.parent || {}).database_id);
  if (!parent || parent !== nid(db)) throw fail('That page is not in Befa\'s Kitchen', 403);
  await notion('/pages/' + summary.notionId, H, { method: 'PATCH', body: { properties: toProperties(row) } });
  await writeBody(summary.notionId, body, H, false);
}

async function loadBody(summary, H) {
  const blocks = await readBlocks(summary.notionId, H);
  return parseBody(textFromBlocks(blocks)) || {};
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next;
      next += 1;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.max(1, Math.min(limit, items.length || 1));
  if (items.length) await Promise.all(Array.from({ length: n }, worker));
  return out;
}

function deskKey(db) { return 'kitchen-desk:' + String(db || ''); }

function buildId() {
  return String(process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_ID || 'dev').slice(0, 7);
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
  try { await cache.set('kitchen-db-id', clean, { ttl: 86400, name: 'kitchen-db-id' }); } catch (e) { /* the next lookup can find it again */ }
}

async function cachedDbId() {
  const envId = nid(process.env.KITCHEN_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const cache = await runtimeCache();
  if (!cache) return '';
  try {
    const hit = await cache.get('kitchen-db-id');
    const id = nid(typeof hit === 'string' ? hit : '');
    if (id) dbCache = id;
    return id;
  } catch (e) { return ''; }
}

async function readDeskCache(db) {
  const key = deskKey(db);
  if (deskMem && deskMem.key === key && deskMem.payload) return deskMem;
  const cache = await runtimeCache();
  if (!cache) return null;
  try {
    const hit = await cache.get(key);
    if (hit && hit.payload && hit.payload.ok) {
      deskMem = { key, at: Number(hit.at) || 0, payload: hit.payload };
      return deskMem;
    }
  } catch (e) { /* memory cache still helps a warm instance */ }
  return null;
}

async function writeDeskCache(db, payload) {
  const key = deskKey(db);
  deskMem = { key, at: Date.now(), payload };
  const cache = await runtimeCache();
  if (!cache) return;
  try {
    await cache.set(key, { at: deskMem.at, payload }, { ttl: 600, tags: ['kitchen-desk'], name: 'kitchen-desk' });
  } catch (e) {
    console.log('kitchen-load', 'cache-write-failed', String(e && e.message || e).slice(0, 80));
  }
}

async function clearDeskCache() {
  deskMem = null;
  const cache = await runtimeCache();
  if (!cache) return;
  try { await cache.expireTag('kitchen-desk'); } catch (e) { /* a later write replaces the entry */ }
}

function cachedDesk(entry) {
  return Object.assign({}, entry.payload, { build: buildId(), cached: true });
}

let deskRefresh = null;
function refreshDesk(db, H) {
  if (deskRefresh) return deskRefresh;
  deskRefresh = loadState(db, H).then(async ({ state }) => {
    const payload = deskPayload(state, db);
    await writeDeskCache(db, payload);
    return payload;
  }).finally(() => { deskRefresh = null; });
  return deskRefresh;
}

async function loadState(db, H, prefs) {
  const rows = db ? await readRows(db, H) : [];
  const state = {
    recipes: [], versions: [], logs: [], plans: [], shops: [], pantry: [],
    prefs: defaultPrefs(), kai: emptyKaiProfile(), kaiLogs: [], recos: [],
    purchases: [], waste: [], undos: [],
  };
  const active = rows.filter((row) => !(row.archived && row.kind !== 'Recipe'));
  const pages = await mapPool(active, 2, async (row) => {
    const blocks = await readBlocks(row.notionId, H);
    return { body: parseBody(textFromBlocks(blocks)) || {}, blocks };
  });
  for (let i = 0; i < active.length; i++) {
    const row = active[i];
    const body = pages[i].body;
    const blocks = pages[i].blocks;
    if (row.kind === 'Recipe') {
      const recipe = Object.assign({ notionId: row.notionId }, body);
      if (!String(recipe.name || '').trim()) recipe.name = String(row.title || '').trim() || 'Recipe';
      if (!String(recipe.id || '').trim()) recipe.id = String(row.recipeId || row.notionId || '').trim();
      if (!recipe.status) recipe.status = row.status || 'To Try';
      if (!recipe.audience) recipe.audience = row.audience || 'Human';
      if (row.photo) recipe.cover = row.photo;
      if (!isDurablePhoto(recipe.cover)) {
        const img = (blocks || []).find((b) => b && b.type === 'image' && b.image && b.image.file && b.image.file.url);
        if (img) recipe.cover = img.image.file.url;
      }
      state.recipes.push(recipe);
    }
    else if (row.kind === 'Version') state.versions.push(Object.assign({ notionId: row.notionId, recipeId: body.recipeId || row.recipeId }, body));
    else if (row.kind === 'Log') state.logs.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Plan') state.plans.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Shop') state.shops.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Pantry') state.pantry.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Prefs') state.prefs = cleanPrefs(body);
    else if (row.kind === 'Kai') state.kai = Object.assign(emptyKaiProfile(), body);
    else if (row.kind === 'KaiLog') state.kaiLogs.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Reco') state.recos.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Purchase') state.purchases.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Waste') state.waste.push(Object.assign({ notionId: row.notionId }, body));
    else if (row.kind === 'Undo') state.undos.push(Object.assign({ notionId: row.notionId }, body));
  }
  const p = cleanPrefs(prefs || state.prefs);
  state.prefs = p;
  state.recipes = state.recipes.map((r) => presentRecipe(r, p));
  return { rows, state };
}

function findRow(rows, kind, id) {
  return (rows || []).find((r) => r.kind === kind && (r.recipeId === id || (r.title && r.title === id)));
}

function logPhoto(reason, recipe) {
  console.log('kitchen-photo', String(reason || 'unknown'), recipe && recipe.id ? String(recipe.id) : '');
}

function withPhoto(recipe) {
  if (!recipe) return recipe;
  return Object.assign({}, recipe, { photoUrl: displayPhoto(recipe) });
}

function liveReco(reco, recipes) {
  const byId = {};
  (recipes || []).forEach((r) => { if (r && r.id) byId[r.id] = r; });
  const slot = (item) => (item && item.id && byId[item.id]) ? byId[item.id] : withPhoto(item);
  const next = Object.assign({}, reco || {});
  ['featured', 'breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'drink', 'kai'].forEach((key) => {
    if (next[key]) next[key] = slot(next[key]);
  });
  return next;
}

function deskPayload(state, db, extra) {
  const today = witaDate();
  const recipes = (state.recipes || []).map(withPhoto);
  const reco = liveReco((state.recos || []).find((r) => r.day === today) || dailyRecommendations(state, today, state.prefs), recipes);
  if (extra && extra.recipe) extra = Object.assign({}, extra, { recipe: withPhoto(extra.recipe) });
  return Object.assign({
    ok: true,
    ai: aiOn(),
    images: imageOn(),
    needsSetup: !db,
    today,
    prefs: state.prefs,
    recipes,
    versions: state.versions,
    logs: state.logs,
    plans: state.plans,
    shops: state.shops,
    pantry: state.pantry,
    kai: state.kai,
    kaiLogs: state.kaiLogs,
    reco,
    purchases: state.purchases,
    waste: state.waste,
    stats: dashboardStats(state),
    build: buildId(),
    notion: { database: db ? notionUrl(db) : null },
    schedule: {
      dailyRefreshConfigured: false,
      note: 'A morning refresh is not active. Recommendations are stored for the WITA day when Kitchen is opened.',
    },
  }, extra || {});
}

async function saveKind(db, H, rows, kind, id, title, body, extra) {
  const rowMeta = Object.assign({
    kind, id, recipeId: (body && body.recipeId) || id, title, name: title,
    status: (extra && extra.status) || 'To Try',
    audience: (extra && extra.audience) || 'Human',
    when: (extra && extra.when) || witaDate(),
    archived: false,
  }, extra || {});
  const existing = (rows || []).find((r) => r.kind === kind && r.recipeId === id);
  if (existing) {
    await updateRow(existing, rowMeta, body, db, H);
    return existing;
  }
  return createRow(rowMeta, body, db, H);
}

async function bootstrap(db, H) {
  const { rows, state } = await loadState(db, H);
  if (state.recipes.length) return loadState(db, H);
  const prefs = defaultPrefs();
  await saveKind(db, H, rows, 'Prefs', 'prefs', 'Kitchen preferences', prefs);
  await saveKind(db, H, rows, 'Kai', 'kai', "Kai's profile", emptyKaiProfile(), { audience: 'Kai' });
  for (const recipe of seedHumanRecipes().concat(seedKaiRecipes())) {
    const original = snapshotVersion(recipe, 'Original recipe', 'original');
    recipe.currentVersionId = original.id;
    await saveKind(db, H, [], 'Recipe', recipe.id, recipe.name, recipe, { status: 'To Try', audience: recipe.audience });
    await saveKind(db, H, [], 'Version', original.id, recipe.name + ' · original', original, { audience: recipe.audience, recipeId: recipe.id });
  }
  return loadState(db, H);
}

async function callModel(system, user) {
  const key = process.env.ANTHROPIC_API_KEY;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 800,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw fail('Ask My Chef could not reach the model. You can still cook from the saved recipes.', 502);
  const text = (((d.content || [])[0] || {}).text) || '';
  return text;
}

async function ensurePhotoProp(db) {
  const cur = await notion('/databases/' + db, fileHeaders(true));
  if (cur.properties && cur.properties.Photo) return;
  await notion('/databases/' + db, fileHeaders(true), { method: 'PATCH', body: { properties: { Photo: { files: {} } } } });
}

async function uploadJpeg(bytes) {
  const created = await notion('/file_uploads', fileHeaders(true), {
    method: 'POST',
    body: { mode: 'single_part', filename: 'recipe.jpg', content_type: 'image/jpeg' },
  });
  const id = created && created.id;
  if (!id) throw fail('Notion did not start the recipe photo upload', 502);
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }), 'recipe.jpg');
  const r = await notionFetch(NOTION + '/file_uploads/' + id + '/send', {
    method: 'POST',
    headers: fileHeaders(false),
    body: form,
  });
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.object === 'error' || d.status !== 'uploaded') {
    logNotion('/file_uploads/send', r.status, d);
    throw fail('Notion did not keep the recipe photo', 502);
  }
  return id;
}

async function attachImageBlock(notionId, uploadId) {
  await notion('/blocks/' + notionId + '/children', fileHeaders(true), {
    method: 'PATCH',
    body: {
      children: [{
        object: 'block',
        type: 'image',
        image: { type: 'file_upload', file_upload: { id: String(uploadId) } },
      }],
    },
  });
  const blocks = await readBlocks(notionId, fileHeaders(true));
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    const url = b && b.type === 'image' && b.image && b.image.file && b.image.file.url;
    if (/^https:\/\//.test(url || '')) return url;
  }
  return '';
}

async function attachPhoto(notionId, uploadId) {
  await notion('/pages/' + notionId, fileHeaders(true), {
    method: 'PATCH',
    body: {
      properties: {
        Photo: { type: 'files', files: [{ name: 'recipe.jpg', type: 'file_upload', file_upload: { id: String(uploadId) } }] },
      },
    },
  });
  const pg = await notion('/pages/' + notionId, fileHeaders(true));
  const files = (((pg || {}).properties || {}).Photo || {}).files || [];
  const f = files[0];
  const url = f && ((f.file && f.file.url) || (f.external && f.external.url)) || '';
  return /^https:\/\//.test(url) ? url : '';
}

function jpegBytes(buf) {
  return buf && buf.length >= 32 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

async function generatePollinationsJpeg(recipe) {
  const url = pollinationsUrl(recipe, photoSeed(recipe));
  let r;
  try {
    r = await fetch(url, {
      headers: { Accept: 'image/jpeg' },
      signal: AbortSignal.timeout(45000),
    });
  } catch (e) {
    return { ok: false, reason: 'generate-failed' };
  }
  if (r.status === 402 || r.headers.get('retry-after')) {
    const wait = parseInt(r.headers.get('retry-after') || '45', 10);
    return { ok: false, reason: 'rate-limited', retryAfter: Number.isFinite(wait) ? Math.max(1, wait) : 45 };
  }
  if (!r.ok) return { ok: false, reason: 'generate-failed' };
  const type = String(r.headers.get('content-type') || '');
  if (type && type.indexOf('image/') !== 0 && type.indexOf('application/octet-stream') !== 0) {
    return { ok: false, reason: 'generate-failed' };
  }
  const buf = Buffer.from(await r.arrayBuffer());
  if (!jpegBytes(buf) || buf.length > 2500000) return { ok: false, reason: 'generate-failed' };
  return { ok: true, bytes: buf, source: 'pollinations', url };
}

async function generateJpeg(recipe) {
  return generatePollinationsJpeg(recipe);
}

async function attachExternalPhoto(notionId, url) {
  await notion('/pages/' + notionId, fileHeaders(true), {
    method: 'PATCH',
    body: {
      properties: {
        Photo: { type: 'files', files: [{ name: 'recipe.jpg', type: 'external', external: { url: String(url) } }] },
      },
    },
  });
  const pg = await notion('/pages/' + notionId, fileHeaders(true));
  const files = (((pg || {}).properties || {}).Photo || {}).files || [];
  const f = files[0];
  const href = f && ((f.file && f.file.url) || (f.external && f.external.url)) || '';
  return /^https:\/\//.test(href) ? href : '';
}

async function saveRecipePhoto(db, H, recipe, bytes, source, extra) {
  await ensurePhotoProp(db);
  const uploadId = await uploadJpeg(bytes);
  const notionId = recipe.notionId;
  if (!notionId) throw fail('That recipe is not here', 404);
  let cover = '';
  try {
    cover = await attachPhoto(notionId, uploadId);
  } catch (e) {
    logPhoto('attach-property-failed', recipe);
  }
  if (!isDurablePhoto(cover)) {
    try { cover = await attachImageBlock(notionId, uploadId); } catch (e) { logPhoto('attach-block-failed', recipe); }
  }
  if (!isDurablePhoto(cover)) throw fail('Notion did not keep the recipe photo', 502);
  const next = Object.assign({}, recipe, extra || {}, {
    cover,
    photos: cover ? [cover] : (recipe.photos || []),
    photoFileId: uploadId,
    photoSource: source,
    updated: witaStamp(),
  });
  const rows = await readRows(db, H);
  await saveKind(db, H, rows, 'Recipe', next.id, next.name, next, { status: next.status, audience: next.audience });
  return next;
}

async function saveRecipePhotoUrl(db, H, recipe, url, source, extra) {
  await ensurePhotoProp(db);
  const notionId = recipe.notionId;
  if (!notionId) throw fail('That recipe is not here', 404);
  const cover = await attachExternalPhoto(notionId, url);
  const next = Object.assign({}, recipe, extra || {}, {
    cover: cover || url,
    photos: [cover || url],
    photoSource: source,
    photoUrl: url,
    updated: witaStamp(),
  });
  const rows = await readRows(db, H);
  await saveKind(db, H, rows, 'Recipe', next.id, next.name, next, { status: next.status, audience: next.audience });
  return next;
}

async function peekImageMeter(db, H, today) {
  const rows = await readRows(db, H);
  const meter = rows.find((r) => r.kind === 'Meter' && (r.recipeId === 'image-meter' || r.title === 'image-meter'));
  let used = 0;
  if (meter) {
    const body = await loadBody(meter, H);
    if (body.day === today) used = Number(body.used) || 0;
  }
  return { capped: used >= imageCap(), used, rows };
}

async function bumpImageMeter(db, H, today, rows, used) {
  const next = { day: today, used: used + 1 };
  await saveKind(db, H, rows, 'Meter', 'image-meter', 'image-meter', next);
  return next.used;
}

async function fillOnePhoto(db, H, recipe, force) {
  if (!force && !needsPhoto(recipe)) return { recipe, skipped: true };
  const today = witaDate();
  const meter = await peekImageMeter(db, H, today);
  if (meter.capped) {
    logPhoto('capped', recipe);
    return { recipe, skipped: true, reason: 'capped' };
  }
  const target = force
    ? Object.assign({}, recipe, { photoRev: (Number(recipe.photoRev) || 0) + 1 })
    : recipe;
  const generated = await generateJpeg(target);
  if (!generated || !generated.ok) {
    const reason = (generated && generated.reason) || 'generate-failed';
    logPhoto(reason, recipe);
    return {
      recipe,
      skipped: true,
      reason,
      retryAfter: generated && generated.retryAfter,
    };
  }
  let saved;
  try {
    saved = await saveRecipePhoto(db, H, target, generated.bytes, generated.source || 'pollinations', {
      photoRev: target.photoRev || 0,
      photoSeed: photoSeed(target),
      photoUrl: generated.url || '',
    });
  } catch (e) {
    if (generated.url) {
      try {
        saved = await saveRecipePhotoUrl(db, H, target, generated.url, generated.source || 'pollinations', {
          photoRev: target.photoRev || 0,
          photoSeed: photoSeed(target),
        });
      } catch (e2) {
        logPhoto('store-failed', recipe);
        return { recipe, skipped: true, reason: 'store-failed' };
      }
    } else {
      logPhoto('store-failed', recipe);
      return { recipe, skipped: true, reason: 'store-failed' };
    }
  }
  try { await bumpImageMeter(db, H, today, meter.rows, meter.used); } catch (e) { logPhoto('meter-failed', recipe); }
  return { recipe: saved, skipped: false };
}

async function reserveMeter(db, H, today) {
  const rows = await readRows(db, H);
  const meter = rows.find((r) => r.kind === 'Meter');
  let used = 0;
  if (meter) {
    const body = await loadBody(meter, H);
    if (body.day === today) used = Number(body.used) || 0;
  }
  if (used >= capLimit()) return { capped: true, used };
  const next = { day: today, used: used + 1 };
  await saveKind(db, H, rows, 'Meter', 'meter', 'Kitchen AI meter · ' + today + ' · ' + next.used, next);
  return { capped: false, used: next.used };
}

export default async function handler(req, res) {
  const check = req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1);
  try {
    if (check) {
      if (!process.env.NOTION_TOKEN) { send(res, 200, { ok: false, error: 'NOTION_TOKEN is not set' }); return; }
      const H = headers(true);
      const db = await resolveDb(H, { create: false });
      if (!db) { send(res, 200, { ok: true, database: false, recipes: 0, logs: 0, pantry: 0 }); return; }
      const c = counts(await readRows(db, H));
      send(res, 200, { ok: true, database: true, recipes: c.recipes, logs: c.logs, pantry: c.pantry });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'GET or POST only' }); return; }
    if (!requireKey(req, res)) return;
    const H = headers(true);

    if (req.method === 'GET') {
      const q0 = req.query || {};
      const envDb = await cachedDbId();
      if (!q0.id && envDb) {
        const early = await readDeskCache(envDb);
        if (early && early.payload) {
          send(res, 200, cachedDesk(early));
          if (Date.now() - early.at >= DESK_FRESH_MS) {
            refreshDesk(envDb, H).catch((e) => console.log('kitchen-load', 'refresh-failed', String(e && e.message || e).slice(0, 80)));
          }
          return;
        }
      }
      const db = await resolveDb(H, { create: false });
      if (db) await rememberDbId(db);
      if (!db) {
        send(res, 200, deskPayload({
          recipes: [], versions: [], logs: [], plans: [], shops: [], pantry: [],
          prefs: defaultPrefs(), kai: emptyKaiProfile(), kaiLogs: [], recos: [],
          purchases: [], waste: [],
        }, null));
        return;
      }
      const q = req.query || {};
      const started = Date.now();
      if (!q.id) {
        const cached = await readDeskCache(db);
        if (cached && cached.payload) {
          console.log('kitchen-load', Date.now() - started, 'cache');
          send(res, 200, cachedDesk(cached));
          if (Date.now() - cached.at >= DESK_FRESH_MS) {
            refreshDesk(db, H).catch((e) => console.log('kitchen-load', 'refresh-failed', String(e && e.message || e).slice(0, 80)));
          }
          return;
        }
      }
      const { state } = await loadState(db, H);
      if (q.id) {
        const recipe = state.recipes.find((r) => r.id === q.id);
        if (!recipe) { send(res, 404, { ok: false, error: 'That recipe is not here' }); return; }
        send(res, 200, { ok: true, recipe: withPhoto(recipe), versions: state.versions.filter((v) => v.recipeId === recipe.id) });
        return;
      }
      const payload = deskPayload(state, db);
      await writeDeskCache(db, payload);
      console.log('kitchen-load', Date.now() - started, 'notion', (state.recipes || []).length);
      send(res, 200, payload);
      return;
    }

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
    body = body || {};
    const action = body.action || '';
    if (action !== 'ensurePhotos') await clearDeskCache();

    if (action === 'bootstrap') {
      const db = await resolveDb(H, { create: true });
      const { state } = await bootstrap(db, H);
      send(res, 200, deskPayload(state, db, { message: 'Kitchen is ready. Starter recipes are To Try, not cooked or mastered.' }));
      return;
    }

    const db = await resolveDb(H, { create: action === 'save' || action === 'prefs' });
    if (!db) throw fail('Open Kitchen setup first so the private database can be created.');
    if (action === 'ensurePhotos' && photoBusy) {
      const cached = await readDeskCache(db);
      if (cached && cached.payload) {
        send(res, 200, Object.assign(cachedDesk(cached), { photoFilled: false, photoReason: 'busy', retryAfter: 8, photosLeft: (cached.payload.recipes || []).filter((r) => needsPhoto(r)).length }));
        return;
      }
    }
    if (action === 'ensurePhotos') photoBusy = true;
    let loaded = await loadState(db, H);
    let { rows, state } = loaded;

    if (action === 'save') {
      const recipe = body.recipe || {};
      if (!clip(recipe.name, 120)) throw fail('Give the recipe a name.');
      const id = clip(recipe.id, 40) || uid('kit');
      const existing = state.recipes.find((r) => r.id === id);
      const next = presentRecipe(Object.assign({}, existing || {}, recipe, {
        id,
        name: clip(recipe.name, 120),
        status: existing ? (STATUSES.indexOf(recipe.status) !== -1 && recipe.status !== 'Master Recipe' ? recipe.status : existing.status) : (recipe.status === 'Wishlist' ? 'Wishlist' : 'To Try'),
        rating: existing ? existing.rating : null,
        updated: witaStamp(),
        created: existing ? existing.created : witaStamp(),
        originalLocked: true,
      }), state.prefs);
      if (!existing) {
        const original = snapshotVersion(next, 'Original recipe', 'original');
        next.currentVersionId = original.id;
        await saveKind(db, H, rows, 'Version', original.id, next.name + ' · original', original, { audience: next.audience });
      } else {
        const snap = snapshotVersion(next, 'Edited ' + witaDate(), 'edit');
        next.currentVersionId = snap.id;
        await saveKind(db, H, rows, 'Version', snap.id, next.name + ' · edit', snap, { audience: next.audience });
      }
      await saveKind(db, H, rows, 'Recipe', id, next.name, next, { status: next.status, audience: next.audience });
      loaded = await loadState(db, H);
      let saved = loaded.state.recipes.find((r) => r.id === id);
      if (saved && needsPhoto(saved)) {
        try { await fillOnePhoto(db, H, saved, false); } catch (e) { /* placeholder stays */ }
        loaded = await loadState(db, H);
        saved = loaded.state.recipes.find((r) => r.id === id);
      }
      send(res, 200, deskPayload(loaded.state, db, { recipe: saved }));
      return;
    }

    if (action === 'ensurePhotos') {
      const missing = state.recipes.filter((r) => needsPhoto(r));
      // Pollinations free classic route allows about one new image per 45s.
      const batch = missing.slice(0, 1);
      let filled = 0;
      let retryAfter = 0;
      let reason = '';
      for (const recipe of batch) {
        try {
          const result = await fillOnePhoto(db, H, recipe, false);
          if (!result.skipped) filled += 1;
          else {
            reason = result.reason || '';
            if (result.retryAfter) retryAfter = result.retryAfter;
          }
        } catch (e) {
          reason = 'generate-failed';
          logPhoto(reason, recipe);
        }
      }
      try { loaded = await loadState(db, H); } catch (e) { logPhoto('reload-failed', batch[0]); }
      const photoDesk = deskPayload(loaded.state, db, {
        photosLeft: loaded.state.recipes.filter((r) => needsPhoto(r)).length,
        images: imageOn(),
        photoFilled: filled > 0,
        retryAfter: retryAfter || (filled > 0 || reason === 'store-failed' ? 46 : 0),
        photoReason: reason,
      });
      await writeDeskCache(db, photoDesk);
      photoBusy = false;
      send(res, 200, photoDesk);
      return;
    }

    if (action === 'regenPhoto') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      const result = await fillOnePhoto(db, H, recipe, true);
      if (result.skipped && result.reason === 'capped') throw fail('Today’s recipe photo limit is reached. Try again tomorrow.');
      if (result.skipped && result.reason === 'rate-limited') throw fail('A new photo is waiting on the free image service. Try again in a minute.');
      if (result.skipped) throw fail('A new photo could not be generated. The letter placeholder stays until the next try.');
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { recipe: loaded.state.recipes.find((r) => r.id === recipe.id) }));
      return;
    }

    if (action === 'uploadPhoto') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      const bytes = decodeJpeg(body.photo);
      await saveRecipePhoto(db, H, recipe, bytes, 'upload');
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { recipe: loaded.state.recipes.find((r) => r.id === recipe.id) }));
      return;
    }

    if (action === 'status') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      const next = presentRecipe(applyStatus(recipe, body.status), state.prefs);
      await saveKind(db, H, rows, 'Recipe', next.id, next.name, next, { status: next.status, audience: next.audience });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { recipe: next }));
      return;
    }

    if (action === 'master') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      const gate = canPromoteToMaster(recipe, body.approve === true);
      if (!gate.ok) throw fail(gate.reason);
      const source = state.versions.find((v) => v.id === (body.versionId || recipe.currentVersionId));
      const version = snapshotVersion(Object.assign({}, recipe, source ? { ingredients: source.ingredients, steps: source.steps, servings: source.servings } : {}), 'Approved master', 'master');
      version.approved = true;
      const next = presentRecipe(Object.assign({}, recipe, {
        status: 'Master Recipe',
        masterVersionId: version.id,
        currentVersionId: version.id,
        ingredients: version.ingredients || recipe.ingredients,
        steps: version.steps || recipe.steps,
        secretNotes: body.secretNotes != null ? clip(body.secretNotes, 4000) : recipe.secretNotes,
        updated: witaStamp(),
      }), state.prefs);
      await saveKind(db, H, rows, 'Version', version.id, recipe.name + ' · master', Object.assign({}, version, { kind: 'master', approved: true }), { status: 'Master Recipe', audience: recipe.audience });
      await saveKind(db, H, rows, 'Recipe', next.id, next.name, next, { status: 'Master Recipe', audience: next.audience });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { recipe: loaded.state.recipes.find((r) => r.id === next.id) }));
      return;
    }

    if (action === 'restore') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      const version = state.versions.find((v) => v.id === body.versionId && v.recipeId === body.id);
      if (!recipe || !version) throw fail('That version is not here', 404);
      const original = state.versions.find((v) => v.recipeId === recipe.id && v.kind === 'original');
      const next = presentRecipe(Object.assign({}, recipe, {
        ingredients: version.ingredients,
        steps: version.steps,
        servings: version.servings || recipe.servings,
        currentVersionId: version.id,
        updated: witaStamp(),
      }), state.prefs);
      await saveKind(db, H, rows, 'Recipe', next.id, next.name, next, { status: next.status, audience: next.audience });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, {
        recipe: loaded.state.recipes.find((r) => r.id === next.id),
        originalUnchanged: original ? original.ingredients : null,
      }));
      return;
    }

    if (action === 'scale') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      send(res, 200, { ok: true, recipe: scaleRecipe(recipe, body.servings, state.prefs) });
      return;
    }

    if (action === 'log') {
      const log = cleanLog(body.log || body, witaDate());
      if (log.planned) throw fail('A planned experiment is saved with action plan, not as a cooking log.');
      if (!log.recipeId) throw fail('Choose the recipe you cooked.');
      await saveKind(db, H, rows, 'Log', log.id, 'Cooked · ' + log.recipeId, log, { when: log.day });
      const recipe = state.recipes.find((r) => r.id === log.recipeId);
      if (recipe && (recipe.status === 'To Try' || recipe.status === 'Wishlist' || recipe.status === 'Planned')) {
        const next = presentRecipe(Object.assign({}, recipe, { status: 'Tried', updated: witaStamp() }), state.prefs);
        await saveKind(db, H, rows, 'Recipe', next.id, next.name, next, { status: 'Tried', audience: next.audience });
      }
      if (body.deductPantry) {
        // Inventory changes only when cooking is confirmed, which this flag means.
        for (const item of log.actualIngredients || []) {
          const hit = state.pantry.find((p) => String(p.name || '').toLowerCase() === String(item.name || '').toLowerCase());
          if (!hit || hit.quantity == null || item.quantity == null) continue;
          hit.quantity = Math.max(0, Number(hit.quantity) - Number(item.quantity));
          await saveKind(db, H, rows, 'Pantry', hit.id, hit.name, hit);
        }
      }
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { log }));
      return;
    }

    if (action === 'planexp') {
      const plan = cleanLog(Object.assign({}, body.log || body, { planned: true }), witaDate());
      plan.planned = true;
      await saveKind(db, H, rows, 'Log', plan.id, 'Planned · ' + (plan.recipeId || 'experiment'), plan, { when: plan.day });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { planned: plan }));
      return;
    }

    if (action === 'prefs') {
      const prefs = cleanPrefs(body.prefs || body);
      await saveKind(db, H, rows, 'Prefs', 'prefs', 'Kitchen preferences', prefs);
      loaded = await loadState(db, H, prefs);
      send(res, 200, deskPayload(loaded.state, db));
      return;
    }

    if (action === 'pantry') {
      const item = body.item || body;
      if (!clip(item.name, 80)) throw fail('Name the ingredient.');
      const id = clip(item.id, 40) || uid('pan');
      const row = {
        id, name: clip(item.name, 80), brand: clip(item.brand, 80),
        quantity: item.quantity == null || item.quantity === '' ? null : Number(item.quantity),
        unit: clip(item.unit, 20), purchased: clip(item.purchased, 10),
        expires: clip(item.expires, 10), opened: clip(item.opened, 10),
        location: clip(item.location, 40) || 'Pantry',
        priceIdr: item.priceIdr == null || item.priceIdr === '' ? null : Number(item.priceIdr),
        label: clip(item.label, 500),
      };
      await saveKind(db, H, rows, 'Pantry', id, row.name, row);
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db));
      return;
    }

    if (action === 'shop') {
      const ids = Array.isArray(body.recipeIds) ? body.recipeIds : [];
      const recipes = state.recipes.filter((r) => ids.indexOf(r.id) !== -1);
      const list = buildShoppingList(recipes, state.pantry, state.prefs);
      const shop = { id: uid('shop'), created: witaStamp(), recipeIds: ids, list };
      await saveKind(db, H, rows, 'Shop', shop.id, 'Shopping list', shop);
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { shop, whatsapp: shoppingWhatsApp(list) }));
      return;
    }

    if (action === 'shopcheck') {
      const shop = state.shops.find((s) => s.id === body.id) || state.shops[state.shops.length - 1];
      if (!shop) throw fail('There is no shopping list yet.');
      const item = (shop.list.items || []).find((i) => i.name === body.name);
      if (item) {
        item.checked = !!body.checked;
        if (body.actualPriceIdr != null && body.actualPriceIdr !== '') item.actualPriceIdr = Number(body.actualPriceIdr);
      }
      await saveKind(db, H, rows, 'Shop', shop.id, 'Shopping list', shop);
      if (body.confirmPurchase && item) {
        const buyQty = item.buy;
        await saveKind(db, H, rows, 'Purchase', uid('buy'), item.name, {
          name: item.name, quantity: buyQty, unit: item.unit, actualPriceIdr: item.actualPriceIdr, day: witaDate(),
        });
        const pantryItem = {
          id: uid('pan'), name: item.name, quantity: buyQty, unit: item.unit,
          purchased: witaDate(), location: 'Pantry', priceIdr: item.actualPriceIdr,
        };
        await saveKind(db, H, rows, 'Pantry', pantryItem.id, pantryItem.name, pantryItem);
      }
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { shop: loaded.state.shops.find((s) => s.id === shop.id) }));
      return;
    }

    if (action === 'meal') {
      const plan = {
        id: clip(body.id, 40) || uid('plan'),
        day: clip(body.day, 10) || witaDate(),
        mealType: clip(body.mealType, 20) || 'Dinner',
        recipeId: clip(body.recipeId, 40),
        servings: Number(body.servings) || state.prefs.defaultServings,
        leftover: !!body.leftover,
        audience: body.audience === 'Kai' ? 'Kai' : 'Human',
      };
      await saveKind(db, H, rows, 'Plan', plan.id, plan.day + ' · ' + plan.mealType, plan, { when: plan.day, audience: plan.audience });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { plan }));
      return;
    }

    if (action === 'reco') {
      const today = witaDate();
      const reco = dailyRecommendations(state, today, state.prefs, { filter: body.filter || '' });
      reco.featuredId = reco.featured && reco.featured.id;
      await saveKind(db, H, rows, 'Reco', 'reco-' + today, 'Daily · ' + today, reco, { when: today });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { reco }));
      return;
    }

    if (action === 'kai') {
      const kai = Object.assign(emptyKaiProfile(), state.kai, body.profile || body);
      await saveKind(db, H, rows, 'Kai', 'kai', "Kai's profile", kai, { audience: 'Kai' });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { portion: kaiPortionAdvice(kai, null) }));
      return;
    }

    if (action === 'kailog') {
      const log = {
        id: uid('kailog'), day: witaDate(),
        treats: clip(body.treats, 400), calories: body.calories == null || body.calories === '' ? null : Number(body.calories),
        newFoods: clip(body.newFoods, 400), appetite: clip(body.appetite, 200),
        stool: clip(body.stool, 200), reaction: clip(body.reaction, 400),
        likes: clip(body.likes, 200), avoid: clip(body.avoid, 200),
      };
      await saveKind(db, H, rows, 'KaiLog', log.id, 'Kai · ' + log.day, log, { audience: 'Kai', when: log.day });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { kaiLog: log }));
      return;
    }

    if (action === 'nl' || action === 'chef') {
      const parsed = parseNaturalLanguage(body.text || body.query || '', state);
      let ai = null;
      if (action === 'chef' && aiOn()) {
        const gate = await reserveMeter(db, H, witaDate());
        if (gate.capped) {
          send(res, 200, { ok: false, ai: true, capped: true, parsed, error: 'Ask My Chef is paused until tomorrow (WITA).' });
          return;
        }
        const system = [
          "You are Ask My Chef for Befalia (Befa) in Bali. Reply in the language she wrote in.",
          'Use only the kitchen notes provided. Never invent ratings, cooking history, pantry stock, prices or nutrition numbers.',
          'Never mark a recipe tried or mastered. Never convert a human recipe into a dog recipe.',
          'If Kai may have eaten something toxic, tell Befa to contact a veterinarian. Do not give a home remedy.',
          'Keep suggestions separate from what she already approved.',
        ].join('\n');
        const user = JSON.stringify({
          text: clip(body.text || body.query, 2000),
          prefs: state.prefs,
          recipeNames: state.recipes.map((r) => r.name),
          stats: dashboardStats(state),
        });
        ai = await callModel(system, user);
      }
      send(res, 200, { ok: true, ai: aiOn(), parsed, reply: ai, needsConfirm: parsed.intent !== 'urgent' });
      return;
    }

    if (action === 'confirm') {
      const parsed = body.parsed || parseNaturalLanguage(body.text || '', state);
      if (parsed.intent === 'log') {
        req.body = { action: 'log', log: { recipeId: parsed.recipeId, changes: body.text, actualIngredients: parsed.extracted || [] } };
        return handler(req, res);
      }
      if (parsed.intent === 'planned') {
        req.body = { action: 'planexp', log: { recipeId: parsed.recipeId, nextExperiment: body.text, planned: true } };
        return handler(req, res);
      }
      if (parsed.intent === 'pantry') {
        for (const item of parsed.items || []) {
          await saveKind(db, H, rows, 'Pantry', uid('pan'), item.name, Object.assign({ id: uid('pan'), location: 'Pantry', purchased: witaDate() }, item));
        }
        loaded = await loadState(db, H);
        send(res, 200, deskPayload(loaded.state, db, { message: 'Pantry updated from what you confirmed.' }));
        return;
      }
      send(res, 200, { ok: true, parsed, message: 'Nothing was saved. Confirm a cooking log, planned experiment, or pantry update.' });
      return;
    }

    if (action === 'export') {
      if (body.kind === 'shop') {
        const shop = state.shops[state.shops.length - 1];
        send(res, 200, { ok: true, text: shop ? shoppingWhatsApp(shop.list) : shoppingWhatsApp({ items: [] }) });
        return;
      }
      if (body.kind === 'recipe') {
        const recipe = state.recipes.find((r) => r.id === body.id);
        if (!recipe) throw fail('That recipe is not here', 404);
        send(res, 200, { ok: true, html: recipeHtml(recipe) });
        return;
      }
      send(res, 200, { ok: true, html: cookbookHtml(state.recipes) });
      return;
    }

    if (action === 'compare') {
      const versions = state.versions.filter((v) => v.recipeId === body.id);
      const a = versions.find((v) => v.id === body.a) || versions[0];
      const b = versions.find((v) => v.id === body.b) || versions[versions.length - 1];
      if (!a || !b) throw fail('Need two versions to compare.');
      send(res, 200, { ok: true, rows: compareVersions(a, b), a, b });
      return;
    }

    if (action === 'lighter') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      const next = presentRecipe(lighterVersion(recipe, body.mode || 'less'), state.prefs);
      send(res, 200, { ok: true, proposal: next, note: 'This is a proposal. It is not saved until you choose Save.' });
      return;
    }

    if (action === 'whatcanicook') {
      send(res, 200, { ok: true, matches: whatCanICook(state.recipes, state.pantry, state.prefs) });
      return;
    }

    if (action === 'nutrition') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      const scaled = scaleRecipe(recipe, body.servings || recipe.servings, state.prefs);
      send(res, 200, { ok: true, nutrition: scaled.nutrition, badges: scaled.badges, sugar: scaled.sugar });
      return;
    }

    if (action === 'kaiscreen') {
      send(res, 200, { ok: true, screen: kaiScreen(body.ingredients || []) });
      return;
    }

    if (action === 'totals') {
      send(res, 200, {
        ok: true,
        human: humanNutritionTotal(state.plans, state.recipes),
        kai: kaiNutritionTotal(state.plans, state.recipes),
      });
      return;
    }

    if (action === 'duplicate') {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) throw fail('That recipe is not here', 404);
      const copy = presentRecipe(Object.assign({}, recipe, {
        id: uid('kit'), name: recipe.name + ' copy', status: 'To Try', rating: null,
        favorite: false, masterVersionId: '', created: witaStamp(),
      }), state.prefs);
      await saveKind(db, H, rows, 'Recipe', copy.id, copy.name, copy, { status: 'To Try', audience: copy.audience });
      loaded = await loadState(db, H);
      send(res, 200, deskPayload(loaded.state, db, { recipe: copy }));
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown action' });
  } catch (e) {
    photoBusy = false;
    const status = (e && e.status) || 500;
    if (check) { send(res, 200, { ok: false, error: publicError(e) }); return; }
    send(res, status === 200 ? 200 : status, { ok: false, error: publicError(e) });
  }
}
