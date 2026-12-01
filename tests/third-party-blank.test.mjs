// Open third-party buys stay visible at any age. Other old or undated blank
// Status Produksi lines stay on All under "Status belum diisi".
// Catalog rows and item strings here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { build } from '../api/_sd-business.js';
import { feed as base, products } from './fixture-feed.mjs';

const SD = globalThis.SDOverview;

const NOW = new Date('2026-12-01T02:00:00Z');
const LINK = 'https://example.com/supplier';
const MOLCHANOVS = 'Molchanovs Core Silicone Monofin - The first freediving-specific silicone monofin. Variasi: PINK,37-38';
const KOSTUM = 'KOSTUM MERMAID AQUATA Adult Pink';
const MAHINA = 'Mahina Mermaid Fin / Ekor Mermaid / Kailani';
const C = (v) => ({ d: String(v), v });
const row = (row_no, o) => ({ row_no, cells: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, C(v)])) });

const catalog = [
  { sku: 'SDT-SUP-PINK', product: 'Supplier Fin - Pink', sourceCategory: '3rd party', store: 'Ocean King', link: LINK },
  { sku: 'SDT-HB', product: 'Headband - Noctara', sourceCategory: 'SDT PRODUCTION', store: 'Workshop', link: '' }
];

function shopeeFeed(extra, opts) {
  const f = JSON.parse(JSON.stringify(base));
  f.catalog = catalog;
  f.work = [];
  f.tabs['SHOPEE - OL'] = [
    row(2, { B: 'No Pesanan', C: 'Name', D: 'Invoice Date', F: 'Status Produksi', I: '1. Item / Description', J: 'Qty' }),
    row(3, { A: 'Status Payment' })
  ].concat(extra);
  if (opts && opts.shipped) f.shipped = opts.shipped;
  if (opts && opts.marks) f.marks = (f.marks || []).concat(opts.marks);
  return f;
}
function shop(rowNo, invoice, item, status, date, pay) {
  const o = { B: invoice, C: 'Buyer', I: item, J: 1 };
  if (pay !== undefined) o.A = pay;
  if (date !== undefined) o.D = date;
  if (status) o.F = status;
  return row(rowNo, o);
}

const extra = [
  shop(40, 'SHP-STATUS-OLD', 'Supplier weight belt', 'Order from 3rd Party', '2026-08-01', ''),
  shop(41, 'SHP-CAT-OLD', 'Supplier Fin - Pink', '', '2026-08-01', true),
  shop(42, 'SHP-MOL-NULL', MOLCHANOVS, '', '', ''),
  shop(43, 'SHP-MOL-OLD', MOLCHANOVS, '', '2026-08-01', true),
  shop(44, 'SHP-KOSTUM', KOSTUM, '', '2026-08-01', true),
  shop(45, 'SHP-MAHINA', MAHINA, '', '', true),
  shop(46, 'SHP-RECENT', 'Headband - Noctara', '', '2026-11-20', true),
  shop(47, 'SHP-DONE', MOLCHANOVS, 'DONE', '2026-08-01', true),
  shop(48, 'SHP-SHIP', 'Supplier weight belt', 'Order from 3rd Party', '2026-08-01', true),
  shop(49, 'SHP-ORDERED', 'Supplier weight belt', 'Ordered', '2026-08-01', true),
  shop(50, 'SHP-PAY', 'Headband - Noctara', 'Ready Stock', '2026-11-01', ''),
  shop(51, 'SHP-ALIAS', 'Supplier weight belt', 'ordering from 3rdparty', '2026-06-01', true),
  shop(52, 'SHP-PACKED', MOLCHANOVS, '', '2026-08-01', true)
];

const out = build(shopeeFeed(extra, {
  shipped: [{ id: 9, src: 'SHOPEE - OL', invoice: 'SHP-SHIP', at: '2026-11-30T00:00:00Z', by: 'Befa', customer: 'Buyer', lines: 1, byHand: 0 }],
  marks: [{ id: 81, click_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', src: 'SHOPEE - OL', invoice: 'SHP-PACKED', slot: 1, row: 52,
    at: '2026-11-30T00:00:00Z', by: 'Befa', via: 'seadiva', write: 'waiting_bridge' }]
}), products, NOW);

const order = (inv) => out.orders.find((o) => o.invoice === inv);
const buy = (inv) => out.work.items.buy.filter((x) => x.invoice === inv);

