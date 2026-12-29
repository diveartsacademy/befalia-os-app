/* About Me journals and card Notion targets. Reads source only.
   Run: node tests/journals.test.mjs */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const home = fs.readFileSync(new URL('../home-panel.js', import.meta.url), 'utf8');
const kitchen = fs.readFileSync(new URL('../kitchen-panel.js', import.meta.url), 'utf8');
const health = fs.readFileSync(new URL('../health-panel.js', import.meta.url), 'utf8');
const food = fs.readFileSync(new URL('../food-panel.js', import.meta.url), 'utf8');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('journals section keeps three distinct Notion stores and leaves High Value Woman in More about me', () => {
  assert.match(html, /id="journal-intro"/);
  assert.match(html, /My Journals is where new Home captures go/);
  assert.match(html, /JOURNAL \(by date\)/);
  assert.match(html, /BEFALIA \(by date\)/);
  assert.match(html, /Daily Log is the machine-written/);
  assert.match(html, /title:"My Journals",id:MY_JOURNALS_ID/);
  assert.match(html, /id:"89e1ce3464ce486abe4f828e1cc8f536"/);
  assert.match(html, /id:"e7a837fbe7bc430daab522c18852dd24"/);
  assert.match(html, /renderArea\(\{icon:'👑',title:'High Value Woman notes',id:'39deb411ed7a81c38bade41e5ae70a23'\},'aboutme'\)/);
  assert.doesNotMatch(html, /renderArea\(\{icon:'📓',title:'My Journals'/);
  assert.match(html, /TRACKERS\.forEach\(function\(t\)\{if\(t\.id&&!t\.url\)renderArea\(t,'trackers'\);else renderTracker\(t\);\}/);
});

t('Reflection capture still writes to the My Journals page', () => {
  assert.match(html, /const MY_JOURNALS_ID='438eb411ed7a81268c58cd28faa0fa8d'/);
  assert.match(html, /Reflection:\{id:'438eb411ed7a81268c58cd28faa0fa8d'/);
  assert.match(html, /function journalTitle\(/);
  assert.match(html, /function refreshMyJournals\(/);
  assert.match(html, /refreshMyJournals\(\)/);
  assert.match(html, /content=text\+/);
});

t('card Notion buttons use the card target and never fall back to Personal Life', () => {
  assert.match(html, /function cardNotionHref\(card\)/);
  assert.match(html, /if\(tagged\)return notionPageUrl\(tagged\)/);
  assert.doesNotMatch(html, /var href=a\?a\.getAttribute\('href'\):ROOT_NOTION/);
  assert.match(html, /'Podcasts to watch':HOME_DB_ID/);
  assert.match(html, /'Capture':MY_JOURNALS_ID/);
  assert.match(html, /'Health Assessment & Advice':HEALTH_REPORTS_ID/);
  assert.match(html, /clk\.setAttribute\('data-notion',CAL_CACHE_ID\)/);
  assert.match(html, /jnl\.setAttribute\('data-notion',ROUTES\.Reflection\.id\)/);
});

t('Home reminder and podcast cards open the Befalia Home database', () => {
  assert.match(home, /445eb411ed7a81b6b04ceb61d1f8336a/);
  assert.match(home, /Podcasts to watch/);
  assert.match(home, /action: 'reminder'/);
  assert.match(home, /action: 'watch'/);
  assert.match(home, /\/api\/notion\?home=1/);
});

t('Kitchen, Health and Food expose the matching Notion destination', () => {
  assert.match(kitchen, /444eb411ed7a817c94e7ee190dd14ca2/);
  assert.match(kitchen, /Open Befa’s Kitchen in Notion/);
  assert.match(health, /445eb411ed7a81b6b04ceb61d1f8336a/);
  assert.match(food, /Meals in Notion/);
  assert.match(food, /39eeb411ed7a81b8b7d3ff501f26a72b/);
});

t('area load errors offer a Reload button', () => {
  assert.match(html, /Couldn\\'t load this area right now\. <button class="link-btn" type="button">Reload<\/button>/);
  assert.match(html, /scroll-padding-top:196px/);
});

t('capture classification does not post to Make from the browser', () => {
  assert.match(html, /action:'askClaude'/);
  assert.doesNotMatch(html, /askClaude:async function\(prompt\)\{try\{const r=await fetch\('https:\/\/hook\.eu1\.make\.com/);
});

t('public source holds no OS key or Notion token', () => {
  for (const src of [html, home, kitchen, health, food]) {
    assert.doesNotMatch(src, /ntn_[A-Za-z0-9]/);
    assert.doesNotMatch(src, /secret_[A-Za-z0-9]{20,}/);
  }
});

console.log(n + ' journal tests passed');
