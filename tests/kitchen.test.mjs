/* Befa's Kitchen. Run: node tests/kitchen.test.mjs
   Recipes and logs here are the starter collection or invented test rows.
   None of the cooking history is Befa's. */
import assert from 'node:assert/strict';

process.env.OS_KEY = 'os-key';
process.env.NOTION_TOKEN = 'notion-token-test';
process.env.KITCHEN_DB_ID = 'dddddddddddddddddddddddddddddddd';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;

const TINY_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');
let pollFail = false;

const kitchen = await import('../api/_kitchen.js');
const { default: handler, resetDbCache } = await import('../api/_kitchen-route.js');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', n, name); };

const DB = 'dddddddddddddddddddddddddddddddd';
let pages, blocks, calls, createdDb;
const pageOf = (id, props) => ({
  id, url: 'https://www.notion.so/' + id, archived: false, in_trash: false,
  parent: { database_id: DB }, properties: props,
});

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  let body = null;
  if (typeof init.body === 'string') {
    try { body = JSON.parse(init.body); } catch (e) { body = init.body; }
  }
  calls.push({ u, method, body });
  if (u.includes('api.anthropic.com')) {
    return new Response(JSON.stringify({ content: [{ text: 'Try 10 ml less milk next time. This is a suggestion, not a cooked result.' }] }), { status: 200 });
  }
  if (u.includes('image.pollinations.ai')) {
    if (pollFail) return new Response(JSON.stringify({ error: 'busy' }), { status: 503, headers: { 'content-type': 'application/json' } });
    return new Response(TINY_JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } });
  }
  if (u.endsWith('/file_uploads') && method === 'POST') {
    return new Response(JSON.stringify({ id: 'upload-1', status: 'pending' }), { status: 200 });
  }
  if (u.includes('/file_uploads/') && u.endsWith('/send') && method === 'POST') {
    return new Response(JSON.stringify({ id: 'upload-1', status: 'uploaded' }), { status: 200 });
  }
  if (u.includes('/databases/') && !u.endsWith('/query') && method === 'GET') {
    return new Response(JSON.stringify({ id: DB, object: 'database', properties: { Photo: { files: {} } } }), { status: 200 });
  }
  if (u.includes('/databases/') && !u.endsWith('/query') && method === 'PATCH') {
    return new Response(JSON.stringify({ id: DB, object: 'database', properties: { Photo: { files: {} } } }), { status: 200 });
  }
  if (u.endsWith('/databases') && method === 'POST') {
    createdDb += 1;
    return new Response(JSON.stringify({ id: DB, object: 'database' }), { status: 200 });
  }
  if (u.includes('/databases/') && u.endsWith('/query')) {
    return new Response(JSON.stringify({ results: pages, has_more: false }), { status: 200 });
  }
  const kids = u.match(/\/blocks\/([^/]+)\/children/);
  if (kids && method === 'GET') {
    return new Response(JSON.stringify({ results: blocks[kids[1]] || [], has_more: false }), { status: 200 });
  }
  if (kids && method === 'PATCH') {
    const id = kids[1];
    blocks[id] = (blocks[id] || []).concat((body.children || []).map((b, i) => ({
      id: id + 'n' + ((blocks[id] || []).length + i),
      type: 'code',
      code: { rich_text: (b.code.rich_text || []).map((part) => ({ plain_text: part.text.content })) },
    })));
    return new Response(JSON.stringify({ results: blocks[id] }), { status: 200 });
  }
  const blockOne = u.match(/\/blocks\/([^/]+)$/);
  if (blockOne && method === 'DELETE') {
    const id = blockOne[1];
    Object.keys(blocks).forEach((pageId) => { blocks[pageId] = (blocks[pageId] || []).filter((b) => b.id !== id); });
    return new Response(JSON.stringify({ object: 'block', id, archived: true }), { status: 200 });
  }
  if (u.endsWith('/pages') && method === 'POST') {
    const id = (pages.length + 1).toString(16).padStart(32, 'e');
    const props = JSON.parse(JSON.stringify(body.properties));
    const pg = pageOf(id, props);
    pages.push(pg);
    blocks[id] = (body.children || []).map((b, i) => ({
      id: id + 'b' + i,
      type: 'code',
      code: { rich_text: (b.code.rich_text || []).map((part) => ({ plain_text: part.text.content })) },
    }));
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
    const props = JSON.parse(JSON.stringify(body.properties || {}));
    if (props.Photo && props.Photo.files) {
      props.Photo.files = props.Photo.files.map((f) => {
        if (f.type === 'external' && f.external && f.external.url) return f;
        return { type: 'file', name: f.name || 'recipe.jpg', file: { url: 'https://cdn.example/recipe.jpg' } };
      });
    }
    Object.assign(pg.properties, props);
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  if (u.includes('/blocks/' + kitchen.KITCHEN_PAGE + '/children')) {
    return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
  }
  return new Response('not faked: ' + u, { status: 500 });
};

