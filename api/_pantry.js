// Pantry rules for Befa's Kitchen. Pure validation and prompt text.
// This module never talks to Notion, never stores photos, and never
// invents stock. Tests use placeholder names only.

import { clip, fail } from './_kitchen.js';

export const PANTRY_TITLE = 'Pantry';
export const CATEGORIES = [
  'Oils & fats', 'Sauces', 'Chili & tomato', 'Spices & seasoning', 'Dry goods',
  'Canned', 'Fridge', 'Freezer', 'Fresh produce', 'Drinks', 'Other',
];
export const AMOUNTS = ['Full', 'Half', 'Low', 'Out'];
export const MAX_BULK = 80;
export const MAX_PHOTOS = 4;
export const MAX_PHOTO_CHARS = 1_800_000;

export function pantrySchema() {
  const sel = (names) => ({ select: { options: names.map((name) => ({ name })) } });
  return {
    Name: { title: {} },
    Category: sel(CATEGORIES),
    Qty: { number: {} },
    Amount: sel(AMOUNTS),
    Expiry: { date: {} },
    Notes: { rich_text: {} },
    Updated: { date: {} },
  };
}

export function nameKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function pick(list, value, fallback) {
  const raw = String(value || '').trim();
  if (!raw) return fallback;
  const hit = list.find((name) => name.toLowerCase() === raw.toLowerCase());
  return hit || '';
}

function qtyOf(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000) return NaN;
  return Math.round(n * 100) / 100;
}