test('the foreign-brand check is the leading Latin token, not a long brand list', () => {
  assert.equal(SD.STATUS_BLANK_TITLE, 'Status belum diisi');
  assert.equal(SD.foreignBrand(MOLCHANOVS, []), true);
  assert.equal(SD.foreignBrand(MOLCHANOVS, ['Molchanovs Training Fin']), false, 'a token already in a catalog name is not a new brand');
  for (const title of [
    KOSTUM, MAHINA, 'KOSTUM MERMAID MYTHIC', 'KOSTUM MERMAID VALENTINE',
    'Timah pemberat diving', 'Manta dive Weight 1 KG', 'Starfish Arm Cuff',
    'Kerang shell', 'Sabuk Pinggang dive weight', 'Sea Star Hair Pins', 'Headband - Noctara'
  ]) {
    assert.equal(SD.foreignBrand(title, []), false, title);
  }
});

test('Order from 3rd Party older than 45 days stays in Ready to Buy', () => {
  assert.ok(order('SHP-STATUS-OLD'));
  assert.notEqual(order('SHP-STATUS-OLD').stage, 'old_no_status');
  assert.equal(order('SHP-STATUS-OLD').days > 45, true);
  assert.equal(buy('SHP-STATUS-OLD').length, 1);
  assert.equal(buy('SHP-STATUS-OLD')[0].reason, 'status');
  assert.equal(buy('SHP-ALIAS').length, 1, 'ordering from 3rdparty stays an alias of third_todo');
});

test('a blank line matched to sourceCategory 3rd party stays in Ready to Buy when old', () => {
  const o = order('SHP-CAT-OLD');
  assert.ok(o);
  assert.notEqual(o.stage, 'old_no_status');
  assert.equal(o.lines[0].thirdParty, true);
  assert.equal(o.lines[0].foreignBrand, false);
  assert.equal(buy('SHP-CAT-OLD').length, 1);
  assert.equal(buy('SHP-CAT-OLD')[0].reason, 'source');
  assert.equal(buy('SHP-CAT-OLD')[0].originUrl, LINK);
});

test('Molchanovs with no catalog match is Ready to Buy when the date is missing or older than 45 days', () => {
  for (const inv of ['SHP-MOL-NULL', 'SHP-MOL-OLD']) {
    const o = order(inv);
    assert.ok(o, inv);
    assert.notEqual(o.stage, 'old_no_status', inv);
    assert.equal(o.lines[0].foreignBrand, true, inv);
    assert.equal(buy(inv).length, 1, inv);
    assert.equal(buy(inv)[0].reason, 'brand', inv);
  }
  assert.equal(order('SHP-MOL-NULL').days, null);
  assert.equal(order('SHP-MOL-OLD').days > 45, true);
});

test('an unmatched in-house title is not third-party and stays under Status belum diisi', () => {
  for (const inv of ['SHP-KOSTUM', 'SHP-MAHINA']) {
    const o = order(inv);
    assert.equal(o.stage, 'old_no_status', inv);
    assert.equal(o.lines[0].thirdParty, false, inv);
    assert.equal(o.lines[0].foreignBrand, false, inv);
    assert.equal(buy(inv).length, 0, inv);
    assert.ok(out.blankStatus.some((x) => x.invoice === inv), inv);
  }
  assert.equal(order('SHP-MAHINA').days, null);
  assert.equal(out.counts.all, out.orders.length, 'All still counts these orders');
  assert.ok(out.orders.some((o) => o.invoice === 'SHP-KOSTUM'));
  assert.equal(out.statusBlankTitle, 'Status belum diisi');
});

test('a recent blank in-house line stays on the not-set path', () => {
  const o = order('SHP-RECENT');
  assert.equal(o.stage, 'not_set');
  assert.equal(o.days <= 45 && o.days >= 1, true);
  assert.equal(buy('SHP-RECENT').length, 0);
  assert.equal(out.blankStatus.some((x) => x.invoice === 'SHP-RECENT'), false);
});

test('DONE or shipped third-party lines stay out of Ready to Buy', () => {
  assert.equal(order('SHP-DONE'), undefined);
  assert.equal(buy('SHP-DONE').length, 0);
  assert.equal(order('SHP-SHIP'), undefined);
  assert.equal(buy('SHP-SHIP').length, 0);
  assert.equal(buy('SHP-PACKED').length, 0, 'a packed third-party line is not still to buy');
  assert.equal(buy('SHP-ORDERED').length, 0);
  assert.ok(out.work.items.ordered.some((x) => x.invoice === 'SHP-ORDERED'));
});

test('a Shopee row with a blank payment cell still counts as paid', () => {
  const o = order('SHP-PAY');
  assert.equal(o.pay, 'paid');
  assert.equal(o.payText, '');
  assert.equal(order('SHP-MOL-NULL').pay, 'paid');
});

