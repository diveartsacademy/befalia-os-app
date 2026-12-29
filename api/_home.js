// Home desk rules (29 Dec 2026). Pure helpers for reminders, podcasts,
// calendar dates, cycle estimates, and Apple Health payloads.
// This module never talks to Notion and never stores personal data in git.

export const TZ = 'Asia/Makassar';
export const HOME_PAGE = '39deb411ed7a8190bc40d4d89998ad58';
export const DB_TITLE = 'Befalia Home';
export const TASKS_DB = 'ac45a1773bfc4e3c96652745a1ea4c46';
export const LEARNING_LOG_ID = '3a2eb411ed7a81b48113ff7926d9107e';
export const POD_PICKS_ID = '3a2eb411ed7a81d78b04ef2f50cf1f8a';
export const CAL_CACHE_ID = '3a5eb411ed7a81729e98c62a5e2fb7be';

export const KINDS = [
  'reminder', 'topic', 'pick', 'learning', 'health', 'cycle', 'ahead', 'meter',
];

export const SEED_REMINDERS = [
  { kind: 'quote', text: 'You are loved.' },
  { kind: 'quote', text: 'You are worthy.' },
  { kind: 'quote', text: 'You are amazing.' },
];

export const DEFAULT_TOPICS = [
  'freediving',
  'women\'s health',
  'creative founder',
  'underwater performance',
];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function fail(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function witaDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

export function addDays(iso, n) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

export function diffDays(a, b) {
  const da = Date.parse(String(a) + 'T00:00:00Z');
  const db = Date.parse(String(b) + 'T00:00:00Z');
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 0;
  return Math.round((db - da) / 86400000);
}

export function notionUrl(id) {
  return 'https://www.notion.so/' + String(id || '').replace(/-/g, '');
}

export function nid(s) {
  return String(s || '').replace(/-/g, '');
}

export function databaseSchema() {
  return {
    Name: { title: {} },
    Kind: { select: { options: KINDS.map((name) => ({ name })) } },
    Day: { date: {} },
    Text: { rich_text: {} },
    Url: { url: {} },
    Photo: { files: {} },
    Extra: { rich_text: {} },
    LastShown: { date: {} },
    ShownCount: { number: {} },
    Done: { checkbox: {} },
  };
}

export function chooseDb(blocks, title = DB_TITLE) {
  const hits = (blocks || []).filter((b) => b && b.type === 'child_database' && b.child_database && b.child_database.title === title && b.id);
  if (!hits.length) return null;
  return nid(hits[0].id);
}

function rich(s) {
  s = String(s || '');
  if (!s) return { rich_text: [] };
  const out = [];
  for (let i = 0; i < s.length; i += 1900) out.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
  return { rich_text: out };
}

export function plain(arr) {
  return (arr || []).map((x) => (x && x.plain_text != null ? x.plain_text : ((x && x.text && x.text.content) || ''))).join('');
}

export function parseExtra(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const j = JSON.parse(String(raw));
    return j && typeof j === 'object' ? j : {};
  } catch (e) {
    return {};
  }
}

function photoFrom(prop) {
  const files = (prop && prop.files) || [];
  const f = files[0];
  if (!f) return '';
  const url = (f.type === 'file' && f.file && f.file.url)
    || (f.type === 'external' && f.external && f.external.url)
    || '';
  return /^https:\/\//.test(url) ? url : '';
}

export function mapPage(pg) {
  const pr = (pg && pg.properties) || {};
  const day = (pr.Day && pr.Day.date && pr.Day.date.start) ? String(pr.Day.date.start).slice(0, 10) : '';
  const last = (pr.LastShown && pr.LastShown.date && pr.LastShown.date.start) ? String(pr.LastShown.date.start).slice(0, 10) : '';
  return {
    id: nid(pg && pg.id),
    url: (pg && pg.url) || notionUrl(pg && pg.id),
    name: plain(pr.Name && pr.Name.title),
    kind: (pr.Kind && pr.Kind.select && pr.Kind.select.name) || '',
    day,
    text: plain(pr.Text && pr.Text.rich_text),
    href: (pr.Url && pr.Url.url) || '',
    photo: photoFrom(pr.Photo),
    extra: parseExtra(plain(pr.Extra && pr.Extra.rich_text)),
    lastShown: last,
    shownCount: pr.ShownCount && typeof pr.ShownCount.number === 'number' ? pr.ShownCount.number : 0,
    done: !!(pr.Done && pr.Done.checkbox),
    created: (pg && pg.created_time) || '',
  };
}

