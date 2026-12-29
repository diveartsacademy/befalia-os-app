// Home desk (29 Dec 2026).
//
// Underscore prefix: Vercel does not deploy this as its own function.
// Hobby allows 12, and this app is already at 12. api/notion.js calls this
// when the request is marked home=1. /api/home rewrites here.
//
// Personal data stays in Notion. This file never logs reminder text, meal
// notes, health samples, or transcripts.
import { timingSafeEqual } from 'node:crypto';
import { requireKey } from './_auth.js';
import {
  DB_TITLE, HOME_PAGE, TASKS_DB, LEARNING_LOG_ID, POD_PICKS_ID, CAL_CACHE_ID,
  databaseSchema, chooseDb, witaDate, addDays, notionUrl, nid, mapPage, toProperties,
  cleanReminder, pickReminder, parseMediaUrl, cleanTopic, pickFive, condenseTranscript,
  fiveTakeaways, pickResurface, parseIcs, mergeAhead, cyclePhase, parseHealthPayload,
  healthAssess, counts, SEED_REMINDERS, DEFAULT_TOPICS, fail, cleanText, decodeHtml,
} from './_home.js';
import { decodeJpeg } from './_food.js';
import { notionFetch } from './_notion-fetch.js';
import { readDeskCache, writeDeskCache, clearDeskCache } from './_desk-cache.js';

const NOTION = 'https://api.notion.com/v1';
const DB_VERSION = '2022-06-28';
const FILE_VERSION = '2026-12-01';
const MODEL = 'claude-haiku-4-5-20251001';

let dbCache = null;
export function resetDbCache() { dbCache = null; }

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
      ? 'Notion says Personal Life is not shared with the Befalia OS integration.'
      : 'Notion error: ' + ((d && d.message) || ('HTTP ' + r.status)));
    e.status = 502;
    throw e;
  }
  return d;
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && aa.length > 0 && timingSafeEqual(aa, bb);
}

export function healthAuthorized(req) {
  const ingest = process.env.HEALTH_INGEST_KEY;
  const os = process.env.OS_KEY;
  const rawKey = req.headers['x-os-key'];
  const osGot = Array.isArray(rawKey) ? rawKey[0] : (rawKey || '');
  const rawH = req.headers['x-health-key'];
  const hGot = Array.isArray(rawH) ? rawH[0] : (rawH || '');
  const auth = String(req.headers.authorization || req.headers.Authorization || '');
  const bearer = (/^Bearer\s+(\S+)/i.exec(auth) || [])[1] || '';
  if (os && safeEqual(String(osGot).trim(), String(os).trim())) return true;
  if (ingest && (safeEqual(String(hGot).trim(), String(ingest).trim()) || safeEqual(bearer, String(ingest).trim()))) return true;
  return false;
}

async function listChildren(H) {
  const blocks = [];
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = '/blocks/' + HOME_PAGE + '/children?page_size=100' + (cursor ? '&start_cursor=' + encodeURIComponent(cursor) : '');
    const d = await notion(url, H);
    for (const b of d.results || []) blocks.push(b);
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return blocks;
}

async function resolveDb(H, { create }) {
  const envId = nid(process.env.HOME_DB_ID);
  if (envId) return envId;
  if (dbCache) return dbCache;
  const found = chooseDb(await listChildren(H));
  if (found) { dbCache = found; return found; }
  if (!create) return null;
  const d = await notion('/databases', H, {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: HOME_PAGE },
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
      out.push(mapPage(pg));
    }
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return out;
}

async function uploadJpeg(bytes, filename) {
  const H = headers(FILE_VERSION, true);
  const created = await notion('/file_uploads', H, {
    method: 'POST',
    body: { mode: 'single_part', filename: filename || 'photo.jpg', content_type: 'image/jpeg' },
  });
  const id = created && created.id;
  if (!id) {
    const e = new Error('Notion did not start the photo upload');
    e.status = 502;
    throw e;
  }
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }), filename || 'photo.jpg');
  const r = await notionFetch(NOTION + '/file_uploads/' + id + '/send', {
    method: 'POST',
    headers: headers(FILE_VERSION, false),
    body: form,
  });
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.object === 'error' || d.status !== 'uploaded') {
    const e = new Error('Notion did not keep the photo');
    e.status = 502;
    throw e;
  }
  return id;
}

