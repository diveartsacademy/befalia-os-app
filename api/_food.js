// Food log. Pure rules for Befa's meals.
// A meal is a still photo, a time, a note and tags. Nutrition numbers are
// stored when the server has already estimated them. This module never talks
// to Notion or the network.
//
// History lives in a Notion database titled "Meals" under the Health page.
// It is not the old Diet Log of calorie titles, and it does not call vision.

export const TZ = 'Asia/Makassar';
export const DB_TITLE = 'Meals';
// Health notes page, already shared with the Befalia OS integration.
export const FOOD_PAGE = '39eeb411ed7a81b8b7d3ff501f26a72b';
export const LONG_EDGE = 1600;
export const SUGGESTED_TAGS = ['breakfast', 'lunch', 'dinner', 'snack', 'drink', 'home', 'out'];

const STILL_MIME = {
  'image/jpeg': 1,
  'image/jpg': 1,
  'image/pjpeg': 1,
  'image/png': 1,
  'image/webp': 1,
  'image/gif': 1,
  'image/heic': 1,
  'image/heif': 1,
  'image/bmp': 1,
  'image/avif': 1,
};
const STILL_EXT = /\.(jpe?g|png|webp|gif|heic|heif|bmp|avif)$/i;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function fail(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function witaDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function witaParts(d) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const g = {};
  fmt.formatToParts(d).forEach((p) => { g[p.type] = p.value; });
  let hh = g.hour;
  if (hh === '24') hh = '00';
  return { day: g.year + '-' + g.month + '-' + g.day, hh, mm: g.minute };
}

export function notionUrl(id) {
  return 'https://www.notion.so/' + String(id || '').replace(/-/g, '');
}

export function databaseSchema() {
  return {
    Name: { title: {} },
    When: { date: {} },
    Note: { rich_text: {} },
    Tags: { multi_select: { options: SUGGESTED_TAGS.map((name) => ({ name })) } },
    Photo: { files: {} },
    Food: { rich_text: {} },
    Kcal: { number: {} },
    Protein: { number: {} },
    Fat: { number: {} },
    Carbs: { number: {} },
    Fiber: { number: {} },
    Sugar: { number: {} },
    Sodium: { number: {} },
    Nutrients: { rich_text: {} },
  };
}

export const NUTRIENT_PROPS = {
  Food: { rich_text: {} },
  Kcal: { number: {} },
  Protein: { number: {} },
  Fat: { number: {} },
  Carbs: { number: {} },
  Fiber: { number: {} },
  Sugar: { number: {} },
  Sodium: { number: {} },
  Nutrients: { rich_text: {} },
};

function numOrNull(v) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function cleanNutrients(raw) {
  const b = raw || {};
  const extra = {};
  ['iron', 'calcium', 'vitaminC', 'vitaminD', 'potassium', 'magnesium'].forEach((k) => {
    const n = numOrNull(b[k]);
    if (n != null) extra[k] = Math.round(n * 10) / 10;
  });
  return {
    food: String(b.food || '').trim().slice(0, 80),
    kcal: numOrNull(b.kcal),
    protein: numOrNull(b.protein),
    fat: numOrNull(b.fat),
    carbs: numOrNull(b.carbs),
    fiber: numOrNull(b.fiber),
    sugar: numOrNull(b.sugar),
    sodium: numOrNull(b.sodium),
    extra,
  };
}

export function chooseDb(blocks, title = DB_TITLE) {
  const hits = (blocks || []).filter((b) => b && b.type === 'child_database' && b.child_database && b.child_database.title === title && b.id);
  if (!hits.length) return null;
  return String(hits[0].id).replace(/-/g, '');
}

export function addDays(iso, n) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

export function weekDates(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const mondayOffset = wd === 0 ? -6 : 1 - wd;
  const start = addDays(iso, mondayOffset);
  const out = [];
  for (let i = 0; i < 7; i++) out.push(addDays(start, i));
  return out;
}

export function shiftWeek(iso, dir) {
  return addDays(iso, dir < 0 ? -7 : 7);
}