function expiryOf(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(raw + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return null;
  return raw;
}

export function normalizeItem(raw, { partial = false } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const name = clip(src.name, 80);
  if (!partial && !name) throw fail('Name the pantry item.');
  if (src.name != null && !name && !partial) throw fail('Name the pantry item.');
  const category = src.category == null || src.category === ''
    ? (partial ? '' : 'Other')
    : pick(CATEGORIES, src.category, '');
  if (src.category && !category) throw fail('Use one of the pantry categories.');
  const amount = src.amount == null || src.amount === ''
    ? (partial ? '' : 'Full')
    : pick(AMOUNTS, src.amount, '');
  if (src.amount && !amount) throw fail('Amount must be Full, Half, Low, or Out.');
  const qty = qtyOf(src.qty);
  if (Number.isNaN(qty)) throw fail('Quantity must be a number from 0 to 100000.');
  const expiry = expiryOf(src.expiry);
  if (expiry == null) throw fail('Expiry must be a date like 2027-01-15.');
  const notes = clip(src.notes, 500);
  const out = {};
  if (name) out.name = name;
  if (category) out.category = category;
  if (amount) out.amount = amount;
  if (src.qty !== undefined) out.qty = qty;
  else if (!partial) out.qty = null;
  if (src.expiry !== undefined || !partial) out.expiry = expiry;
  if (src.notes !== undefined || !partial) out.notes = notes;
  if (src.id) out.id = clip(src.id, 40);
  return out;
}

export function readBulk(body) {
  const src = body && typeof body === 'object' ? body : {};
  let rows = null;
  if (Array.isArray(src)) rows = src;
  else if (Array.isArray(src.items)) rows = src.items;
  else if (src.item) rows = [src.item];
  else if (src.name) rows = [src];
  if (!rows || !rows.length) throw fail('Send one pantry item or a list of items.');
  if (rows.length > MAX_BULK) throw fail('Send at most ' + MAX_BULK + ' pantry items at a time.');
  const seen = new Map();
  for (const row of rows) {
    const item = normalizeItem(row);
    seen.set(nameKey(item.name), item);
  }
  return Array.from(seen.values());
}

export function dedupeAgainst(existing, incoming) {
  const byName = new Map();
  for (const row of existing || []) {
    const key = nameKey(row.name);
    if (key && !byName.has(key)) byName.set(key, row);
  }
  return (incoming || []).map((item) => {
    const hit = byName.get(nameKey(item.name));
    return hit ? Object.assign({}, item, { id: hit.id, notionId: hit.notionId }) : item;
  });
}

export function daysUntil(expiry, today) {
  if (!expiry || !today) return null;
  const a = Date.parse(today + 'T00:00:00Z');
  const b = Date.parse(expiry + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

export function expiringSoon(item, today, days = 7) {
  const left = daysUntil(item && item.expiry, today);
  return left != null && left <= days;
}

export function inStock(items) {
  return (items || []).filter((item) => item && item.amount !== 'Out' && nameKey(item.name));
}

export function readPhotos(body) {
  const src = body && typeof body === 'object' ? body : {};
  const list = Array.isArray(src.photos) ? src.photos : (src.photo ? [src.photo] : []);
  if (!list.length) throw fail('Add at least one photo.');
  if (list.length > MAX_PHOTOS) throw fail('Send at most ' + MAX_PHOTOS + ' photos.');
  return list.map((photo) => {
    const raw = typeof photo === 'string' ? { data: photo, mime: 'image/jpeg' } : (photo || {});
    let data = String(raw.data || raw.img || '');
    const comma = data.indexOf(',');
    if (data.slice(0, 5) === 'data:' && comma !== -1) data = data.slice(comma + 1);
    const mime = String(raw.mime || 'image/jpeg');
    if (!/^image\/(jpeg|jpg|png|webp)$/.test(mime)) throw fail('Photos must be JPEG, PNG, or WebP.');
    if (!data || data.length > MAX_PHOTO_CHARS) throw fail('That photo is too large. Try a smaller picture.');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(data.slice(0, 80))) throw fail('That photo could not be read.');
    return { mime: mime === 'image/jpg' ? 'image/jpeg' : mime, data: data.replace(/\s+/g, '') };
  });
}

export function scanSystemPrompt() {
  return [
    'You identify grocery and pantry products from photos for a home kitchen.',
    'Return ONLY compact JSON: {"items":[{"name":"short product name","category":"one category","qty":null,"amount":"Full","expiry":"","notes":""}]}',
    'Categories: ' + CATEGORIES.join(', ') + '.',
    'Amount is Full, Half, Low, or Out. Use Full when the photo does not show how much is left.',
    'qty is a number only when a count is obvious, otherwise null.',
    'expiry is YYYY-MM-DD only when a date is readable, otherwise an empty string.',
    'Skip people, pets, and anything that is not food, drink, or a cooking ingredient.',
    'Do not invent brands or dates. If nothing edible is visible, return {"items":[]}.',
  ].join(' ');
}

export function scanUserPrompt(count) {
  return 'Read ' + count + ' photo' + (count === 1 ? '' : 's') + ' of a home pantry, fridge, or shopping bags. List each distinct product once.';
}

export function parseScan(text) {
  const raw = extractJson(text);
  const rows = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.items) ? raw.items : null);
  if (!rows) throw fail('The photo list could not be read. Try again.', 502);
  const items = [];
  const seen = new Set();
  for (const row of rows.slice(0, MAX_BULK)) {
    try {
      const item = normalizeItem(Object.assign({ amount: 'Full', category: 'Other' }, row));
      const key = nameKey(item.name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    } catch (e) { /* skip a row the model could not name cleanly */ }
  }
  return items;
}

export function cookCriteria(body) {
  const src = body && typeof body === 'object' ? body : {};
  const mealType = clip(src.mealType || src.meal, 40);
  const time = clip(src.time, 40);
  const cuisine = clip(src.cuisine || src.mood, 60);
  let servings = Number(src.servings);
  if (!Number.isFinite(servings) || servings < 1) servings = 2;
  servings = Math.min(12, Math.round(servings));
  const strict = src.strict === true || src.mode === 'strict' || src.onlyHave === true;
  let buyLimit = Number(src.buyLimit);
  if (!Number.isFinite(buyLimit) || buyLimit < 0) buyLimit = 3;
  buyLimit = Math.min(8, Math.round(buyLimit));
  if (strict) buyLimit = 0;
  return { mealType, time, cuisine, servings, strict, buyLimit };
}

export function cookSystemPrompt(criteria) {
  const c = criteria || cookCriteria({});
  return [
    'You suggest home meals from a pantry list.',
    'Prefer Indonesian home-cooking and creative fusion that still tastes like a real home meal.',
    'Return ONLY compact JSON: {"ideas":[{"title":"","why":"","have":["ingredient"],"toBuy":["ingredient"],"steps":["short step"],"minutes":0}],"note":""}',
    'Give 3 to 5 ideas when the pantry can support them. Each idea needs a title, why it fits, ingredients already in the pantry, a to-buy list, 3 to 6 short steps, and minutes.',
    c.strict
      ? 'Strict mode: use ONLY pantry items plus water and salt. Ask for nothing else. The to-buy list must be empty. Do not name rice, bread, or any other food unless it is on the pantry list.'
      : 'Buy mode: to-buy may contain at most ' + c.buyLimit + ' items. Put every ingredient that is not in the pantry on the to-buy list.',
    'Use only pantry items that are not marked Out. Do not invent stock.',
    'If nothing sensible can be cooked, return {"ideas":[],"note":"a short honest reason"}.',
    'Do not include medical claims.',
  ].join(' ');
}

export function cookUserPrompt(items, criteria) {
  const stock = inStock(items).map((item) => {
    const bits = [item.name];
    if (item.amount) bits.push(item.amount);
    if (item.qty != null) bits.push('qty ' + item.qty);
    if (item.category) bits.push(item.category);
    if (item.expiry) bits.push('expiry ' + item.expiry);
    return '- ' + bits.join(' · ');
  });
  const c = criteria || cookCriteria({});
  return [
    'Pantry on hand:',
    stock.length ? stock.join('\n') : '(empty)',
    'Servings: ' + c.servings,
    c.mealType ? 'Meal type: ' + c.mealType : 'Meal type: any',
    c.time ? 'Time available: ' + c.time : 'Time available: not specified',
    c.cuisine ? 'Cuisine mood: ' + c.cuisine : 'Cuisine mood: Indonesian home-cooking or creative fusion',
    c.strict
      ? 'Mode: use ONLY pantry items plus water and salt. Ask for nothing else. toBuy must be empty. Do not suggest rice, bread, or any food that is not listed above.'
      : 'Mode: OK to buy up to ' + c.buyLimit + ' items. Every ingredient not in the pantry must be listed in toBuy.',
  ].join('\n');
}

function foldName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function isStaple(name) {
  const n = foldName(name);
  return n === 'water' || n === 'salt' || n === 'sea salt' || n === 'kosher salt' || n === 'table salt';
}

export function matchesPantry(ingredient, items) {
  const needle = foldName(ingredient);
  if (!needle || isStaple(needle)) return true;
  const words = needle.split(' ').filter((word) => word.length > 2);
  for (const item of inStock(items)) {
    const hay = foldName(item && item.name);
    if (!hay) continue;
    if (hay === needle || hay.includes(needle) || needle.includes(hay)) return true;
    const pantryWords = hay.split(' ').filter((word) => word.length > 2);
    if (words.length && words.every((word) => pantryWords.includes(word))) return true;
  }
  return false;
}

function reconcileIdea(row, items) {
  const have = [];
  const toBuy = [];
  const seen = new Set();
  const push = (list, name) => {
    const key = foldName(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push(name);
  };
  for (const name of listOf(row && row.have, 16)) {
    if (matchesPantry(name, items)) push(have, name);
    else push(toBuy, name);
  }
  for (const name of listOf(row && (row.toBuy || row.buy), 8)) {
    if (matchesPantry(name, items)) push(have, name);
    else push(toBuy, name);
  }
  return { have, toBuy };
}

export function parseCook(text, criteria, items) {
  const raw = extractJson(text);
  if (!raw || typeof raw !== 'object') throw fail('The menu ideas could not be read. Try again.', 502);
  const c = criteria || cookCriteria({});
  const ideas = [];
  const dropped = [];
  for (const row of Array.isArray(raw.ideas) ? raw.ideas.slice(0, 5) : []) {
    const title = clip(row && row.title, 120);
    if (!title) continue;
    const checked = reconcileIdea(row, items || []);
    if (c.strict && checked.toBuy.length) {
      dropped.push(title + ' needs ' + checked.toBuy.join(', '));
      continue;
    }
    if (!c.strict && checked.toBuy.length > c.buyLimit) {
      dropped.push(title + ' needs ' + checked.toBuy.join(', '));
      continue;
    }
    const steps = listOf(row.steps, 8);
    let minutes = Number(row.minutes);
    if (!Number.isFinite(minutes) || minutes < 0) minutes = null;
    else minutes = Math.min(240, Math.round(minutes));
    ideas.push({
      title,
      why: clip(row.why, 280),
      have: checked.have,
      toBuy: c.strict ? [] : checked.toBuy,
      steps,
      minutes,
    });
  }
  let note = clip(raw.note, 280);
  if (!ideas.length) {
    note = dropped.length
      ? 'Nothing fits without extra shopping: ' + dropped.slice(0, 3).join('; ') + '.'
      : (note || 'Nothing sensible fits this pantry and these limits.');
  } else if (dropped.length && !note) {
    note = 'Left out meals that need more than the pantry allows.';
  }
  return { ideas, note };
}

export function recipeFromIdea(idea, criteria) {
  const c = criteria || cookCriteria({});
  const names = []
    .concat(idea.have || [])
    .concat(c.strict ? [] : (idea.toBuy || []));
  return {
    name: clip(idea.title, 120),
    servings: c.servings,
    mealTypes: c.mealType ? [c.mealType] : [],
    cuisine: c.cuisine || '',
    ingredients: names.map((name) => ({ name: clip(name, 80), quantity: null, unit: '' })),
    steps: (idea.steps || []).map((text, i) => ({ n: i + 1, text: clip(text, 400) })),
    notes: clip(idea.why, 400),
    status: 'To Try',
    audience: 'Human',
  };
}

function listOf(value, max) {
  const rows = Array.isArray(value) ? value : [];
  const out = [];
  for (const row of rows) {
    const text = clip(typeof row === 'string' ? row : (row && row.name), 80);
    if (text) out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

function extractJson(text) {
  const s = String(text || '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : s;
  const startObj = body.indexOf('{');
  const startArr = body.indexOf('[');
  let start = -1;
  if (startObj === -1) start = startArr;
  else if (startArr === -1) start = startObj;
  else start = Math.min(startObj, startArr);
  if (start < 0) return null;
  const slice = body.slice(start);
  try { return JSON.parse(slice); } catch (e) { /* fall through */ }
  const end = Math.max(slice.lastIndexOf('}'), slice.lastIndexOf(']'));
  if (end < 0) return null;
  try { return JSON.parse(slice.slice(0, end + 1)); } catch (e) { return null; }
}