async function insertRow(db, row, uploadId) {
  const pg = await notion('/pages', headers(FILE_VERSION, true), {
    method: 'POST',
    body: { parent: { database_id: db }, properties: toProperties(row, uploadId) },
  });
  return mapPage(pg);
}

async function patchRow(id, patch) {
  const pg = await notion('/pages/' + nid(id), headers(DB_VERSION, true), {
    method: 'PATCH',
    body: { properties: patch },
  });
  return mapPage(pg);
}

async function archiveRow(id) {
  await notion('/pages/' + nid(id), headers(DB_VERSION, true), {
    method: 'PATCH',
    body: { archived: true },
  });
}

async function ensureSeeds(db, rows, today) {
  const reminders = rows.filter((r) => r.kind === 'reminder');
  if (!reminders.length) {
    for (const s of SEED_REMINDERS) {
      await insertRow(db, {
        name: s.text, kind: 'reminder', text: s.text, extra: { itemKind: s.kind }, day: today,
      });
    }
  }
  const topics = rows.filter((r) => r.kind === 'topic');
  if (!topics.length) {
    for (const t of DEFAULT_TOPICS) {
      await insertRow(db, { name: t, kind: 'topic', text: t, day: today });
    }
  }
}

async function claudeJson(system, user, image) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
  content.push({ type: 'text', text: user });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 900,
      system,
      messages: [{ role: 'user', content }],
    }),
  });
  const d = await r.json().catch(() => ({}));
  const text = (d.content && d.content[0] && d.content[0].text) ? d.content[0].text : '';
  const m = text.match(/\{[\s\S]*\}/);
  try { return JSON.parse(m ? m[0] : text); } catch (e) { return null; }
}

async function youtubeSearch(topic) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return [];
  const q = encodeURIComponent(topic + ' podcast OR interview OR talk');
  const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&relevanceLanguage=en&safeSearch=strict&q=' + q + '&key=' + encodeURIComponent(key);
  const r = await fetch(url);
  const d = await r.json().catch(() => ({}));
  return (d.items || []).map((it) => ({
    title: decodeHtml((it.snippet && it.snippet.title) || 'YouTube video'),
    url: it.id && it.id.videoId ? ('https://www.youtube.com/watch?v=' + it.id.videoId) : '',
    why: decodeHtml(((it.snippet && it.snippet.channelTitle) || 'YouTube') + ' · ' + topic),
    source: 'youtube',
    topic,
  })).filter((x) => x.url);
}

async function spotifyToken() {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return '';
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const d = await r.json().catch(() => ({}));
  return d.access_token || '';
}

async function spotifySearch(topic, token) {
  if (!token) return [];
  const url = 'https://api.spotify.com/v1/search?type=episode&limit=5&q=' + encodeURIComponent(topic);
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  const d = await r.json().catch(() => ({}));
  return ((d.episodes && d.episodes.items) || []).map((ep) => ({
    title: ep.name || 'Spotify episode',
    url: (ep.external_urls && ep.external_urls.spotify) || '',
    why: ((ep.show && ep.show.name) || 'Spotify') + ' · ' + topic,
    source: 'spotify',
    topic,
  })).filter((x) => x.url);
}

async function youtubeCaptions(videoId) {
  if (!videoId) return '';
  try {
    const r = await fetch('https://www.youtube.com/watch?v=' + encodeURIComponent(videoId), {
      headers: { 'Accept-Language': 'en', 'User-Agent': 'Mozilla/5.0 BefaliaOS' },
    });
    const html = await r.text();
    const m = html.match(/"captionTracks":(\[.*?\])/);
    if (!m) return '';
    let tracks = [];
    try { tracks = JSON.parse(m[1]); } catch (e) { return ''; }
    const track = tracks.find((t) => /^en/i.test(t.languageCode || '')) || tracks[0];
    if (!track || !track.baseUrl) return '';
    const cap = await fetch(track.baseUrl + '&fmt=srv3');
    const xml = await cap.text();
    return xml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  } catch (e) {
    return '';
  }
}

