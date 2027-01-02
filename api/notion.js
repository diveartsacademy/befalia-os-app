// Secure Notion proxy for the phone. Holds the Notion token server-side (env var).
// Two protocols:
//   (A) MCP-emulation: { name, args } — mirrors the dashboard's Cowork connector so the SAME dashboard code runs on the phone.
//   (B) Simple actions: { action, ... } — kept for the earlier phone build during transition.
import { requireKey } from './_auth.js';
import socialHandler from './_social-route.js';
import foodHandler from './_food-route.js';
import relateHandler from './_relate-route.js';
import kitchenHandler from './_kitchen-route.js';
import pantryHandler from './_pantry-route.js';
import chatHandler from './_chat-route.js';
import homeHandler from './_home-route.js';
import { notionFetch } from './_notion-fetch.js';

export const config = { maxDuration: 60 };

// The personal social desk, the food log, Relationship Problem Solver,
// Chat Report and Kitchen share this function. Hobby allows 12 functions
// and this app is already at 12, so /api/social, /api/food, /api/relate,
// /api/chat and /api/kitchen are rewrites to here.
export function isSocialRequest(req) {
  const q = (req && req.query) || {};
  if (q.social === '1' || q.social === 1 || q.social === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/social') !== -1 || url.indexOf('social=1') !== -1) return true;
  if (url.indexOf('tiktok-callback') !== -1 || url.indexOf('social-cron') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.social === true);
}

export function isRelateRequest(req) {
  const q = (req && req.query) || {};
  if (q.relate === '1' || q.relate === 1 || q.relate === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/relate') !== -1 || url.indexOf('relate=1') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.relate === true);
}

export function isKitchenRequest(req) {
  const q = (req && req.query) || {};
  if (q.kitchen === '1' || q.kitchen === 1 || q.kitchen === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/kitchen') !== -1 || url.indexOf('kitchen=1') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.kitchen === true);
}

export function isPantryRequest(req) {
  const q = (req && req.query) || {};
  if (q.pantry === '1' || q.pantry === 1 || q.pantry === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/pantry') !== -1 || url.indexOf('pantry=1') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.pantry === true);
}

export function isChatRequest(req) {
  const q = (req && req.query) || {};
  if (q.chat === '1' || q.chat === 1 || q.chat === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/chat') !== -1 || url.indexOf('chat=1') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.chat === true);
}

export function isHomeRequest(req) {
  const q = (req && req.query) || {};
  if (q.home === '1' || q.home === 1 || q.home === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/home') !== -1 || url.indexOf('home=1') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.home === true);
}

export function isFoodRequest(req) {
  const q = (req && req.query) || {};
  if (q.food === '1' || q.food === 1 || q.food === true) return true;
  const url = String((req && req.url) || '');
  if (url.indexOf('/api/food') !== -1 || url.indexOf('food=1') !== -1) return true;
  let body = req && req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = null; } }
  return !!(body && body.food === true);
}

export default async function handler(req, res) {
  if (isSocialRequest(req)) return socialHandler(req, res);
  if (isFoodRequest(req)) return foodHandler(req, res);
  if (isRelateRequest(req)) return relateHandler(req, res);
  if (isChatRequest(req)) return chatHandler(req, res);
  if (isPantryRequest(req)) return pantryHandler(req, res);
  if (isKitchenRequest(req)) return kitchenHandler(req, res);
  if (isHomeRequest(req)) return homeHandler(req, res);
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }
  // This route holds the Notion token for the whole personal OS. Unauthenticated
  // it lets anyone with the URL read and write every page the token can reach.
  if (!requireKey(req, res)) return;
  const token = process.env.NOTION_TOKEN;
  if (!token) { res.status(500).json({ error: 'NOTION_TOKEN env var is not set in Vercel' }); return; }
  const H = { 'Authorization': 'Bearer ' + token, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' };
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

  if (body.action === 'askClaude') {
    const prompt = String(body.prompt || body.msg || '').slice(0, 8000);
    const hook = process.env.MAKE_CHIEF_HOOK || 'https://hook.eu1.make.com/3ga58ebevmcuol8c2jjnahrixxeclp1c';
    try {
      const r = await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sys: "You are Befalia's precise assistant. Follow the instruction in the message exactly. If it asks for JSON, output only valid JSON and nothing else.",
          msg: prompt,
        }),
      });
      const text = r.ok ? await r.text() : '';
      res.status(200).json({ ok: true, text: text || '' });
    } catch (e) {
      res.status(200).json({ ok: true, text: '' });
    }
    return;
  }

  try {
    // ---------- (A) MCP emulation ----------
    if (body.name) {
      const name = body.name, a = body.args || {};
      if (name.indexOf('notion-fetch') !== -1) {
        const text = await fetchPageText(a.id, H);
        res.status(200).json({ text }); return;
      }
      if (name.indexOf('notion-create-pages') !== -1) {
        const parentId = (a.parent && (a.parent.page_id || a.parent.pageId)) || a.parent;
        const out = [];
        for (const p of (a.pages || [])) {
          const title = (p.properties && p.properties.title) || p.title || 'Untitled';
          const r = await notionFetch('https://api.notion.com/v1/pages', { method: 'POST', headers: H, body: JSON.stringify({
            parent: { page_id: parentId },
            properties: { title: { title: [{ text: { content: String(title) } }] } },
            children: (p.__blocks = contentToBlocks(p.content || '')).slice(0, 100)
          }) });
          const d = await r.json();
          if (!r.ok || d.object === 'error') { throw new Error('Notion rejected the page create: ' + (d.message || ('HTTP ' + r.status))); }
          if (p.__blocks.length > 100) await appendBlocks(d.id, p.__blocks.slice(100), H);
          out.push({ id: d.id, url: d.url });
        }
        res.status(200).json({ pages: out }); return;
      }
      if (name.indexOf('notion-update-page') !== -1) {
        const id = a.page_id || a.pageId, cmd = a.command;
        if (cmd === 'update_properties') {
          const title = a.properties && a.properties.title;
          if (title != null) await notionFetch('https://api.notion.com/v1/pages/' + id, { method: 'PATCH', headers: H, body: JSON.stringify({ properties: { title: { title: [{ text: { content: String(title) } }] } } }) });
          res.status(200).json({ ok: true }); return;
        }
        if (cmd === 'replace_content') {
          await clearChildren(id, H);
          await appendBlocks(id, contentToBlocks(a.new_str || a.content || ''), H);
          res.status(200).json({ ok: true }); return;
        }
        // insert_content (start or end). Notion's public API can only append; 'start' entries land at the end for now.
        await appendBlocks(id, contentToBlocks(a.content || ''), H);
        res.status(200).json({ ok: true, note: (a.position && a.position.type === 'start') ? 'appended (api cannot prepend)' : 'appended' }); return;
      }
      if (name.indexOf('list_events') !== -1) { const events = await fetchCalendarCache(a, H); res.status(200).json({ events }); return; }
      res.status(200).json({ ok: true }); return;
    }

    // ---------- (B) simple actions (legacy) ----------
    const { action, pageId, title, text } = body;
    if (action === 'read') { const lines = (await fetchPageText(pageId, H)).replace(/^<content>\n?|\n?<\/content>$/g, '').split('\n').filter(Boolean); res.status(200).json({ lines }); return; }
    if (action === 'childPages') {
      const r = await notionFetch('https://api.notion.com/v1/blocks/' + pageId + '/children?page_size=100', { headers: H });
      const d = await r.json(); if (d.object === 'error') { res.status(400).json({ error: d.message }); return; }
      const pages = (d.results || []).filter(function (b) { return b.type === 'child_page'; }).map(function (b) { return { id: b.id, title: (b.child_page && b.child_page.title) || 'Untitled' }; });
      res.status(200).json({ pages }); return;
    }
    if (action === 'capture') {
      const r = await notionFetch('https://api.notion.com/v1/pages', { method: 'POST', headers: H, body: JSON.stringify({ parent: { page_id: pageId }, properties: { title: { title: [{ text: { content: (title || 'Journal') } }] } }, children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ text: { content: (text || '') } }] } }] }) });
      const d = await r.json(); if (d.object === 'error') { res.status(400).json({ error: d.message }); return; }
      res.status(200).json({ ok: true, url: d.url }); return;
    }
    if (action === 'append') { await appendBlocks(pageId, [{ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ text: { content: (text || '') } }] } }], H); res.status(200).json({ ok: true }); return; }
    res.status(400).json({ error: 'unknown request' });
  } catch (e) { res.status(500).json({ error: String(e) }); }
}

