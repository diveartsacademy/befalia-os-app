// Relationship Problem Solver (16 Dec 2026).
//
// This file starts with an underscore so Vercel does not deploy it as its
// own serverless function. The Hobby plan allows 12, and this app is already
// at 12. api/notion.js calls it when the request is marked relate=1.
// /api/relate is a rewrite to that, in vercel.json.
//
//   GET ?check=1     counts only. Does not create the database. No case text.
//   GET              summaries only (no story). Needs the OS key.
//   GET ?id=         one case or agreement, including the story.
//   GET ?personId=   that person's case summaries and agreement text.
//   POST extract     sort a situation. Does not save. No key: {ai:false}.
//   POST card        draft a resolution card. Does not save.
//   POST save        create or update a case. First signed-in save creates
//                    the database when RELATIONSHIP_DB_ID is unset.
//   POST agreement   save a next-time agreement for a person.
//   POST status      change only a case's status.
//
// Case text is never written to the log. Errors that are not ours do not
// echo the request. AI uses ANTHROPIC_API_KEY, the same name as /api/vision.
// A missing key leaves the flow manual.
import { requireKey } from './_auth.js';
import { notionFetch } from './_notion-fetch.js';
import {
  DB_TITLE, RELATE_PAGE, databaseSchema, chooseDb, witaDate, notionUrl,
  cleanCase, cleanAgreement, storedBody, storedAgreement, blocksFromBody,
  textFromBlocks, parseBody, toProperties, mapSummary, isMeter, presentSummary,
  counts, hydrate, matchesPerson, meterTitle, parseMeter, protocolHasText,
  normalizeExtract, normalizeCard, parseModelJson, cleanLines, settleTheirs,
  cleanMine, clip, ISSUES, STATUSES, EXTRACT_SYSTEM, CARD_SYSTEM, fail, normId,
} from './_relate.js';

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
  const n = parseInt(process.env.RELATE_DAILY_CAP || '20', 10);
  if (!Number.isFinite(n)) return 20;
  return Math.max(1, Math.min(50, n));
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
      ? 'Notion says the Love Life page or the Relationship Cases database is not shared with the Befalia OS integration.'
      : 'Notion could not keep that. Nothing else was changed.', d.code === 'object_not_found' ? 502 : 502);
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
  const envId = nid(process.env.RELATIONSHIP_DB_ID);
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
  return dbCache;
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

async function clearChildren(id, H) {
  const blocks = await readBlocks(id, H);
  for (const b of blocks) {
    if (!b.id || b.type === 'child_page' || b.type === 'child_database') continue;
    await notion('/blocks/' + b.id, H, { method: 'DELETE' });
  }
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
  if (!pg || pg.archived || pg.in_trash) throw fail('That case is not here', 404);
  const parent = nid((pg.parent || {}).database_id);
  if (!parent || parent !== nid(db)) throw fail('That page is not in Relationship Cases', 403);
}

function split(rows) {
  const meter = [];
  const cases = [];
  const agreements = [];
  (rows || []).forEach((r) => {
    if (isMeter(r)) meter.push(r);
    else if (r.kind === 'Agreement') agreements.push(r);
    else cases.push(r);
  });
  return { meter, cases, agreements };
}

function desk(rows, db) {
  const parts = split(rows);
  return {
    ok: true,
    ai: aiOn(),
    cases: parts.cases.map(presentSummary),
    agreements: parts.agreements.map(presentSummary),
    notion: { database: db ? notionUrl(db) : null },
  };
}

async function loadFull(summary, H) {
  if (!summary || isMeter(summary)) return null;
  const blocks = await readBlocks(summary.id, H);
  const parsed = parseBody(textFromBlocks(blocks));
  return hydrate(summary, parsed);
}