export function toProperties(row, uploadId) {
  const props = {
    Name: { title: [{ type: 'text', text: { content: String(row.name || 'Item').slice(0, 200) } }] },
    Kind: { select: { name: row.kind } },
    Text: rich(row.text || ''),
    Extra: rich(row.extra ? JSON.stringify(row.extra) : ''),
    Done: { checkbox: !!row.done },
    ShownCount: { number: typeof row.shownCount === 'number' ? row.shownCount : 0 },
  };
  if (row.day && DAY_RE.test(row.day)) props.Day = { date: { start: row.day } };
  if (row.href && /^https:\/\//.test(row.href)) props.Url = { url: row.href };
  if (row.lastShown && DAY_RE.test(row.lastShown)) props.LastShown = { date: { start: row.lastShown } };
  if (uploadId) {
    props.Photo = {
      type: 'files',
      files: [{ name: 'reminder.jpg', type: 'file_upload', file_upload: { id: String(uploadId) } }],
    };
  }
  return props;
}

export function cleanText(raw, max = 1000) {
  const s = String(raw || '').replace(/\r\n/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim();
  if (s.length > max) throw fail('That text is too long');
  return s;
}

export function cleanReminder(body) {
  const b = body || {};
  const kind = String(b.itemKind || b.reminderKind || 'quote').toLowerCase();
  if (!['quote', 'photo', 'gratitude'].includes(kind)) throw fail('A reminder is a quote, a photo, or a gratitude note');
  const text = cleanText(b.text, 800);
  if (kind !== 'photo' && !text) throw fail('Write the reminder first');
  if (kind === 'photo' && !b.photo && !text) throw fail('Add a photo or a sentence');
  return { kind, text, photo: b.photo || '' };
}

// Fair daily rotation: never-shown first, then oldest last-shown, then
// fewest shows. Ties keep creation order so the same day is stable.
export function pickReminder(items, today) {
  const list = (items || []).filter((x) => x && (x.text || x.photo));
  if (!list.length) return null;
  const shownToday = list.find((x) => x.lastShown === today);
  if (shownToday) return shownToday;
  const ranked = list.slice().sort((a, b) => {
    const as = a.lastShown || '';
    const bs = b.lastShown || '';
    if (!as && bs) return -1;
    if (as && !bs) return 1;
    if (as !== bs) return as < bs ? -1 : 1;
    const ac = a.shownCount || 0;
    const bc = b.shownCount || 0;
    if (ac !== bc) return ac - bc;
    return String(a.created || a.id).localeCompare(String(b.created || b.id));
  });
  return ranked[0];
}

export function decodeHtml(raw) {
  let s = String(raw == null ? '' : raw);
  for (let i = 0; i < 3; i++) {
    const next = s
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&#0*39;/g, "'")
      .replace(/&#x0*27;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#(\d+);/g, (_, n) => {
        const code = Number(n);
        return code > 0 && code < 65536 ? String.fromCharCode(code) : _;
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
        const code = parseInt(n, 16);
        return code > 0 && code < 65536 ? String.fromCharCode(code) : _;
      })
      .replace(/&amp;/gi, '&');
    if (next === s) break;
    s = next;
  }
  return s;
}

export function parseMediaUrl(raw) {
  const s = String(raw || '').trim();
  const urlMatch = s.match(/https?:\/\/[^\s)\]>]+/i);
  const url = urlMatch ? urlMatch[0] : '';
  if (!url) return { url: '', source: '', id: '', title: s };
  let source = '';
  let id = '';
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      source = 'youtube';
      id = u.pathname.replace(/^\//, '').slice(0, 20);
    } else if (host.endsWith('youtube.com')) {
      source = 'youtube';
      id = u.searchParams.get('v') || (u.pathname.match(/\/(embed|shorts)\/([^/?]+)/) || [])[2] || '';
    } else if (host.endsWith('spotify.com')) {
      source = 'spotify';
      const m = u.pathname.match(/\/(episode|show|track)\/([A-Za-z0-9]+)/);
      id = m ? m[2] : '';
    }
  } catch (e) { /* keep raw */ }
  const title = s.replace(url, '').replace(/^[\s\-—|:]+|[\s\-—|:]+$/g, '').trim();
  return { url, source, id, title };
}