// Calendar cache page (auto-synced by the desktop dashboard). Phone reads it here.
const CAL_CACHE_ID = '3a5eb411ed7a81729e98c62a5e2fb7be';
async function fetchCalendarCache(a, H) {
  try {
    const r = await notionFetch('https://api.notion.com/v1/blocks/' + CAL_CACHE_ID + '/children?page_size=100', { headers: H });
    const d = await r.json();
    if (d.object === 'error') return [];
    const events = [];
    for (const b of (d.results || [])) {
      const t = b.type, node = b[t] || {};
      const s = (node.rich_text || []).map(function (x) { return x.plain_text; }).join('');
      if (!s || s.indexOf('|') === -1) continue;
      const parts = s.split('|');
      if (parts.length < 3) continue;
      const when = parts[0].trim(), kind = (parts[1] || '').trim().toUpperCase(), summary = (parts[2] || '').trim(), link = (parts[3] || '').trim();
      const ev = { summary: summary };
      if (kind === 'DATE') ev.start = { date: when }; else ev.start = { dateTime: when };
      if (link) ev.htmlLink = link;
      events.push(ev);
    }
    const startT = a.startTime ? new Date(a.startTime).getTime() : null;
    const endT = a.endTime ? new Date(a.endTime).getTime() : null;
    let out = events.filter(function (e) {
      const iso = e.start.dateTime || e.start.date; if (!iso) return true;
      const ts = new Date(iso).getTime();
      if (startT != null && ts < startT - 86400000) return false;
      if (endT != null && ts > endT) return false;
      return true;
    });
    out.sort(function (x, y) { return new Date(x.start.dateTime || x.start.date) - new Date(y.start.dateTime || y.start.date); });
    return out.slice(0, a.pageSize || 10);
  } catch (e) { return []; }
}

