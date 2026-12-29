/* Isolated Chat Report preview. Does not talk to Notion or production.
   OS_KEY=preview-key node scripts/chat-preview.mjs
*/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

process.env.OS_KEY = process.env.OS_KEY || 'preview-key';
process.env.NOTION_TOKEN = 'preview-notion';
process.env.CHAT_REPORT_DB_ID = 'dddddddddddddddddddddddddddddddd';
process.env.ANTHROPIC_API_KEY = 'preview-anthropic';

const { default: handler, resetDbCache } = await import('../api/_chat-route.js');
const chat = await import('../api/_chat.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.OS_KEY;
const PORT = Number(process.env.PORT || 4188);
const DB = process.env.CHAT_REPORT_DB_ID;
const PAGE = chat.RELATE_PAGE;

let pages = [];
let blocks = {};
resetDbCache();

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
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBuf.length, 12);
  eocd.writeUInt32LE(local.length + nameBuf.length + comp.length, 16);
  return Buffer.concat([local, nameBuf, comp, central, nameBuf, eocd]);
}

const sample = fs.readFileSync(path.join(root, 'tests/fixtures/whatsapp-situationship.txt'), 'utf8');
const previewDir = '/tmp/befalia-chat-preview';
fs.mkdirSync(previewDir, { recursive: true });
fs.writeFileSync(path.join(previewDir, 'whatsapp-situationship.txt'), sample);
fs.writeFileSync(path.join(previewDir, 'whatsapp-situationship.zip'), zipTxt('WhatsApp Chat with Raka/_chat.txt', sample));

function pageOf(id, props) {
  return { id, url: 'https://www.notion.so/' + id, archived: false, in_trash: false, parent: { database_id: DB }, properties: props };
}

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || 'GET';
  if (u.includes('anthropic')) {
    const body = JSON.parse(init.body);
    const user = String(body.messages[0].content || '');
    if (String(body.system || '').includes('one slice')) {
      return new Response(JSON.stringify({ content: [{ text: JSON.stringify({ notes: 'slice', quotes: [], flags: [], shift: '' }) }] }), { status: 200 });
    }
    const money = /transfer 750/i.test(user);
    const turn = /belum pacaran/i.test(user);
    return new Response(JSON.stringify({ content: [{ text: JSON.stringify({
      title: 'Sayang, but Saturday never got a clock time',
      verdict: 'Raka stays warm at midnight and vague by morning. Befa keeps asking for a Saturday that never becomes a time, then has to set a money boundary he treats as drama.\n\nThe chat is not empty of care. It is empty of follow-through. The line that actually changed the temperature was not the missed call. It was him using “we are not official” to dodge a simple question.',
      line: 'Sayang without a Saturday is a slogan.',
      splitLine: 'Befa counted: 58% her effort, 42% him. Interest is closer than the planning load.',
      split: [{ name: 'Befa', effortPct: 58, interestPct: 54 }, { name: 'Raka', effortPct: 42, interestPct: 46 }],
      yourHalf: 'You asked clean questions — “maybe atau iya?” — then stayed in the maybe. The late “ok” and the chase after midnight kept the loop alive. Your half is not the whole problem. It is the part you can stop feeding.',
      whereYouStand: 'He wants the feeling without the label. New Year “miss talking to you” sits next to “kita kan belum pacaran.” That is a situationship using warmth as a substitute for a plan.',
      whoDidTheWork: 'Befa carried the planning: times, follow-ups, and the boundary on money. Raka supplied maybe, later, and one pickup promise at the end.',
      turningPoint: {
        when: '6 Jan 2026, 23:40',
        who: 'Raka',
        quote: turn ? 'kita kan belum pacaran, jadi jangan ngatur aku' : 'kita kan belum pacaran',
        why: 'She asked what this is. He used the missing label as a shield against being asked for a time.',
      },
      redFlags: money ? [{ kind: 'money', title: 'Asked for money', detail: 'He asked for 750 after a thin week of plans, then called her ribet when she named a limit.', quote: 'bisa transfer 750 dulu? dompetku ketinggalan', who: 'Raka' }, { kind: 'inconsistent', title: 'The cafe photo', detail: 'He said he was alone. The photo had two glasses, then a friend who was “in the toilet.”', quote: 'ini aku di cafe, sendirian kok', who: 'Raka' }] : [],
      people: [
        { name: 'Befa', read: 'You named the gap early and kept offering chances. The strongest version of you in this chat is the money limit and “tulis jamnya.”', quotes: ['maybe atau iya?', 'tulis jamnya. dan jangan minta uang lagi'] },
        { name: 'Raka', read: 'Midnight warmth, daytime delay, and a story that moved when a photo did not match. The pickup line at the end is the first concrete plan, and it arrived only after you stepped back.', quotes: ['nanti aku kabarin', 'kita kan belum pacaran, jadi jangan ngatur aku'] },
      ],
      keepDoing: ['Ask for a clock time', 'Name a money limit once'],
      stopDoing: ['Treat maybe as a yes', 'Translate his silence overnight'],
      trySaying: ['Sabtu jam 7. Ya atau tidak.', 'Aku tidak transfer. Kalau mau ketemu, jemput jam 7.'],
    }) }] }), { status: 200 });
  }
  const body = init.body ? JSON.parse(init.body) : null;
  if (u.includes('/blocks/' + PAGE + '/children') && method === 'GET') {
    return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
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
    const pg = pageOf(id, JSON.parse(JSON.stringify(body.properties)));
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
    if (body.archived) pg.archived = true;
    if (body.properties) Object.assign(pg.properties, JSON.parse(JSON.stringify(body.properties)));
    return new Response(JSON.stringify(pg), { status: 200 });
  }
  return new Response(JSON.stringify({ text: '', results: [] }), { status: 200 });
};

function mime(file) {
  if (file.endsWith('.html')) return 'text/html; charset=utf-8';
  if (file.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (file.endsWith('.css')) return 'text/css; charset=utf-8';
  if (file.endsWith('.json') || file.endsWith('.webmanifest')) return 'application/json';
  if (file.endsWith('.png')) return 'image/png';
  if (file.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (file.endsWith('.zip')) return 'application/zip';
  return 'application/octet-stream';
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({}); }
    });
  });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/tasks' && req.method === 'POST') {
    const body = await readBody(req);
    if (body.action === 'ping') { send(res, req.headers['x-os-key'] === KEY ? 200 : 401, { ok: true }); return; }
    send(res, 200, { ok: true, tasks: [] });
    return;
  }
  if (url.pathname.startsWith('/api/notion') || url.pathname === '/api/chat') {
    if (url.searchParams.get('chat') === '1' || url.pathname === '/api/chat') {
      const body = req.method === 'POST' ? await readBody(req) : null;
      const fake = {
        s: 200, j: null, headers: {},
        setHeader(k, v) { this.headers[k] = v; },
        status(s) { this.s = s; return this; },
        json(j) { this.j = j; send(res, this.s, j); return this; },
      };
      await handler({
        method: req.method,
        headers: req.headers,
        body,
        query: Object.fromEntries(url.searchParams.entries()),
      }, fake);
      return;
    }
    send(res, 200, { ok: true, text: '', cases: [], reports: [] });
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
  console.log('chat preview http://127.0.0.1:' + PORT);
});
