// Ready to Buy: missing origin link, and marketplace titles that are longer
// than the catalog name. Catalog rows and item strings here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { build, matchSource, indexCatalog, isThirdParty } from '../api/_sd-business.js';
import { feed as base, products } from './fixture-feed.mjs';

const SO = globalThis.SDOverview;
const NOW = new Date('2026-10-13T02:00:00Z');
const LINK = 'https://example.com/supplier';
const C = (v) => ({ d: String(v), v });
const row = (row_no, o) => ({ row_no, cells: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, C(v)])) });

function cat(partial) {
  return Object.assign({ sourceCategory: '3rd party', store: 'Ocean King', link: LINK }, partial);
}
const mahina = [
  cat({ sku: 'SDT-MH-KAI-3739', product: 'Mahina Mermaid Monofin - Kailani Adult - 37-39' }),
  cat({ sku: 'SDT-MH-KAI-4042', product: 'Mahina Mermaid Monofin - Kailani Adult - 40-42' }),
  cat({ sku: 'SDT-MH-KAI-3637', product: 'Mahina Mermaid Monofin - Kailani Adult - 36-37' })
];
const waist = [
  cat({ sku: 'SDT-WC-SIL', product: 'Counterweight Waist Chain - Silver Ocean', store: 'Marketplace' }),
  cat({ sku: 'SDT-WC-PUR', product: 'Counterweight Waist Chain - Purple Ocean', store: 'Marketplace' }),
  cat({ sku: 'SDT-WC-COR', product: 'Counterweight Waist Chain - Coral Sunset', store: 'Marketplace' })
];
const manta = [
  cat({ sku: 'SDT-MDW-BLA-05', product: 'Manta dive Weight 0,5 KG/ Black', store: 'Arnesh' }),
  cat({ sku: 'SDT-MDW-BLA-1', product: 'Manta dive Weight 1 KG/ Black', store: 'Arnesh' }),
  cat({ sku: 'SDT-MDW-WHI-1', product: 'Manta dive Weight 1 KG/ White', store: 'Arnesh' })
];

const MAHINA_SHORT = 'Mahina Mermaid Fin / Ekor Mermaid / Kailani 37/39';
const MAHINA_VAR = 'Mahina Mermaid Fin / Ekor Mermaid / Fin Mermaid / Fin Duyung / Variasi: Kailani, ADULT S (37-39)';
const WAIST_TITLE = 'Timah pemberat diving bentuk Sabuk Pinggang / diving weight belt / Variasi: Silver Ocean';

function linksOf(catalog) {
  return SO.linkIndex(catalog.map((raw) => ({
    product: raw.product, store_1: raw.store || '', link_1: raw.link || '',
    store_2: raw.store2 || '', link_2: raw.link2 || ''
  })));
}
function nameHit(catalog, text) {
  return SO.findLink(linksOf(catalog), text);
}
function manual(rowNo, invoice, item, status) {
  return row(rowNo, {
    A: 'PAID', B: invoice, C: 'Buyer', D: '2026-10-01T16:00:00.000Z',
    J: status || 'Order from 3rd Party', M: item, N: 1
  });
}
function feedWith(catalog, extra) {
  const f = JSON.parse(JSON.stringify(base));
  f.catalog = catalog;
  (extra || []).forEach((r) => f.tabs['MANUAL (IG & WA) - OL'].push(r));
  return f;
}
function buyOf(catalog, invoice, item) {
  const out = build(feedWith(catalog, [manual(410, invoice, item)]), products, NOW);
  return out.work.items.buy.find((x) => x.invoice === invoice);
}