async function spotifyEpisodeText(url) {
  const parsed = parseMediaUrl(url);
  if (parsed.source !== 'spotify' || !parsed.id) return { title: parsed.title, text: '' };
  const token = await spotifyToken();
  if (!token) return { title: parsed.title, text: '' };
  const r = await fetch('https://api.spotify.com/v1/episodes/' + parsed.id, { headers: { Authorization: 'Bearer ' + token } });
  const d = await r.json().catch(() => ({}));
  return {
    title: d.name || parsed.title,
    text: [d.name, d.description, d.show && d.show.name].filter(Boolean).join('. '),
  };
}

async function refreshPicks(db, rows, today, force) {
  const existing = rows.filter((r) => r.kind === 'pick' && r.day === today && !r.done);
  if (existing.length >= 5 && !force) return existing.slice(0, 5);
  const topics = rows.filter((r) => r.kind === 'topic').map((r) => r.text || r.name).filter(Boolean);
  const use = topics.length ? topics : DEFAULT_TOPICS;
  const watched = rows.filter((r) => r.kind === 'learning').map((r) => r.href);
  const candidates = [];
  const token = await spotifyToken();
  for (const topic of use.slice(0, 6)) {
    const [yt, sp] = await Promise.all([youtubeSearch(topic), spotifySearch(topic, token)]);
    candidates.push(...yt, ...sp);
  }
  const picks = pickFive(candidates, watched);
  if (!picks.length) return existing;
  for (const old of rows.filter((r) => r.kind === 'pick' && r.day === today && !r.done)) {
    try { await archiveRow(old.id); } catch (e) { /* keep going */ }
  }
  const saved = [];
  for (const p of picks) {
    saved.push(await insertRow(db, {
      name: p.title, kind: 'pick', text: p.why, href: p.url, day: today,
      extra: { source: p.source, topic: p.topic, why: p.why },
    }));
  }
  return saved;
}

async function fetchIcs(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'BefaliaOS' } });
  if (!r.ok) return '';
  return r.text();
}

async function googleOauthEvents(fromDay, toDay) {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const refresh = process.env.GOOGLE_REFRESH_TOKEN;
  if (!id || !secret || !refresh) return [];
  const tok = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token',
    }),
  });
  const t = await tok.json().catch(() => ({}));
  if (!t.access_token) return [];
  const ids = String(process.env.GOOGLE_CALENDAR_IDS || 'primary').split(',').map((s) => s.trim()).filter(Boolean);
  const timeMin = fromDay + 'T00:00:00+08:00';
  const timeMax = toDay + 'T23:59:59+08:00';
  const out = [];
  for (const cal of ids) {
    const url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(cal)
      + '/events?singleEvents=true&orderBy=startTime&maxResults=50&timeMin=' + encodeURIComponent(timeMin)
      + '&timeMax=' + encodeURIComponent(timeMax);
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + t.access_token } });
    const d = await r.json().catch(() => ({}));
    for (const ev of d.items || []) {
      const start = (ev.start && (ev.start.dateTime || ev.start.date)) || '';
      const day = start.slice(0, 10);
      out.push({
        day,
        when: start,
        allDay: !!(ev.start && ev.start.date && !ev.start.dateTime),
        title: ev.summary || '(no title)',
        href: ev.htmlLink || '',
        source: 'calendar',
      });
    }
  }
  return out;
}

async function notionTasksAhead(fromDay, toDay) {
  const H = headers(DB_VERSION, true);
  const db = nid(process.env.TASKS_DB_ID || TASKS_DB);
  const out = [];
  let cursor;
  for (let i = 0; i < 8; i++) {
    const body = {
      page_size: 100,
      filter: {
        and: [
          { property: 'Date', date: { on_or_after: fromDay } },
          { property: 'Date', date: { on_or_before: toDay } },
        ],
      },
    };
    if (cursor) body.start_cursor = cursor;
    let d;
    try { d = await notion('/databases/' + db + '/query', H, { method: 'POST', body }); }
    catch (e) { return out; }
    for (const pg of d.results || []) {
      if (pg.archived || pg.in_trash) continue;
      const pr = pg.properties || {};
      const name = ((pr.Name && pr.Name.title) || []).map((x) => x.plain_text || '').join('');
      const start = pr.Date && pr.Date.date && pr.Date.date.start;
      const status = pr.Status && pr.Status.select && pr.Status.select.name;
      if (!name || !start || status === 'Parked' || status === 'Done') continue;
      out.push({
        day: String(start).slice(0, 10),
        when: start,
        allDay: String(start).length === 10,
        title: name,
        href: pg.url || '',
        source: 'todo',
      });
    }
    if (!d.has_more) break;
    cursor = d.next_cursor;
  }
  return out;
}

