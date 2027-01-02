/* Pantry validation and prompt builders. Run: node tests/kitchen-pantry.test.mjs
   Names here are placeholders. None of this is a real pantry. */
import assert from 'node:assert/strict';

process.env.OS_KEY = 'os-key';
process.env.NOTION_TOKEN = 'notion-token-test';
process.env.PANTRY_DB_ID = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
delete process.env.ANTHROPIC_API_KEY;

const pantry = await import('../api/_pantry.js');
const { default: handler, resetPantryCache } = await import('../api/_pantry-route.js');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', n, name); };

await t('rejects a blank name and an unknown category', async () => {
  assert.throws(() => pantry.normalizeItem({ name: '  ' }), /Name the pantry item/);
  assert.throws(() => pantry.normalizeItem({ name: 'Test oil', category: 'Snacks' }), /pantry categories/);
  assert.throws(() => pantry.normalizeItem({ name: 'Test oil', amount: 'Some' }), /Full, Half, Low, or Out/);
  assert.throws(() => pantry.normalizeItem({ name: 'Test oil', expiry: '15-01-2027' }), /Expiry/);
  assert.throws(() => pantry.normalizeItem({ name: 'Test oil', qty: -2 }), /Quantity/);
});

await t('bulk import dedupes names without caring about case', async () => {
  const rows = pantry.readBulk({
    items: [
      { name: 'Test Rice', category: 'Dry goods', qty: 1, amount: 'Full' },
      { name: 'test rice', category: 'Dry goods', qty: 2, amount: 'Half', notes: 'second' },
      { name: 'Test Salt', category: 'Spices & seasoning', amount: 'Low' },
    ],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'test rice');
  assert.equal(rows[0].qty, 2);
  assert.equal(rows[0].amount, 'Half');
  const merged = pantry.dedupeAgainst([{ id: 'abc', notionId: 'abc', name: 'TEST RICE' }], rows);
  assert.equal(merged[0].notionId, 'abc');
  assert.equal(merged[1].notionId, undefined);
});

await t('cook prompt leaves Out items out and states the buy limit', async () => {
  const criteria = pantry.cookCriteria({ mealType: 'Dinner', servings: 2, strict: false, buyLimit: 3 });
  const prompt = pantry.cookUserPrompt([
    { name: 'Placeholder tempeh', amount: 'Half', category: 'Fridge' },
    { name: 'Placeholder milk', amount: 'Out', category: 'Fridge' },
  ], criteria);
  assert.match(prompt, /Placeholder tempeh/);
  assert.doesNotMatch(prompt, /Placeholder milk/);
  assert.match(prompt, /OK to buy up to 3/);
  assert.match(pantry.cookSystemPrompt(), /Indonesian home-cooking/);
  const strict = pantry.cookUserPrompt([{ name: 'Placeholder rice', amount: 'Full' }], pantry.cookCriteria({ strict: true, buyLimit: 5 }));
  assert.match(strict, /ONLY pantry items plus water and salt/);
  assert.match(strict, /Ask for nothing else/);
  assert.match(pantry.cookSystemPrompt(pantry.cookCriteria({ strict: true })), /ONLY pantry items plus water and salt/);
});

await t('scan and cook parsers keep only clean rows', async () => {
  const scanned = pantry.parseScan('{"items":[{"name":"Placeholder soy sauce","category":"Sauces"},{"name":""}]}');
  assert.equal(scanned.length, 1);
  assert.equal(scanned[0].category, 'Sauces');
  const stock = [{ name: 'Placeholder tempeh', amount: 'Half' }, { name: 'Placeholder rice', amount: 'Full' }];
  const cooked = pantry.parseCook(JSON.stringify({
    ideas: [{ title: 'Placeholder stir fry', why: 'Uses what is here', have: ['Placeholder tempeh'], toBuy: ['lime', 'chili'], steps: ['Cook.'], minutes: 20 }],
  }), pantry.cookCriteria({ strict: false, buyLimit: 2 }), stock);
  assert.equal(cooked.ideas.length, 1);
  assert.equal(cooked.ideas[0].toBuy.length, 2);
  const over = pantry.parseCook(JSON.stringify({
    ideas: [{ title: 'Placeholder stir fry', have: ['Placeholder tempeh', 'bread'], toBuy: ['lime', 'chili'], steps: ['Cook.'] }],
  }), pantry.cookCriteria({ strict: false, buyLimit: 2 }), stock);
  assert.equal(over.ideas.length, 0);
  assert.match(over.note, /bread/);
  const strict = pantry.parseCook(JSON.stringify({
    ideas: [
      { title: 'Placeholder rice bowl', have: ['Placeholder rice', 'water', 'salt'], toBuy: [], steps: ['Steam.'] },
      { title: 'Placeholder toast', have: ['Placeholder rice', 'bread'], toBuy: [], steps: ['Toast.'] },
    ],
  }), pantry.cookCriteria({ strict: true }), stock);
  assert.equal(strict.ideas.length, 1);
  assert.equal(strict.ideas[0].title, 'Placeholder rice bowl');
  assert.deepEqual(strict.ideas[0].toBuy, []);
  assert.equal(pantry.matchesPantry('rice', stock), true);
  assert.equal(pantry.matchesPantry('bread', stock), false);
  const empty = pantry.parseCook('{"ideas":[],"note":"Not enough here."}', pantry.cookCriteria({}), stock);
  assert.equal(empty.ideas.length, 0);
  assert.match(empty.note, /Not enough/);
});

await t('suggest meals reads the form before redrawing it', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../kitchen-panel.js', import.meta.url), 'utf8');
  const handler = src.slice(src.indexOf("actName === 'whatcook'"), src.indexOf("actName === 'saveidea'"));
  const readAt = handler.indexOf('S.cookAsk =');
  const drawAt = handler.indexOf('draw()');
  assert.ok(readAt !== -1 && drawAt !== -1 && readAt < drawAt);
  assert.match(handler, /strict: S\.cookAsk\.mode === 'strict'/);
  assert.match(src, /data-act="discardscan"/);
  assert.match(src, /ask\.mode === 'strict' \? ' selected'/);
});