export function heading(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WD_LONG[wd] + ' ' + d + ' ' + MONTHS[m - 1];
}

export function clock(when) {
  const m = String(when || '').match(/T(\d{2}):(\d{2})/);
  return m ? m[1] + ':' + m[2] : '';
}

// Long edge about 1600 px. Smaller photos stay as they are.
export function fitLongEdge(w, h, edge = LONG_EDGE) {
  w = Number(w);
  h = Number(h);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) throw fail('That photo has no size');
  w = Math.round(w);
  h = Math.round(h);
  const limit = edge || LONG_EDGE;
  const long = Math.max(w, h);
  if (long <= limit) return { w, h };
  const scale = limit / long;
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

// The file input is accept=image/*. This refuses a Live Photo video and any
// non-still. HEIC and JPEG stills are allowed; the browser then redraws them
// as a JPEG, which drops the motion frames.
export function stillImageError(file) {
  const type = String((file && file.type) || '').toLowerCase().trim();
  const name = String((file && file.name) || '').toLowerCase().trim();
  if (type.startsWith('video/') || type.includes('sequence') || /\.(mov|mp4|m4v|qt)$/.test(name)) {
    return 'That is a Live Photo video, not a still. Choose the photo.';
  }
  if (type && !STILL_MIME[type]) return 'Choose a still photo.';
  if (!type && name && !STILL_EXT.test(name)) return 'Choose a still photo.';
  if (!type && !name) return 'Choose a still photo.';
  return '';
}

function pad(n) { return String(n).padStart(2, '0'); }

export function parseViewDay(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) throw fail('The date must look like 2026-12-14');
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw fail('That date does not exist');
  return s;
}

export function cleanWhen(raw, today) {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?$/);
  if (!m) throw fail('The time must include a date and a time');
  const day = parseViewDay(m[1]);
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  if (hh > 23 || mm > 59) throw fail('That time does not exist');
  const offset = m[5] || '';
  if (!offset || offset === '+08:00') {
    if (today && day > today) throw fail('That date is after today in WITA');
    return { when: day + 'T' + pad(hh) + ':' + pad(mm) + ':00+08:00', day, time: pad(hh) + ':' + pad(mm) };
  }
  const iso = offset === 'Z'
    ? day + 'T' + pad(hh) + ':' + pad(mm) + ':00Z'
    : day + 'T' + pad(hh) + ':' + pad(mm) + ':00' + offset;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw fail('That time does not exist');
  const parts = witaParts(d);
  if (today && parts.day > today) throw fail('That date is after today in WITA');
  return { when: parts.day + 'T' + parts.hh + ':' + parts.mm + ':00+08:00', day: parts.day, time: parts.hh + ':' + parts.mm };
}

export function cleanNote(raw) {
  if (raw == null) return '';
  const s = String(raw).replace(/\r\n/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim();
  if (s.length > 1000) throw fail('Note is too long');
  return s;
}

export function cleanTags(raw) {
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string') list = raw.split(',');
  else if (raw == null || raw === '') list = [];
  else throw fail('Tags must be words');
  const out = [];
  for (const item of list) {
    const s = String(item).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!s) continue;
    if (!/^[a-z0-9][a-z0-9 -]{0,23}$/.test(s)) throw fail('A tag is a short word, with no symbols');
    if (!out.includes(s)) out.push(s);
  }
  if (out.length > 8) throw fail('Eight tags is the limit');
  return out;
}

// A meal Befa saves. The photo is required, and it is checked as bytes apart
// from this, so a note cannot stand in for a picture. Blank note and tags stay blank.
export function cleanMeal(body, today) {
  const b = body || {};
  if (b.photo == null || String(b.photo).trim() === '') throw fail('Add a photo');
  const when = cleanWhen(b.when, today);
  return {
    when: when.when,
    day: when.day,
    time: when.time,
    note: cleanNote(b.note),
    tags: cleanTags(b.tags),
  };
}