async function fetchPageText(id, H) {
  // Read every block, not just the first 100, so long journals are not truncated.
  const results = [];
  let cursor = null;
  do {
    const url = 'https://api.notion.com/v1/blocks/' + id + '/children?page_size=100' + (cursor ? '&start_cursor=' + cursor : '');
    const r = await fetch(url, { headers: H });
    const d = await r.json();
    if (!r.ok || d.object === 'error') throw new Error(d.message || ('HTTP ' + r.status));
    for (const b of (d.results || [])) results.push(b);
    cursor = d.has_more ? d.next_cursor : null;
  } while (cursor);
  let out = '<content>\n';
  for (const b of results) {
    const t = b.type, node = b[t] || {};
    if (t === 'child_page') { out += '<page url="https://www.notion.so/' + (b.id || '').replace(/-/g, '') + '">' + ((b.child_page && b.child_page.title) || 'Untitled') + '</page>\n'; continue; }
    // Photos added in Notion (19 Oct 2026: "add images ... in everything"). The
    // file URL Notion gives is signed and expires after about an hour, so it is
    // only ever used straight away by the page that asked.
    if (t === 'image') {
      const src = (node.file && node.file.url) || (node.external && node.external.url) || '';
      const cap = (node.caption || []).map(function (x) { return x.plain_text; }).join('').replace(/[\[\]\n]/g, ' ').trim();
      if (/^https:\/\//.test(src)) out += '![' + cap + '](' + src.replace(/[()\s]/g, function (c) { return '%' + ('0' + c.charCodeAt(0).toString(16).toUpperCase()).slice(-2); }) + ')\n';
      continue;
    }
    const s = (node.rich_text || []).map(function (x) { return x.plain_text; }).join('');
    if (t === 'code') { out += '```' + (node.language || '') + '\n' + s + '\n```\n'; continue; }
    if (!s) continue;
    if (t === 'heading_1') out += '# ' + s + '\n';
    else if (t === 'heading_2' || t === 'heading_3') out += '## ' + s + '\n';
    else if (t === 'bulleted_list_item' || t === 'numbered_list_item') out += '- ' + s + '\n';
    else if (t === 'to_do') out += '- ' + (node.checked ? '[x] ' : '[ ] ') + s + '\n';
    else if (t === 'quote' || t === 'callout') out += '> ' + s + '\n';
    else out += s + '\n';
  }
  out += '</content>';
  return out;
}

function contentToBlocks(content) {
  const lines = String(content || '').split('\n');
  const blocks = []; let i = 0;
  while (i < lines.length) {
    let line = lines[i];
    if (/^```/.test(line.trim())) { // code fence
      const lang = line.trim().replace(/^```/, '').trim(); let code = []; i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { code.push(lines[i]); i++; }
      i++;
      blocks.push({ object: 'block', type: 'code', code: { rich_text: chunkRT(code.join('\n')), language: (lang || 'plain text') } });
      continue;
    }
    if (line.trim() === '') { i++; continue; }
    let type = 'paragraph', txt = line;
    if (/^#\s/.test(line)) { type = 'heading_1'; txt = line.replace(/^#\s/, ''); }
    else if (/^##\s/.test(line)) { type = 'heading_2'; txt = line.replace(/^##\s/, ''); }
    else if (/^[-*]\s/.test(line)) { type = 'bulleted_list_item'; txt = line.replace(/^[-*]\s/, ''); }
    const node = {}; node[type] = { rich_text: chunkRT(txt) };
    blocks.push(Object.assign({ object: 'block', type: type }, node));
    i++;
  }
  return blocks.length ? blocks : [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [] } }];
}
// Notion rich_text has a 2000-char limit per item; chunk long strings.
function chunkRT(s) { s = String(s || ''); const out = []; for (let i = 0; i < s.length; i += 1900) out.push({ text: { content: s.slice(i, i + 1900) } }); return out.length ? out : [{ text: { content: '' } }]; }