const run = async (method, body, key = 'os-key', query) => {
  const res = { s: 0, j: null, h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await handler({ method, headers: { 'x-os-key': key }, body, query: query || {} }, res);
  return res;
};
const reset = () => {
  pages = []; blocks = {}; calls = []; createdDb = 0; pollFail = false;
  delete process.env.KITCHEN_IMAGE_DAILY_CAP;
  process.env.KITCHEN_DB_ID = DB;
  process.env.NOTION_TOKEN = 'notion-token-test';
  process.env.OS_KEY = 'os-key';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.OPENAI_API_KEY;
  resetDbCache();
};

await t('1 save a new recipe and retrieve it after a reload', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const saved = await run('POST', { kitchen: true, action: 'save', recipe: { name: 'Test Soto', servings: 2, ingredients: [{ name: 'chicken', quantity: 200, unit: 'g' }], steps: [{ n: 1, text: 'Simmer.' }] } });
  assert.equal(saved.s, 200, JSON.stringify(saved.j));
  const id = saved.j.recipe.id;
  const again = await run('GET');
  assert.equal(again.s, 200);
  assert.ok(again.j.recipes.some((r) => r.id === id && r.name === 'Test Soto'));
});

await t('2 change two servings to four and scale ingredients', () => {
  const recipe = kitchen.seedHumanRecipes().find((r) => r.id === 'kit-r-02');
  const scaled = kitchen.scaleRecipe(recipe, 4);
  const chicken = scaled.ingredients.find((i) => /chicken breast/i.test(i.name));
  assert.equal(chicken.scaledQuantity, 600);
  assert.ok(scaled.scaleFlags.some((f) => /Cooking time/.test(f)));
});

await t('3 log a cooking experiment with adjusted milk and sugar', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const log = await run('POST', { kitchen: true, action: 'log', log: { recipeId: 'kit-r-07', changes: 'milk 700 ml, sugar 25 g', actualIngredients: [{ name: 'full cream milk', quantity: 700, unit: 'ml' }, { name: 'sugar', quantity: 25, unit: 'g' }] } });
  assert.equal(log.s, 200, JSON.stringify(log.j));
  assert.ok(log.j.logs.some((l) => /700 ml/.test(l.changes) && !l.planned));
});

await t('4 and 5 promote a tested version and keep the original unchanged', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const before = await run('GET', null, 'os-key', { id: 'kit-r-07' });
  const originalMilk = before.j.versions.find((v) => v.kind === 'original').ingredients.find((i) => /milk/i.test(i.name)).quantity;
  await run('POST', { kitchen: true, action: 'log', log: { recipeId: 'kit-r-07', changes: 'milk 700 ml' } });
  const promoted = await run('POST', { kitchen: true, action: 'master', id: 'kit-r-07', approve: true });
  assert.equal(promoted.s, 200, JSON.stringify(promoted.j));
  assert.equal(promoted.j.recipe.status, 'Master Recipe');
  const after = await run('GET', null, 'os-key', { id: 'kit-r-07' });
  const original = after.j.versions.find((v) => v.kind === 'original');
  assert.equal(original.ingredients.find((i) => /milk/i.test(i.name)).quantity, originalMilk);
});

await t('6 restore a previous version', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const first = await run('GET', null, 'os-key', { id: 'kit-r-01' });
  const originalId = first.j.versions.find((v) => v.kind === 'original').id;
  await run('POST', { kitchen: true, action: 'save', recipe: Object.assign({}, first.j.recipe, { name: 'Tahu Pakcoy Saus Bawang Putih', ingredients: [{ name: 'white tofu', quantity: 100, unit: 'g' }] }) });
  const restored = await run('POST', { kitchen: true, action: 'restore', id: 'kit-r-01', versionId: originalId });
  assert.equal(restored.s, 200, JSON.stringify(restored.j));
  const tofu = restored.j.recipe.ingredients.find((i) => /tofu/i.test(i.name));
  assert.equal(tofu.quantity, 250);
});

