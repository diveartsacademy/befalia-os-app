// Class expenses. Tap a class you teach (a Classes event in the To-Do) and log
// what the day cost: pool ticket, Grab, toll, parking and so on.
//
// Where the money goes: NOT into a new system. This route calls the same DAA
// sheet service ("DAA Instructor - scripts", Apps Script) that the DiveArts OS
// instructor page uses, with the same two actions, saveSession then
// saveSessionDetail. That writes OS_SESSIONS, OS_SESSION_COSTS, OS_ATTENDANCE,
// the "1. SESSION EXPENSES" tab in Befa's own workbook, and the student blocks.
// One record, the one DiveArts already keeps.
//
// Two steps, on purpose:
//   draft  saves the list on the Notion row only. Edit it as often as needed.
//   send   writes it to the books, once. The sheet service copies a session
//          into "1. SESSION EXPENSES" the first time only (it stamps the
//          session id in column K and skips it after), so a second send would
//          change OS_SESSION_COSTS but not her books. After a send the row is
//          read only here; a correction is made in the sheet itself.
//
// Gates, checked before anything is written:
//   - the OS key (same as every route)
//   - the page must be in the Tasks database, Section Classes, Type Event
//   - nothing is sent twice: a row with a Session ID refuses draft and send
//   - a class cannot be sent before its day (WITA)
//   - components come from the DiveArts OS list, amounts are whole rupiah
//     between 0 and 20,000,000 per line, at most 20 lines and 12 students
//   - instructor is always Befa's account, source is always "personal-os"
// The sheet service address and key live in Vercel env (DAA_API_URL,
// DAA_API_KEY), the same values the DiveArts OS has on Cloudflare. They never
// reach a browser. Without them, draft still works and send says what is missing.
//
// 14 Oct 2026, the session form on the To-Do (asked by Befa):
//   - a Google Drive link for the whole session (log.video) and one per student
//     (students[].video). Each student's link, or else the session link, goes
//     into OS_ATTENDANCE as that student's video (the same column the DiveArts OS
//     instructor page fills), and is queued in the student portal so the hourly
//     Class video sender emails it. Students are matched to the portal by name;
//     Befa confirms the match on the form (students[].profile_id).
//   - videos usually come after the class, so action 'videos' adds or changes
//     links on a class already in the books. It writes the links only: setVideo
//     on each attendance row (id <session>-A<n>, in the order the class was sent)
//     and the portal queue. Costs stay as sent.
//   - action 'match' finds portal students for a list of names.
//   - the sheet service address falls back to the one DiveArts OS uses, so only
//     DAA_API_KEY (Script Property DAA_API_KEY of "DAA Instructor - scripts") has
//     to be set in Vercel.
import { requireKey } from './_auth.js';
import { TASKS_DB, mapPage, witaDate } from './tasks.js';
import { academy, DRIVE_RE, UUID_RE } from './_academy.js';
import { notionFetch } from './_notion-fetch.js';

// Two calls to Apps Script can take most of a minute when Google is slow.
export const config = { maxDuration: 60 };
/* The one active deployment of "DAA Instructor - scripts" ("Instructor API v2",
   Version 23 since 14 Oct 2026). Checked in the Manage deployments dialog: the
   address ending ...VtVM7GGYk4m4TKvOgg1 belongs to STUDENT ID NO (the Academy
   order script), which has no saveSession, setVideo or bootstrap. */
const DAA_FALLBACK_URL = 'https://script.google.com/macros/s/AKfycbwJ5s1d9I6-aEwufZq3HIL6ps4JURIAhqdytcm9vQzdTjmPOD6KfcCwVRxoBJqzxvVvrw/exec';
const daaUrl = () => process.env.DAA_API_URL || DAA_FALLBACK_URL;

const NOTION = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';
export const COMPONENTS = ['pool_ticket', 'fuel', 'toll', 'parking', 'transport_grab', 'accommodation',
  'consumables', 'videographer_fee', 'equipment', 'other'];