// The browser resizes to a JPEG. The server keeps only that still: a Live
// Photo video, a HEIC container, or anything that is not a JPEG is refused.
export function decodeJpeg(raw) {
  if (raw == null) throw fail('Add a photo');
  let s = String(raw).trim();
  const data = s.match(/^data:([^;,]+)(?:;[^,]*)?,([\s\S]*)$/);
  if (data) {
    const mime = data[1].toLowerCase();
    if (mime !== 'image/jpeg' && mime !== 'image/jpg') throw fail('Send a still JPEG. A Live Photo video is not kept.');
    s = data[2];
  }
  s = s.replace(/\s/g, '');
  if (!s) throw fail('Add a photo');
  if (s.length > 3400000) throw fail('That photo is still too large after resizing');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw fail('That photo could not be read');
  const buf = Buffer.from(s, 'base64');
  if (buf.length < 32) throw fail('That photo is empty');
  if (buf.length > 2500000) throw fail('That photo is still too large after resizing');
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw fail('Send a still JPEG. A Live Photo video is not kept.');
  const sniff = buf.subarray(0, Math.min(buf.length, 128)).toString('latin1');
  if (sniff.includes('ftyp')) throw fail('That file is a video, not a still photo.');
  return buf;
}

export function rowTitle(row) {
  const bit = row.note ? String(row.note).split('\n')[0].slice(0, 60) : ((row.tags && row.tags[0]) || 'Meal');
  return (row.day + ' · ' + (row.time || clock(row.when)) + ' · ' + bit).slice(0, 200);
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

export function toProperties(row, uploadId) {
  const n = row.nutrients || {};
  const props = {
    Name: { title: [{ type: 'text', text: { content: rowTitle(row).slice(0, 200) } }] },
    When: { date: { start: row.when } },
    Note: rich(row.note || ''),
    Tags: { multi_select: (row.tags || []).map((name) => ({ name })) },
    Food: rich(n.food || ''),
    Nutrients: rich(n.extra && Object.keys(n.extra).length ? JSON.stringify(n.extra) : ''),
  };
  ['kcal', 'protein', 'fat', 'carbs', 'fiber', 'sugar', 'sodium'].forEach((k) => {
    const key = k === 'kcal' ? 'Kcal' : k.charAt(0).toUpperCase() + k.slice(1);
    if (typeof n[k] === 'number') props[key] = { number: n[k] };
  });
  if (uploadId) {
    props.Photo = {
      type: 'files',
      files: [{ name: 'meal.jpg', type: 'file_upload', file_upload: { id: String(uploadId) } }],
    };
  }
  return props;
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

export function dayOf(start) {
  const s = String(start || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && s.includes('+08:00')) return s.slice(0, 10);
  const d = new Date(s);
  if (!s || Number.isNaN(d.getTime())) return '';
  return witaParts(d).day;
}

export function timeOf(start) {
  const s = String(start || '');
  if (s.includes('+08:00')) return clock(s);
  const d = new Date(s);
  if (!s || Number.isNaN(d.getTime())) return '';
  const p = witaParts(d);
  return p.hh + ':' + p.mm;
}

export function mapPage(pg) {
  const pr = (pg && pg.properties) || {};
  const start = (pr.When && pr.When.date && pr.When.date.start) || '';
  const day = dayOf(start);
  const time = timeOf(start);
  const tags = ((pr.Tags && pr.Tags.multi_select) || []).map((t) => t && t.name).filter(Boolean);
  return {
    id: String((pg && pg.id) || '').replace(/-/g, ''),
    url: (pg && pg.url) || notionUrl(pg && pg.id),
    when: day && time ? day + 'T' + time + ':00+08:00' : String(start || ''),
    day,
    time,
    note: plain(pr.Note && pr.Note.rich_text),
    tags,
    photo: photoFrom(pr.Photo),
    food: plain(pr.Food && pr.Food.rich_text),
    kcal: pr.Kcal && typeof pr.Kcal.number === 'number' ? pr.Kcal.number : null,
    protein: pr.Protein && typeof pr.Protein.number === 'number' ? pr.Protein.number : null,
    fat: pr.Fat && typeof pr.Fat.number === 'number' ? pr.Fat.number : null,
    carbs: pr.Carbs && typeof pr.Carbs.number === 'number' ? pr.Carbs.number : null,
    fiber: pr.Fiber && typeof pr.Fiber.number === 'number' ? pr.Fiber.number : null,
    sugar: pr.Sugar && typeof pr.Sugar.number === 'number' ? pr.Sugar.number : null,
    sodium: pr.Sodium && typeof pr.Sodium.number === 'number' ? pr.Sodium.number : null,
    extra: (() => {
      try { return JSON.parse(plain(pr.Nutrients && pr.Nutrients.rich_text) || '{}') || {}; }
      catch (e) { return {}; }
    })(),
  };
}

export function viewModel(rows, today, day) {
  const all = (Array.isArray(rows) ? rows : []).filter((r) => r && r.day);
  const selected = day || today;
  const week = weekDates(selected).map((date) => {
    const d = Number(date.slice(8, 10));
    const wd = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, d)).getUTCDay();
    return {
      date,
      weekday: WD_SHORT[wd],
      dayNum: d,
      count: all.filter((r) => r.day === date).length,
      selected: date === selected,
      today: date === today,
    };
  });
  const meals = all
    .filter((r) => r.day === selected)
    .sort((a, b) => String(a.when).localeCompare(String(b.when)) || String(a.id).localeCompare(String(b.id)))
    .map((r) => ({
      id: r.id || '',
      url: /^https:\/\//.test(r.url || '') ? r.url : '',
      when: r.when,
      day: r.day,
      time: r.time || clock(r.when),
      note: r.note || '',
      tags: Array.isArray(r.tags) ? r.tags : [],
      photo: /^https:\/\//.test(r.photo || '') ? r.photo : '',
      food: r.food || '',
      kcal: typeof r.kcal === 'number' ? r.kcal : null,
      protein: typeof r.protein === 'number' ? r.protein : null,
      fat: typeof r.fat === 'number' ? r.fat : null,
      carbs: typeof r.carbs === 'number' ? r.carbs : null,
      fiber: typeof r.fiber === 'number' ? r.fiber : null,
      sugar: typeof r.sugar === 'number' ? r.sugar : null,
      sodium: typeof r.sodium === 'number' ? r.sodium : null,
      extra: r.extra || {},
    }));
  return {
    ok: true,
    today: today || witaDate(),
    day: selected,
    heading: heading(selected),
    week,
    meals,
    suggestions: SUGGESTED_TAGS,
    notion: { databaseTitle: DB_TITLE },
    totals: sumDay(meals),
  };
}

