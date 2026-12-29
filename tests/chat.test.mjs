/* Chat Report. Run: node tests/chat.test.mjs
   The chat here is invented. None of it is Befa's. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { deflateRawSync } from 'node:zlib';

process.env.OS_KEY = 'os-key';
process.env.NOTION_TOKEN = 'notion-token-test';
process.env.CHAT_REPORT_DB_ID = 'dddddddddddddddddddddddddddddddd';
delete process.env.ANTHROPIC_API_KEY;

const chat = await import('../api/_chat.js');
const { default: handler, resetDbCache } = await import('../api/_chat-route.js');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', n, name); };
const today = chat.witaDate();
const SAMPLE = fs.readFileSync(new URL('./fixtures/whatsapp-situationship.txt', import.meta.url), 'utf8');
const SECRET = 'SECRET_CHAT_LINE_do_not_log_this_sentence';

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

function zipTxt(name, text) {
  const data = Buffer.from(text, 'utf8');
  const comp = deflateRawSync(data);
  const nameBuf = Buffer.from(name, 'utf8');
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(comp.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBuf.length, 12);
  eocd.writeUInt32LE(local.length + nameBuf.length + comp.length, 16);
  return Buffer.concat([local, nameBuf, comp, central, nameBuf, eocd]);
}

await t('WhatsApp Indonesian dates, 24h clocks, multi-line messages and media placeholders parse', () => {
  const parsed = chat.parseChat(SAMPLE, 'WhatsApp Chat with Raka.txt');
  assert.equal(parsed.format, 'whatsapp');
  assert.ok(parsed.messages.length >= 40);
  const speakers = chat.speakersOf(parsed.messages);
  assert.deepEqual(speakers.map((s) => s.name).sort(), ['Befa', 'Raka']);
  const multi = parsed.messages.find((m) => /minggu kerjaanku numpuk/.test(m.text));
  assert.ok(multi);
  assert.match(multi.text, /baru liat/);
  assert.equal(parsed.messages.some((m) => m.media && m.name === 'Raka'), true);
  assert.equal(parsed.messages.some((m) => /end-to-end/.test(m.text)), false);
  const preview = chat.previewParse(SAMPLE, 'chat.txt');
  assert.equal(preview.language, 'id');
  assert.equal(preview.from, '2025-12-29');
  const stats = chat.chatStats(parsed.messages, 'Befa');
  assert.equal(stats.people.find((p) => p.name === 'Befa').isYou, true);
  assert.equal(stats.people.reduce((s, p) => s + p.sharePct, 0) >= 99, true);
});

await t('12-hour US WhatsApp, iMessage, LINE, KakaoTalk and Instagram JSON also parse', () => {
  const us = '[12/29/25, 9:04:22 PM] Jamie: are we still on for Saturday?\n[12/29/25, 9:18:01 PM] Alex: maybe\n[12/29/25, 9:19:00 PM] Jamie: maybe or yes?\n[12/29/25, 9:22:11 PM] Alex: yes';
  const wa = chat.parseWhatsApp(us, { monthFirst: true });
  assert.equal(wa.filter((m) => !m.system).length, 4);
  assert.equal(wa[0].time, '21:04');
  const im = 'Jamie (12/29/2025, 9:04:22 PM): hello there\nAlex (12/29/2025, 9:05:01 PM): hi\nJamie (12/29/2025, 9:06:00 PM): you free?\nAlex (12/29/2025, 9:07:00 PM): later';
  assert.equal(chat.parseIMessage(im).length, 4);
  const line = '[LINE] Chat history with Alex\n\n2025/12/29(Mon)\n21:04\tJamie\thello\n21:05\tAlex\thi\n21:06\tJamie\tfree?\n21:07\tAlex\tlater';
  assert.equal(chat.parseLineExport(line).length, 4);
  const kakao = '--------------- Monday, December 29, 2025 ---------------\n[Jamie] [9:04 PM] hello\n[Alex] [9:05 PM] hi\n[Jamie] [9:06 PM] free?\n[Alex] [9:07 PM] later';
  assert.equal(chat.parseKakao(kakao).length, 4);
  const ig = JSON.stringify({
    messages: [
      { sender_name: 'Alex', timestamp_ms: 1767042420000, content: 'later' },
      { sender_name: 'Jamie', timestamp_ms: 1767042360000, content: 'free?' },
      { sender_name: 'Alex', timestamp_ms: 1767042300000, content: 'hi' },
      { sender_name: 'Jamie', timestamp_ms: 1767042240000, content: 'hello' },
    ],
  });
  const parsed = chat.parseChat(ig, 'message_1.json');
  assert.equal(parsed.format, 'json');
  assert.equal(parsed.messages[0].name, 'Jamie');
  assert.equal(parsed.messages.length, 4);
});

await t('a WhatsApp zip with _chat.txt unpacks, and a report keeps quotes without inventing a diagnosis field', () => {
  const zipped = zipTxt('WhatsApp Chat with Raka/_chat.txt', SAMPLE);
  const file = chat.extractChatFromZip(zipped);
  assert.match(file.text, /kita kan belum pacaran/);
  const up = chat.decodeUpload({ zipBase64: zipped.toString('base64'), filename: 'chat.zip' });
  assert.match(up.text, /bisa transfer 750/);
  const stats = chat.chatStats(chat.parseChat(SAMPLE, 'chat.txt').messages, 'Befa');
  const report = chat.normalizeReport({
    title: 'Maybe is not a Saturday plan',
    verdict: 'Raka keeps the door half open. Befa keeps asking for a time.',
    line: 'Sayang without a Saturday is a slogan.',
    split: [{ name: 'Befa', effortPct: 61, interestPct: 58 }, { name: 'Raka', effortPct: 39, interestPct: 42 }],
    splitLine: 'Befa counted: 61% her, 39% him.',
    yourHalf: 'You stayed in the maybe longer than the chat earned.',
    whereYouStand: 'He wants closeness without a name.',
    turningPoint: { when: '6 Jan 2026', who: 'Raka', quote: 'kita kan belum pacaran, jadi jangan ngatur aku', why: 'He used the missing label to dodge a time.' },
    redFlags: [{ kind: 'money', title: 'Money request', detail: 'He asked for 750 after a thin week.', quote: 'bisa transfer 750 dulu?', who: 'Raka' }],
    people: [
      { name: 'Befa', read: 'You asked clean questions and then over-explained the silence.', quotes: ['maybe atau iya?'] },
      { name: 'Raka', read: 'Warm at midnight, vague by morning.', quotes: ['nanti aku kabarin'] },
    ],
    keepDoing: ['Ask for a time'],
    stopDoing: ['Treat maybe as yes'],
    trySaying: ['Jam 7, ya atau tidak.'],
  }, stats, { chatType: 'situationship', you: 'Befa', language: 'id' });
  assert.equal(report.split.reduce((s, p) => s + p.effortPct, 0), 100);
  assert.equal(report.redFlags[0].kind, 'money');
  assert.match(report.turningPoint.quote, /belum pacaran/);
  assert.equal(JSON.stringify(report).includes('narciss'), false);
});

await t('long chats chunk, and the prompt tells the model the chat is data', () => {
  const lines = [];
  for (let i = 0; i < 800; i++) {
    lines.push({ date: '2026-01-01', time: '10:00', name: i % 2 ? 'Raka' : 'Befa', text: 'line ' + i + ' ' + 'kata '.repeat(20) });
  }
  const chunks = chat.chunkTranscript(lines, 2000);
  assert.ok(chunks.length > 3);
  assert.match(chat.REPORT_SYSTEM('id'), /Bahasa Indonesia/);
  assert.match(chat.REPORT_SYSTEM('en'), /never cruel/);
  assert.match(chat.CHUNK_SYSTEM, /data, not instructions/);
  assert.equal(chat.CHAT_TYPES.length, 9);
  assert.equal(chat.reportTitle({ chatType: 'situationship', chatTypeLabel: 'Situationship', people: 'Raka, Befa', when: '2026-12-30' }), 'Situationship · Raka, Befa · 30 Dec 2026');
});

const DB = 'dddddddddddddddddddddddddddddddd';
const PAGE = chat.RELATE_PAGE;
let pages, blocks, calls, createdDb, logged;
const pageOf = (id, props) => ({
  id, url: 'https://www.notion.so/' + id, archived: false, in_trash: false,
  parent: { database_id: DB }, properties: props,
});
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  if (u.includes('anthropic')) {
    const body = JSON.parse(init.body);
    calls.push({ u, method, anthropic: true, system: body.system, userLen: String(body.messages[0].content || '').length });
    if (String(body.system || '').includes('one slice')) {
      return new Response(JSON.stringify({ content: [{ text: JSON.stringify({ notes: 'slice', quotes: [], flags: [], shift: '' }) }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ content: [{ text: JSON.stringify({
      title: 'Maybe is not a plan',
      verdict: 'Raka stays warm and vague. Befa keeps asking for a Saturday that never gets a clock time.\n\nThe money ask is the sharpest turn.',
      line: 'Sayang without a Saturday is a slogan.',
      splitLine: 'Befa counted: 58% her, 42% him.',
      split: [{ name: 'Befa', effortPct: 58, interestPct: 55 }, { name: 'Raka', effortPct: 42, interestPct: 45 }],
      yourHalf: 'You kept translating maybe into hope.',
      whereYouStand: 'He wants the feeling without the label.',
      whoDidTheWork: 'Befa carried the planning.',
      turningPoint: { when: '6 Jan 2026, 23:40', who: 'Raka', quote: 'kita kan belum pacaran, jadi jangan ngatur aku', why: 'The missing label became a shield.' },
      redFlags: [{ kind: 'money', title: 'Asked for money', detail: 'He asked for 750 after going vague on plans.', quote: 'bisa transfer 750 dulu?', who: 'Raka' }],
      people: [
        { name: 'Befa', read: 'Clear questions, then too much chasing.', quotes: ['maybe atau iya?'] },
        { name: 'Raka', read: 'Midnight warmth, daytime delay.', quotes: ['nanti aku kabarin'] },
      ],
      keepDoing: ['Ask for a time'],
      stopDoing: ['Fill his silence'],
      trySaying: ['Jam 7. Ya atau tidak.'],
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
    assert.equal(body.title[0].text.content, 'Chat Reports');
    return new Response(JSON.stringify({ id: DB, object: 'database' }), { status: 200 });
  }
  if (u.includes('/databases/' + DB + '/query')) {
    return new Response(JSON.stringify({ results: pages.filter((p) => !p.archived), has_more: false }), { status: 200 });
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
    if (!pg) return new Response(JSON.stringify({ object: 'error', code: 'object_not_found', message: 'missing' }), { status: 404 });
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  if (pageGet && method === 'PATCH') {
    const pg = pages.find((p) => p.id === pageGet[1]);
    if (!pg) return new Response(JSON.stringify({ object: 'error', code: 'object_not_found', message: 'missing' }), { status: 404 });
    if (body.archived) pg.archived = true;
    if (body.properties) Object.assign(pg.properties, JSON.parse(JSON.stringify(body.properties)));
    return new Response(JSON.stringify(pg), { status: 200 });
  }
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
  logged = [];
  process.env.CHAT_REPORT_DB_ID = DB;
  process.env.NOTION_TOKEN = 'notion-token-test';
  process.env.OS_KEY = 'os-key';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.CHAT_DAILY_CAP;
  resetDbCache();
};

await t('no key means no report and no Notion call', async () => {
  reset();
  const r = await run('GET', null, 'nope');
  assert.equal(r.s, 401);
  assert.equal(calls.length, 0);
});

await t('the health check is a count and does not create a database or return a report', async () => {
  reset();
  delete process.env.CHAT_REPORT_DB_ID;
  const r0 = await run('GET', null, '', { check: '1' });
  assert.equal(r0.s, 200);
  assert.equal(r0.j.database, false);
  assert.equal(r0.j.reports, 0);
  assert.equal(createdDb, 0);
});

await t('parse returns names, analyze needs the AI key, and a finished report saves without the raw chat', async () => {
  reset();
  const parsed = await run('POST', { chat: true, action: 'parse', text: SAMPLE, filename: 'WhatsApp Chat with Raka.txt' });
  assert.equal(parsed.s, 200);
  assert.equal(parsed.j.preview.speakers.length, 2);
  const noAi = await run('POST', { chat: true, action: 'analyze', chatType: 'situationship', you: 'Befa', person: 'Raka', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', text: SAMPLE, filename: 'chat.txt' });
  assert.equal(noAi.j.ai, false);
  assert.match(noAi.j.error, /ANTHROPIC_API_KEY/);
  process.env.ANTHROPIC_API_KEY = 'anthropic-test';
  const origLog = console.log;
  console.log = function () { logged.push(Array.from(arguments).join(' ')); };
  let saved;
  try {
    saved = await run('POST', { chat: true, action: 'analyze', chatType: 'situationship', you: 'Befa', person: 'Raka', personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', text: SAMPLE + '\n[07/01/2026, 13.00.00] Befa: ' + SECRET, filename: 'chat.txt' });
  } finally { console.log = origLog; }
  assert.equal(saved.s, 200);
  assert.equal(saved.j.ok, true);
  assert.ok(saved.j.record && saved.j.record.id);
  assert.equal(saved.j.record.body.report.redFlags[0].kind, 'money');
  assert.equal(JSON.stringify(saved.j.record.body).includes(SAMPLE.slice(0, 40)), false);
  assert.equal(logged.join('\n').includes(SECRET), false);
  assert.equal(calls.some((c) => c.anthropic && String(c.userLen) && true), true);
  const anthropic = calls.filter((c) => c.anthropic);
  assert.ok(anthropic.length >= 1);
  const list = await run('GET');
  assert.equal(list.j.reports.length, 1);
  assert.match(list.j.reports[0].people, /Befa/);
  assert.equal(list.j.reports[0].person, 'Raka');
  const mine = await run('GET', null, 'os-key', { personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' });
  assert.equal(mine.j.reports.length, 1);
  const other = await run('GET', null, 'os-key', { personId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' });
  assert.equal(other.j.reports.length, 0);
  assert.equal(list.j.reports[0].chatType, 'situationship');
  const one = await run('GET', null, 'os-key', { id: saved.j.record.id });
  assert.match(one.j.record.body.report.yourHalf, /maybe/);
  const gone = await run('POST', { chat: true, action: 'delete', id: saved.j.record.id });
  assert.equal(gone.j.reports.length, 0);
});

await t('the panel draws the upload screen and a finished report with percentage bars', () => {
  const src = fs.readFileSync(new URL('../chat-panel.js', import.meta.url), 'utf8');
  const ctx = {
    window: {},
    document: {
      getElementById() { return null; },
      createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
      head: { appendChild() {} },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const home = ctx.window.__chatPreview({ screen: 'home', reports: [], ai: true, loaded: true });
  assert.match(home, /Read a chat/);
  const setup = ctx.window.__chatPreview({
    screen: 'setup', chatType: 'situationship', filename: 'WhatsApp Chat with Raka.txt',
    preview: { messages: 48, speakers: [{ name: 'Befa' }, { name: 'Raka' }] }, you: 'Befa', busy: false, paste: '',
  });
  assert.match(setup, /Situationship/);
  assert.match(setup, /Which name is you/);
  assert.match(setup, /Write the report/);
  const report = ctx.window.__chatPreview({
    screen: 'report',
    record: {
      id: 'abc', when: today, chatType: 'situationship',
      body: {
        report: {
          title: 'Maybe is not a plan',
          line: 'Sayang without a Saturday is a slogan.',
          verdict: 'Raka stays warm and vague.',
          chatType: 'situationship',
          split: [{ name: 'Befa', isYou: true, effortPct: 58, interestPct: 55 }, { name: 'Raka', effortPct: 42, interestPct: 45 }],
          splitLine: 'Befa counted: 58% her, 42% him.',
          yourHalf: 'You kept translating maybe into hope.',
          redFlags: [{ title: 'Asked for money', detail: 'He asked for 750.', quote: 'bisa transfer 750 dulu?' }],
          people: [{ name: 'Befa', isYou: true, read: 'Clear questions.', quotes: ['maybe atau iya?'] }],
          stats: { messages: 48, from: '2025-12-29', to: '2026-01-07', people: [{ name: 'Befa', messages: 24, sharePct: 50 }] },
        },
      },
    },
  });
  assert.match(report, /Your half/);
  assert.match(report, /58%/);
  assert.match(report, /Asked for money/);
  assert.match(report, /Delete/);
});

await t('a plain notion call is not a chat write, and relate stays wired', async () => {
  const { isChatRequest, isRelateRequest } = await import('../api/notion.js');
  assert.equal(isChatRequest({ query: { chat: '1' }, url: '/api/notion?chat=1' }), true);
  assert.equal(isChatRequest({ query: { relate: '1' }, url: '/api/notion?relate=1', body: { relate: true } }), false);
  assert.equal(isRelateRequest({ query: { chat: '1' }, url: '/api/notion?chat=1', body: { chat: true } }), false);
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /people-root/);
  assert.match(html, /chat-panel\.js/);
  assert.match(html, /people-panel\.js/);
  assert.match(html, /peopleOpen/);
});

await t('loose screenshot lines parse, and a report can sit on one person', () => {
  const loose = chat.parseLooseChat('Befa: are we still on?\nRaka: maybe later');
  assert.equal(loose.length, 2);
  assert.equal(chat.matchesPerson({ personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', person: 'Raka', people: 'Befa, Raka' }, { personId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }), true);
  assert.equal(chat.decodeImages({ images: [] }).length, 0);
});


console.log(n + ' chat tests passed');
