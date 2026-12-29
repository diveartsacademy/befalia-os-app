/* /api/academy — Befa's instructor dashboard on the Business tab.
   ---------------------------------------------------------------------------
   BTC-78 (30 Dec 2026): the desk reads ADMIN DIVEARTS ACADEMY → Input Data,
   not Befa's "2. STUDENTS" copy. Live Sheets is tried first with the existing
   Google OAuth vars; if that token cannot see the sheet, the hourly
   divearts.sheet_raw mirror is read through befalia-academy (BIZ_FEED_KEY).

   Status buttons write Input Data column K (or T/AB/AJ for a later service),
   keyed by DAA invoice + name, never by row number. They do not write
   2. STUDENTS.

   Reads
     GET   Input Data Class & Course rows for Befa, plus OS_SCHEDULE for
           Coming up, plus portal certificates and name matches.

   Writes (POST)
     {action:'status', student, invoice_no, course, to:'wait'|'done'}
     {action:'cert', ...} {action:'cert_file', ...} {action:'match', names}

   Gate: OS_KEY. Env: BIZ_FEED_KEY, optional Google OAuth, DAA_API_KEY for
   the Apps Script write fallback.
   --------------------------------------------------------------------------- */
import { createHash } from 'node:crypto';
import { requireKey } from './_auth.js';
import { academy, UUID_RE } from './_academy.js';
import { STATUS_TO, buildDesk, counters, findUniqueBlock } from './_input-data.js';
import { readLiveAcademy, writeInputStatus } from './_sheets.js';

export const config = { maxDuration: 60 };

export const ME = 'diveartsacademy@gmail.com';
const DAA_FALLBACK_URL = 'https://script.google.com/macros/s/AKfycbwJ5s1d9I6-aEwufZq3HIL6ps4JURIAhqdytcm9vQzdTjmPOD6KfcCwVRxoBJqzxvVvrw/exec';
const daaUrl = () => process.env.DAA_API_URL || DAA_FALLBACK_URL;
export { STATUS_TO };
const AGENCIES = ['PADI', 'MFI', 'AIDA', 'EFR', 'DiveArts'];
export const REF_RE = /^[0-9a-f]{16}(-[0-9]{1,2})?(\.[a-z0-9]{1,8})?$/;

export const PACKAGES = [
  { test: (c) => /underwater dance/i.test(c) && /zero\s*to\s*hero/i.test(c),
    parts: [{ key: 'uwd', title: 'PADI Underwater Dance Specialty', agencies: ['PADI'] },
            { key: 'auwd', title: 'PADI Advanced Underwater Dance Specialty', agencies: ['PADI'] },
            { key: 'uwdi', title: 'PADI Underwater Dance Distinctive Specialty Instructor', agencies: ['PADI'] }] },
  { test: (c) => /mermaid instructor/i.test(c) && /zero\s*to\s*hero/i.test(c),
    parts: [{ key: 'mer', title: 'PADI Mermaid', agencies: ['PADI'] },
            { key: 'amer', title: 'PADI Advanced Mermaid', agencies: ['PADI'] },
            { key: 'efr', title: 'Emergency First Response (EFR)', agencies: ['EFR'] },
            { key: 'mi', title: 'PADI Mermaid Instructor', agencies: ['PADI'] }] },
  { test: (c) => /mermaid instructor/i.test(c) && /\bEFR\b|Emergency First Response/i.test(c),
    parts: [{ key: 'mi', title: 'PADI Mermaid Instructor', agencies: ['PADI'] },
            { key: 'efr', title: 'Emergency First Response (EFR)', agencies: ['EFR'] }] },
];
export function partsFor(course) {
  const pk = PACKAGES.find((p) => p.test(String(course || '')));
  if (pk) return pk.parts.map((x) => ({ ...x, agencies: x.agencies.slice() }));
  return [{ key: '', title: '', agencies: agenciesFor(course) }];
}

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
function bad(msg, status = 400) { const e = new Error(msg); e.status = status; return e; }

export function witaDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function agenciesFor(course) {
  const c = String(course || '');
  const out = [];
  if (/\bPADI\b/i.test(c)) out.push('PADI');
  if (/\bMFI\b/i.test(c)) out.push('MFI');
  if (/\bAIDA\b/i.test(c)) out.push('AIDA');
  if (/\bEFR\b|Emergency First Response/i.test(c)) out.push('EFR');
  return out;
}

const enrolOut = (e) => ({
  sheet_row: Number(e.sheet_row) || 0, status: str(e.status, 60) || 'Status not set', student: str(e.student, 120),
  student_id: str(e.student_id, 40), has_email: !!str(e.email, 200), invoice_no: str(e.invoice_no, 40),
  pay: str(e.pay, 40),
  course: str(e.course, 200), last_seen: str(e.last_seen, 40),
  sessions: Number(e.sessions) || 0, done: Number(e.done) || 0, plan: Number(e.plan) || 0,
  raw_status: str(e.raw_status, 80), status_col: str(e.status_col, 4) || 'K', service: Number(e.service) || 1,
  agencies: agenciesFor(e.course),
  parts: partsFor(e.course),
  whatsapp: str(e.whatsapp, 40),
  row_label: 'Input Data row ' + (Number(e.sheet_row) || 0),
});