async function writeBody(id, obj, H, fresh) {
  const blocks = blocksFromBody(obj);
  if (!fresh) await clearChildren(id, H);
  if (blocks.length) await appendChildren(id, blocks, H);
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

async function updatePage(rec, db, H, body) {
  const pg = await getPage(rec.id, H);
  assertOwned(pg, db);
  const current = mapSummary(pg);
  if (rec.kind === 'Case' && current.kind === 'Agreement') throw fail('That page is an agreement, not a case');
  if (rec.kind === 'Agreement' && current.kind === 'Case') throw fail('That page is a case, not an agreement');
  await notion('/pages/' + rec.id, H, { method: 'PATCH', body: { properties: toProperties(rec) } });
  await writeBody(rec.id, body, H, false);
  const summary = mapSummary(pg);
  summary.title = rec.kind === 'Agreement' ? (toProperties(rec).Name.title[0].text.content) : summary.title;
  summary.person = rec.person;
  summary.personId = rec.personId;
  summary.circle = rec.circle;
  summary.when = rec.when || '';
  summary.updated = rec.updated || '';
  summary.emotion = rec.emotion || '';
  summary.issue = rec.issue || '';
  summary.status = rec.status || '';
  summary.active = !!rec.active;
  summary.kind = rec.kind;
  summary.title = toProperties(rec).Name.title[0].text.content;
  return summary;
}

async function reserve(db, rows, H, today) {
  const cap = capLimit();
  const parts = split(rows);
  const meter = parts.meter[0];
  const parsed = meter ? parseMeter(meter.title) : null;
  const used = parsed && parsed.date === today ? parsed.used : 0;
  if (used >= cap) return { capped: true, used, cap };
  const next = used + 1;
  const title = meterTitle(today, next, cap);
  const props = toProperties({
    kind: 'Meter', title, person: '', personId: '', circle: '', when: today, updated: today,
    emotion: '', issue: '', status: '', active: false,
  }, title);
  if (!meter) {
    await notion('/pages', H, { method: 'POST', body: { parent: { database_id: db }, properties: props } });
  } else {
    await notion('/pages/' + meter.id, H, { method: 'PATCH', body: { properties: props } });
  }
  return { capped: false, used: next, cap };
}

async function callModel(system, user) {
  const key = process.env.ANTHROPIC_API_KEY;
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1500,
        system,
        messages: [{ role: 'user', content: String(user || '').slice(0, 20000) }],
      }),
    });
  } catch (e) {
    throw fail('AI could not be reached. Fill the boxes yourself.', 200);
  }
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.error) throw fail('AI did not answer. Fill the boxes yourself.', 200);
  return (d.content || []).map((b) => (b && b.text) || '').join('');
}

function bucketsOf(body) {
  const src = (body && body.buckets) || {};
  const buckets = {
    facts: cleanLines(src.facts, { dropDiagnosis: true }),
    interpretation: cleanLines(src.interpretation, { dropDiagnosis: true }),
    feeling: cleanLines(src.feeling, { dropDiagnosis: true }),
    assumption: cleanLines(src.assumption, { dropDiagnosis: true }),
    theirs: settleTheirs(cleanLines(src.theirs, { dropDiagnosis: true })),
  };
  return buckets;
}

async function personContext(body, H) {
  const personId = normId(body && body.personId);
  const person = clip(body && (body.person || body.name), 80);
  if (!personId && !person) return '';
  const bits = [];
  if (person) bits.push('Person: ' + person + (body.circle ? ' · ' + clip(body.circle, 40) : ''));
  if (personId) {
    try {
      const blocks = await readBlocks(personId, H);
      const notes = clip(textFromBlocks(blocks) || blocks.map((b) => {
        const node = b && b[b.type];
        return ((node && node.rich_text) || []).map((x) => x.plain_text || '').join('');
      }).join('\n'), 2000);
      if (notes) bits.push('Profile notes:\n' + notes);
    } catch (e) { /* profile notes stay optional */ }
  }
  try {
    const chat = await import('./_chat.js');
    const chatRouteDb = nid(process.env.CHAT_REPORT_DB_ID) || chat.chooseDb(await listChildren(H), chat.DB_TITLE);
    if (chatRouteDb) {
      const found = [];
      let cursor;
      for (let i = 0; i < 5 && found.length < 4; i++) {
        const q = { page_size: 50 };
        if (cursor) q.start_cursor = cursor;
        const d = await notion('/databases/' + chatRouteDb + '/query', H, { method: 'POST', body: q });
        for (const pg of d.results || []) {
          if (pg.archived || pg.in_trash) continue;
          const row = chat.mapSummary(pg);
          if (chat.isMeter(row)) continue;
          if (!chat.matchesPerson(row, { personId, name: person })) continue;
          found.push(row);
          if (found.length >= 4) break;
        }
        if (!d.has_more) break;
        cursor = d.next_cursor;
      }
      for (const row of found) {
        const blocks = await readBlocks(row.id, H);
        const parsed = chat.parseBody(chat.textFromBlocks(blocks));
        const report = parsed && parsed.report;
        if (!report) continue;
        bits.push('Past Chat Report (' + (row.when || '') + '): ' + clip(report.title, 120) + '. ' + clip(report.verdict, 400) + (report.theirRead ? ' Their read: ' + clip(report.theirRead, 280) : ''));
      }
    }
  } catch (e) { /* past reports stay optional */ }
  try {
    const db = await resolveDb(H, { create: false });
    if (db) {
      const rows = await readRows(db, H);
      const parts = split(rows);
      parts.cases.filter((r) => matchesPerson(r, { personId, name: person })).slice(0, 4).forEach((c) => {
        bits.push('Past case: ' + clip(c.title || c.person, 120) + (c.status ? ' · ' + c.status : ''));
      });
    }
  } catch (e) { /* past cases stay optional */ }
  return clip(bits.join('\n\n'), 6000);
}