test('Fin and Monofin titles match Kailani Adult 37-39, not the other sizes', () => {
  for (const title of [MAHINA_SHORT, MAHINA_VAR]) {
    const h = nameHit(mahina, title);
    assert.equal(h && h.product, 'Mahina Mermaid Monofin - Kailani Adult - 37-39', title);
    assert.equal(h.how === 'close', false);
  }
  const buy = buyOf(mahina, 'SDT-MH-1', MAHINA_SHORT);
  assert.equal(buy.sku, 'SDT-MH-KAI-3739');
  assert.equal(buy.supplier, 'Ocean King');
  assert.equal(buy.originUrl, LINK);
  assert.equal(buyOf(mahina, 'SDT-MH-40', 'Mahina Mermaid Fin / Ekor Mermaid / Kailani 40/42').sku, 'SDT-MH-KAI-4042');
});

test('a waist-chain listing uses the Variasi colour, not Purple Ocean or Coral Sunset', () => {
  const h = nameHit(waist, WAIST_TITLE);
  assert.equal(h && h.product, 'Counterweight Waist Chain - Silver Ocean');
  const buy = buyOf(waist, 'SDT-WC-1', WAIST_TITLE);
  assert.equal(buy.sku, 'SDT-WC-SIL');
  assert.equal(buy.originUrl, LINK);
  assert.equal(nameHit(waist, 'Timah pemberat bentuk Sabuk Pinggang Variasi: Purple Ocean').product,
    'Counterweight Waist Chain - Purple Ocean');
});

test('weight, colour and size do not cross SKUs, and a tie is no match', () => {
  assert.equal(nameHit(manta, 'Manta dive Weight 1 KG/ Black').product, 'Manta dive Weight 1 KG/ Black');
  assert.equal(nameHit(manta, 'Manta Dive Weight 1 KG / 2.2 lbs - Black').product, 'Manta dive Weight 1 KG/ Black');
  assert.equal(nameHit(manta, 'Manta dive Weight 1 KG/ White').product, 'Manta dive Weight 1 KG/ White');
  assert.equal(nameHit(manta, 'Manta dive Weight 0,5 KG/ Black').product, 'Manta dive Weight 0,5 KG/ Black');
  assert.equal(buyOf(manta, 'SDT-MANTA-1', 'Manta dive Weight 1 KG/ Black').sku, 'SDT-MDW-BLA-1');

  const tie = [
    cat({ sku: 'SDT-MH-ADULT', product: 'Mahina Mermaid Monofin - Kailani Adult - 37-39' }),
    cat({ sku: 'SDT-MH-KIDS', product: 'Mahina Mermaid Monofin - Kailani Kids - 37-39' })
  ];
  assert.equal(nameHit(tie, MAHINA_SHORT), null, 'Adult and Kids at the same size, and the title says neither');
});

test('a labelled SKU still wins over the looser name', () => {
  const text = 'Manta dive Weight 1 KG/ Black (SKU SDT-MDW-BLA-05)';
  const idx = indexCatalog(manta);
  assert.equal(matchSource(idx, text).sku, 'SDT-MDW-BLA-05');
  const buy = buyOf(manta, 'SDT-SKU', text);
  assert.equal(buy.sku, 'SDT-MDW-BLA-05');
  assert.notEqual(buy.sku, 'SDT-MDW-BLA-1');
});