async function cacheEvents(fromDay, toDay) {
  try {
    const H = headers(DB_VERSION, true);
    const d = await notion('/blocks/' + CAL_CACHE_ID + '/children?page_size=100', H);
    const out = [];
    for (const b of d.results || []) {
      const node = b[b.type] || {};
      const s = (node.rich_text || []).map((x) => x.plain_text).join('');
      if (!s || s.indexOf('|') === -1) continue;
      const parts = s.split('|');
      const when = (parts[0] || '').trim();
      const title = (parts[2] || '').trim();
      const day = when.slice(0, 10);
      if (!day || day < fromDay || day > toDay) continue;
      out.push({ day, when, allDay: (parts[1] || '').trim() === 'DATE', title, href: (parts[3] || '').trim(), source: 'cache' });
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function loadAhead(today) {
  const to = addDays(today, 30);
  const groups = [];
  const ics = String(process.env.GOOGLE_CALENDAR_ICS || '').split(/[\n,]+/).map((s) => s.trim()).filter((s) => /^https:\/\//.test(s));
  for (const url of ics) {
    try {
      const text = await fetchIcs(url);
      groups.push(parseIcs(text, today, to).map((ev) => Object.assign({ source: 'calendar' }, ev)));
    } catch (e) { /* skip one calendar */ }
  }
  groups.push(await googleOauthEvents(today, to));
  groups.push(await notionTasksAhead(today, to));
  if (!ics.length && !process.env.GOOGLE_REFRESH_TOKEN) groups.push(await cacheEvents(today, to));
  return mergeAhead(groups);
}

async function markShown(row, today) {
  if (!row || !row.id) return row;
  await patchRow(row.id, {
    LastShown: { date: { start: today } },
    ShownCount: { number: (row.shownCount || 0) + (row.lastShown === today ? 0 : 1) },
  });
  return row;
}

function reminderView(row) {
  if (!row) return null;
  return {
    id: row.id,
    text: row.text,
    photo: row.photo,
    itemKind: (row.extra && row.extra.itemKind) || 'quote',
    day: row.day,
  };
}

function pickView(row) {
  return {
    id: row.id,
    title: decodeHtml(row.name),
    url: row.href,
    why: decodeHtml((row.extra && row.extra.why) || row.text),
    source: (row.extra && row.extra.source) || '',
    topic: (row.extra && row.extra.topic) || '',
    done: !!row.done,
  };
}

function learningView(row) {
  const extra = row.extra || {};
  return {
    id: row.id,
    day: row.day,
    title: decodeHtml(row.name),
    url: row.href,
    takeaways: Array.isArray(extra.takeaways) ? extra.takeaways.map(decodeHtml) : [],
    notes: decodeHtml(extra.notes || row.text || ''),
    pending: !!extra.pending,
  };
}

async function desk(db, today, { refresh } = {}) {
  const H = headers(DB_VERSION, true);
  let rows = db ? await readRows(db, H) : [];
  if (db) {
    await ensureSeeds(db, rows, today);
    rows = await readRows(db, H);
  }
  const reminders = rows.filter((r) => r.kind === 'reminder');
  const chosen = pickReminder(reminders, today);
  if (chosen && chosen.lastShown !== today) await markShown(chosen, today);
  let picks = rows.filter((r) => r.kind === 'pick' && r.day === today);
  if (db && (refresh || picks.filter((p) => !p.done).length < 5)) {
    try { picks = await refreshPicks(db, rows, today, !!refresh); }
    catch (e) { /* keep yesterday's or empty */ }
    rows = await readRows(db, H);
    picks = rows.filter((r) => r.kind === 'pick' && r.day === today);
  }
  const learnings = rows.filter((r) => r.kind === 'learning');
  const todayLearned = learnings.filter((r) => r.day === today).map(learningView);
  const resurface = pickResurface(learnings, today, 3).map(learningView);
  for (const item of resurface) {
    const row = learnings.find((r) => r.id === item.id);
    if (row && row.lastShown !== today) {
      try { await markShown(row, today); } catch (e) { /* display still works */ }
    }
  }
  const health = rows.filter((r) => r.kind === 'health').map((r) => Object.assign({ day: r.day }, r.extra || {}));
  const cycles = rows.filter((r) => r.kind === 'cycle' || (r.kind === 'health' && r.extra && r.extra.periodStart)).map((r) => r.day).filter(Boolean);
  const ahead = await loadAhead(today);
  return {
    ok: true,
    today,
    reminder: reminderView(chosen),
    reminders: reminders.map(reminderView),
    topics: rows.filter((r) => r.kind === 'topic').map((r) => ({ id: r.id, name: r.text || r.name })),
    picks: picks.slice(0, 5).map(pickView),
    saved: rows.filter((r) => r.kind === 'pick' && r.day !== today && !r.done).slice(0, 12).map(pickView),
    learned: todayLearned,
    resurface,
    ahead,
    cycle: cyclePhase(cycles, today),
    healthToday: health.find((d) => d.day === today) || null,
    healthDays: health.sort((a, b) => String(a.day).localeCompare(String(b.day))).slice(-30),
    keys: {
      youtube: !!process.env.YOUTUBE_API_KEY,
      spotify: !!(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET),
      anthropic: !!process.env.ANTHROPIC_API_KEY,
      calendar: !!(process.env.GOOGLE_CALENDAR_ICS || process.env.GOOGLE_REFRESH_TOKEN),
      healthIngest: !!process.env.HEALTH_INGEST_KEY,
    },
    notion: { database: db ? notionUrl(db) : null },
  };
}

async function createWatchedTask(title, today) {
  const H = headers(DB_VERSION, true);
  const db = nid(process.env.TASKS_DB_ID || TASKS_DB);
  const name = ('Watched: ' + title).slice(0, 200);
  await notion('/pages', H, {
    method: 'POST',
    body: {
      parent: { database_id: db },
      properties: {
        Name: { title: [{ type: 'text', text: { content: name } }] },
        Area: { select: { name: 'Personal' } },
        Section: { select: { name: 'Learn' } },
        Status: { select: { name: 'Done' } },
        Done: { checkbox: true },
        Type: { select: { name: 'Task' } },
        Date: { date: { start: today } },
        'Completed on': { date: { start: today } },
        Notes: { rich_text: [{ type: 'text', text: { content: 'podcast-watch:' + today } }] },
      },
    },
  });
}

async function appendLearningLog(today, title, url, takeaways) {
  const H = headers(DB_VERSION, true);
  const line = '- ' + today + ' · ' + (url ? ('[' + title + '](' + url + ')') : title) + ' ‖ ' + takeaways.join(' ‖ ');
  try {
    await notion('/blocks/' + LEARNING_LOG_ID + '/children', H, {
      method: 'PATCH',
      body: { children: [{ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ type: 'text', text: { content: line.slice(0, 1900) } }] } }] },
    });
  } catch (e) { /* Home database is the source of truth */ }
  try {
    await notion('/blocks/' + POD_PICKS_ID + '/children', H, {
      method: 'PATCH',
      body: { children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: 'Watched ' + today + ': ' + title } }] } }] },
    });
  } catch (e) { /* optional */ }
}