async function runAi(action, body, today) {
  if (!aiOn()) return { status: 200, payload: { ok: true, ai: false } };
  const H = headers(true);
  const db = await resolveDb(H, { create: false });
  if (db) {
    const rows = await readRows(db, H);
    const gate = await reserve(db, rows, H, today);
    if (gate.capped) {
      return { status: 200, payload: { ok: false, ai: true, capped: true, error: 'AI sorting is paused until tomorrow (WITA). Fill the boxes yourself.' } };
    }
  }
  let system = EXTRACT_SYSTEM;
  let user = '';
  let buckets = null;
  if (action === 'extract') {
    const what = clip(body.what, 6000);
    if (!what) throw fail('Say what happened before asking for a sort.');
    const emotion = clip(body.emotion, 40);
    user = 'Situation to sort:\n"""\n' + what + '\n"""' + (emotion ? ('\n\nHer emotion label: ' + emotion) : '');
    const ctx = await personContext(body, H);
    if (ctx) user += '\n\nWhat she already knows about this person, including past Chat Reports and cases. Use it. Do not invent more:\n"""\n' + ctx + '\n"""';
  } else {
    buckets = bucketsOf(body);
    const mine = cleanMine(body.mine);
    const issue = ISSUES.indexOf(body.issue) !== -1 ? body.issue : '';
    const confirmed = (buckets.theirs || []).some((t) => t.text && t.text !== 'Unknown / not yet confirmed');
    const any = confirmed || ['facts', 'interpretation', 'feeling', 'assumption'].some((k) => buckets[k].length)
      || mine.bothered || mine.why || mine.needed;
    if (!any) throw fail('Add a fact or your side before a draft.');
    const packed = JSON.stringify({ buckets, mine, issue });
    system = CARD_SYSTEM;
    user = 'Notes she edited:\n"""\n' + packed.slice(0, 18000) + '\n"""';
    const ctx = await personContext(body, H);
    if (ctx) user += '\n\nWhat she already knows about this person, including past Chat Reports and cases. Use it. Do not invent more:\n"""\n' + ctx + '\n"""';
  }
  const text = await callModel(system, user);
  const parsed = parseModelJson(text);
  if (!parsed) return { status: 200, payload: { ok: false, ai: true, error: 'AI did not answer in a usable way. Fill the boxes yourself.' } };
  if (action === 'extract') return { status: 200, payload: { ok: true, ai: true, buckets: normalizeExtract(parsed) } };
  const norm = normalizeCard(parsed, buckets);
  return { status: 200, payload: { ok: true, ai: true, card: norm.card, issue: norm.issue, generic: norm.generic } };
}

