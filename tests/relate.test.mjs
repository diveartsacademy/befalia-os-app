/* Relationship Problem Solver. Run: node tests/relate.test.mjs
   The cases here are invented. None of them are Befa's. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

process.env.OS_KEY = 'os-key';
process.env.NOTION_TOKEN = 'notion-token-test';
process.env.RELATIONSHIP_DB_ID = 'cccccccccccccccccccccccccccccccc';
delete process.env.ANTHROPIC_API_KEY;

const relate = await import('../api/_relate.js');
const { default: handler, resetDbCache } = await import('../api/_relate-route.js');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', n, name); };
const today = relate.witaDate();
const SECRET = 'SECRET_PASTE_the_long_story_about_the_late_reply';

await t('high emotion is the hot set, and the prompts keep facts apart from assumptions', () => {
  assert.equal(relate.emotionIsHigh('Angry'), true);
  assert.equal(relate.emotionIsHigh('Hurt'), true);
  assert.equal(relate.emotionIsHigh('Calm'), false);
  assert.equal(relate.emotionIsHigh('Confused'), false);
  assert.match(relate.EXTRACT_SYSTEM, new RegExp(relate.TEACH.replace(/[.]/g, '\\.')));
  assert.match(relate.EXTRACT_SYSTEM, /Unknown \/ not yet confirmed/);
  assert.match(relate.EXTRACT_SYSTEM, /Never invent/);
  assert.match(relate.EXTRACT_SYSTEM, /assumption is not a fact/i);
  assert.match(relate.CARD_SYSTEM, /communicate better/);
  assert.match(relate.CARD_SYSTEM, /Unknown \/ not yet confirmed/);
  assert.match(relate.CARD_SYSTEM, /Never invent/);
  assert.equal(JSON.stringify(relate.databaseSchema()).includes('What'), false);
  assert.equal(relate.HOOKS.followUp, null);
  assert.equal(relate.HOOKS.draft, null);
  assert.equal(relate.HOOKS.pattern, null);
  assert.equal(relate.HOOKS.decision, null);
});

await t('a sort never leaves mind-reading in facts or an unsaid feeling as their perspective', () => {
  const buckets = relate.normalizeExtract({
    facts: ['He said "I need space"', 'they probably wanted to punish me', 'he is a narcissist', relate.UNKNOWN],
    interpretation: ['The silence means I do not matter'],
    feeling: ['I felt dropped'],
    assumption: [],
    theirs: ['He was tired of me', 'He said "I was tired"', 'attachment style is the cause'],
  });
  assert.deepEqual(buckets.facts.map((x) => x.text), ['He said "I need space"']);
  assert.ok(buckets.assumption.some((x) => x.text === 'they probably wanted to punish me'));
  assert.ok(buckets.assumption.some((x) => x.text === 'He was tired of me'));
  assert.equal(buckets.facts.some((x) => /narciss/i.test(x.text)), false);
  assert.equal(buckets.theirs.some((x) => /attachment/i.test(x.text)), false);
  assert.deepEqual(buckets.theirs.map((x) => x.text), ['He said "I was tired"']);
  const empty = relate.normalizeExtract({ facts: [], theirs: [] });
  assert.deepEqual(empty.theirs.map((x) => x.text), [relate.UNKNOWN]);
  assert.equal(empty.facts.length, 0);
});

await t('their side stays unknown unless they actually said something, and generic advice is dropped', () => {
  const open = relate.normalizeCard({
    issueLine: 'The reply came a day late and I filled the gap',
    issueType: 'Expectation mismatch',
    mySide: 'I wanted a time, not a guess',
    theirSide: 'He was punishing me',
    now: 'communicate better',
    own: 'I will text the time I can talk',
    status: 'Needs conversation',
  }, { theirs: [{ id: 'unknown', text: relate.UNKNOWN }] });
  assert.equal(open.card.theirSide, relate.UNKNOWN);
  assert.equal(open.card.now, '');
  assert.equal(open.generic, true);
  assert.equal(open.issue, 'Expectation mismatch');
  assert.equal(open.card.status, 'Needs conversation');
  const said = relate.normalizeCard({
    issueLine: 'We never named a time',
    theirSide: 'He said "I was tired"',
    now: 'Tomorrow at 18:00 I will ask what time he can talk, and stop at one question',
    status: 'Not a status',
  }, { theirs: [{ id: 'a', text: 'He said "I was tired"' }] });
  assert.equal(said.card.theirSide, 'He said "I was tired"');
  assert.equal(said.card.status, '');
  assert.match(said.card.now, /18:00/);
});

await t('a saved case keeps her buckets, hides the story from the title, and refuses a future day', () => {
  const rec = relate.cleanCase({
    what: SECRET,
    when: today,
    emotion: 'Hurt',
    person: 'Alex',
    personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    circle: 'Love',
    buckets: { facts: [{ id: 'f1', text: 'they probably wanted to punish me' }], theirs: [] },
    mine: { bothered: 'No time was named', why: 'I waited', needed: 'A time' },
    issue: 'Expectation mismatch',
    card: { issue: 'The late reply', theirSide: 'He meant to hurt me', now: 'I will ask once, tomorrow at 18:00', status: 'Unresolved' },
    protocol: { trigger: 'A plan has no time', iWill: 'I ask once', theyWill: 'He names a time or says not tonight' },
  }, today);
  assert.equal(rec.buckets.facts[0].text, 'they probably wanted to punish me');
  assert.equal(rec.card.theirSide, relate.UNKNOWN);
  assert.equal(rec.what, SECRET);
  assert.equal(relate.caseTitle(rec).includes(SECRET), false);
  assert.match(relate.caseTitle(rec), /Alex/);
  assert.match(relate.caseTitle(rec), /The late reply/);
  assert.equal(rec.hooks.followUp, null);
  assert.throws(() => relate.cleanCase({ what: 'x', person: 'Alex', when: '2099-01-01' }, today), /future/);
  assert.throws(() => relate.cleanCase({ what: '', person: 'Alex' }, today), /what happened/);
  assert.throws(() => relate.cleanCase({ what: 'x' }, today), /Who is this/);
  const blocks = relate.blocksFromBody(relate.storedBody(rec));
  const back = blocks.map((b) => ({ type: 'code', code: { rich_text: b.code.rich_text.map((part) => ({ plain_text: part.text.content })) } }));
  assert.equal(relate.textFromBlocks(back), JSON.stringify(relate.storedBody(rec)));
  const long = relate.blocksFromBody({ what: 'z'.repeat(5000) });
  assert.ok(long.length > 2);
  assert.ok(long.every((b) => b.code.rich_text[0].text.content.length <= 1800));
  const joined = relate.textFromBlocks(long.map((b) => ({ type: 'code', code: { rich_text: [{ plain_text: b.code.rich_text[0].text.content }] } })));
  assert.equal(joined, JSON.stringify({ what: 'z'.repeat(5000) }));
});

await t('memory groups one person and the health check counts skip the meter', () => {
  const groups = relate.memoryGroups(
    [{ id: '1', kind: 'Case', person: 'Alex', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', when: '2026-12-01', status: 'Resolved' },
      { id: '2', kind: 'Case', person: 'Alex', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', when: '2026-12-16', status: 'Unresolved' }],
    [{ id: '3', kind: 'Agreement', person: 'Alex', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', active: true, updated: '2026-12-16' }]
  );
  assert.equal(groups.length, 1);
  assert.equal(groups[0].cases[0].id, '2');
  assert.equal(groups[0].agreements.length, 1);
  const rows = [
    { kind: 'Case' }, { kind: 'Agreement' }, { kind: 'Meter', title: 'meter · ' + today + ' · 1 / 20' },
  ];
  assert.deepEqual(relate.counts(rows), { cases: 1, agreements: 1 });
  assert.equal(relate.presentSummary({ id: 'abc', kind: 'Case', title: 'Alex · Case', what: SECRET, body: { what: SECRET } }).what, undefined);
});

const DB = 'cccccccccccccccccccccccccccccccc';
const PAGE = relate.RELATE_PAGE;
let pages, blocks, calls, createdDb;
const pageOf = (id, props, extra) => Object.assign({
  id, url: 'https://www.notion.so/' + id, archived: false, in_trash: false,
  parent: { database_id: DB }, properties: props,
}, extra || {});
function propText(prop) {
  return ((prop && (prop.title || prop.rich_text)) || []).map((x) => x.text.content).join('');
}
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  if (u.includes('anthropic')) {
    const body = JSON.parse(init.body);
    calls.push({ u, method, body, anthropic: true });
    if (body._broken) return new Response('no', { status: 500 });
    const user = body.messages[0].content;
    const system = body.system || '';
    if (system.includes('five lists')) {
      return new Response(JSON.stringify({ content: [{ text: JSON.stringify({
        facts: ['He said "I need space"', 'they probably wanted to punish me'],
        interpretation: ['I decided that meant rejection'],
        feeling: ['I felt dropped'],
        assumption: [],
        theirs: ['He felt nothing', 'He said "I was tired"'],
      }) }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ content: [{ text: JSON.stringify({
      issueLine: 'We never named a time',
      issueType: 'Expectation mismatch',
      mySide: 'I wanted a time',
      theirSide: 'He was punishing me',
      now: 'communicate better',
      own: 'I will ask once at 18:00',
      status: 'Needs conversation',
    }) }] }), { status: 200 });
  }
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ u, method, body });
  if (u.includes('/blocks/' + PAGE + '/children') && method === 'GET') {
    return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
  }
  if (u.endsWith('/databases') && method === 'POST') {
    createdDb++;
    assert.equal(body.parent.page_id, PAGE);
    assert.equal(body.title[0].text.content, 'Relationship Cases');
    assert.equal(JSON.stringify(body.properties).includes('"What"'), false);
    return new Response(JSON.stringify({ id: DB, object: 'database' }), { status: 200 });
  }
  if (u.includes('/databases/' + DB + '/query')) {
    return new Response(JSON.stringify({ results: pages, has_more: false }), { status: 200 });
  }
  const blockList = u.match(/\/blocks\/([^/]+)\/children/);
  if (blockList && method === 'GET') {
    return new Response(JSON.stringify({ results: blocks[blockList[1]] || [], has_more: false }), { status: 200 });
  }
  if (blockList && method === 'PATCH') {
    const id = blockList[1];
    blocks[id] = (blocks[id] || []).concat((body.children || []).map((b, i) => ({
      id: id + 'b' + ((blocks[id] || []).length + i),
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
    const id = (pages.length + 1).toString(16).padStart(32, 'b');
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
    if (!pg) return new Response(JSON.stringify({ object: 'error', code: 'object_not_found', message: 'missing' }), { status: 404 });
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  if (pageGet && method === 'PATCH') {
    const pg = pages.find((p) => p.id === pageGet[1]);
    if (!pg) return new Response(JSON.stringify({ object: 'error', code: 'object_not_found', message: 'missing' }), { status: 404 });
    Object.assign(pg.properties, JSON.parse(JSON.stringify(body.properties)));
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  if (String(init && init.errorMessage || '')) return new Response('no', { status: 500 });
  return new Response('not faked: ' + u, { status: 500 });
};
const run = async (method, body, key = 'os-key', query) => {
  const res = { s: 0, j: null, h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await handler({ method, headers: { 'x-os-key': key }, body, query: query || {} }, res);
  return res;
};
const reset = () => {
  pages = [];
  blocks = {};
  calls = [];
  createdDb = 0;
  process.env.RELATIONSHIP_DB_ID = DB;
  process.env.NOTION_TOKEN = 'notion-token-test';
  process.env.OS_KEY = 'os-key';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.RELATE_DAILY_CAP;
  resetDbCache();
};
const sample = () => ({
  what: SECRET, when: today, emotion: 'Hurt', person: 'Alex', circle: 'Love',
  mine: { bothered: 'No time was named', why: 'I waited', needed: 'A time' },
  card: { issue: 'The late reply', mySide: 'I wanted a time', now: 'I will ask once at 18:00', status: 'Unresolved' },
  protocol: { trigger: 'A plan has no time', iWill: 'I ask once', theyWill: 'He names a time' },
});

await t('no key means no case and no Notion call', async () => {
  reset();
  const r = await run('GET', null, 'nope');
  assert.equal(r.s, 401);
  assert.equal(calls.length, 0);
  assert.equal(r.h['Cache-Control'], 'no-store');
});

await t('the health check is a count and does not create a database or return a story', async () => {
  reset();
  delete process.env.RELATIONSHIP_DB_ID;
  const r0 = await run('GET', null, '', { check: '1' });
  assert.equal(r0.s, 200);
  assert.equal(r0.j.database, false);
  assert.equal(r0.j.cases, 0);
  assert.equal(createdDb, 0);
  process.env.RELATIONSHIP_DB_ID = DB;
  const rec = relate.cleanCase(sample(), today);
  const props = relate.toProperties(rec);
  pages.push(pageOf('secret1', props));
  blocks.secret1 = relate.blocksFromBody(relate.storedBody(rec)).map((b, i) => ({
    id: 'secret1b' + i, type: 'code', code: { rich_text: [{ plain_text: b.code.rich_text[0].text.content }] },
  }));
  const r = await run('GET', null, '', { check: '1' });
  assert.equal(r.j.ok, true);
  assert.equal(r.j.cases, 1);
  assert.equal(r.j.agreements, 0);
  assert.equal(JSON.stringify(r.j).includes(SECRET), false);
  assert.equal(JSON.stringify(r.j).includes('Alex'), false);
  assert.equal(JSON.stringify(r.j).includes('notion-token-test'), false);
});

await t('a list hides the story, and opening one case returns it', async () => {
  reset();
  const saved = await run('POST', { relate: true, action: 'save', record: sample() });
  assert.equal(saved.s, 200, JSON.stringify(saved.j));
  assert.equal(saved.j.record.body.what, SECRET);
  assert.equal(saved.j.record.title.includes(SECRET), false);
  assert.equal(saved.j.agreements.length, 1);
  assert.match(saved.j.agreements[0].title, /agreement/);
  const blockReads = calls.filter((c) => c.method === 'GET' && c.u.includes('/blocks/')).length;
  const list = await run('GET');
  assert.equal(list.s, 200);
  assert.equal(list.j.cases.length, 1);
  assert.equal(JSON.stringify(list.j).includes(SECRET), false);
  assert.equal(calls.filter((c) => c.method === 'GET' && c.u.includes('/blocks/')).length, blockReads);
  const one = await run('GET', null, 'os-key', { id: saved.j.record.id });
  assert.equal(one.j.record.body.what, SECRET);
  assert.equal(one.j.record.body.hooks.draft, null);
});

await t('the first save can create the database once, and a future day writes nothing', async () => {
  reset();
  delete process.env.RELATIONSHIP_DB_ID;
  const r = await run('POST', { relate: true, action: 'save', record: sample() });
  assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(createdDb, 1);
  const again = await run('POST', { relate: true, action: 'save', record: Object.assign(sample(), { person: 'Sam', card: { issue: 'Another', status: 'Unresolved' } }) });
  assert.equal(again.s, 200, JSON.stringify(again.j));
  assert.equal(createdDb, 1);
  const before = pages.length;
  const future = await run('POST', { relate: true, action: 'save', record: Object.assign(sample(), { when: '2099-01-01' }) });
  assert.equal(future.s, 400);
  assert.match(future.j.error, /future/);
  assert.equal(pages.length, before);
  assert.equal(JSON.stringify(future.j).includes(SECRET), false);
});

await t('sorting works without a key, and with a key it does not save or invent their motive', async () => {
  reset();
  const off = await run('POST', { relate: true, action: 'extract', what: SECRET });
  assert.equal(off.s, 200);
  assert.equal(off.j.ai, false);
  assert.equal(calls.length, 0);
  process.env.ANTHROPIC_API_KEY = 'test-key';
  delete process.env.RELATIONSHIP_DB_ID;
  resetDbCache();
  const on = await run('POST', { relate: true, action: 'extract', what: SECRET, emotion: 'Hurt' });
  assert.equal(on.s, 200, JSON.stringify(on.j));
  assert.equal(on.j.ai, true);
  assert.equal(createdDb, 0);
  assert.equal(pages.length, 0);
  assert.deepEqual(on.j.buckets.facts.map((x) => x.text), ['He said "I need space"']);
  assert.ok(on.j.buckets.assumption.some((x) => /punish/.test(x.text)));
  assert.deepEqual(on.j.buckets.theirs.map((x) => x.text), ['He said "I was tired"']);
  const sent = calls.find((c) => c.anthropic);
  assert.match(sent.body.system, /Unknown \/ not yet confirmed/);
  assert.match(sent.body.messages[0].content, new RegExp(SECRET));
  const card = await run('POST', { relate: true, action: 'card', buckets: { facts: [{ text: 'He said "I need space"' }] }, mine: { bothered: 'No time' } });
  assert.equal(card.j.card.theirSide, relate.UNKNOWN);
  assert.equal(card.j.card.now, '');
  assert.equal(card.j.generic, true);
  assert.equal(pages.length, 0);
});

await t('the daily cap stops a third sort and does not send the story again', async () => {
  reset();
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.RELATE_DAILY_CAP = '2';
  const a = await run('POST', { relate: true, action: 'extract', what: 'one' });
  const b = await run('POST', { relate: true, action: 'extract', what: 'two' });
  const before = calls.filter((c) => c.anthropic).length;
  const c = await run('POST', { relate: true, action: 'extract', what: SECRET });
  assert.equal(a.j.ai, true);
  assert.equal(b.j.ai, true);
  assert.equal(c.j.capped, true);
  assert.equal(calls.filter((c0) => c0.anthropic).length, before);
  assert.equal(JSON.stringify(c.j).includes(SECRET), false);
  const list = await run('GET');
  assert.equal(JSON.stringify(list.j).includes('meter ·'), false);
});

await t('status updates a case, and a page outside the database is refused', async () => {
  reset();
  const saved = await run('POST', { relate: true, action: 'save', record: sample() });
  const id = saved.j.record.id;
  const st = await run('POST', { relate: true, action: 'status', id, status: 'Testing solution' });
  assert.equal(st.s, 200, JSON.stringify(st.j));
  assert.equal(st.j.record.status, 'Testing solution');
  assert.equal(st.j.record.body.what, SECRET);
  pages.push(pageOf('dddddddddddddddddddddddddddddddd', relate.toProperties(relate.cleanCase(sample(), today)), { parent: { database_id: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' } }));
  const no = await run('POST', { relate: true, action: 'status', id: 'dddddddddddddddddddddddddddddddd', status: 'Resolved' });
  assert.equal(no.s, 403);
  assert.equal(JSON.stringify(no.j).includes(SECRET), false);
});

await t('a thrown upstream error does not echo the story', async () => {
  reset();
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error(SECRET); };
  const r = await run('POST', { relate: true, action: 'save', record: sample() });
  globalThis.fetch = orig;
  assert.equal(r.s, 502);
  assert.equal(JSON.stringify(r.j).includes(SECRET), false);
  assert.match(r.j.error, /could not be reached/i);
});

await t('the screen, the shell, and the function cap stay on the existing path', () => {
  const panel = fs.readFileSync(new URL('../relate-panel.js', import.meta.url), 'utf8');
  const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const vercel = fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  const route = fs.readFileSync(new URL('../api/_relate-route.js', import.meta.url), 'utf8');
  const pure = fs.readFileSync(new URL('../api/_relate.js', import.meta.url), 'utf8');
  assert.ok(panel.includes(relate.TEACH));
  assert.ok(panel.includes(relate.UNKNOWN));
  assert.ok(panel.includes(relate.SUBTITLE));
  assert.equal(panel.includes('make.com'), false);
  assert.equal(panel.includes('sendPrompt'), false);
  assert.equal(panel.includes('console.'), false);
  assert.match(panel, /#relate-root \.card\{animation:none/);
  assert.match(panel, /#relate-root \.rp-steps li\{font-size:13px/);
  assert.equal(panel.includes("#relate-root .rp-steps li{font-size:11px;color:var(--dim)"), false);
  assert.equal(panel.includes('background:rgba(4,18,29'), false);
  assert.match(panel, /#relate-root \.fld::placeholder\{color:#d5ebf6/);
  assert.equal(route.includes('console.'), false);
  assert.equal(pure.includes('console.'), false);
  assert.equal(/sk-ant-|ntn_|secret_/.test(panel + route + pure), false);
  assert.match(index, /id="people-root"/);
  assert.match(index, /relate-panel\.js/);
  assert.match(index, /people-panel\.js/);
  assert.match(index, /peopleOpen/);
  assert.match(index, /Problem Solver/);
  assert.match(sw, /relate-panel\.js/);
  assert.match(vercel, /\/api\/relate/);
  const routed = fs.readdirSync(new URL('../api/', import.meta.url)).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
  assert.ok(routed.length <= 12, routed.join(', '));
  assert.equal(routed.includes('relate.js'), false);
  const ctx = { window: {}, console, Intl, Date, URL, fetch, Math, JSON, Object, Array, String, encodeURIComponent, Promise };
  ctx.document = { getElementById() { return null; }, createElement() { return {}; }, head: { appendChild() {} } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(panel, ctx);
  assert.equal(ctx.__relateHigh('Angry'), true);
  assert.equal(ctx.__relateHigh('Calm'), false);
  const home = ctx.__relatePreview({
    screen: 'home', loaded: true, loading: false, cases: [{
      id: 'c1', kind: 'Case', person: 'Alex', personId: '', title: 'Alex · The late reply',
      when: '2026-12-16', status: 'Unresolved', what: SECRET,
    }], agreements: [], err: '', msg: '',
  });
  assert.match(home, /Solve a Problem/);
  assert.match(home, /Understand the problem/);
  assert.match(home, /Alex/);
  assert.match(home, /Unresolved/);
  assert.equal(home.includes(SECRET), false);
  const step2 = ctx.__relatePreview({
    screen: 'flow', step: 2, ai: false, saving: false, err: '', generic: false,
    draft: {
      what: 'He replied late', emotion: 'Calm', person: 'Alex', personId: '', circle: 'Love',
      buckets: {
        facts: [{ id: 'f1', text: 'He said "tomorrow"' }],
        interpretation: [{ id: 'i1', text: 'I decided that meant no' }],
        feeling: [], assumption: [{ id: 'a1', text: 'He wanted me to worry' }], theirs: [],
      },
      mine: { bothered: '', why: '', needed: '' }, issue: '', card: relate.emptyCard(),
      protocol: { id: '', trigger: '', iWill: '', theyWill: '', weWillNot: '', overwhelmed: '', resume: '', active: true },
      _new: {},
    },
  });
  assert.match(step2, new RegExp(relate.TEACH.replace(/[.]/g, '\\.')));
  assert.match(step2, /Unknown \/ not yet confirmed/);
  ['facts', 'interpretation', 'feeling', 'assumption', 'theirs'].forEach((key) => {
    assert.match(step2, new RegExp('data-bucket="' + key + '"'));
  });
  const sliceBetween = (html, start, end) => {
    const i = html.indexOf(start);
    const j = html.indexOf(end, i + start.length);
    return html.slice(i, j === -1 ? undefined : j);
  };
  const facts = sliceBetween(step2, 'rp-facts', 'rp-interpretation');
  assert.match(facts, /tomorrow/);
  assert.equal(facts.includes('worry'), false);
  const assumption = sliceBetween(step2, 'rp-assumption', 'rp-theirs');
  assert.match(assumption, /worry/);
  assert.equal(assumption.includes('tomorrow'), false);
  const hot = ctx.__relatePreview({
    screen: 'flow', step: 1, pauseOk: false, err: '', people: [], peopleLoaded: true, notice: [],
    draft: {
      what: 'We argued', emotion: 'Angry', person: 'Alex', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', circle: 'Love',
      buckets: relate.normalizeExtract({}), mine: { bothered: '', why: '', needed: '' }, issue: '',
      card: relate.emptyCard(), protocol: { trigger: '', iWill: '', theyWill: '', weWillNot: '', overwhelmed: '', resume: '' },
      _new: {},
    },
  });
  assert.match(hot, /Pause first/);
  const calm = ctx.__relatePreview({
    screen: 'flow', step: 1, pauseOk: false, err: '', people: [{ id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', name: 'Alex', circle: 'Love' }], peopleLoaded: true, notice: [{ id: 'ag1', active: true, body: { trigger: 'When plans slip', iWill: 'I ask once' } }],
    draft: {
      what: 'We argued', emotion: 'Calm', person: 'Alex', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', circle: 'Love',
      buckets: { facts: [], interpretation: [], feeling: [], assumption: [], theirs: [] },
      mine: { bothered: '', why: '', needed: '' }, issue: '', card: relate.emptyCard(),
      protocol: { trigger: '', iWill: '', theyWill: '', weWillNot: '', overwhelmed: '', resume: '' }, _new: {},
    },
  });
  assert.equal(calm.includes('Pause first'), false);
  assert.match(calm, /When plans slip/);
  assert.match(calm, /Alex/);
  const sides = ctx.__relatePreview({
    screen: 'flow', step: 3, err: '',
    draft: {
      what: 'x', emotion: '', person: 'Alex', buckets: { facts: [], interpretation: [], feeling: [], assumption: [], theirs: [] },
      mine: { bothered: 'The silence', why: '', needed: '' }, issue: 'Boundary', card: relate.emptyCard(),
      protocol: {}, _new: {},
    },
  });
  assert.match(sides, /What specifically bothered me/);
  assert.match(sides, /Unknown \/ not yet confirmed/);
  const card = ctx.__relatePreview({
    screen: 'flow', step: 4, ai: false, generic: false, err: '',
    draft: {
      what: 'x', person: 'Alex', issue: 'Boundary',
      buckets: { facts: [], interpretation: [], feeling: [], assumption: [], theirs: [] },
      mine: { bothered: 'x', why: '', needed: '' },
      card: Object.assign(relate.emptyCard(), { issue: 'The real gap', now: 'I ask once', watch: 'If I send a second text' }),
      protocol: {}, _new: {},
    },
  });
  assert.match(card, /The real issue/);
  assert.match(card, /What I should do now/);
  assert.match(card, /What to watch for/);
  assert.match(card, /Communicate better/);
  const next = ctx.__relatePreview({
    screen: 'flow', step: 5, err: '', notice: [],
    draft: {
      what: 'x', person: 'Alex', buckets: { facts: [], interpretation: [], feeling: [], assumption: [], theirs: [] },
      mine: {}, issue: '', card: relate.emptyCard(),
      protocol: { trigger: 'A plan has no time', iWill: 'I ask once', theyWill: 'He names a time', weWillNot: 'Keep score by text', overwhelmed: 'Say pause', resume: 'After food' },
      _new: {},
    },
  });
  assert.match(next, /IF \(trigger\)/);
  assert.match(next, /I will/);
  assert.match(next, /They will/);
  assert.match(next, /We will not/);
  assert.match(next, /If one person is overwhelmed/);
  assert.match(next, /We resume when/);
  const memory = ctx.__relatePreview({
    screen: 'person', personKey: '|alex', err: '', agEdit: '', personAgreements: [],
    cases: [{ id: 'c1', kind: 'Case', person: 'Alex', personId: '', title: 'Alex · The late reply', when: '2026-12-16', status: 'Needs conversation', what: SECRET }],
    agreements: [], personFocus: { key: '|alex', person: 'Alex', personId: '', circle: 'Love', cases: [{ id: 'c1', kind: 'Case', person: 'Alex', title: 'Alex · The late reply', when: '2026-12-16', status: 'Needs conversation' }], agreements: [] },
  });
  assert.match(memory, /Needs conversation/);
  assert.match(memory, /16 Dec 2026/);
  assert.equal(memory.includes(SECRET), false);
});

await t('a plain notion call is not a relationship write', async () => {
  reset();
  const { default: notion, isRelateRequest, isFoodRequest } = await import('../api/notion.js');
  assert.equal(isRelateRequest({ query: { relate: '1' }, url: '/api/notion?relate=1' }), true);
  assert.equal(isRelateRequest({ query: { food: '1' }, url: '/api/notion?food=1', body: { food: true } }), false);
  assert.equal(isFoodRequest({ query: { relate: '1' }, url: '/api/notion?relate=1', body: { relate: true } }), false);
  const before = pages.length;
  const plain = { s: 0, j: null, h: {}, setHeader() {}, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } };
  await notion({
    method: 'POST', headers: { 'x-os-key': 'os-key' }, query: {}, url: '/api/notion',
    body: { action: 'save', record: sample() },
  }, plain);
  assert.equal(plain.s, 400);
  assert.equal(pages.length, before);
});

console.log(n + ' relate tests passed');