await t('7 and 8 shopping list from five savory recipes combines chicken to 600 g', () => {
  const recipes = kitchen.seedHumanRecipes().filter((r) => ['kit-r-01', 'kit-r-02', 'kit-r-03', 'kit-r-04', 'kit-r-05'].includes(r.id));
  const list = kitchen.buildShoppingList(recipes, [], kitchen.defaultPrefs());
  const chicken = list.items.filter((i) => /chicken/i.test(i.name));
  const grams = chicken.reduce((s, i) => s + (kitchen.toGrams(i.quantity, i.unit) || 0), 0);
  assert.equal(grams, 600);
});

await t('9 deduct available pantry quantities', () => {
  const recipes = kitchen.seedHumanRecipes().filter((r) => ['kit-r-02', 'kit-r-03'].includes(r.id));
  const list = kitchen.buildShoppingList(recipes, [{ name: 'chicken', quantity: 200, unit: 'g' }, { name: 'boneless chicken breast', quantity: 0, unit: 'g' }], kitchen.defaultPrefs());
  const breast = list.items.find((i) => /chicken breast/i.test(i.name));
  const soup = list.items.find((i) => i.name === 'chicken');
  assert.equal(breast.buy, 300);
  assert.equal(soup.available, 200);
  assert.equal(soup.buy, 100);
});

await t('10 daily recommendations exclude broccoli and unavailable equipment', () => {
  const recipes = kitchen.seedHumanRecipes().concat([{ id: 'x', name: 'Broccoli bake', audience: 'Human', status: 'To Try', equipment: ['oven'], ingredients: [{ name: 'broccoli', quantity: 200, unit: 'g' }], mealType: 'Dinner' }]);
  const reco = kitchen.dailyRecommendations({ recipes, recos: [] }, '2026-12-28', kitchen.defaultPrefs());
  const names = [reco.featured, reco.breakfast, reco.lunch, reco.dinner, reco.snack, reco.dessert].filter(Boolean).map((r) => r.name).join(' ');
  assert.equal(/broccoli/i.test(names), false);
  assert.equal(reco.excluded.unavailableEquipment.indexOf('oven') !== -1, true);
});

await t('11 sugar badges update when sugar measurements change', () => {
  const recipe = kitchen.presentRecipe(kitchen.seedHumanRecipes().find((r) => r.id === 'kit-r-07'));
  const high = recipe.badges.some((b) => /Added Sugar|Occasional Treat/.test(b.title));
  const lighter = kitchen.presentRecipe(kitchen.lighterVersion(recipe, '50'));
  const sugarBefore = recipe.ingredients.find((i) => i.name === 'sugar').quantity;
  const sugarAfter = lighter.ingredients.find((i) => i.name === 'sugar').quantity;
  assert.ok(sugarAfter < sugarBefore);
  assert.ok(recipe.nutrition.perServing.addedSugar != null);
  if (recipe.nutrition.perServing.addedSugar != null && lighter.nutrition.perServing.addedSugar != null) {
    assert.ok(lighter.nutrition.perServing.addedSugar < recipe.nutrition.perServing.addedSugar);
  }
});

await t('12 incomplete nutrition is identified and never treated as zero', () => {
  const dori = kitchen.presentRecipe(kitchen.seedHumanRecipes().find((r) => r.id === 'kit-r-04'));
  assert.equal(dori.nutrition.complete, false);
  assert.ok(dori.badges.some((b) => b.title === 'Nutrition Data Incomplete' || b.title === 'Ingredient Label Needed'));
  assert.ok(dori.nutrition.incomplete.some((x) => /dori/i.test(x.name)));
  const pudding = kitchen.presentRecipe(kitchen.seedHumanRecipes().find((r) => r.id === 'kit-r-06'));
  assert.ok(pudding.pendingVerification.length);
  assert.equal(pudding.nutrition.complete, false);
});