export function youtubeId(url) {
  return parseMediaUrl(url).source === 'youtube' ? parseMediaUrl(url).id : '';
}

export function cleanTopic(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!s) throw fail('Write a topic first');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '&+./-]{0,59}$/u.test(s)) throw fail('A topic is a short phrase');
  return s;
}

export function pickFive(candidates, seenUrls) {
  const seen = new Set((seenUrls || []).map((u) => String(u || '').split('&')[0]));
  const out = [];
  for (const c of candidates || []) {
    if (!c || !c.url || !/^https:\/\//.test(c.url)) continue;
    const key = String(c.url).split('&')[0];
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: decodeHtml(c.title || 'Untitled').slice(0, 180),
      url: c.url,
      why: decodeHtml(c.why || '').slice(0, 220),
      source: c.source || parseMediaUrl(c.url).source || '',
      topic: String(c.topic || '').slice(0, 60),
    });
    if (out.length >= 5) break;
  }
  return out;
}

export function condenseTranscript(text, limit = 1800) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.length <= limit) return s;
  const sentences = s.split(/(?<=[.!?])\s+/);
  let out = '';
  for (const line of sentences) {
    if ((out + ' ' + line).trim().length > limit) break;
    out = (out + ' ' + line).trim();
  }
  return out || s.slice(0, limit);
}

export function fiveTakeaways(list) {
  const out = [];
  for (const item of list || []) {
    const s = String(item || '').replace(/\s+/g, ' ').trim();
    if (!s) continue;
    if (!out.includes(s)) out.push(s.slice(0, 220));
    if (out.length >= 5) break;
  }
  return out;
}

// Spaced repetition: prefer items not shown recently, then older learning.
export function pickResurface(items, today, count = 3) {
  const list = (items || []).filter((x) => x && x.day && x.day < today);
  const ranked = list.slice().sort((a, b) => {
    const as = a.lastShown || '';
    const bs = b.lastShown || '';
    if (as !== bs) return as < bs ? -1 : 1;
    return String(a.day).localeCompare(String(b.day));
  });
  return ranked.slice(0, count);
}

export function unfoldIcs(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function icsDate(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  const day = m[1] + '-' + m[2] + '-' + m[3];
  if (!m[4]) return { day, allDay: true, iso: day };
  const stamp = m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + (m[7] ? 'Z' : '');
  const d = new Date(stamp.endsWith('Z') ? stamp : stamp + '+08:00');
  if (Number.isNaN(d.getTime())) return { day, allDay: false, iso: stamp };
  return { day: witaDate(d), allDay: false, iso: d.toISOString() };
}

export function parseIcs(text, fromDay, toDay) {
  const src = unfoldIcs(text);
  const events = [];
  const blocks = src.split('BEGIN:VEVENT').slice(1);
  for (const block of blocks) {
    const body = block.split('END:VEVENT')[0] || '';
    const get = (key) => {
      const re = new RegExp('^' + key + '[^:]*:(.*)$', 'mi');
      const m = body.match(re);
      return m ? m[1].trim() : '';
    };
    const start = icsDate(get('DTSTART'));
    if (!start) continue;
    const summary = get('SUMMARY').replace(/\\,/g, ',').replace(/\\n/g, ' ').replace(/\\;/g, ';');
    const rule = get('RRULE');
    const yearly = /FREQ=YEARLY/i.test(rule);
    const push = (day, iso, allDay) => {
      if (fromDay && day < fromDay) return;
      if (toDay && day > toDay) return;
      events.push({
        day,
        when: iso,
        allDay,
        title: summary || '(no title)',
        yearly,
      });
    };
    if (yearly && fromDay && toDay) {
      const md = start.day.slice(5);
      let year = Number(fromDay.slice(0, 4));
      const last = Number(toDay.slice(0, 4));
      for (; year <= last; year++) {
        const day = year + '-' + md;
        if (DAY_RE.test(day)) push(day, start.allDay ? day : start.iso, start.allDay);
      }
    } else {
      push(start.day, start.iso, start.allDay);
    }
  }
  events.sort((a, b) => String(a.when).localeCompare(String(b.when)) || a.title.localeCompare(b.title));
  return events;
}

export function mergeAhead(groups) {
  const seen = new Set();
  const out = [];
  for (const list of groups || []) {
    for (const ev of list || []) {
      if (!ev || !ev.day) continue;
      const key = ev.day + '|' + String(ev.title || '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(ev);
    }
  }
  out.sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.when || '').localeCompare(String(b.when || '')));
  return out;
}