export const TYPES = ['pool', 'theory', 'ocean', 'aquarium', 'studio', 'event'];
const INSTRUCTOR = 'diveartsacademy@gmail.com';
const ACTOR = 'diveartsacademy@gmail.com via Personal OS';
const MAX_LINE = 20000000;

const nid = (s) => String(s || '').replace(/-/g, '');
const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const plain = (arr) => (arr || []).map((x) => x.plain_text != null ? x.plain_text : ((x.text && x.text.content) || '')).join('');
function rt(s) {
  s = String(s || '');
  const out = [];
  for (let i = 0; i < s.length; i += 1900) out.push({ text: { content: s.slice(i, i + 1900) } });
  return out;
}
const bad = (m, status = 400) => { const e = new Error(m); e.status = status; return e; };

// The only shape that is ever stored or sent. Anything else is dropped.
export function normalizeLog(raw) {
  const l = raw && typeof raw === 'object' ? raw : {};
  const type = TYPES.includes(l.type) ? l.type : 'pool';
  const students = (Array.isArray(l.students) ? l.students : []).map((s) => ({
    name: str(s && s.name, 80), invoice: str(s && s.invoice, 40), course: str(s && s.course, 150),
    video: driveLink(s && s.video, 'The video link for ' + str(s && s.name, 80)),
    profile_id: UUID_RE.test(String(s && s.profile_id || '')) ? String(s.profile_id).toLowerCase() : '',
  })).filter((s) => s.name);
  if (students.length > 12) throw bad('At most 12 students in one class');
  const costs = (Array.isArray(l.costs) ? l.costs : []).map((c) => {
    const amount = typeof (c && c.amount) === 'number' ? c.amount : (Number(String(c && c.amount != null ? c.amount : '').replace(/[^0-9]/g, '')) || 0);
    return {
      component: COMPONENTS.includes(c && c.component) ? c.component : 'other',
      description: str(c && c.description, 200),
      amount: Math.round(amount),
    };
  }).filter((c) => c.description || c.amount);
  if (costs.length > 20) throw bad('At most 20 cost lines in one class');
  for (const c of costs) if (c.amount > MAX_LINE) throw bad('One line is over Rp20.000.000. Check the number.');
  return {
    v: 1, venue: str(l.venue, 100), city: str(l.city, 40), type, students, costs,
    video: driveLink(l.video, 'The session video link'),
    lang: l.lang === 'en' ? 'en' : 'id',
    note: str(l.note, 300),
    total: costs.reduce((t, c) => t + c.amount, 0),
  };
}

// A Google Drive or Docs link, or ''. Anything else is refused by name.
export function driveLink(v, what) {
  const u = String(v == null ? '' : v).trim();
  if (!u) return '';
  if (!DRIVE_RE.test(u) || u.length > 500) throw bad(what + ' is not a Google Drive link. Copy it from Drive with Share, Copy link.');
  return u;
}

// What goes to the student portal for one class: one row per matched student
// who has a link (their own, or the session one).
export function videoRows(log, day, label) {
  return (log.students || []).map((s) => {
    const url = s.video || log.video;
    if (!url || !s.profile_id) return null;
    return { profile_id: s.profile_id, drive_url: url, kind: s.video ? 'personal' : 'session', lang: log.lang || 'id', class_date: day, class_label: label };
  }).filter(Boolean);
}

export function parseLog(text) {
  if (!text) return null;
  try { const j = JSON.parse(text); return j && typeof j === 'object' ? j : null; } catch (e) { return null; }
}