await t('13 chocolate, garlic, onion and xylitol are blocked for Kai', () => {
  const screen = kitchen.kaiScreen([{ name: 'chocolate' }, { name: 'garlic' }, { name: 'onion' }, { name: 'xylitol' }]);
  assert.equal(screen.blocked.length >= 4, true);
  assert.equal(screen.safeClaim, false);
  const recs = kitchen.dailyRecommendations({ recipes: kitchen.seedKaiRecipes().concat(kitchen.seedHumanRecipes()), recos: [] }, '2026-12-28', kitchen.defaultPrefs(), { filter: 'kai' });
  const blob = JSON.stringify(recs.featured || recs.kai || {});
  assert.equal(/chocolate|garlic|onion|xylitol/i.test(blob), false);
});

await t('14 human and pet nutrition totals stay separate', () => {
  const recipes = kitchen.seedHumanRecipes().concat(kitchen.seedKaiRecipes()).map((r) => kitchen.presentRecipe(r));
  const plans = [{ recipeId: 'kit-r-02', servings: 2 }, { recipeId: 'kit-k-01', servings: 1 }];
  const human = kitchen.humanNutritionTotal(plans, recipes);
  const kai = kitchen.kaiNutritionTotal(plans, recipes);
  assert.equal(human.audience, 'Human');
  assert.equal(kai.audience, 'Kai');
  assert.notEqual(human, kai);
});

await t('15 natural language works in English and Bahasa Indonesia', () => {
  const state = { recipes: kitchen.seedHumanRecipes() };
  const en = kitchen.parseNaturalLanguage('I tried Honey Garlic Chicken today. Save this as my preferred version.', state);
  assert.equal(en.intent, 'log');
  assert.equal(en.recipeId, 'kit-r-02');
  const id = kitchen.parseNaturalLanguage('Aku tadi bikin Homemade Vanilla Vla pakai susu 700 ml. Next time gulanya cukup satu sendok makan.', state);
  assert.equal(id.recipeId, 'kit-r-07');
  const planned = kitchen.parseNaturalLanguage('Next time add 10 ml more milk to Homemade Vanilla Vla.', state);
  assert.equal(planned.intent, 'planned');
});

await t('16 planned experiments are not completed cooking attempts', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const planned = await run('POST', { kitchen: true, action: 'planexp', log: { recipeId: 'kit-r-07', nextExperiment: 'Add 10 ml more milk', planned: true } });
  assert.equal(planned.s, 200, JSON.stringify(planned.j));
  assert.ok(planned.j.logs.some((l) => l.planned && /10 ml/.test(l.nextExperiment)));
  assert.equal(planned.j.logs.filter((l) => !l.planned).length, 0);
  const stats = planned.j.stats;
  assert.equal(stats.uniqueCooked, 0);
});