test('a store with no http link still matches, and a URL alone is not third party', () => {
  const noLink = mahina.map((r) => Object.assign({}, r, { link: '' }));
  const buy = buyOf(noLink, 'SDT-NOLINK', MAHINA_VAR);
  assert.equal(buy.sku, 'SDT-MH-KAI-3739');
  assert.equal(buy.supplier, 'Ocean King');
  assert.equal(buy.originUrl, '');

  const bare = [cat({ sku: 'SDT-BARE', product: 'Mahina Mermaid Monofin - Kailani Adult - 37-39', store: '', link: '' })];
  assert.equal(nameHit(bare, MAHINA_SHORT), null, 'no store and no link: nothing to attach');

  const ours = [cat({
    sku: 'SDT-OURS-1', product: 'Studio Ring - Gold', sourceCategory: 'SDT PRODUCTION', store: 'Workshop'
  })];
  const f = feedWith(ours);
  f.tabs['SHOPEE - OL'] = [
    row(2, { B: 'No Pesanan', C: 'Name', D: 'Invoice Date', F: 'Status Produksi', I: '1. Item / Description', J: 'Qty' }),
    row(3, { A: 'Status Payment' }),
    row(40, { A: true, B: 'SHP-OURS', C: 'buyer', D: '2026-10-05', I: 'Studio Ring - Gold', J: 1 })
  ];
  const out = build(f, products, NOW);
  const line = out.orders.find((o) => o.invoice === 'SHP-OURS').lines[0];
  assert.equal(isThirdParty('3rd Party'), true);
  assert.equal(isThirdParty('SDT PRODUCTION'), false);
  assert.equal(line.thirdParty, false);
  assert.equal(line.originUrl, LINK, 'the link can show, it does not make the line third party');
  assert.equal(out.work.items.buy.some((x) => x.invoice === 'SHP-OURS'), false);
});

test('Mahina with no catalog row still names Ocean King and has no invented URL', () => {
  const buy = buyOf([], 'SDT-FALLBACK', 'Mahina Mermaid Fin');
  assert.equal(buy.supplier, 'Ocean King');
  assert.equal(buy.supplierAlt, 'Freedive Collective');
  assert.equal(buy.originUrl, '');
  assert.equal(buy.sku, '');
});

function panelRow() {
  const document = {
    getElementById() { return null; },
    addEventListener() {},
    createElement() { return {}; },
    head: { appendChild() {} }
  };
  const ctx = { window: {}, document, console, Intl, Date, setTimeout, clearTimeout };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../business-panel.js', import.meta.url), 'utf8'), ctx);
  return ctx.window.__bizBuyRow;
}

const buyRow = panelRow();
const WARN = 'Link beli belum ada di PRODUCT LIST SDT';
function sample(over) {
  return Object.assign({
    title: 'Mahina Mermaid Fin', invoice: 'SDT-1', channel: 'shopee', supplier: '', supplierAlt: '',
    originUrl: '', detail: [], qty: 1
  }, over);
}

test('Ready to Buy warns when the store is set and the origin link is empty', () => {
  const html = buyRow(sample({ supplier: 'Ocean King', supplierAlt: 'Freedive Collective' }));
  assert.equal(html.includes(WARN), true);
  assert.equal(html.includes('biz-origin'), false);
  assert.equal(html.includes('Ocean King'), true);
  assert.equal(html.includes('Freedive Collective'), true);

  const viaName = buyRow(sample({ supplier: '', supplierName: 'Ocean King' }));
  assert.equal(viaName.includes(WARN), true);

  const fromFeed = buyOf(mahina.map((r) => Object.assign({}, r, { link: '' })), 'SDT-NOLINK-UI', MAHINA_SHORT);
  const drawn = buyRow(fromFeed);
  assert.equal(drawn.includes(WARN), true);
  assert.equal(fromFeed.originUrl, '');
});

test('the warning stays hidden when an http(s) link is present, or when the store is empty', () => {
  for (const url of [LINK, 'http://example.com/supplier']) {
    const html = buyRow(sample({ supplier: 'Ocean King', originUrl: url }));
    assert.equal(html.includes(WARN), false, url);
    assert.match(html, new RegExp('href="' + url.replace(/[.]/g, '\\.') + '"'));
    assert.match(html, />Origin</);
  }
  const empty = buyRow(sample({ supplier: '', originUrl: '' }));
  assert.equal(empty.includes(WARN), false);
  assert.match(empty, /Unknown/);
  const ordered = buyRow(sample({ supplier: 'Ocean King', originUrl: '' }), { missingLink: false });
  assert.equal(ordered.includes(WARN), false, 'Ordered, waiting to arrive does not use the Ready to Buy warning');
});