export function refOf(e) {
  const k = [e.invoice_no, e.student, e.course].map((x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|');
  return createHash('sha1').update(k).digest('hex').slice(0, 16);
}
export function addRefs(lists) {
  const all = [].concat(...lists).sort((a, b) => a.sheet_row - b.sheet_row || a.service - b.service);
  const seen = {};
  all.forEach((e) => { const r = refOf(e); seen[r] = (seen[r] || 0) + 1; e.ref = seen[r] > 1 ? r + '-' + seen[r] : r; });
  const per = {};
  all.forEach((e) => { per[e.invoice_no] = (per[e.invoice_no] || 0) + 1; });
  all.forEach((e) => { e.blocks_on_invoice = per[e.invoice_no]; });
}

/* Kept so older tests that still pass a bootstrap object keep working. */
export function cut(boot, today) {
  const mine = (x) => String(x && x.instructor_email || '').toLowerCase() === ME;
  const enrolments = (boot.enrolments || []).filter(mine).map((e) => ({ ...enrolOut(e), whatsapp: str(e.whatsapp, 40) }));
  const certQueue = (boot.certQueue || []).filter(mine).map((e) => ({ ...enrolOut(e), whatsapp: str(e.whatsapp, 40) }));
  addRefs([enrolments, certQueue]);
  const upcoming = (boot.assignments || [])
    .filter((a) => mine(a) && String(a.date || '') >= today && !/cancel/i.test(String(a.status || '')))
    .map((a) => ({ date: str(a.date, 10), start: str(a.start, 5), end: str(a.end, 5), student: str(a.student_name, 120),
                   course: str(a.course, 200), label: str(a.session_label, 80), venue: str(a.venue, 120), city: str(a.city, 40),
                   status: str(a.status, 30), invoice_no: str(a.invoice_no, 40) }))
    .sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
  return { enrolments, certQueue, upcoming };
}

function shapeDesk(raw, today) {
  const built = buildDesk(raw.input_rows || [], raw.schedule_rows || [], today);
  const enrolments = built.enrolments.map(enrolOut);
  const certQueue = built.certQueue.map(enrolOut);
  const certified = built.certified.map(enrolOut);
  addRefs([enrolments, certQueue, certified]);
  const upcoming = built.upcoming;
  return { enrolments, certQueue, certified, upcoming, counts: counters({ enrolments, certQueue, upcoming }, today) };
}

async function readMirror(fetchImpl) {
  const j = await academy({ action: 'desk' }, fetchImpl);
  if (!j.ok) throw bad(j.error || 'The Input Data mirror could not be read.', 502);
  return {
    input_rows: j.input_rows || [],
    schedule_rows: j.schedule_rows || [],
    loaded_at: j.loaded_at || '',
    via: j.via || 'divearts.sheet_raw',
    source: 'Input Data',
    freshness: j.freshness || null,
  };
}

async function readSource(fetchImpl) {
  const live = await readLiveAcademy(fetchImpl);
  if (live.ok) return live;
  return readMirror(fetchImpl);
}

async function sheetWrite(body, fetchImpl) {
  let r;
  try {
    r = await fetchImpl(daaUrl(), { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, key: process.env.DAA_API_KEY, actor: 'Befalia OS' }) });
  } catch (e) { throw bad('The DAA sheet service could not be reached. Nothing changed.', 502); }
  const text = await r.text();
  let j;
  try { j = JSON.parse(text); } catch (e) { throw bad('The DAA sheet service did not answer with JSON. Refresh before trying again.', 502); }
  if (!j.ok) throw bad(j.error || 'The DAA sheet service refused.', 409);
  return j;
}

function ageMinutes(iso) {
  const t = Date.parse(iso);
  if (!t) return null;
  return Math.round((Date.now() - t) / 60000);
}

export async function read(fetchImpl = fetch) {
  const today = witaDate();
  const raw = await readSource(fetchImpl);
  const out = shapeDesk(raw, today);
  const keys = [];
  out.certQueue.concat(out.enrolments, out.certified).filter((e) => e.invoice_no).forEach((e) => {
    e.parts.forEach((pt) => keys.push(e.invoice_no + ':' + e.ref + (pt.key ? '.' + pt.key : '')));
  });
  keys.splice(120);
  const names = [...new Set(out.certQueue.concat(out.enrolments).map((e) => e.student).filter(Boolean))];
  const chunks = [];
  for (let i = 0; i < names.length; i += 20) chunks.push(names.slice(i, i + 20));
  const [certs, ...matched] = await Promise.all([
    keys.length ? academy({ action: 'certs', keys }, fetchImpl) : Promise.resolve({ ok: true, certs: [] }),
    ...chunks.map((c) => academy({ action: 'match', names: c }, fetchImpl)),
  ]);
  const badMatch = matched.find((m) => !m.ok);
  const portalError = !certs.ok ? certs.error : (badMatch ? badMatch.error : '');
  const loaded = raw.loaded_at || new Date().toISOString();
  const mins = ageMinutes(loaded);
  const stale = !!(raw.freshness && raw.freshness.stale) || (mins != null && mins > 15 && raw.via !== 'live sheet');
  return { ok: true, at: new Date().toISOString(), today, ...out,
           certs: certs.ok ? certs.certs || [] : [], matches: badMatch ? [] : [].concat(...matched.map((m) => m.matches || [])),
           certQueueKnown: true, portalError: portalError || '',
           source: 'Input Data', via: raw.via, loaded_at: loaded, stale,
           staleWarning: stale ? 'Input Data mirror is more than 15 minutes old. The desk will refresh again shortly.' : '' };
}