test('the warning section title is exactly Status belum diisi', () => {
  const document = {
    getElementById() { return null; },
    addEventListener() {},
    createElement() { return {}; },
    head: { appendChild() {} }
  };
  const ctx = { window: {}, document, console, Intl, Date, setTimeout, clearTimeout };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../business-panel.js', import.meta.url), 'utf8'), ctx);
  const html = ctx.window.__bizBlankStatus(out.orders);
  assert.match(html, /<h4>Status belum diisi<\/h4>/);
  assert.equal(html.includes('SHP-KOSTUM'), true);
  assert.equal(html.includes('SHP-MAHINA'), true);
  assert.equal(html.includes('SHP-MOL-NULL'), false);
  assert.equal(html.includes('SHP-RECENT'), false);
  assert.equal(html.includes('SHP-STATUS-OLD'), false);
});

/* Overview copy: same routing, so the Sea Diva page can draw the same lines. */
function overview() {
  const rows = [
    row(2, { A: 'Status Payment', B: 'No Pesanan', C: 'Name', D: 'Invoice Date', F: 'Status Produksi', I: '1. Item / Description' }),
    shop(40, 'OV-STATUS', 'Supplier weight belt', 'Order from 3rd Party', '2026-08-01', ''),
    shop(41, 'OV-ORDERED', 'Supplier weight belt', 'Ordered', '2026-08-01', ''),
    shop(42, 'OV-CAT', 'Supplier Fin - Pink', '', '2026-01-01', ''),
    shop(43, 'OV-MOL', MOLCHANOVS, '', '', ''),
    shop(44, 'OV-KOSTUM', KOSTUM, '', '2026-08-01', ''),
    shop(45, 'OV-UNDATED', 'KOSTUM MERMAID MYTHIC', '', '', ''),
    shop(46, 'OV-RECENT', 'Headband - Noctara', '', '2026-11-20', ''),
    shop(47, 'OV-DONE', MOLCHANOVS, 'DONE', '2026-08-01', ''),
    shop(48, 'OV-PAY', 'Headband - Noctara', 'Ready Stock', '2026-11-01', '')
  ];
  return SD.build({
    now: new Date(2026, 11, 1),
    tabs: {
      'SHOPEE - OL': rows,
      'MANUAL (IG & WA) - OL': [],
      'SHOPIFY-OL': [],
      'TOKOPEDIA/TIKTOK shop -OL': []
    },
    links: [{ product: 'Supplier Fin - Pink', store_1: 'Ocean King', link_1: LINK, sourceCategory: '3rd party' }]
  });
}

test('overview: third-party lines land in the third-party lane, not only notSetOlder', () => {
  const view = overview();
  const todo = view.third.todo.map((l) => l.invoice);
  assert.ok(todo.includes('OV-STATUS'));
  assert.ok(todo.includes('OV-CAT'));
  assert.ok(todo.includes('OV-MOL'));
  assert.equal(todo.includes('OV-ORDERED'), false);
  assert.deepEqual(view.third.ordered.map((l) => l.invoice), ['OV-ORDERED']);
  assert.equal(view.statusBlank.some((l) => l.invoice === 'OV-MOL'), false);
  assert.equal(view.notSet.some((l) => l.invoice === 'OV-MOL'), false);
  assert.equal(view.third.todo.some((l) => l.invoice === 'OV-DONE'), false);
  const cat = view.third.todo.find((l) => l.invoice === 'OV-CAT');
  assert.equal(cat.buy && cat.buy.url, LINK);
  const mol = view.third.todo.find((l) => l.invoice === 'OV-MOL');
  assert.equal(mol.days, null);
});

test('overview: old and undated blank lines that are not third-party are in Status belum diisi', () => {
  const view = overview();
  assert.equal(view.statusBlankTitle, 'Status belum diisi');
  const blank = view.statusBlank.map((l) => l.invoice).sort();
  assert.deepEqual(blank, ['OV-KOSTUM', 'OV-UNDATED']);
  assert.equal(view.notSetOlder, view.statusBlank.length);
  assert.equal(view.notSet.some((l) => l.invoice === 'OV-KOSTUM'), false);
  const recent = view.notSet.find((l) => l.invoice === 'OV-RECENT');
  assert.ok(recent);
  assert.equal(recent.days <= 45 && recent.days >= 1, true);
  assert.equal(view.statusBlank.some((l) => l.invoice === 'OV-RECENT'), false);
  const paid = view.notSet.find((l) => l.invoice === 'OV-RECENT');
  assert.equal(paid.pay, 'paid');
  assert.equal(paid.payText, '');
});