async function buildMemory(title, url) {
  const parsed = parseMediaUrl(url);
  let sourceText = '';
  let resolved = title;
  if (parsed.source === 'youtube' && parsed.id) {
    sourceText = await youtubeCaptions(parsed.id);
  } else if (parsed.source === 'spotify') {
    const ep = await spotifyEpisodeText(url);
    resolved = ep.title || title;
    sourceText = ep.text;
    if (!sourceText && process.env.YOUTUBE_API_KEY) {
      const hits = await youtubeSearch(resolved);
      if (hits[0]) sourceText = await youtubeCaptions(parseMediaUrl(hits[0].url).id);
    }
  }
  const condensed = condenseTranscript(sourceText, 1600);
  const ai = await claudeJson(
    'You help Befa keep what she learned. Reply with JSON only: {"notes":"short key points, not a full transcript","takeaways":["five short takeaways"]}. Never invent quotes. If the source text is thin, say what can honestly be taken from the title and description.',
    'Title: ' + resolved + '\nURL: ' + url + '\nSource notes:\n' + (condensed || '(no transcript available)'),
  );
  const takeaways = fiveTakeaways((ai && ai.takeaways) || []);
  if (!takeaways.length && condensed) {
    condensed.split(/(?<=[.!?])\s+/).slice(0, 5).forEach((s) => takeaways.push(s.slice(0, 220)));
  }
  while (takeaways.length < 5) takeaways.push('Watch again and write the point that stayed with you.');
  return {
    title: resolved,
    notes: (ai && ai.notes) || condensed || 'Key points were not available from this link. The title is kept so it can resurface.',
    takeaways: takeaways.slice(0, 5),
    pending: !condensed && !ai,
  };
}