export async function write(b, fetchImpl = fetch) {
  if (b.action === 'status') {
    const to = STATUS_TO[b.to];
    if (!to) throw bad('Unknown status.');
    if (!str(b.student, 120) || !str(b.invoice_no, 40)) throw bad('The student and invoice are needed so Input Data can be matched. Refresh and try again.');
    const raw = await readSource(fetchImpl);
    const found = findUniqueBlock(raw.input_rows, b.invoice_no, b.student, b.course);
    if (!found.ok) throw bad(found.error, 409);
    const block = found.block;
    const sheets = await writeInputStatus(fetchImpl, {
      row_no: block.sheet_row, status_col: block.status_col, status: to,
      invoice_no: block.invoice_no, student: block.student,
    });
    if (sheets.ok) return { ok: true, sheet_row: block.sheet_row, from: block.raw_status, to, via: 'sheets' };
    if (!process.env.DAA_API_KEY) {
      throw bad('Input Data could not be written. Google Sheets refused (' + (sheets.error || 'no Sheets access') + ') and DAA_API_KEY is not set for the Apps Script fallback. Nothing changed.', 503);
    }
    const j = await sheetWrite({
      action: 'setInputDataStatus', instructor_email: ME,
      student: str(b.student, 120), invoice_no: str(b.invoice_no, 40), course: str(b.course, 200),
      status: to, status_col: block.status_col,
    }, fetchImpl);
    return { ok: true, sheet_row: j.sheet_row || block.sheet_row, from: j.from, to: j.to, via: 'apps-script' };
  }
  if (b.action === 'cert') {
    if (['submit', 'unsubmit', 'issue'].indexOf(b.step) < 0) throw bad('Unknown step.');
    if (AGENCIES.indexOf(b.agency) < 0) throw bad('Unknown agency.');
    if (!UUID_RE.test(String(b.profile_id || ''))) throw bad('Pick the student in the portal first.');
    if (!REF_RE.test(String(b.ref || ''))) throw bad('Which course? Refresh and try again.');
    const p = { action: 'cert_set', step: b.step, agency: b.agency, invoice_no: str(b.invoice_no, 40), ref: String(b.ref),
                profile_id: String(b.profile_id), course_name: str(b.course_name, 200), level: str(b.level, 120) };
    if (b.step === 'issue') {
      p.number = str(b.number, 60);
      p.issued_on = str(b.issued_on, 10);
      if (b.file_url) p.file_url = str(b.file_url, 300);
    }
    const j = await academy(p, fetchImpl);
    if (!j.ok) throw bad(j.error || 'The student portal refused.', 409);
    return { ok: true, cert: j.cert };
  }
  if (b.action === 'cert_file') {
    if (!UUID_RE.test(String(b.profile_id || ''))) throw bad('Pick the student in the portal first.');
    const data = String(b.data_base64 || '');
    if (data.length < 1000 || data.length > 4200000 || !/^[A-Za-z0-9+/=]+$/.test(data)) throw bad('The certificate image did not arrive whole.');
    const j = await academy({ action: 'cert_file', profile_id: String(b.profile_id), data_base64: data }, fetchImpl);
    if (!j.ok) throw bad(j.error || 'The image could not be stored.', 502);
    return { ok: true, file_url: j.file_url };
  }
  if (b.action === 'match') {
    const names = (Array.isArray(b.names) ? b.names : []).map((n) => str(n, 80)).filter(Boolean).slice(0, 12);
    if (!names.length) return { ok: true, matches: [] };
    const j = await academy({ action: 'match', names }, fetchImpl);
    if (!j.ok) throw bad(j.error || 'The student portal did not answer.', 502);
    return { ok: true, matches: j.matches || [] };
  }
  throw bad('Unknown action.');
}

export default async function handler(req, res) {
  if (!requireKey(req, res)) return;
  if (!process.env.BIZ_FEED_KEY && req.method === 'GET') {
    res.status(503).json({ ok: false, notConnected: true, error: 'Not connected yet: BIZ_FEED_KEY needs to be added in Vercel (the Befalia feed key for the student portal and the Input Data mirror).' });
    return;
  }
  try {
    if (req.method === 'GET') { res.status(200).json(await read()); return; }
    if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'GET or POST only' }); return; }
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b || '{}'); } catch (e) { b = {}; } }
    b = b || {};
    res.status(200).json(await write(b));
  } catch (e) {
    res.status(e.status || 500).json({ ok: false, error: e.message || 'Something failed.' });
  }
}