async function appendBlocks(id, blocks, H) {
  if (!blocks || !blocks.length) return;
  // Notion accepts at most 100 children per request. Send in batches, and fail loudly
  // if Notion rejects one, so the caller never reports a save that did not happen.
  for (let i = 0; i < blocks.length; i += 100) {
    const batch = blocks.slice(i, i + 100);
    const r = await notionFetch('https://api.notion.com/v1/blocks/' + id + '/children', { method: 'PATCH', headers: H, body: JSON.stringify({ children: batch }) });
    let d = {};
    try { d = await r.json(); } catch (e) { d = {}; }
    if (!r.ok || d.object === 'error') {
      throw new Error('Notion rejected the write: ' + (d.message || ('HTTP ' + r.status)));
    }
  }
}
async function clearChildren(id, H) {
  // Page through every child so a rewrite does not leave the tail behind.
  let cursor = null;
  const ids = [];
  do {
    const url = 'https://api.notion.com/v1/blocks/' + id + '/children?page_size=100' + (cursor ? '&start_cursor=' + cursor : '');
    const r = await fetch(url, { headers: H });
    const d = await r.json();
    if (!r.ok || d.object === 'error') throw new Error('Notion rejected the read: ' + (d.message || ('HTTP ' + r.status)));
    for (const b of (d.results || [])) { if (b.type !== 'child_page') ids.push(b.id); }
    cursor = d.has_more ? d.next_cursor : null;
  } while (cursor);
  for (const bid of ids) { try { await notionFetch('https://api.notion.com/v1/blocks/' + bid, { method: 'DELETE', headers: H }); } catch (e) {} }
}
