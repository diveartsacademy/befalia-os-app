/* Isolated Kitchen preview. Does not talk to Notion or production.
   OS_KEY=preview-key node scripts/kitchen-preview.mjs
*/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  defaultPrefs, seedHumanRecipes, seedKaiRecipes, presentRecipe, snapshotVersion,
  scaleRecipe, buildShoppingList, shoppingWhatsApp, cookbookHtml, recipeHtml,
  dailyRecommendations, dashboardStats, emptyKaiProfile, parseNaturalLanguage,
  cleanLog, applyStatus, canPromoteToMaster, witaDate, witaStamp, compareVersions,
  lighterVersion, whatCanICook, kaiPortionAdvice, cleanPrefs,
} from '../api/_kitchen.js';
import { displayPhoto } from '../api/_kitchen-photo.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.OS_KEY || 'preview-key';
const PORT = Number(process.env.PORT || 4177);

function withPhoto(recipe) {
  return Object.assign({}, recipe, { photoUrl: displayPhoto(recipe) });
}

function seedState() {
  const recipes = seedHumanRecipes().concat(seedKaiRecipes()).map((r) => withPhoto(presentRecipe(r)));
  const versions = recipes.map((r) => snapshotVersion(r, 'Original recipe', 'original'));
  recipes.forEach((r, i) => { r.currentVersionId = versions[i].id; });
  return {
    recipes, versions, logs: [], plans: [], shops: [], pantry: [],
    prefs: defaultPrefs(), kai: emptyKaiProfile(), kaiLogs: [], recos: [],
    purchases: [], waste: [],
  };
}

let state = seedState();
let ready = false;

function desk(extra) {
  const today = witaDate();
  const recipes = state.recipes.map(withPhoto);
  const reco = state.recos.find((r) => r.day === today) || dailyRecommendations(state, today, state.prefs);
  const byId = {};
  recipes.forEach((r) => { byId[r.id] = r; });
  ['featured', 'breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'drink', 'kai'].forEach((key) => {
    if (reco[key] && reco[key].id && byId[reco[key].id]) reco[key] = byId[reco[key].id];
  });
  return Object.assign({
    ok: true, ai: false, build: 'preview', needsSetup: !ready, today, prefs: state.prefs,
    recipes, versions: state.versions, logs: state.logs, plans: state.plans,
    shops: state.shops, pantry: state.pantry, kai: state.kai, kaiLogs: state.kaiLogs,
    reco, purchases: state.purchases, waste: state.waste, stats: dashboardStats(state),
    schedule: { dailyRefreshConfigured: false, note: 'Preview only. Isolated test data.' },
  }, extra || {});
}