async function notion(path, H, opts = {}) {
  const r = await notionFetch(NOTION + path, { method: opts.method || 'GET', headers: H, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let d = {};
  try { d = await r.json(); } catch (e) { d = {}; }
  if (!r.ok || d.object === 'error') throw bad('Notion error: ' + ((d && d.message) || ('HTTP ' + r.status)), 502);
  return d;
}

// The row must be a class in the Tasks database. Returns the raw page.
async function assertClass(id, H) {
  const pg = await notion('/pages/' + nid(id), H);
  if (nid((pg.parent || {}).database_id) !== TASKS_DB) throw bad('That page is not in the Tasks database', 403);
  const t = mapPage(pg);
  if (t.section !== 'Classes' || t.type !== 'Event') throw bad('Expenses can only be logged on a class (Section Classes, an event)', 403);
  return { pg, t };
}

async function sheet(body) {
  const r = await fetch(daaUrl(), {
    method: 'POST', redirect: 'follow',
    headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, key: process.env.DAA_API_KEY, actor: ACTOR }),
  });
  const text = await r.text();
  let j;
  try { j = JSON.parse(text); } catch (e) { throw bad('The DAA sheet service did not answer with JSON (it sometimes does when Google is slow). Try Send again.', 502); }
  if (!j.ok) throw bad('The DAA sheet service refused: ' + (j.error || 'no reason given'), 502);
  return j;
}

function cityOf(t, log) {
  if (log.city) return log.city;
  if (/DiveArts Bali/i.test(t.notes || '')) return 'Bali';
  if (/DiveArts Jakarta/i.test(t.notes || '')) return 'Jakarta';
  return '';
}

/* ---------- cancel, restore or move a class (18 Oct 2026) ----------
   Befa: "click the X to delete a schedule in my calendar that shows in my
   to-do list ... or reschedule it ... all synchronized."
   The class is changed at its source first, by the DAA sheet service action
   classCalEdit (apps-script/daa-instructor/BefaliaClass.gs): a student session
   through its OS_SCHEDULE row, a regular class or all-day block on its Google
   Calendar event. Only when that worked does the To-Do row change:
     cancel   Status Parked (hidden, kept) and a "Cancelled in Befalia OS" note
     restore  Status To do, the note taken off
     move     the new Date, in the class's own zone (WITA Bali, WIB Jakarta)
   The morning sync then finds the calendar and the row already agreeing. */
