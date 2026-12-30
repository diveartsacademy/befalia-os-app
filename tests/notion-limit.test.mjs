/* Shared Notion limiter. Run: node tests/notion-limit.test.mjs */
import assert from 'node:assert/strict';

process.env.NOTION_MIN_GAP_MS = '0';
process.env.NOTION_MAX_CONCURRENT = '2';

const { notionFetch } = await import('../api/_notion-fetch.js');

let inflight = 0;
let peak = 0;
let calls = 0;
globalThis.fetch = async () => {
  calls += 1;
  const n = calls;
  inflight += 1;
  peak = Math.max(peak, inflight);
  await new Promise((resolve) => setTimeout(resolve, 30));
  inflight -= 1;
  if (n === 1) {
    return new Response(JSON.stringify({ object: 'error', code: 'rate_limited' }), {
      status: 429,
      headers: { 'retry-after': '0' },
    });
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};

const started = Date.now();
const results = await Promise.all([1, 2, 3, 4].map(() => notionFetch('https://api.notion.com/v1/pages/x')));
assert.equal(results.every((r) => r.status === 200), true);
assert.ok(peak <= 2, 'peak ' + peak);
assert.ok(calls >= 5, '429 should retry, calls ' + calls);
assert.ok(Date.now() - started < 2000);

const html = await import('node:fs').then((fs) => fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
const home = await import('node:fs').then((fs) => fs.readFileSync(new URL('../home-panel.js', import.meta.url), 'utf8'));
const kitchen = await import('node:fs').then((fs) => fs.readFileSync(new URL('../kitchen-panel.js', import.meta.url), 'utf8'));
assert.match(html, /plos_tasks/);
assert.match(html, /Refreshing…/);
assert.match(html, /loadBuildId/);
assert.match(html, /loadLifeAreas/);
assert.match(html, /tdLoadHome/);
assert.match(html, /tdApi\('today'\)/);
assert.match(html, /mobile-web-app-capable/);
assert.match(home, /plos_home_desk/);
assert.match(kitchen, /plos_kitchen_photo_at/);
assert.match(kitchen, /visibleRecipes/);

console.log('notion limit tests passed');
