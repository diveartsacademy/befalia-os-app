// Chat Report (29 Dec 2026).
//
// Underscore prefix: Vercel does not deploy this as its own function.
// Hobby allows 12, and this app is already at 12. api/notion.js calls this
// when the request is marked chat=1. /api/chat rewrites here.
//
//   GET ?check=1   counts only. Does not create the database. No report text.
//   GET            report summaries: date, chat type, people. Needs the OS key.
//   GET ?id=       one saved report.
//   POST parse     read an export and return speakers. Does not save. Does not call AI.
//   POST analyze   read the export, write the report, save it. Raw chat is not stored.
//   POST delete    archive one saved report.
//
// Chat text is never written to the log. AI uses ANTHROPIC_API_KEY.
import { requireKey } from './_auth.js';
import { notionFetch } from './_notion-fetch.js';
import {
  DB_TITLE, RELATE_PAGE, databaseSchema, chooseDb, witaDate, notionUrl,
  decodeUpload, decodeImages, previewParse, parseChat, chatStats, compactTranscript,
  chunkTranscript, sampleQuotes, DIRECT_CHARS, normalizeReport, parseModelJson,
  storedBody, blocksFromBody, textFromBlocks, parseBody, toProperties, mapSummary,
  presentSummary, isMeter, meterTitle, parseMeter, typeLabel, TYPE_IDS, clip,
  fail, normId, matchesPerson, CHUNK_SYSTEM, REPORT_SYSTEM, SCREEN_SYSTEM, buildReportUser,
} from './_chat.js';

const NOTION = 'https://api.notion.com/v1';
const DB_VERSION = '2022-06-28';
const MODEL = 'claude-haiku-4-5-20251001';

let dbCache = null;
export function resetDbCache() { dbCache = null; }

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

function capLimit() {
  const n = parseInt(process.env.CHAT_DAILY_CAP || '10', 10);
  if (!Number.isFinite(n)) return 10;
  return Math.max(1, Math.min(30, n));
}

async function notion(path, H, opts = {}) {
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
  if (!r.ok || d.object === 'error') {
    throw fail(d.code === 'object_not_found'
      ? 'Notion says the Love Life page or the Chat Reports database is not shared with the Befalia OS integration.'
      : 'Notion could not keep that. Nothing else was changed.', 502);
  }
  return d;
}

async function listChildren(H) {
  const blocks = [];
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = '/blocks/' + RELATE_PAGE + '/children?page_size=100' + (cursor ? '&start_cursor=' + encodeURIComponent(cursor) : '');
    const d = await notion(url, H);
    for (const b of d.results || []) blocks.push(b);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return blocks;
}

async function resolveDb(H, { create }) {
  const envId = nid(process.env.CHAT_REPORT_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const found = chooseDb(await listChildren(H));
  if (found) { dbCache = found; return found; }
  if (!create) return null;
  const d = await notion('/databases', H, {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: RELATE_PAGE },
      title: [{ type: 'text', text: { content: DB_TITLE } }],
      properties: databaseSchema(),
    },
  });
  dbCache = nid(d.id);
  await ensurePersonProps(dbCache, H);
  return dbCache;
}