function mime(file) {
  if (file.endsWith('.html')) return 'text/html; charset=utf-8';
  if (file.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (file.endsWith('.css')) return 'text/css';
  if (file.endsWith('.png')) return 'image/png';
  if (file.endsWith('.webmanifest')) return 'application/manifest+json';
  return 'application/octet-stream';
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); }
      catch (e) { resolve({}); }
    });
  });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function kitchen(req, res, url) {
  if (url.searchParams.get('check') === '1') {
    send(res, 200, { ok: true, database: ready, recipes: ready ? state.recipes.length : 0, logs: state.logs.length, pantry: state.pantry.length });
    return;
  }
  const key = req.headers['x-os-key'];
  if (key !== KEY) { send(res, 401, { error: 'unauthorised', needKey: true }); return; }
  if (req.method === 'GET') {
    if (!ready) { send(res, 200, desk({ needsSetup: true, recipes: [] })); return; }
    send(res, 200, desk());
    return;
  }
  const body = await readBody(req);
  const action = body.action || '';
  if (action === 'bootstrap') { ready = true; send(res, 200, desk({ message: 'Kitchen is ready. Starter recipes are To Try.' })); return; }
  if (!ready) { send(res, 400, { error: 'Open Kitchen setup first.' }); return; }
  if (action === 'save') {
    const recipe = presentRecipe(Object.assign({}, body.recipe, { id: body.recipe.id || ('kit-' + Date.now()), status: body.recipe.status || 'To Try', rating: null }));
    state.recipes = state.recipes.filter((r) => r.id !== recipe.id).concat([recipe]);
    send(res, 200, desk({ recipe }));
    return;
  }
  if (action === 'scale') {
    const recipe = state.recipes.find((r) => r.id === body.id);
    send(res, 200, { ok: true, recipe: scaleRecipe(recipe, body.servings, state.prefs) });
    return;
  }
  if (action === 'log') {
    const log = cleanLog(body.log || body, witaDate());
    state.logs.push(log);
    state.recipes = state.recipes.map((r) => r.id === log.recipeId && r.status === 'To Try' ? presentRecipe(Object.assign({}, r, { status: 'Tried' })) : r);
    send(res, 200, desk({ log }));
    return;
  }
  if (action === 'planexp') {
    const plan = cleanLog(Object.assign({}, body.log || body, { planned: true }), witaDate());
    plan.planned = true;
    state.logs.push(plan);
    send(res, 200, desk({ planned: plan }));
    return;
  }
  if (action === 'status') {
    state.recipes = state.recipes.map((r) => r.id === body.id ? presentRecipe(applyStatus(r, body.status)) : r);
    send(res, 200, desk());
    return;
  }
  if (action === 'master') {
    const recipe = state.recipes.find((r) => r.id === body.id);
    const gate = canPromoteToMaster(recipe, body.approve === true);
    if (!gate.ok) { send(res, 400, { error: gate.reason }); return; }
    const version = snapshotVersion(recipe, 'Approved master', 'master');
    state.versions.push(version);
    state.recipes = state.recipes.map((r) => r.id === body.id ? presentRecipe(Object.assign({}, r, { status: 'Master Recipe', masterVersionId: version.id })) : r);
    send(res, 200, desk({ recipe: state.recipes.find((r) => r.id === body.id) }));
    return;
  }
  if (action === 'restore') {
    const version = state.versions.find((v) => v.id === body.versionId);
    state.recipes = state.recipes.map((r) => r.id === body.id ? presentRecipe(Object.assign({}, r, { ingredients: version.ingredients, steps: version.steps })) : r);
    send(res, 200, desk({ recipe: state.recipes.find((r) => r.id === body.id) }));
    return;
  }
  if (action === 'shop') {
    const recipes = state.recipes.filter((r) => (body.recipeIds || []).indexOf(r.id) !== -1);
    const list = buildShoppingList(recipes, state.pantry, state.prefs);
    const shop = { id: 'shop-1', list };
    state.shops = [shop];
    send(res, 200, desk({ shop, whatsapp: shoppingWhatsApp(list) }));
    return;
  }
  if (action === 'shopcheck') {
    const shop = state.shops[0];
    const item = shop && shop.list.items.find((i) => i.name === body.name);
    if (item) item.checked = !!body.checked;
    send(res, 200, desk({ shop }));
    return;
  }
  if (action === 'pantry') {
    const item = Object.assign({ id: 'pan-' + Date.now() }, body.item || body);
    state.pantry.push(item);
    send(res, 200, desk());
    return;
  }
  if (action === 'meal') {
    state.plans.push({ id: 'plan-' + Date.now(), day: body.day || witaDate(), mealType: body.mealType || 'Dinner', recipeId: body.recipeId, servings: 2, audience: 'Human' });
    send(res, 200, desk());
    return;
  }
  if (action === 'reco') {
    const reco = dailyRecommendations(state, witaDate(), state.prefs, { filter: body.filter || '' });
    reco.day = witaDate();
    state.recos = [reco];
    send(res, 200, desk({ reco }));
    return;
  }
  if (action === 'prefs') { state.prefs = cleanPrefs(body.prefs || body); send(res, 200, desk()); return; }
  if (action === 'kai') { state.kai = Object.assign(emptyKaiProfile(), state.kai, body.profile || {}); send(res, 200, desk({ portion: kaiPortionAdvice(state.kai, null) })); return; }
  if (action === 'kailog') { state.kaiLogs.push({ id: 'k' + Date.now(), day: witaDate(), treats: body.treats || '' }); send(res, 200, desk()); return; }
  if (action === 'chef' || action === 'nl') {
    const parsed = parseNaturalLanguage(body.text || '', state);
    send(res, 200, { ok: true, ai: false, parsed, reply: parsed.summary, needsConfirm: true });
    return;
  }
  if (action === 'confirm') { send(res, 200, desk({ message: 'Preview confirm received. Isolated data only.' })); return; }
  if (action === 'export') {
    if (body.kind === 'shop') { send(res, 200, { ok: true, text: shoppingWhatsApp((state.shops[0] && state.shops[0].list) || { items: [] }) }); return; }
    if (body.kind === 'recipe') { send(res, 200, { ok: true, html: recipeHtml(state.recipes.find((r) => r.id === body.id)) }); return; }
    send(res, 200, { ok: true, html: cookbookHtml(state.recipes) });
    return;
  }
  if (action === 'compare') {
    const versions = state.versions.filter((v) => v.recipeId === body.id);
    send(res, 200, { ok: true, rows: compareVersions(versions[0] || { ingredients: [] }, versions[versions.length - 1] || { ingredients: [] }) });
    return;
  }
  if (action === 'lighter') {
    const recipe = state.recipes.find((r) => r.id === body.id);
    send(res, 200, { ok: true, proposal: lighterVersion(recipe, body.mode || '50'), note: 'Proposal only.' });
    return;
  }
  if (action === 'whatcanicook') { send(res, 200, { ok: true, matches: whatCanICook(state.recipes, state.pantry, state.prefs) }); return; }
  if (action === 'duplicate') {
    const recipe = state.recipes.find((r) => r.id === body.id);
    const copy = presentRecipe(Object.assign({}, recipe, { id: 'copy-' + Date.now(), name: recipe.name + ' copy', status: 'To Try' }));
    state.recipes.push(copy);
    send(res, 200, desk({ recipe: copy }));
    return;
  }
  send(res, 400, { error: 'Unknown action' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/tasks' && req.method === 'POST') {
    const body = await readBody(req);
    if (body.action === 'ping') { send(res, req.headers['x-os-key'] === KEY ? 200 : 401, { ok: true }); return; }
    send(res, 200, { ok: true, tasks: [] });
    return;
  }
  if (url.pathname === '/api/tasks' && req.method === 'GET') { send(res, 200, { ok: true, total: 0 }); return; }
  if (url.pathname.startsWith('/api/notion') || url.pathname === '/api/kitchen') {
    if (url.searchParams.get('kitchen') === '1' || url.pathname === '/api/kitchen') { await kitchen(req, res, url); return; }
    send(res, 200, { ok: true, text: '' });
    return;
  }
  if (url.pathname.startsWith('/api/')) { send(res, 200, { ok: true }); return; }
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(root, file);
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); res.end('missing'); return;
  }
  res.writeHead(200, { 'Content-Type': mime(full) });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('kitchen preview http://127.0.0.1:' + PORT);
});