export function cyclePhase(starts, today) {
  const days = (starts || []).filter((d) => DAY_RE.test(d)).slice().sort();
  if (!days.length) return { day: 0, avg: 28, phase: '', next: '', starts: [] };
  const last = days[days.length - 1];
  let tot = 0;
  let n = 0;
  for (let i = 1; i < days.length; i++) {
    const g = diffDays(days[i - 1], days[i]);
    if (g >= 15 && g <= 45) { tot += g; n++; }
  }
  const avg = n ? Math.round(tot / n) : 28;
  const cd = Math.max(1, diffDays(last, today) + 1);
  let phase = 'Luteal';
  if (cd > avg + 3) phase = 'Late (log when it starts)';
  else if (cd <= 5) phase = 'Menstrual';
  else {
    const ov = Math.max(8, avg - 14);
    if (cd < ov) phase = 'Follicular';
    else if (cd <= ov + 2) phase = 'Ovulation (est.)';
  }
  return { day: cd, avg, phase, next: addDays(last, avg), last, starts: days.slice(-8) };
}

export function num(v) {
  const n = typeof v === 'number' ? v : parseFloat(String(v || '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function dayFromStamp(raw) {
  const s = String(raw || '');
  if (DAY_RE.test(s.slice(0, 10))) {
    if (s.length === 10) return s.slice(0, 10);
    const d = new Date(s.replace(' ', 'T').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2'));
    if (!Number.isNaN(d.getTime())) return witaDate(d);
    return s.slice(0, 10);
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return witaDate(d);
  return '';
}

function metricValue(sample) {
  if (!sample || typeof sample !== 'object') return null;
  if (sample.qty != null) return num(sample.qty);
  if (sample.Avg != null) return num(sample.Avg);
  if (sample.avg != null) return num(sample.avg);
  if (sample.value != null) return num(sample.value);
  return null;
}

const METRIC_MAP = {
  step_count: 'steps',
  steps: 'steps',
  heart_rate: 'heartRate',
  resting_heart_rate: 'restingHr',
  heart_rate_variability: 'hrv',
  heart_rate_variability_sdnn: 'hrv',
  sleep_analysis: 'sleepHours',
  sleep: 'sleepHours',
  active_energy: 'activeKcal',
  active_energy_burned: 'activeKcal',
  apple_exercise_time: 'exerciseMin',
  walking_running_distance: 'walkKm',
  menstrual_flow: 'flow',
};

// Accepts a Shortcuts JSON body or a Health Auto Export v2 payload.
export function parseHealthPayload(body) {
  const b = body || {};
  const days = {};
  const touch = (day) => {
    if (!DAY_RE.test(day)) return null;
    if (!days[day]) days[day] = { day, workouts: [], periodStart: false, flow: '' };
    return days[day];
  };

  if (b.day || b.steps != null || b.restingHr != null || b.hrv != null) {
    const day = DAY_RE.test(b.day) ? b.day : witaDate();
    const row = touch(day);
    ['steps', 'heartRate', 'restingHr', 'hrv', 'sleepHours', 'activeKcal', 'exerciseMin', 'walkKm'].forEach((k) => {
      if (b[k] != null && num(b[k]) != null) row[k] = num(b[k]);
    });
    if (b.periodStart) row.periodStart = true;
    if (b.flow) row.flow = String(b.flow).slice(0, 40);
    if (Array.isArray(b.workouts)) row.workouts = b.workouts.slice(0, 20);
    if (Array.isArray(b.cycleStarts)) {
      b.cycleStarts.forEach((d) => {
        const r = touch(String(d).slice(0, 10));
        if (r) r.periodStart = true;
      });
    }
  }

  const metrics = (((b.data || {}).metrics) || b.metrics || []);
  for (const metric of metrics) {
    const key = METRIC_MAP[String(metric.name || '').toLowerCase()] || '';
    if (!key) continue;
    for (const sample of metric.data || []) {
      const day = dayFromStamp(sample.date || sample.startDate || sample.start);
      const row = touch(day);
      if (!row) continue;
      if (key === 'flow') {
        row.flow = String(sample.value || sample.qty || sample.Avg || 'logged').slice(0, 40);
        if (row.flow && !/none|unspecified/i.test(row.flow)) row.periodStart = true;
        continue;
      }
      const v = metricValue(sample);
      if (v == null) continue;
      if (key === 'steps' || key === 'activeKcal' || key === 'exerciseMin') row[key] = (row[key] || 0) + v;
      else if (key === 'sleepHours') row[key] = (row[key] || 0) + v;
      else row[key] = v;
    }
  }

  const workouts = (((b.data || {}).workouts) || b.workouts || []);
  if (Array.isArray(workouts) && workouts.length && !b.day) {
    for (const w of workouts) {
      const day = dayFromStamp(w.start || w.date);
      const row = touch(day);
      if (!row) continue;
      row.workouts.push({
        name: String(w.name || 'Workout').slice(0, 60),
        min: w.duration != null ? Math.round(num(w.duration) / (num(w.duration) > 300 ? 60 : 1)) : num(w.min),
        kcal: w.activeEnergyBurned && w.activeEnergyBurned.qty != null ? num(w.activeEnergyBurned.qty) : num(w.kcal),
      });
    }
  }

  const cycle = (((b.data || {}).cycleTracking) || b.cycleTracking || []);
  for (const c of cycle) {
    const day = dayFromStamp(c.date || c.start || c.startDate);
    const row = touch(day);
    if (!row) continue;
    row.periodStart = true;
    if (c.flow || c.value) row.flow = String(c.flow || c.value).slice(0, 40);
  }

  return Object.keys(days).sort().map((d) => days[d]);
}

export function avg(vals) {
  const list = (vals || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!list.length) return null;
  return list.reduce((a, b) => a + b, 0) / list.length;
}

export function healthAssess(days, meals, today) {
  const from = addDays(today, -29);
  const window = (days || []).filter((d) => d && d.day >= from && d.day <= today);
  const mealWin = (meals || []).filter((m) => m && m.day >= from && m.day <= today);
  const steps = avg(window.map((d) => d.steps).filter((v) => v != null));
  const sleep = avg(window.map((d) => d.sleepHours).filter((v) => v != null));
  const rhr = avg(window.map((d) => d.restingHr).filter((v) => v != null));
  const hrv = avg(window.map((d) => d.hrv).filter((v) => v != null));
  const kcal = avg(mealWin.map((m) => m.kcal).filter((v) => v != null));
  const protein = avg(mealWin.map((m) => m.protein).filter((v) => v != null));
  const sugar = avg(mealWin.map((m) => m.sugar).filter((v) => v != null));
  const fiber = avg(mealWin.map((m) => m.fiber).filter((v) => v != null));
  const notes = [];
  const advice = [];
  if (sleep != null) {
    notes.push('Sleep averaged ' + sleep.toFixed(1) + ' hours.');
    if (sleep < 7) advice.push('Aim for a more regular bedtime. Under 7 hours is showing up in this month.');
  } else notes.push('No sleep samples yet. Connect Apple Watch so nights can land here.');
  if (steps != null) {
    notes.push('Steps averaged ' + Math.round(steps) + ' a day.');
    if (steps < 6000) advice.push('Add a short walk most days. Movement is the easiest lever this month.');
  } else notes.push('No step samples yet.');
  if (hrv != null && rhr != null) {
    notes.push('Resting heart rate averaged ' + Math.round(rhr) + ' bpm, HRV ' + Math.round(hrv) + ' ms.');
    if (hrv < 30) advice.push('HRV is on the low side. Protect sleep and keep hard training off the most tired days.');
  } else if (rhr != null) {
    notes.push('Resting heart rate averaged ' + Math.round(rhr) + ' bpm.');
  } else notes.push('No heart-rate samples yet.');
  if (mealWin.length) {
    notes.push(mealWin.length + ' meals logged in the last 30 days.');
    if (protein != null && protein < 20) advice.push('Protein looks light on logged meals. Add a protein source at lunch and dinner.');
    if (fiber != null && fiber < 8) advice.push('Fiber looks low. Add vegetables, fruit, or beans most days.');
    if (sugar != null && sugar > 25) advice.push('Sugar is running high on logged meals. Swap one sweet drink or dessert most days.');
  } else {
    notes.push('No meals with nutrition estimates in the last 30 days.');
    advice.push('Photograph meals so the month view can say what to add or reduce.');
  }
  if (!advice.length) advice.push('This month looks steady. Keep the same sleep, walking, and meal logging.');
  return {
    from,
    to: today,
    days: window.length,
    meals: mealWin.length,
    steps: steps != null ? Math.round(steps) : null,
    sleepHours: sleep != null ? Math.round(sleep * 10) / 10 : null,
    restingHr: rhr != null ? Math.round(rhr) : null,
    hrv: hrv != null ? Math.round(hrv) : null,
    kcal: kcal != null ? Math.round(kcal) : null,
    notes,
    advice,
    disclaimer: 'General guidance from your logs, not medical advice.',
  };
}

export function dietAdvice(totals) {
  const t = totals || {};
  const reduce = [];
  const add = [];
  if ((t.sugar || 0) > 40) reduce.push('sugar');
  if ((t.sodium || 0) > 2000) reduce.push('sodium');
  if ((t.fat || 0) > 70) reduce.push('fat');
  if ((t.protein || 0) < 60) add.push('protein');
  if ((t.fiber || 0) < 20) add.push('fiber');
  if ((t.iron || 0) > 0 && t.iron < 8) add.push('iron');
  return { reduce, add };
}

export function sumNutrients(meals) {
  const keys = ['kcal', 'protein', 'fat', 'carbs', 'fiber', 'sugar', 'sodium', 'iron', 'calcium', 'vitaminC', 'vitaminD'];
  const out = {};
  keys.forEach((k) => { out[k] = 0; });
  let n = 0;
  for (const m of meals || []) {
    if (!m) continue;
    n++;
    keys.forEach((k) => {
      if (typeof m[k] === 'number') out[k] += m[k];
    });
  }
  out.meals = n;
  return out;
}

export function rangeDays(today, range) {
  if (range === 'year') return { from: addDays(today, -364), to: today };
  if (range === 'month') return { from: addDays(today, -29), to: today };
  return { from: addDays(today, -6), to: today };
}

export function counts(rows) {
  const list = rows || [];
  return {
    reminders: list.filter((r) => r.kind === 'reminder').length,
    topics: list.filter((r) => r.kind === 'topic').length,
    picks: list.filter((r) => r.kind === 'pick').length,
    learnings: list.filter((r) => r.kind === 'learning').length,
    healthDays: list.filter((r) => r.kind === 'health').length,
    cycle: list.filter((r) => r.kind === 'cycle').length,
  };
}