export const CANCEL_NOTE = 'Cancelled in Befalia OS on ';
const CANCEL_RE = /^Cancelled in Befalia OS on [^.]*\.\s*/;
export function gcalIds(notes) {
  const out = [];
  String(notes || '').replace(/gcal:([A-Za-z0-9_]{5,200})/g, (m, id) => { if (out.indexOf(id) === -1) out.push(id); return m; });
  return out;
}
export function calOf(t) { return /DiveArts Jakarta/i.test(String((t && t.notes) || '')) ? 'Jakarta' : 'Bali'; }
export const OFFSET = { Bali: '+08:00', Jakarta: '+07:00' };
function pad2(n) { return (n < 10 ? '0' : '') + n; }
/** Date and start/end in the class's own zone, plus the title, so the sheet service can relink a stale gcal id. */
export function classHint(t) {
  const title = String((t && t.name) || '');
  const start = t && t.date && t.date.start ? String(t.date.start) : '';
  if (!start) return { title, date: '', start: '', end: '' };
  if (start.length === 10) return { title, date: start, start: '', end: '' };
  const off = OFFSET[calOf(t)] || OFFSET.Bali;
  const ms = Date.parse(start);
  if (!Number.isFinite(ms)) return { title, date: start.slice(0, 10), start: '', end: '' };
  const shift = (iso) => {
    const tms = Date.parse(iso);
    if (!Number.isFinite(tms)) return { date: '', time: '' };
    const sign = off[0] === '-' ? -1 : 1;
    const oh = Number(off.slice(1, 3)) || 0, om = Number(off.slice(4, 6)) || 0;
    const d = new Date(tms + sign * (oh * 60 + om) * 60000);
    return { date: d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()), time: pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) };
  };
  const s = shift(start);
  const e = t.date && t.date.end ? shift(String(t.date.end)) : { date: s.date, time: '' };
  return { title, date: s.date, start: s.time, end: e.time };
}
export function relinkNotes(notes, relinks) {
  let out = String(notes || '');
  (Array.isArray(relinks) ? relinks : []).forEach((r) => {
    const from = r && r.from, to = r && r.to;
    if (from && to && from !== to) out = out.replace('gcal:' + from, 'gcal:' + to);
  });
  return out;
}
const prettyDay = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
export function cancelNotes(notes, today) { return CANCEL_NOTE + prettyDay(today) + '. ' + String(notes || '').replace(CANCEL_RE, ''); }
export function restoreNotes(notes) { return String(notes || '').replace(CANCEL_RE, ''); }
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// The move as the sheet service wants it, checked here first so a typo never reaches Google.
export function cleanMove(t, raw, today) {
  const m = raw || {};
  const allDay = !!(t.date && t.date.start && String(t.date.start).length === 10);
  const date = String(m.date || '');
  if (!DAY_RE.test(date)) throw bad('Pick the new date.');
  if (date < today) throw bad('Pick today or a later day. A class cannot move into the past.');
  if (allDay) {
    const last = String(m.endDate || date);
    if (!DAY_RE.test(last) || last < date) throw bad('The last day has to be on or after the first day.');
    return { date, endDate: last };
  }
  const start = String(m.start || ''), end = String(m.end || '');
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) throw bad('Give the new start and end time.');
  if (end <= start) throw bad('The end time has to be after the start time.');
  return { date, start, end };
}
export function movedDate(mv, cal) {
  if (mv.endDate) return { start: mv.date, end: mv.endDate === mv.date ? null : mv.endDate };
  const off = OFFSET[cal] || OFFSET.Bali;
  return { start: mv.date + 'T' + mv.start + ':00.000' + off, end: mv.date + 'T' + mv.end + ':00.000' + off };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    // Says only whether sending is switched on. No values.
    res.status(200).json({ ok: true, sendReady: !!process.env.DAA_API_KEY, portalReady: !!process.env.BIZ_FEED_KEY, notion: !!process.env.NOTION_TOKEN });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }
  if (!requireKey(req, res)) return;
  const token = process.env.NOTION_TOKEN;
  if (!token) { res.status(500).json({ error: 'NOTION_TOKEN env var is not set in Vercel' }); return; }
  const H = { 'Authorization': 'Bearer ' + token, 'Notion-Version': VERSION, 'Content-Type': 'application/json' };
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
  body = body || {};
  const today = witaDate();
  try {
    if (body.action === 'match') {
      const names = (Array.isArray(body.names) ? body.names : []).map((n) => str(n, 80)).filter(Boolean).slice(0, 12);
      if (!names.length) { res.status(200).json({ ok: true, matches: [] }); return; }
      const j = await academy({ action: 'match', names });
      if (!j.ok) throw bad(j.error || 'The student portal did not answer', 502);
      res.status(200).json({ ok: true, matches: j.matches || [] });
      return;
    }
    if (!body.id) throw bad('Which class? The request has no id');
    const { t } = await assertClass(body.id, H);
    const prev = t.expenses || {};
    const day0 = t.date && t.date.start ? (String(t.date.start).length > 10 ? witaDate(new Date(t.date.start)) : String(t.date.start).slice(0, 10)) : '';
    const label = str(String(t.name || '').replace(/^Teach:\s*/, ''), 150);

    if (body.action === 'videos') {
      if (!t.sessionId) throw bad('Send the class to the books first. Its links go with it.');
      if (day0 > today) throw bad('This class is on ' + day0 + '. Add its videos on or after that day.');
      const sid = t.sessionId;
      const sent = prev.students || [];
      const inc = normalizeLog({ ...prev, video: body.log && body.log.video, lang: body.log && body.log.lang,
        students: sent.map((s, i) => {
          const b = ((body.log && body.log.students) || [])[i] || {};
          if (b.name && str(b.name, 80) !== s.name) throw bad('The students changed since this class was sent. Refresh and try again.', 409);
          return { ...s, video: b.video, profile_id: b.profile_id };
        }) });
      if (!inc.video && !inc.students.some((s) => s.video)) throw bad('Paste a Drive link for the session or for a student first.');
      if (!process.env.DAA_API_KEY) throw bad('Sending is not switched on yet: DAA_API_KEY needs to be added in Vercel. Nothing was changed.', 503);
      // The sheet first: each student's own link, or the session one, on their attendance row.
      const sheetRes = await Promise.all(inc.students.map((s, i) => {
        const url = s.video || inc.video;
        const before = (sent[i] && (sent[i].video || prev.video)) || '';
        if (!url || url === before) return Promise.resolve({ name: s.name, sheet: url ? 'unchanged' : 'no link' });
        return sheet({ action: 'setVideo', attendance_id: sid + '-A' + (i + 1), video_url: url })
          .then(() => ({ name: s.name, sheet: 'saved' }))
          .catch((e) => ({ name: s.name, sheet: 'not saved: ' + e.message }));
      }));
      const rows = videoRows(inc, day0, label);
      const portal = rows.length ? await academy({ action: 'video', rows }) : { ok: true, queued: 0, already: 0, no_email: 0, refused: [] };
      const videos = { at: new Date().toISOString(), sheet: sheetRes, portal: portal.ok ? { queued: portal.queued, already: portal.already, no_email: portal.no_email, refused: portal.refused } : { error: portal.error } };
      const stored = { ...prev, video: inc.video, lang: inc.lang, students: inc.students, videos };
      const pg = await notion('/pages/' + nid(body.id), H, { method: 'PATCH', body: { properties: { 'Expenses': { rich_text: rt(JSON.stringify(stored)) } } } });
      res.status(200).json({ today, task: mapPage(pg), videos });
      return;
    }

    if (body.action === 'calendar') {
      const op = String(body.op || '');
      if (['cancel', 'restore', 'move'].indexOf(op) === -1) throw bad('Unknown change');
      if (t.sessionId) throw bad('This class is already in the DiveArts books as ' + t.sessionId + ', so it took place. It cannot be cancelled or moved from here.', 409);
      const ids = gcalIds(t.notes);
      if (!ids.length) throw bad('This class has no Google Calendar link in its notes, so it cannot be changed from here.', 409);
      if (ids.length > 12) throw bad('This class holds more than 12 calendar events. Change it on the /academy Schedule screen.', 409);
      const mv = op === 'move' ? cleanMove(t, body.move, today) : null;
      if (!process.env.DAA_API_KEY) throw bad('Not connected yet: DAA_API_KEY needs to be added in Vercel. Nothing changed.', 503);
      const hint = classHint(t);
      const out = await sheet({ action: 'classCalEdit', op, ids, hint, ...(mv ? { move: mv } : {}) });
      const cal = (out.events || []).map((e) => e && e.cal).find(Boolean) || calOf(t);
      const props = {};
      let notes = t.notes;
      if (out.relinked && out.relinked.length) notes = relinkNotes(notes, out.relinked);
      if (op === 'cancel') { props['Status'] = { select: { name: 'Parked' } }; notes = cancelNotes(notes, today); props['Notes'] = { rich_text: rt(notes) }; }
      else if (op === 'restore') { props['Status'] = { select: { name: 'To do' } }; notes = restoreNotes(notes); props['Notes'] = { rich_text: rt(notes) }; }
      else if (notes !== t.notes) props['Notes'] = { rich_text: rt(notes) };
      if (op === 'move') props['Date'] = { date: movedDate(mv, cal) };
      let pg;
      try { pg = await notion('/pages/' + nid(body.id), H, { method: 'PATCH', body: { properties: props } }); }
      catch (e) { throw bad('The calendar changed, but the To-Do row did not (' + e.message + '). The 05:54 sync will catch it up; nothing needs redoing.', 502); }
      res.status(200).json({ today, task: mapPage(pg), result: { op, calendar: out.calendar || null, deferred: out.deferred || 0, syncError: out.syncError || '', warning: out.warning || '', relinked: out.relinked || [], events: out.events || [] } });
      return;
    }

    if (t.sessionId) throw bad('This class was already sent to the DiveArts books as ' + t.sessionId + '. Correct it in the sheet.', 409);

    if (body.action === 'draft') {
      const log = normalizeLog(body.log);
      const keep = prev.pendingSessionId ? { pendingSessionId: prev.pendingSessionId } : {};
      const stored = { ...log, ...keep, savedAt: new Date().toISOString() };
      const pg = await notion('/pages/' + nid(body.id), H, { method: 'PATCH', body: { properties: { 'Expenses': { rich_text: rt(JSON.stringify(stored)) } } } });
      res.status(200).json({ today, task: mapPage(pg) });
      return;
    }

    if (body.action === 'send') {
      const log = normalizeLog(body.log || prev);
      if (!log.costs.some((c) => c.amount > 0)) throw bad('Add at least one cost with an amount before sending');
      const day = t.date && t.date.start ? (String(t.date.start).length > 10 ? witaDate(new Date(t.date.start)) : String(t.date.start).slice(0, 10)) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('This class has no date');
      if (day > today) throw bad('This class is on ' + day + '. Send its expenses on or after that day. You can save a draft now.');
      if (!process.env.DAA_API_KEY) {
        throw bad('Sending is not switched on yet: DAA_API_KEY needs to be added in Vercel (the Script Property DAA_API_KEY of "DAA Instructor - scripts"). Your draft is safe.', 503);
      }
      // Save the draft first so nothing typed is lost if the sheet is slow.
      const draft = { ...log, pendingSessionId: prev.pendingSessionId || '', savedAt: new Date().toISOString() };
      await notion('/pages/' + nid(body.id), H, { method: 'PATCH', body: { properties: { 'Expenses': { rich_text: rt(JSON.stringify(draft)) } } } });

      const s1 = await sheet({ action: 'saveSession', session: {
        session_id: prev.pendingSessionId || '', date: day, city: cityOf(t, log), venue: log.venue,
        instructor_email: INSTRUCTOR, session_type: log.type, status: 'logged',
        note: str('Personal OS: ' + (t.name || '') + (log.note ? ' | ' + log.note : ''), 300), source: 'personal-os',
      } });
      const sid = String(s1.session_id || '');
      if (!sid) throw bad('The sheet service saved the day but returned no session id', 502);
      let s2;
      try {
        s2 = await sheet({ action: 'saveSessionDetail', session_id: sid,
          costs: log.costs.map((c) => ({ component: c.component, description: c.description || c.component.replace(/_/g, ' '), amount_idr: c.amount })),
          attendance: log.students.map((s) => ({ student_name: s.name, invoice_no: s.invoice, course: s.course, units: 1, video_url: s.video || log.video || '' })) });
      } catch (e) {
        // The day exists in OS_SESSIONS without its lines. Remember its id so
        // the next Send fills that same session instead of making a second one.
        const keep = { ...draft, pendingSessionId: sid };
        await notion('/pages/' + nid(body.id), H, { method: 'PATCH', body: { properties: { 'Expenses': { rich_text: rt(JSON.stringify(keep)) } } } });
        throw bad('The day was created as ' + sid + ' but its cost lines did not save: ' + e.message + ' Press Send again to finish it.', 502);
      }
      // The links go to the portal queue too. A portal problem never undoes the books.
      const rows = videoRows(log, day, label);
      let videos = null;
      if (rows.length) {
        const pj = await academy({ action: 'video', rows });
        videos = { at: new Date().toISOString(), portal: pj.ok ? { queued: pj.queued, already: pj.already, no_email: pj.no_email, refused: pj.refused } : { error: pj.error } };
      }
      const sent = { ...log, sessionId: sid, sentAt: new Date().toISOString(), total: Number(s2.day_total_idr) || log.total,
        ...(videos ? { videos } : {}),
        result: { expensesRow: s2.expenses_row || 0, expensesError: s2.expenses_error || '', studentBlock: s2.student_block || '', studentBlockError: s2.student_block_error || '' } };
      const pg = await notion('/pages/' + nid(body.id), H, { method: 'PATCH', body: { properties: {
        'Expenses': { rich_text: rt(JSON.stringify(sent)) },
        'Session ID': { rich_text: rt(sid) },
      } } });
      res.status(200).json({ today, task: mapPage(pg), result: sent.result, sessionId: sid, videos });
      return;
    }
    throw bad('unknown action');
  } catch (e) {
    res.status(e.status || 500).json({ error: String(e.message || e) });
  }
}