export function sumDay(meals) {
  const keys = ['kcal', 'protein', 'fat', 'carbs', 'fiber', 'sugar', 'sodium'];
  const out = { meals: (meals || []).length };
  keys.forEach((k) => { out[k] = 0; });
  for (const m of meals || []) {
    keys.forEach((k) => { if (typeof m[k] === 'number') out[k] += m[k]; });
  }
  return out;
}

export function historyView(rows, today, range) {
  const span = range === 'year' ? 365 : range === 'month' ? 30 : 7;
  const from = addDays(today, 1 - span);
  const meals = (rows || []).filter((r) => r && r.day && r.day >= from && r.day <= today);
  const totals = sumDay(meals);
  const days = {};
  meals.forEach((m) => {
    if (!days[m.day]) days[m.day] = [];
    days[m.day].push(m);
  });
  const reduce = [];
  const add = [];
  const perDay = Math.max(1, Object.keys(days).length);
  if ((totals.sugar || 0) / perDay > 40) reduce.push('sugar');
  if ((totals.sodium || 0) / perDay > 2000) reduce.push('sodium');
  if ((totals.protein || 0) / perDay < 50) add.push('protein');
  if ((totals.fiber || 0) / perDay < 18) add.push('fiber');
  return { range: range || 'week', from, to: today, totals, reduce, add, days: Object.keys(days).length };
}

export function counts(rows) {
  return { meals: (Array.isArray(rows) ? rows : []).filter((r) => r && r.day).length };
}