async function saveHealthDays(db, samples) {
  const H = headers(DB_VERSION, true);
  const rows = await readRows(db, H);
  for (const sample of samples) {
    const existing = rows.find((r) => r.kind === 'health' && r.day === sample.day);
    const extra = Object.assign({}, existing && existing.extra, sample);
    if (existing) {
      await patchRow(existing.id, {
        Extra: { rich_text: [{ type: 'text', text: { content: JSON.stringify(extra).slice(0, 1900) } }] },
        Day: { date: { start: sample.day } },
      });
    } else {
      await insertRow(db, {
        name: 'Health ' + sample.day, kind: 'health', day: sample.day, extra, text: '',
      });
    }
    if (sample.periodStart) {
      const cyc = rows.find((r) => r.kind === 'cycle' && r.day === sample.day);
      if (!cyc) await insertRow(db, { name: 'Cycle ' + sample.day, kind: 'cycle', day: sample.day, text: sample.flow || 'start' });
    }
  }
}

export async function runHomeDaily() {
  if (!process.env.NOTION_TOKEN) return { ok: false, error: 'NOTION_TOKEN missing' };
  const H = headers(DB_VERSION, true);
  const today = witaDate();
  const db = await resolveDb(H, { create: true });
  const view = await desk(db, today, { refresh: true });
  return {
    ok: true,
    today,
    picks: (view.picks || []).length,
    ahead: (view.ahead || []).length,
    reminder: !!(view.reminder),
  };
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1)) {
      if (!process.env.NOTION_TOKEN) { send(res, 200, { ok: false, error: 'NOTION_TOKEN is not set' }); return; }
      const H = headers(DB_VERSION, true);
      const db = await resolveDb(H, { create: false });
      if (!db) { send(res, 200, { ok: true, database: false, reminders: 0, topics: 0, picks: 0, learnings: 0, healthDays: 0 }); return; }
      const c = counts(await readRows(db, H));
      send(res, 200, Object.assign({ ok: true, database: true }, c));
      return;
    }

    const ingest = req.method === 'POST' && (() => {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
      return body && (body.action === 'health' || body.health === true || body.data);
    })();

    if (ingest) {
      if (!healthAuthorized(req)) { send(res, 401, { ok: false, error: 'unauthorised', needKey: true }); return; }
    } else {
      if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'GET or POST only' }); return; }
      if (!requireKey(req, res)) return;
    }

    const today = witaDate();
    const H = headers(DB_VERSION, true);

    if (req.method === 'GET') {
      const key = 'home-desk:' + today;
      const cached = await readDeskCache(key);
      if (cached && cached.payload) {
        send(res, 200, Object.assign({}, cached.payload, { cached: true }));
        if (Date.now() - cached.at >= 45000) {
          resolveDb(H, { create: true }).then((db) => desk(db, today, { refresh: false })).then((payload) => writeDeskCache(key, payload, 'home-desk')).catch(() => {});
        }
        return;
      }
      const db = await resolveDb(H, { create: true });
      const payload = await desk(db, today, { refresh: false });
      await writeDeskCache(key, payload, 'home-desk');
      send(res, 200, payload);
      return;
    }

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
    body = body || {};
    const action = body.action || (body.data ? 'health' : 'list');
    const db = await resolveDb(H, { create: true });
    if (action !== 'list') await clearDeskCache('home-desk:' + today, 'home-desk');

    if (action === 'list') {
      const key = 'home-desk:' + today;
      if (!body.refresh) {
        const cached = await readDeskCache(key);
        if (cached && cached.payload) {
          send(res, 200, Object.assign({}, cached.payload, { cached: true }));
          return;
        }
      }
      const payload = await desk(db, today, { refresh: !!body.refresh });
      await writeDeskCache(key, payload, 'home-desk');
      send(res, 200, payload);
      return;
    }

    if (action === 'reminder') {
      const item = cleanReminder(body);
      let uploadId = '';
      if (item.photo) uploadId = await uploadJpeg(decodeJpeg(item.photo), 'reminder.jpg');
      await insertRow(db, {
        name: item.text || 'Photo reminder',
        kind: 'reminder',
        text: item.text,
        day: today,
        extra: { itemKind: item.kind },
      }, uploadId);
      send(res, 200, await desk(db, today));
      return;
    }

    if (action === 'gratitude') {
      const text = cleanText(body.text, 400);
      if (!text) throw fail('Write one thing you are grateful for');
      await insertRow(db, {
        name: text, kind: 'reminder', text: 'Grateful: ' + text, day: today, extra: { itemKind: 'gratitude' },
      });
      send(res, 200, await desk(db, today));
      return;
    }

    if (action === 'topic') {
      const name = cleanTopic(body.name);
      await insertRow(db, { name, kind: 'topic', text: name, day: today });
      send(res, 200, await desk(db, today, { refresh: true }));
      return;
    }

    if (action === 'untopic') {
      if (!body.id) throw fail('Missing topic');
      await archiveRow(body.id);
      send(res, 200, await desk(db, today, { refresh: true }));
      return;
    }

    if (action === 'refresh') {
      send(res, 200, await desk(db, today, { refresh: true }));
      return;
    }

    if (action === 'saveLink') {
      const parsed = parseMediaUrl(body.url || body.text);
      if (!parsed.url) throw fail('Paste a YouTube or Spotify link');
      await insertRow(db, {
        name: parsed.title || parsed.url,
        kind: 'pick',
        href: parsed.url,
        day: today,
        text: 'Saved by you',
        extra: { source: parsed.source, why: 'Saved by you', saved: true },
      });
      send(res, 200, await desk(db, today));
      return;
    }

    if (action === 'watch') {
      const rows = await readRows(db, H);
      const pick = rows.find((r) => r.id === nid(body.id)) || null;
      const title = (pick && pick.name) || cleanText(body.title, 180) || 'Podcast';
      const url = (pick && pick.href) || (parseMediaUrl(body.url).url);
      if (pick) await patchRow(pick.id, { Done: { checkbox: true } });
      await createWatchedTask(title, today);
      const memory = await buildMemory(title, url);
      await insertRow(db, {
        name: memory.title,
        kind: 'learning',
        day: today,
        href: url,
        text: memory.notes,
        extra: { takeaways: memory.takeaways, notes: memory.notes, pending: memory.pending },
      });
      await appendLearningLog(today, memory.title, url, memory.takeaways);
      send(res, 200, await desk(db, today));
      return;
    }

    if (action === 'health') {
      const samples = parseHealthPayload(body);
      if (!samples.length) throw fail('No health samples in that payload');
      await saveHealthDays(db, samples);
      send(res, 200, { ok: true, days: samples.length, today });
      return;
    }

    if (action === 'cycle') {
      const day = String(body.day || today).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw fail('Cycle day must be YYYY-MM-DD');
      await insertRow(db, { name: 'Cycle ' + day, kind: 'cycle', day, text: 'start' });
      send(res, 200, await desk(db, today));
      return;
    }

    if (action === 'assess') {
      const rows = await readRows(db, H);
      const health = rows.filter((r) => r.kind === 'health').map((r) => Object.assign({ day: r.day }, r.extra || {}));
      send(res, 200, { ok: true, assessment: healthAssess(health, body.meals || [], today) });
      return;
    }

    send(res, 400, { ok: false, error: 'Unknown action' });
  } catch (e) {
    const check = req.method === 'GET' && req.query && (req.query.check === '1' || req.query.check === 1);
    if (check) { send(res, 200, { ok: false, error: String(e.message || e) }); return; }
    send(res, e.status || 500, { ok: false, error: String(e.message || e) });
  }
}
