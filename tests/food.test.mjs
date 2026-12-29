/* Food log. Run: node tests/food.test.mjs
   The meals here are invented. None of them are Befa's. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

process.env.OS_KEY = 'os-key';
process.env.NOTION_TOKEN = 'notion-token-test';
process.env.FOOD_DB_ID = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

const food = await import('../api/_food.js');
const { default: handler, resetDbCache } = await import('../api/_food-route.js');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', n, name); };
const today = food.witaDate();
const nextDay = (iso) => food.addDays(iso, 1);

const jpegBuf = Buffer.alloc(64, 0x11);
jpegBuf[0] = 0xff; jpegBuf[1] = 0xd8; jpegBuf[2] = 0xff; jpegBuf[3] = 0xe0;
const jpeg = jpegBuf.toString('base64');

await t('a still is resized on the long edge and a Live Photo video is refused', () => {
  assert.equal(food.LONG_EDGE, 1600);
  assert.deepEqual(food.fitLongEdge(3200, 1800), { w: 1600, h: 900 });
  assert.deepEqual(food.fitLongEdge(1800, 3200), { w: 900, h: 1600 });
  assert.deepEqual(food.fitLongEdge(1600, 1600), { w: 1600, h: 1600 });
  assert.deepEqual(food.fitLongEdge(800, 600), { w: 800, h: 600 });
  assert.throws(() => food.fitLongEdge(0, 10), /no size/);
  assert.equal(food.stillImageError({ type: 'image/jpeg', name: 'a.jpg' }), '');
  assert.equal(food.stillImageError({ type: 'image/heic', name: 'still.heic' }), '');
  assert.match(food.stillImageError({ type: 'video/quicktime', name: 'IMG.mov' }), /Live Photo/);
  assert.match(food.stillImageError({ type: '', name: 'IMG_1.MOV' }), /Live Photo/);
  assert.match(food.stillImageError({ type: 'image/heic-sequence', name: 'live.heic' }), /Live Photo/);
  assert.match(food.stillImageError({ type: 'application/pdf', name: 'x.pdf' }), /still photo/);
  assert.match(food.stillImageError({ type: '', name: '' }), /still photo/);
  const buf = food.decodeJpeg('data:image/jpeg;base64,' + jpeg);
  assert.equal(buf.length, jpegBuf.length);
  assert.throws(() => food.decodeJpeg('data:image/png;base64,' + jpeg), /still JPEG/);
  assert.throws(() => food.decodeJpeg('data:video/quicktime;base64,' + jpeg), /Live Photo/);
  const mov = Buffer.concat([Buffer.from('0000ftypqt  ', 'latin1'), Buffer.alloc(24, 0)]);
  assert.throws(() => food.decodeJpeg(mov.toString('base64')), /still JPEG|video/);
  const weird = Buffer.alloc(40, 0x22);
  weird[0] = 0xff; weird[1] = 0xd8; weird[2] = 0xff;
  Buffer.from('ftyp').copy(weird, 4);
  assert.throws(() => food.decodeJpeg(weird.toString('base64')), /video/);
  assert.throws(() => food.decodeJpeg(''), /photo/);
});

await t('a meal is a photo, a time, a note and tags, and the week starts on Monday', () => {
  const row = food.cleanMeal({ when: today + 'T13:05', note: '  soup \n hot ', tags: 'Lunch, home, lunch', photo: 'x' }, today);
  assert.equal(row.day, today);
  assert.equal(row.time, '13:05');
  assert.equal(row.when.endsWith('+08:00'), true);
  assert.equal(row.note, 'soup\nhot');
  assert.deepEqual(row.tags, ['lunch', 'home']);
  assert.throws(() => food.cleanMeal({ when: today + 'T13:05', note: 'soup' }, today), /photo/);
  assert.throws(() => food.cleanMeal({ when: nextDay(today) + 'T01:00', photo: 'x' }, today), /after today/);
  assert.throws(() => food.cleanMeal({ when: today + 'T25:00', photo: 'x' }, today), /does not exist/);
  assert.throws(() => food.cleanMeal({ when: today + 'T13:05', photo: 'x', tags: 'best!' }, today), /short word/);
  assert.throws(() => food.cleanMeal({
    when: today + 'T13:05', photo: 'x', tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
  }, today), /Eight tags/);
  assert.equal(food.cleanMeal({ when: today + 'T08:00', photo: 'x' }, today).note, '');
  assert.deepEqual(food.cleanMeal({ when: today + 'T08:00', photo: 'x' }, today).tags, []);
  const late = food.cleanWhen(today + 'T01:00:00Z', today);
  assert.equal(late.day, today);
  assert.equal(late.time, '09:00');
  assert.throws(() => food.cleanWhen(today + 'T20:00:00Z', today), /after today/);
  assert.deepEqual(food.weekDates('2026-12-14'), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  assert.equal(food.weekDates('2026-12-13')[0], '2026-12-07');
  assert.equal(food.weekDates('2026-12-13')[6], '2026-12-13');
  assert.equal(food.shiftWeek('2026-12-14', -1), '2026-12-07');
  assert.equal(food.heading('2026-12-14'), 'Monday 14 December');
  assert.equal(food.dayOf('2026-12-14T20:00:00.000Z'), '2026-12-15');
  assert.equal(food.timeOf('2026-12-14T20:00:00.000Z'), '04:00');
  const other = food.weekDates(today).find((d) => d !== today);
  const view = food.viewModel([
    { id: 'a', day: today, when: today + 'T18:00:00+08:00', time: '18:00', note: 'late', tags: ['dinner'], photo: 'https://cdn.example/late.jpg', url: 'https://www.notion.so/a' },
    { id: 'b', day: today, when: today + 'T08:00:00+08:00', time: '08:00', note: 'early', tags: [], photo: 'http://nope/x', url: 'javascript:alert(1)' },
    { id: 'c', day: other, when: other + 'T12:00:00+08:00', time: '12:00', note: 'other day', tags: ['snack'], photo: 'https://cdn.example/other.jpg', url: 'https://www.notion.so/c' },
  ], today, today);
  assert.equal(view.meals.length, 2);
  assert.equal(view.meals[0].note, 'early');
  assert.equal(view.meals[0].photo, '');
  assert.equal(view.meals[0].url, '');
  assert.equal(view.meals[1].note, 'late');
  assert.equal(view.week.length, 7);
  assert.equal(view.week.filter((d) => d.date === today)[0].count, 2);
  assert.equal(view.week.filter((d) => d.date === other)[0].count, 1);
  const empty = food.viewModel([], today, today);
  assert.equal(empty.meals.length, 0);
  assert.ok(empty.week.every((d) => d.count === 0));
  const props = food.toProperties(row, 'up1');
  assert.equal(props.Photo.files[0].type, 'file_upload');
  assert.equal(props.Photo.files[0].file_upload.id, 'up1');
  assert.equal(JSON.stringify(food.databaseSchema()).includes('Kcal'), true);
  assert.equal(food.databaseSchema().Photo.files != null, true);
  let back = food.mapPage({ id: 'abc', url: 'https://www.notion.so/abc', properties: props });
  assert.equal(back.note, 'soup\nhot');
  assert.deepEqual(back.tags, ['lunch', 'home']);
  assert.equal(back.time, '13:05');
  assert.equal(back.photo, '');
  props.Photo = { files: [{ type: 'file', name: 'meal.jpg', file: { url: 'https://cdn.example/meal.jpg' } }] };
  back = food.mapPage({ id: 'abc', url: 'https://www.notion.so/abc', properties: props });
  assert.equal(back.photo, 'https://cdn.example/meal.jpg');
  props.Photo = { files: [{ type: 'external', external: { url: 'javascript:alert(1)' } }] };
  assert.equal(food.mapPage({ id: 'abc', properties: props }).photo, '');
});

const DB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const FOOD_PAGE = food.FOOD_PAGE;
let pages, calls, children, createdDb;
const pageOf = (id, props, extra) => Object.assign({
  id, url: 'https://www.notion.so/' + id, archived: false, in_trash: false,
  parent: { database_id: DB }, properties: props,
}, extra || {});
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const version = (init.headers && init.headers['Notion-Version']) || '';
  const auth = (init.headers && init.headers.Authorization) || '';
  if (init.body instanceof FormData) {
    const file = init.body.get('file');
    calls.push({ u, method: init.method || 'GET', multipart: true, fileSize: file && file.size, version, auth });
    const id = u.split('/file_uploads/')[1].split('/')[0];
    return new Response(JSON.stringify({ object: 'file_upload', id, status: 'uploaded' }), { status: 200 });
  }
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ u, method: init.method || 'GET', body, version, auth });
  if (u.includes('anthropic') || u.includes('/api/vision')) return new Response('no', { status: 500 });
  if (u.includes('/blocks/' + FOOD_PAGE + '/children') && (init.method || 'GET') === 'GET') {
    return new Response(JSON.stringify({ results: children, has_more: false }), { status: 200 });
  }
  if (u.endsWith('/databases') && init.method === 'POST') {
    createdDb++;
    assert.equal(body.parent.page_id, FOOD_PAGE);
    assert.equal(body.title[0].text.content, 'Meals');
    assert.equal(JSON.stringify(body.properties).includes('Kcal'), true);
    assert.ok(body.properties.Photo.files);
    children.push({ id: DB, type: 'child_database', child_database: { title: 'Meals' } });
    return new Response(JSON.stringify({ id: DB, object: 'database' }), { status: 200 });
  }
  if (u.includes('/databases/' + DB + '/query')) {
    return new Response(JSON.stringify({ results: pages, has_more: false }), { status: 200 });
  }
  if (u.endsWith('/databases/' + DB) && (init.method || 'GET') === 'GET') {
    return new Response(JSON.stringify({ id: DB, properties: { Name: {}, Photo: { files: {} }, Kcal: { number: {} }, Food: {}, Protein: {}, Fat: {}, Carbs: {}, Fiber: {}, Sugar: {}, Sodium: {}, Nutrients: {} } }), { status: 200 });
  }
  if (u.endsWith('/databases/' + DB) && init.method === 'PATCH') {
    return new Response(JSON.stringify({ id: DB, object: 'database' }), { status: 200 });
  }
  if (u.endsWith('/file_uploads') && init.method === 'POST') {
    assert.equal(body.mode, 'single_part');
    assert.equal(body.filename, 'meal.jpg');
    assert.equal(body.content_type, 'image/jpeg');
    return new Response(JSON.stringify({ object: 'file_upload', id: 'upload1', status: 'pending' }), { status: 200 });
  }
  if (u.endsWith('/pages') && init.method === 'POST') {
    assert.equal(body.properties.Photo.files[0].type, 'file_upload');
    assert.equal(body.properties.Photo.files[0].file_upload.id, 'upload1');
    assert.equal(JSON.stringify(body).includes(jpeg), false);
    const props = JSON.parse(JSON.stringify(body.properties));
    props.Photo = { files: [{ name: 'meal.jpg', type: 'file', file: { url: 'https://cdn.example/meal.jpg' } }] };
    const id = 'm' + pages.length;
    const pg = pageOf(id, props);
    pages.push(pg);
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  return new Response('not faked: ' + u, { status: 500 });
};
const run = async (method, body, key = 'os-key', query) => {
  const res = { s: 0, j: null, h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await handler({ method, headers: { 'x-os-key': key }, body, query }, res);
  return res;
};
const reset = () => {
  pages = [];
  calls = [];
  children = [];
  createdDb = 0;
  process.env.FOOD_DB_ID = DB;
  process.env.NOTION_TOKEN = 'notion-token-test';
  resetDbCache();
};
const uploads = () => calls.filter((c) => c.u.includes('/file_uploads'));

await t('no key means no data and no Notion call', async () => {
  reset();
  const r = await run('GET', null, 'nope');
  assert.equal(r.s, 401);
  assert.equal(calls.length, 0);
});

await t('the health check is a count and does not create a database or return a photo', async () => {
  reset();
  delete process.env.FOOD_DB_ID;
  const r0 = await run('GET', null, '', { check: '1' });
  assert.equal(r0.s, 200);
  assert.equal(r0.j.database, false);
  assert.equal(r0.j.meals, 0);
  assert.equal(createdDb, 0);
  assert.equal(uploads().length, 0);
  process.env.FOOD_DB_ID = DB;
  const row = food.cleanMeal({ when: today + 'T08:15', note: 'secret soup', tags: 'breakfast', photo: 'x' }, today);
  const props = food.toProperties(row, 'up1');
  props.Photo = { files: [{ name: 'meal.jpg', type: 'file', file: { url: 'https://cdn.example/secret-photo.jpg' } }] };
  pages.push(pageOf('secret1', props));
  pages.push(pageOf('gone', props, { archived: true }));
  const r = await run('GET', null, '', { check: '1' });
  assert.equal(r.s, 200);
  assert.equal(r.j.ok, true);
  assert.equal(r.j.database, true);
  assert.equal(r.j.meals, 1);
  assert.equal(createdDb, 0);
  const s = JSON.stringify(r.j);
  assert.equal(s.includes('secret'), false);
  assert.equal(s.includes('breakfast'), false);
  assert.equal(s.includes('cdn.example'), false);
  assert.equal(s.includes('notion-token-test'), false);
});

await t('saving a meal uploads a still JPEG and the first save can create the database once', async () => {
  reset();
  delete process.env.FOOD_DB_ID;
  const r = await run('POST', {
    food: true, action: 'meal', when: today + 'T13:05', note: 'soup', tags: 'lunch, home', photo: 'data:image/jpeg;base64,' + jpeg,
  });
  assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(createdDb, 1);
  assert.equal(r.j.meal.note, 'soup');
  assert.deepEqual(r.j.meal.tags, ['lunch', 'home']);
  assert.equal(r.j.meal.time, '13:05');
  assert.equal(r.j.meal.photo, 'https://cdn.example/meal.jpg');
  assert.equal(r.j.view.meals.length, 1);
  assert.equal(r.j.view.day, today);
  assert.equal(JSON.stringify(r.j).includes(jpeg), false);
  assert.equal(JSON.stringify(r.j).includes('notion-token-test'), false);
  assert.equal(uploads().length, 2);
  assert.ok(uploads().every((c) => c.version === '2026-12-01'));
  assert.ok(uploads().every((c) => c.auth === 'Bearer notion-token-test'));
  const send = uploads().find((c) => c.multipart);
  assert.equal(send.fileSize, jpegBuf.length);
  assert.ok(calls.filter((c) => c.u.endsWith('/databases')).every((c) => c.version === '2022-06-28'));
  assert.ok(calls.filter((c) => c.u.includes('/query')).every((c) => c.version === '2022-06-28'));
  assert.equal(calls.some((c) => c.u.includes('anthropic') || c.u.includes('/api/vision')), false);
  const again = await run('GET');
  assert.equal(again.s, 200);
  assert.equal(createdDb, 1);
  assert.equal(again.j.meals.length, 1);
});

await t('a video, a future time and a missing photo are refused before any upload', async () => {
  reset();
  delete process.env.FOOD_DB_ID;
  const mov = Buffer.concat([Buffer.from('0000ftypqt  ', 'latin1'), Buffer.alloc(24, 0)]);
  const bad = await run('POST', { action: 'meal', when: today + 'T13:05', photo: mov.toString('base64') });
  assert.equal(bad.s, 400);
  assert.equal(createdDb, 0);
  assert.equal(uploads().length, 0);
  const future = await run('POST', { action: 'meal', when: nextDay(today) + 'T13:05', photo: jpeg });
  assert.equal(future.s, 400);
  assert.match(future.j.error, /after today/);
  assert.equal(uploads().length, 0);
  const none = await run('POST', { action: 'meal', when: today + 'T13:05', note: 'no picture' });
  assert.equal(none.s, 400);
  assert.match(none.j.error, /photo/);
  assert.equal(calls.length, 0);
});

await t('an archived meal stays out of the day, and a plain notion call is not a food write', async () => {
  reset();
  const row = food.cleanMeal({ when: today + 'T09:00', note: 'kept', photo: 'x' }, today);
  const props = food.toProperties(row, 'up1');
  props.Photo = { files: [{ type: 'file', file: { url: 'https://cdn.example/meal.jpg' }, name: 'meal.jpg' }] };
  pages.push(pageOf('live', props));
  pages.push(pageOf('old', props, { archived: true }));
  const r = await run('GET', null, 'os-key', { day: today });
  assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(r.j.meals.length, 1);
  assert.equal(r.j.meals[0].note, 'kept');
  const routed = fs.readdirSync(new URL('../api/', import.meta.url)).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
  assert.ok(routed.length <= 12, routed.join(', '));
  assert.equal(routed.includes('food.js'), false);
  assert.equal(routed.includes('notion.js'), true);
  const { default: notion, isFoodRequest, isSocialRequest } = await import('../api/notion.js');
  assert.equal(isFoodRequest({ query: { food: '1' }, url: '/api/notion?food=1' }), true);
  assert.equal(isFoodRequest({ query: { social: '1' }, url: '/api/notion?social=1', body: { social: true } }), false);
  assert.equal(isSocialRequest({ query: { food: '1' }, url: '/api/notion?food=1', body: { food: true } }), false);
  const before = pages.length;
  const plain = { s: 0, j: null, h: {}, setHeader() {}, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await notion({
    method: 'POST', headers: { 'x-os-key': 'os-key' }, query: {}, url: '/api/notion',
    body: { action: 'meal', when: today + 'T13:05', photo: jpeg },
  }, plain);
  assert.equal(plain.s, 400);
  assert.equal(pages.length, before);
  calls = [];
  const check = { s: 0, j: null, h: {}, setHeader() {}, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await notion({ method: 'GET', headers: {}, query: { food: '1', check: '1' }, url: '/api/notion?food=1&check=1' }, check);
  assert.equal(check.s, 200, JSON.stringify(check.j));
  assert.equal(check.j.meals, 1);
  assert.equal(JSON.stringify(check.j).includes('kept'), false);
});

await t('the page has a file input, a week strip, a day, and blurred photos in private mode', () => {
  const panel = fs.readFileSync(new URL('../food-panel.js', import.meta.url), 'utf8');
  const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const vercel = fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  assert.match(index, /priv-toggle/);
  assert.match(index, /body\.private \.sensitive/);
  assert.match(index, /id="food-root"/);
  assert.match(index, /food-panel\.js/);
  assert.match(index, /foodOpen/);
  assert.match(sw, /food-panel\.js/);
  assert.match(vercel, /\/api\/food/);
  assert.match(panel, /type="file" accept="image\/\*"/);
  assert.match(panel, /capture=/);
  assert.match(panel, /body\.private #food-root \.food-photo\{filter:blur\(22px\)/);
  assert.equal(panel.includes('/api/vision'), false);
  assert.match(panel, /kcal/);
  assert.equal(panel.includes('ANTHROPIC'), false);
  assert.match(panel, /estimates calories/);
  for (const file of ['api/_food.js', 'food-panel.js']) {
    const src = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.equal(/ntn_|secret_|sk-ant-/.test(src), false, file);
    assert.equal(src.includes('/api/vision'), false, file);
  }
  const root = { innerHTML: '', dataset: {}, addEventListener() {} };
  const document = {
    getElementById(id) { return id === 'food-root' ? root : null; },
    createElement() { return {}; },
    head: { appendChild() {} },
    body: { classList: { contains(name) { return name === 'private'; } } },
  };
  const ctx = { window: {}, document, console, Intl, isNaN, isFinite, Date, URL, fetch };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(panel, ctx);
  const samples = [
    { type: 'image/jpeg', name: 'a.jpg' },
    { type: 'video/quicktime', name: 'IMG.mov' },
    { type: '', name: 'IMG_1.MOV' },
    { type: 'image/heic-sequence', name: 'live.heic' },
    { type: 'image/heic', name: 'still.HEIC' },
    { type: 'application/pdf', name: 'x.pdf' },
    { type: '', name: '' },
  ];
  for (const sample of samples) assert.equal(ctx.__foodStill(sample), food.stillImageError(sample), JSON.stringify(sample));
  for (const [w, h] of [[3200, 1800], [1800, 3200], [1600, 900], [800, 600], [1600, 1600]]) {
    const got = ctx.__foodFit(w, h);
    const want = food.fitLongEdge(w, h);
    assert.equal(got.w, want.w);
    assert.equal(got.h, want.h);
  }
  assert.equal(ctx.__foodAddDays('2026-12-31', 1), food.addDays('2026-12-31', 1));
  assert.equal(ctx.__foodAddDays('2026-12-14', -7), food.shiftWeek('2026-12-14', -1));
  const empty = food.viewModel([], today, today);
  const blank = ctx.__foodRender(empty);
  assert.match(blank, /type="file" accept="image\/\*"/);
  assert.equal((blank.match(/data-act="day"/g) || []).length, 7);
  assert.match(blank, /Nothing logged for this day/);
  assert.match(blank, /estimates calories/);
  assert.equal(/\/api\/vision/.test(blank), false);
  const row = food.cleanMeal({ when: today + 'T13:05', note: 'soup', tags: 'lunch', photo: 'x' }, today);
  row.id = 'm1';
  row.photo = 'https://cdn.example/meal.jpg';
  row.url = 'https://www.notion.so/m1';
  const view = food.viewModel([row], today, today);
  view.notion.database = 'https://www.notion.so/' + DB;
  const html = ctx.__foodRender(view);
  assert.match(html, /class="food-photo"/);
  assert.match(html, /class="sensitive"/);
  assert.match(html, /soup/);
  assert.ok(html.includes('>lunch<'));
  assert.match(html, /13:05 WITA/);
  assert.match(html, /https:\/\/cdn\.example\/meal\.jpg/);
});

console.log(n + ' food tests passed');