async function saveAgreement(raw, db, H, today, opts) {
  const rec = cleanAgreement(raw, today, opts);
  if (rec.id) return updatePage(rec, db, H, storedAgreement(rec));
  return createPage(rec, db, H, storedAgreement(rec));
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
      if (!db) { send(res, 200, { ok: true, database: false, cases: 0, agreements: 0 }); return; }
      const c = counts(await readRows(db, H));
      send(res, 200, { ok: true, database: true, cases: c.cases, agreements: c.agreements });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'GET or POST only' }); return; }
    if (!requireKey(req, res)) return;
    const today = witaDate();
    const H = headers(true);

    if (req.method === 'GET') {
      const db = await resolveDb(H, { create: false });
      const rows = db ? await readRows(db, H) : [];
      const q = req.query || {};
      if (q.id) {
        const id = normId(q.id);
        const summary = rows.filter((r) => r.id === id && !isMeter(r))[0];
        if (!summary) { send(res, 404, { ok: false, error: 'That case is not here' }); return; }
        const full = await loadFull(summary, H);
        send(res, 200, { ok: true, ai: aiOn(), record: full, notion: { database: db ? notionUrl(db) : null } });
        return;
      }
      const personQ = q.personId || q.person || q.name;
      if (personQ) {
        const parts = split(rows);
        const cases = parts.cases.filter((r) => matchesPerson(r, q)).map(presentSummary);
        const matched = parts.agreements.filter((r) => matchesPerson(r, q));
        const agreements = [];
        for (const row of matched) agreements.push(await loadFull(row, H));
        send(res, 200, { ok: true, ai: aiOn(), cases, agreements, notion: { database: db ? notionUrl(db) : null } });
        return;
      }
      send(res, 200, desk(rows, db));
      return;
    }

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
    body = body || {};
    const action = body.action || '';

    if (action === 'extract' || action === 'card') {
      const out = await runAi(action, body, today);
      send(res, out.status, out.payload);
      return;
    }

    if (action === 'save') {
      const rec = cleanCase(body.record || body, today);
      const db = await resolveDb(H, { create: true });
      let saved = rec.id
        ? await updatePage(rec, db, H, storedBody(rec))
        : await createPage(rec, db, H, storedBody(rec));
      rec.id = saved.id;
      if (rec.protocol.id && !protocolHasText(rec.protocol)) {
        const off = cleanAgreement(Object.assign({}, rec.protocol, {
          id: rec.protocol.id, person: rec.person, personId: rec.personId, circle: rec.circle,
          fromCase: saved.id, active: false,
        }), today, { allowEmpty: true });
        await updatePage(off, db, H, storedAgreement(off));
      } else if (protocolHasText(rec.protocol)) {
        const ag = await saveAgreement(Object.assign({}, rec.protocol, {
          id: rec.protocol.id, person: rec.person, personId: rec.personId, circle: rec.circle, fromCase: saved.id,
        }), db, H, today);
        if (ag.id !== rec.protocol.id) {
          rec.protocol.id = ag.id;
          saved = await updatePage(rec, db, H, storedBody(rec));
        }
      }
      const rows = await readRows(db, H);
      const view = desk(rows, db);
      send(res, 200, Object.assign({ record: hydrate(saved, storedBody(rec)) }, view));
      return;
    }

    if (action === 'agreement') {
      const db = await resolveDb(H, { create: true });
      const saved = await saveAgreement(body.agreement || body, db, H, today);
      const rows = await readRows(db, H);
      const full = hydrate(saved, storedAgreement(cleanAgreement(Object.assign({}, body.agreement || body, { id: saved.id }), today)));
      send(res, 200, Object.assign({ record: full }, desk(rows, db)));
      return;
    }

    if (action === 'status') {
      const id = normId(body.id);
      if (!id) throw fail('That case is not here', 404);
      if (STATUSES.indexOf(body.status) === -1) throw fail('Choose a status from the list');
      const db = await resolveDb(H, { create: false });
      if (!db) throw fail('That case is not here', 404);
      const pg = await getPage(id, H);
      assertOwned(pg, db);
      const summary = mapSummary(pg);
      if (isMeter(summary) || summary.kind === 'Agreement') throw fail('Status lives on a case');
      const blocks = await readBlocks(id, H);
      const parsed = parseBody(textFromBlocks(blocks)) || {};
      if (!parsed.card || typeof parsed.card !== 'object') parsed.card = {};
      parsed.card.status = body.status;
      parsed.hooks = { followUp: null, pattern: null, draft: null, decision: null };
      summary.status = body.status;
      summary.updated = today;
      summary.kind = 'Case';
      await notion('/pages/' + id, H, {
        method: 'PATCH',
        body: { properties: { Status: { select: { name: body.status } }, Updated: { date: { start: today } } } },
      });
      await writeBody(id, parsed, H, false);
      const full = hydrate(summary, parsed);
      send(res, 200, { ok: true, record: full });
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown action' });
  } catch (e) {
    const status = (e && e.status) || 500;
    if (check) { send(res, 200, { ok: false, error: publicError(e) }); return; }
    send(res, status === 200 ? 200 : status, { ok: false, error: publicError(e) });
  }
}