async function ensurePersonProps(db, H) {
  if (!db) return;
  try {
    await notion('/databases/' + nid(db), H, {
      method: 'PATCH',
      body: { properties: { Person: { rich_text: {} }, PersonId: { rich_text: {} } } },
    });
  } catch (e) { /* older databases still save; the body keeps the person */ }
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
      out.push(mapSummary(pg));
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

async function appendChildren(id, blocks, H) {
  for (let i = 0; i < blocks.length; i += 90) {
    await notion('/blocks/' + id + '/children', H, { method: 'PATCH', body: { children: blocks.slice(i, i + 90) } });
  }
}

async function getPage(id, H) {
  return notion('/pages/' + nid(id), H);
}

function assertOwned(pg, db) {
  if (!pg || pg.archived || pg.in_trash) throw fail('That report is not here', 404);
  const parent = nid((pg.parent || {}).database_id);
  if (!parent || parent !== nid(db)) throw fail('That page is not in Chat Reports', 403);
}

function splitRows(rows) {
  const meter = [];
  const reports = [];
  (rows || []).forEach((r) => {
    if (isMeter(r)) meter.push(r);
    else reports.push(r);
  });
  reports.sort((a, b) => ((a.when || '') < (b.when || '') ? 1 : -1));
  return { meter, reports };
}

function desk(rows, db) {
  const parts = splitRows(rows);
  return {
    ok: true,
    ai: aiOn(),
    reports: parts.reports.map(presentSummary),
    notion: { database: db ? notionUrl(db) : null },
  };
}

async function loadFull(summary, H) {
  if (!summary || isMeter(summary)) return null;
  const blocks = await readBlocks(summary.id, H);
  const parsed = parseBody(textFromBlocks(blocks));
  return Object.assign({}, presentSummary(summary), { body: parsed });
}

async function createPage(rec, db, H, body) {
  const pg = await notion('/pages', H, {
    method: 'POST',
    body: {
      parent: { database_id: db },
      properties: toProperties(rec),
      children: blocksFromBody(body).slice(0, 90),
    },
  });
  const summary = mapSummary(pg);
  const rest = blocksFromBody(body).slice(90);
  if (rest.length) await appendChildren(summary.id, rest, H);
  return summary;
}

async function reserve(db, rows, H, today) {
  const cap = capLimit();
  const parts = splitRows(rows);
  const meter = parts.meter[0];
  const parsed = meter ? parseMeter(meter.title) : null;
  const used = parsed && parsed.date === today ? parsed.used : 0;
  if (used >= cap) return { capped: true, used, cap };
  const next = used + 1;
  const title = meterTitle(today, next, cap);
  const props = {
    Name: { title: [{ type: 'text', text: { content: title } }] },
    When: { date: { start: today } },
    Updated: { date: { start: today } },
  };
  if (!meter) {
    await notion('/pages', H, { method: 'POST', body: { parent: { database_id: db }, properties: props } });
  } else {
    await notion('/pages/' + meter.id, H, { method: 'PATCH', body: { properties: props } });
  }
  return { capped: false, used: next, cap };
}

async function callModel(system, user, maxTokens) {
  const key = process.env.ANTHROPIC_API_KEY;
  const content = Array.isArray(user) ? user : String(user || '').slice(0, 80000);
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: maxTokens || 3500,
        system,
        messages: [{ role: 'user', content }],
      }),
    });
  } catch (e) {
    throw fail('AI could not be reached. Try again in a minute.', 200);
  }
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.error) throw fail('AI did not answer. Try again in a minute.', 200);
  return (d.content || []).map((b) => (b && b.text) || '').join('');
}

async function readScreenshots(images) {
  const content = [{ type: 'text', text: 'Transcribe these chat screenshots in order.' }];
  images.forEach((img) => {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: img.mediaType, data: img.data },
    });
  });
  const text = await callModel(SCREEN_SYSTEM, content, 4000);
  const transcript = clip(text, 80000);
  if (!transcript) throw fail('Those screenshots could not be read. Try a clearer photo, or paste the chat.');
  return transcript;
}

async function uploadText(body) {
  const images = decodeImages(body);
  if (images.length) {
    if (!aiOn()) throw fail('Reading screenshots needs ANTHROPIC_API_KEY in Vercel. The key stays on the server.');
    const text = await readScreenshots(images);
    return { text, filename: clip(body.filename, 120) || 'screenshots.txt', images: true };
  }
  return decodeUpload(body);
}

async function profileNotes(personId, H) {
  const id = normId(personId);
  if (!id) return '';
  try {
    const blocks = await readBlocks(id, H);
    return clip(textFromBlocks(blocks) || blocks.map((b) => {
      const node = b && b[b.type];
      return ((node && node.rich_text) || []).map((x) => x.plain_text || '').join('');
    }).join('\n'), 2500);
  } catch (e) {
    return '';
  }
}

async function writeReport(messages, meta) {
  const stats = chatStats(messages, meta.you);
  const quotes = sampleQuotes(messages, 20);
  const transcript = compactTranscript(messages);
  let notes = '';
  if (transcript.length > DIRECT_CHARS) {
    const chunks = chunkTranscript(messages);
    const bits = [];
    const limit = Math.min(chunks.length, 8);
    const step = chunks.length > limit ? (chunks.length - 1) / (limit - 1) : 1;
    const picked = [];
    for (let i = 0; i < limit; i++) picked.push(chunks[Math.round(i * step)] || chunks[chunks.length - 1]);
    for (let i = 0; i < picked.length; i++) {
      const text = await callModel(CHUNK_SYSTEM, 'Slice ' + (i + 1) + ' of ' + picked.length + ':\n"""\n' + picked[i] + '\n"""', 1200);
      const parsed = parseModelJson(text);
      bits.push(parsed ? JSON.stringify(parsed) : clip(text, 1500));
    }
    notes = bits.join('\n');
  }
  const user = buildReportUser({
    chatType: meta.chatType,
    chatTypeLabel: typeLabel(meta.chatType),
    you: meta.you,
    language: meta.language || stats.language,
    stats,
    quotes,
    notes,
    transcript: transcript.length > DIRECT_CHARS ? '' : transcript,
    person: meta.person,
    relation: meta.relation,
    profileNotes: meta.profileNotes,
  });
  const text = await callModel(REPORT_SYSTEM(meta.language || stats.language), user, 4000);
  const parsed = parseModelJson(text);
  if (!parsed) throw fail('AI did not answer in a usable way. Try again.');
  return { report: normalizeReport(parsed, stats, meta), stats };
}