await t('photo reader refuses a missing image and does not keep bytes in the parsed list', async () => {
  assert.throws(() => pantry.readPhotos({}), /at least one photo/);
  const photos = pantry.readPhotos({ photos: [{ mime: 'image/jpeg', data: 'data:image/jpeg;base64,abcd' }] });
  assert.equal(photos[0].data, 'abcd');
  assert.match(pantry.scanSystemPrompt(), /Do not invent/);
});

const DB = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
let pages, calls, createdDb;
const pageOf = (id, props) => ({
  id, archived: false, in_trash: false, parent: { database_id: DB }, properties: props,
});

function titleProp(name) {
  return { type: 'title', title: [{ plain_text: name }] };
}

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  let body = null;
  if (typeof init.body === 'string') {
    try { body = JSON.parse(init.body); } catch (e) { body = init.body; }
  }
  calls.push({ u, method, body });
  if (u.includes('api.anthropic.com')) {
    const content = body && body.messages && body.messages[0] && body.messages[0].content;
    const vision = Array.isArray(content);
    const text = vision
      ? '{"items":[{"name":"Placeholder kecap","category":"Sauces","amount":"Full"}]}'
      : '{"ideas":[{"title":"Placeholder fried rice","why":"Rice is here","have":["Placeholder rice"],"toBuy":[],"steps":["Fry."],"minutes":15}],"note":""}';
    return new Response(JSON.stringify({ content: [{ text }] }), { status: 200 });
  }
  if (u.endsWith('/databases') && method === 'POST') {
    createdDb += 1;
    return new Response(JSON.stringify({ id: DB, object: 'database' }), { status: 200 });
  }
  if (u.includes('/databases/') && u.endsWith('/query')) {
    return new Response(JSON.stringify({ results: pages.filter((p) => !p.archived), has_more: false }), { status: 200 });
  }
  if (u.endsWith('/pages') && method === 'POST') {
    const id = (pages.length + 1).toString(16).padStart(32, 'b');
    const props = JSON.parse(JSON.stringify(body.properties));
    if (props.Name) props.Name = titleProp(props.Name.title[0].text.content);
    if (props.Category) props.Category = { type: 'select', select: props.Category.select };
    if (props.Amount) props.Amount = { type: 'select', select: props.Amount.select };
    if (props.Qty) props.Qty = { type: 'number', number: props.Qty.number };
    if (props.Notes) props.Notes = { type: 'rich_text', rich_text: (props.Notes.rich_text || []).map((x) => ({ plain_text: x.text.content })) };
    if (props.Expiry) props.Expiry = { type: 'date', date: props.Expiry.date };
    if (props.Updated) props.Updated = { type: 'date', date: props.Updated.date };
    const pg = pageOf(id, props);
    pages.push(pg);
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  const pageGet = u.match(/\/pages\/([^/?]+)$/);
  if (pageGet && method === 'GET') {
    const pg = pages.find((p) => p.id === pageGet[1]);
    if (!pg) return new Response(JSON.stringify({ object: 'error', code: 'object_not_found' }), { status: 404 });
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  if (pageGet && method === 'PATCH') {
    const pg = pages.find((p) => p.id === pageGet[1]);
    if (!pg) return new Response(JSON.stringify({ object: 'error', code: 'object_not_found' }), { status: 404 });
    if (body.archived) pg.archived = true;
    if (body.properties) {
      const props = body.properties;
      if (props.Name) pg.properties.Name = titleProp(props.Name.title[0].text.content);
      if (props.Category) pg.properties.Category = { type: 'select', select: props.Category.select };
      if (props.Amount) pg.properties.Amount = { type: 'select', select: props.Amount.select };
      if (props.Qty) pg.properties.Qty = { type: 'number', number: props.Qty.number };
      if (props.Notes) pg.properties.Notes = { type: 'rich_text', rich_text: (props.Notes.rich_text || []).map((x) => ({ plain_text: x.text && x.text.content })) };
      if (props.Expiry) pg.properties.Expiry = { type: 'date', date: props.Expiry.date };
      if (props.Updated) pg.properties.Updated = { type: 'date', date: props.Updated.date };
    }
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  if (u.includes('/blocks/') && u.includes('/children')) {
    return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
  }
  return new Response('not faked: ' + u, { status: 500 });
};

const run = async (method, body, key = 'os-key', query) => {
  const res = { s: 0, j: null, setHeader() {}, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await handler({ method, headers: key ? { 'x-os-key': key } : {}, body, query: query || {} }, res);
  return res;
};

const reset = () => {
  pages = []; calls = []; createdDb = 0;
  process.env.PANTRY_DB_ID = DB;
  process.env.NOTION_TOKEN = 'notion-token-test';
  process.env.OS_KEY = 'os-key';
  delete process.env.ANTHROPIC_API_KEY;
  resetPantryCache();
};

await t('list refuses a missing OS key', async () => {
  reset();
  const res = await run('GET', null, '');
  assert.equal(res.s, 401);
});

await t('bulk upsert updates the same name and patch changes amount', async () => {
  reset();
  const saved = await run('POST', { pantry: true, items: [
    { name: 'Placeholder rice', category: 'Dry goods', qty: 1, amount: 'Full' },
    { name: 'placeholder rice', category: 'Dry goods', qty: 2, amount: 'Half' },
  ] });
  assert.equal(saved.s, 200, JSON.stringify(saved.j));
  assert.equal(saved.j.items.length, 1);
  assert.equal(saved.j.items[0].qty, 2);
  const id = saved.j.items[0].id;
  const patched = await run('PATCH', { pantry: true, id, amount: 'Low' });
  assert.equal(patched.s, 200, JSON.stringify(patched.j));
  assert.equal(patched.j.items[0].amount, 'Low');
  const out = await run('POST', { pantry: true, action: 'out', id });
  assert.equal(out.j.items[0].amount, 'Out');
  const gone = await run('DELETE', { pantry: true, id });
  assert.equal(gone.s, 200, JSON.stringify(gone.j));
  assert.equal(gone.j.items.length, 0);
});

await t('scan and cook need the Anthropic key and never echo photo bytes', async () => {
  reset();
  const noKey = await run('POST', { pantry: true, action: 'scan', photos: [{ mime: 'image/jpeg', data: 'abcd' }] });
  assert.equal(noKey.s, 503);
  process.env.ANTHROPIC_API_KEY = 'anthropic-test';
  await run('POST', { pantry: true, item: { name: 'Placeholder rice', category: 'Dry goods', amount: 'Full' } });
  const scanned = await run('POST', { pantry: true, action: 'scan', photos: [{ mime: 'image/jpeg', data: 'abcd' }] });
  assert.equal(scanned.s, 200, JSON.stringify(scanned.j));
  assert.equal(scanned.j.stored, false);
  assert.equal(scanned.j.items[0].name, 'Placeholder kecap');
  assert.equal(JSON.stringify(scanned.j).includes('abcd'), false);
  const cooked = await run('POST', { pantry: true, action: 'cook', strict: true, servings: 2 });
  assert.equal(cooked.s, 200, JSON.stringify(cooked.j));
  assert.equal(cooked.j.ideas[0].title, 'Placeholder fried rice');
  assert.deepEqual(cooked.j.ideas[0].toBuy, []);
});

await t('check counts rows and does not create a database', async () => {
  reset();
  delete process.env.PANTRY_DB_ID;
  resetPantryCache();
  const res = await run('GET', null, '', { check: '1' });
  assert.equal(res.s, 200);
  assert.equal(res.j.database, false);
  assert.equal(createdDb, 0);
});

console.log(n + ' pantry tests passed');