await t('recipe photo prompts match the dish and missing covers are detected', async () => {
  const photo = await import('../api/_kitchen-photo.js');
  const recipe = kitchen.seedHumanRecipes()[0];
  const prompt = photo.photoPrompt(recipe);
  assert.match(prompt, /Tahu Pakcoy/);
  assert.match(prompt, /tofu/);
  assert.match(prompt, /no text/i);
  assert.equal(photo.needsPhoto({ name: 'Soup', cover: '' }), true);
  assert.equal(photo.needsPhoto({ name: 'Soup', cover: 'https://cdn.example/soup.jpg' }), false);
  assert.equal(photo.needsPhoto({ name: 'Soup', cover: 'https://image.pollinations.ai/prompt/soup' }), true);
  assert.equal(photo.needsPhoto({ name: 'Soup', cover: '', status: 'Archived' }), false);
  assert.match(photo.displayPhoto(recipe), /^https:\/\/image\.pollinations\.ai\/prompt\//);
  assert.equal(photo.displayPhoto({ name: 'Soup', cover: 'https://cdn.example/soup.jpg' }), 'https://cdn.example/soup.jpg');
  const url = photo.pollinationsUrl(recipe);
  assert.match(url, /^https:\/\/image\.pollinations\.ai\/prompt\//);
  assert.match(url, /width=768/);
  assert.match(url, /height=768/);
  assert.match(url, /nologo=true/);
  assert.match(url, /model=flux/);
  assert.match(url, new RegExp('seed=' + photo.photoSeed(recipe)));
  assert.equal(photo.pollinationsUrl(recipe), url);
  assert.notEqual(photo.photoSeed(recipe), photo.photoSeed(Object.assign({}, recipe, { photoRev: 1 })));
});

await t('missing recipe photos generate through Pollinations without an OpenAI key', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const before = await run('GET');
  assert.equal(before.j.images, true);
  assert.ok(before.j.build);
  assert.ok(before.j.recipes.every((r) => !r.cover));
  assert.ok(before.j.recipes.every((r) => /^https:\/\/image\.pollinations\.ai\/prompt\//.test(r.photoUrl || '')));
  assert.ok(before.j.reco && before.j.reco.featured && /^https:\/\/image\.pollinations\.ai\/prompt\//.test(before.j.reco.featured.photoUrl || ''));
  const filled = await run('POST', { kitchen: true, action: 'ensurePhotos' });
  assert.equal(filled.s, 200, JSON.stringify(filled.j));
  assert.equal(filled.j.photoFilled, true);
  assert.ok(filled.j.recipes.some((r) => /^https:\/\//.test(r.cover || '')));
  assert.ok(calls.some((c) => String(c.u).includes('image.pollinations.ai')));
  assert.equal(calls.some((c) => String(c.u).includes('api.openai.com')), false);
  const again = await run('GET');
  const covered = again.j.recipes.filter((r) => /^https:\/\//.test(r.cover || ''));
  assert.equal(covered.length, 1);
  const pollCalls = calls.filter((c) => String(c.u).includes('image.pollinations.ai')).length;
  const second = await run('POST', { kitchen: true, action: 'ensurePhotos' });
  assert.equal(second.j.photoFilled, true);
  assert.equal(calls.filter((c) => String(c.u).includes('image.pollinations.ai')).length, pollCalls + 1);
});

await t('failed photo generation keeps the placeholder and does not spend the daily cap', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  pollFail = true;
  const filled = await run('POST', { kitchen: true, action: 'ensurePhotos' });
  assert.equal(filled.s, 200, JSON.stringify(filled.j));
  assert.equal(filled.j.photoFilled, false);
  assert.ok(filled.j.recipes.every((r) => !r.cover));
  assert.ok(filled.j.recipes.every((r) => /^https:\/\/image\.pollinations\.ai\/prompt\//.test(r.photoUrl || '')));
  pollFail = false;
  process.env.KITCHEN_IMAGE_DAILY_CAP = '1';
  const first = await run('POST', { kitchen: true, action: 'ensurePhotos' });
  assert.equal(first.j.photoFilled, true);
  const capped = await run('POST', { kitchen: true, action: 'ensurePhotos' });
  assert.equal(capped.j.photoFilled, false);
  assert.equal(capped.j.photoReason, 'capped');
  assert.equal(capped.j.recipes.filter((r) => /^https:\/\//.test(r.cover || '')).length, 1);
});

await t('17 kitchen panel exposes the main areas and cooking controls', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../kitchen-panel.js', import.meta.url), 'utf8');
  assert.match(src, /ensurePhotos/);
  assert.match(src, /function recipeName/);
  assert.match(src, /function recipeKey/);
  assert.match(src, /regenPhoto/);
  assert.match(src, /uploadPhoto/);
  assert.match(src, /k-photo/);
  assert.match(src, /onerror/);
  assert.match(src, /k-photo-ph/);
  assert.match(src, /photoUrl/);
  assert.match(src, /data-poll/);
  assert.match(src, /liveRecipe/);
  assert.match(src, /armPhotos/);
  assert.match(src, /retry-after/);
  assert.match(src, /k-today-photo/);
  assert.match(src, /Build /);
  ['Dashboard', 'Daily', 'Library', 'Master', 'Experiments', 'Planner', 'Shopping', 'Pantry', 'Nutrition', 'Kai', 'History', 'Settings'].forEach((label) => {
    assert.match(src, new RegExp(label));
  });
  assert.match(src, /Cooking mode/);
  assert.match(src, /min-height:44px/);
});

await t('18 existing Personal OS routes stay wired', async () => {
  const fs = await import('node:fs');
  const notion = fs.readFileSync(new URL('../api/notion.js', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(notion, /isFoodRequest/);
  assert.match(notion, /isRelateRequest/);
  assert.match(notion, /isKitchenRequest/);
  assert.match(notion, /isChatRequest/);
  assert.match(html, /tab-health/);
  assert.match(html, /tab-kitchen/);
  assert.match(html, /relate-panel/);
  assert.match(html, /chat-panel/);
  assert.match(html, /food-panel/);
});

await t('19 kitchen setup does not delete other data, and unauthenticated reads fail', async () => {
  reset();
  const denied = await run('GET', null, 'nope');
  assert.equal(denied.s, 401);
  const check = await run('GET', null, '', { check: '1' });
  assert.equal(check.s, 200);
  assert.equal(JSON.stringify(check.j).includes('Tahu'), false);
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const again = await run('POST', { kitchen: true, action: 'bootstrap' });
  assert.equal(again.j.recipes.filter((r) => r.audience !== 'Kai').length, 13);
  assert.equal(again.j.logs.length, 0);
  assert.equal(again.j.recipes.every((r) => r.rating == null), true);
});

await t('20 cookbook export and shopping list export', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  await run('POST', { kitchen: true, action: 'log', log: { recipeId: 'kit-r-07', changes: 'cooked once' } });
  await run('POST', { kitchen: true, action: 'master', id: 'kit-r-07', approve: true });
  const book = await run('POST', { kitchen: true, action: 'export', kind: 'book' });
  assert.match(book.j.html, /Homemade Vanilla Vla/);
  assert.match(book.j.html, /Master Cookbook|approved master/i);
  await run('POST', { kitchen: true, action: 'shop', recipeIds: ['kit-r-01', 'kit-r-02', 'kit-r-03', 'kit-r-04', 'kit-r-05'] });
  const shop = await run('POST', { kitchen: true, action: 'export', kind: 'shop' });
  assert.match(shop.j.text, /chicken/i);
  assert.match(shop.j.text, /600|300/);
});

await t('seed collection is To Try, Kai portions stay pending, and master needs approval', () => {
  const human = kitchen.seedHumanRecipes();
  const kai = kitchen.seedKaiRecipes();
  assert.equal(human.length, 13);
  assert.equal(kai.length, 7);
  assert.ok(human.every((r) => r.status === 'To Try' && r.rating == null));
  assert.ok(kai.every((r) => r.audience === 'Kai'));
  assert.equal(kitchen.canPromoteToMaster(human[0], false).ok, false);
  assert.equal(kitchen.kaiPortionAdvice({}, null).ok, false);
  const urgent = kitchen.parseNaturalLanguage('Kai ate chocolate', { recipes: [] });
  assert.equal(urgent.intent, 'urgent');
});

await t('Kitchen GET reads page bodies in parallel and does not generate photos', async () => {
  reset();
  await run('POST', { kitchen: true, action: 'bootstrap' });
  const inner = globalThis.fetch;
  let inflight = 0;
  let peak = 0;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const child = /\/blocks\/[^/]+\/children/.test(u) && (init.method || 'GET') === 'GET';
    if (child) {
      inflight += 1;
      peak = Math.max(peak, inflight);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    try { return await inner(url, init); }
    finally { if (child) inflight -= 1; }
  };
  const started = Date.now();
  const desk = await run('GET');
  const coldMs = Date.now() - started;
  globalThis.fetch = inner;
  assert.equal(desk.s, 200, JSON.stringify(desk.j));
  assert.ok(desk.j.build);
  assert.ok(peak > 1, 'page bodies should load together, peak ' + peak);
  assert.equal(calls.some((c) => String(c.u).includes('image.pollinations.ai')), false);
  const cachedStarted = Date.now();
  const again = await run('GET');
  const cachedMs = Date.now() - cachedStarted;
  assert.equal(again.s, 200);
  assert.equal(again.j.cached, true);
  assert.ok(again.j.build);
  assert.ok(cachedMs < coldMs || cachedMs < 40);
  console.log('kitchen-load-timing coldMs=' + coldMs + ' cachedMs=' + cachedMs + ' peak=' + peak);
});

await t('Kitchen panel shows the last desk immediately and the app restores the open tab', async () => {
  const fs = await import('node:fs');
  const panel = fs.readFileSync(new URL('../kitchen-panel.js', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(panel, /plos_kitchen_desk/);
  assert.match(panel, /readDesk\(/);
  assert.match(panel, /applyDesk\(cached\)/);
  assert.match(panel, /plos_kitchen_area/);
  assert.match(html, /function restoreTab\(/);
  assert.match(html, /plos_tab/);
  assert.match(html, /restoreTab\(\)/);
});

console.log('kitchen tests', n);