function cleanType(id) {
  const s = clip(id, 40);
  if (TYPE_IDS.indexOf(s) === -1) throw fail('Pick what kind of chat this is.');
  return s;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  const check = req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1);
  try {
    if (check) {
      if (!process.env.NOTION_TOKEN) { send(res, 200, { ok: false, error: 'NOTION_TOKEN is not set' }); return; }
      const H = headers(true);
      const db = await resolveDb(H, { create: false });
      if (!db) { send(res, 200, { ok: true, database: false, reports: 0 }); return; }
      const rows = splitRows(await readRows(db, H));
      send(res, 200, { ok: true, database: true, reports: rows.reports.length });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'GET or POST only' }); return; }
    if (!requireKey(req, res)) return;
    const today = witaDate();
    const H = headers(true);

    if (req.method === 'GET') {
      const db = await resolveDb(H, { create: false });
      if (db) await ensurePersonProps(db, H);
      const rows = db ? await readRows(db, H) : [];
      const q = req.query || {};
      if (q.id) {
        const id = normId(q.id);
        const summary = rows.filter((r) => r.id === id && !isMeter(r))[0];
        if (!summary) { send(res, 404, { ok: false, error: 'That report is not here' }); return; }
        const full = await loadFull(summary, H);
        send(res, 200, { ok: true, ai: aiOn(), record: full, notion: { database: db ? notionUrl(db) : null } });
        return;
      }
      if (q.personId || q.name || q.person) {
        const filtered = rows.filter((r) => isMeter(r) || matchesPerson(r, q));
        send(res, 200, desk(filtered, db));
        return;
      }
      send(res, 200, desk(rows, db));
      return;
    }

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
    body = body || {};
    const action = body.action || '';

    if (action === 'parse') {
      const up = await uploadText(body);
      const preview = previewParse(up.text, up.filename);
      send(res, 200, { ok: true, ai: aiOn(), preview, text: up.images ? up.text : undefined });
      return;
    }

    if (action === 'analyze') {
      if (!aiOn()) {
        send(res, 200, { ok: false, ai: false, error: 'Chat reports need ANTHROPIC_API_KEY in Vercel. The key stays on the server.' });
        return;
      }
      const personId = normId(body.personId);
      const person = clip(body.person, 80);
      if (!personId && !person) throw fail('Open Chat Report from a person\'s profile.');
      const chatType = cleanType(body.chatType);
      const up = await uploadText(body);
      const parsed = parseChat(up.text, up.filename);
      const preview = previewParse(up.text, up.filename);
      let you = clip(body.you, 80);
      if (!you) throw fail('Say which name is you.');
      if (!preview.speakers.some((s) => s.name === you)) throw fail('That name is not in this chat.');
      const db = await resolveDb(H, { create: true });
      await ensurePersonProps(db, H);
      const rows = await readRows(db, H);
      const gate = await reserve(db, rows, H, today);
      if (gate.capped) {
        send(res, 200, { ok: false, ai: true, capped: true, error: 'Chat reports are paused until tomorrow (WITA).' });
        return;
      }
      const language = preview.language;
      const notes = await profileNotes(personId, H);
      const built = await writeReport(parsed.messages, {
        chatType, you, language, person, relation: clip(body.relation || body.circle, 40), profileNotes: notes,
      });
      const people = preview.speakers.map((s) => s.name).join(', ');
      const rec = {
        chatType,
        chatTypeLabel: typeLabel(chatType),
        people,
        person,
        personId,
        when: today,
        updated: today,
      };
      const saved = await createPage(rec, db, H, storedBody(built.report, {
        chatType, you, people, person, personId, format: parsed.format, language,
      }));
      const fresh = await readRows(db, H);
      const scoped = personId || person ? fresh.filter((r) => isMeter(r) || matchesPerson(r, { personId, name: person })) : fresh;
      send(res, 200, Object.assign({
        record: Object.assign({}, presentSummary(saved), {
          body: storedBody(built.report, { chatType, you, people, person, personId, format: parsed.format, language }),
        }),
      }, desk(scoped, db)));
      return;
    }

    if (action === 'delete') {
      const id = normId(body.id);
      if (!id) throw fail('That report is not here', 404);
      const db = await resolveDb(H, { create: false });
      if (!db) throw fail('That report is not here', 404);
      const pg = await getPage(id, H);
      assertOwned(pg, db);
      const summary = mapSummary(pg);
      if (isMeter(summary)) throw fail('That report is not here', 404);
      await notion('/pages/' + id, H, { method: 'PATCH', body: { archived: true } });
      const rows = await readRows(db, H);
      send(res, 200, desk(rows, db));
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown action' });
  } catch (e) {
    const status = (e && e.status) || 500;
    if (check) { send(res, 200, { ok: false, error: publicError(e) }); return; }
    send(res, status === 200 ? 200 : status, { ok: false, error: publicError(e) });
  }
}
