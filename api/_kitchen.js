// Befa's Kitchen (28 Dec 2026). Pure rules for the living recipe book.
// This module never talks to Notion, never logs recipe text, and never
// invents nutrition, ratings, inventory, or cooking history.
//
// History lives in a Notion database titled "Befa's Kitchen" under the
// Health page. Nutrition numbers come from USDA FoodData Central SR Legacy
// records named in NUTRITION. Unknown values stay unknown. They are never
// treated as zero.

export const TZ = 'Asia/Makassar';
export const DB_TITLE = "Befa's Kitchen";
export const KITCHEN_PAGE = '39eeb411ed7a81b8b7d3ff501f26a72b';
export const STATUSES = [
  'Wishlist', 'To Try', 'Planned', 'Tried', 'Needs Improvement',
  'Testing Again', 'Approved', 'Master Recipe', 'Archived',
];
export const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert', 'Drinks'];
export const KINDS = [
  'Recipe', 'Version', 'Log', 'Plan', 'Shop', 'Pantry', 'Prefs',
  'Kai', 'KaiLog', 'Reco', 'Purchase', 'Waste', 'Meter', 'Undo',
];
export const UNITS = [
  'g', 'kg', 'ml', 'l', 'tsp', 'sdt', 'tbsp', 'sdm', 'cup',
  'piece', 'clove', 'pinch', 'pack',
];
export const SHOP_GROUPS = [
  'Meat & Poultry', 'Seafood', 'Vegetables', 'Fruit', 'Dairy', 'Eggs',
  'Carbohydrates', 'Herbs & Spices', 'Sauces & Condiments', 'Baking & Dessert',
  'Frozen Items', "Kai's Ingredients", 'Other',
];
export const STORAGE = ['Pantry', 'Fridge', 'Freezer', 'Spice Cabinet', "Kai's Food"];
export const QUICK_FEEDBACK = [
  'Too sweet', 'Not sweet enough', 'Too salty', 'Too bland', 'Too oily',
  'Too dry', 'Too watery', 'Too thick', 'Too hard', 'Too soft', 'Too spicy',
  'Perfect', 'Needs more flavor', 'Would make again',
];
export const RATING_KEYS = [
  'taste', 'texture', 'aroma', 'sweetness', 'saltiness', 'spiciness',
  'appearance', 'ease', 'value', 'satisfaction',
];

export const DEFAULT_PREFS = {
  location: 'Bali, Indonesia',
  currency: 'IDR',
  units: 'metric',
  timezone: TZ,
  language: 'en-id',
  defaultServings: 2,
  dislike: ['broccoli'],
  preferMinimalOil: true,
  avoidDeepFry: true,
  equipment: ['stove', 'microwave'],
  unconfirmedEquipment: ['oven', 'air fryer', 'blender', 'steamer'],
  cuisines: ['Indonesian', 'Asian', 'Japanese', 'Western', 'International'],
  enjoySweet: true,
  assumeWeightLoss: false,
  teaspoonMl: 5,
  tablespoonMl: 15,
  cupMl: 240,
  featuredHoldDays: 14,
  dailyRefresh: false,
  morningNotify: false,
  badgeThresholds: {
    proteinRichG: 20,
    fiberRichG: 5,
    lowAddedSugarG: 5,
    moderateAddedSugarG: 10,
    highAddedSugarG: 15,
    higherCarbG: 45,
    higherSodiumMg: 600,
    higherSatFatG: 5,
    quickMealMin: 30,
    budgetIdr: 40000,
  },
};

// USDA FoodData Central, SR Legacy, per 100 g edible portion.
// Missing keys mean USDA did not publish that nutrient. They are not zero.
export const NUTRITION = {
  tofu: src('172475', 'Tofu, raw, firm, prepared with calcium sulfate', {
    kcal: 144, protein: 17.27, fat: 8.72, carb: 2.78, fiber: 2.3, sodium: 14, satfat: 1.261,
  }),
  pakcoy: src('170390', 'Cabbage, chinese (pak-choi), raw', {
    kcal: 13, protein: 1.5, fat: 0.2, carb: 2.18, fiber: 1, sugar: 1.18, sodium: 65, satfat: 0.027,
  }, { piece: 840, head: 840 }),
  garlic: src('169230', 'Garlic, raw', {
    kcal: 149, protein: 6.36, fat: 0.5, carb: 33.06, fiber: 2.1, sugar: 1, sodium: 17, satfat: 0.089,
  }, { clove: 3 }),
  soysauce: src('174277', 'Soy sauce made from soy and wheat (shoyu)', {
    kcal: 53, protein: 8.14, fat: 0.57, carb: 4.93, fiber: 0.8, sugar: 0.4, sodium: 5493, satfat: 0.073,
  }, { tbsp: 16, tsp: 5.3, cup: 255 }),
  sesameoil: src('171016', 'Oil, sesame, salad or cooking', {
    kcal: 884, protein: 0, fat: 100, carb: 0, fiber: 0, sugar: 0, sodium: 0, satfat: 14.2,
  }, { tbsp: 13.6, tsp: 4.5, cup: 218 }),
  cornstarch: src('169698', 'Cornstarch', {
    kcal: 381, protein: 0.26, fat: 0.05, carb: 91.27, fiber: 0.9, sugar: 0, sodium: 9, satfat: 0.009,
  }, { cup: 128, tbsp: 8, tsp: 8 / 3 }),
  chickenbreast: src('171077', 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw', {
    kcal: 120, protein: 22.5, fat: 2.62, carb: 0, fiber: 0, sugar: 0, sodium: 45, satfat: 0.563,
  }),
  chicken: src('171447', 'Chicken, broilers or fryers, meat and skin, raw', {
    kcal: 215, protein: 18.6, fat: 15.06, carb: 0, fiber: 0, sugar: 0, sodium: 70, satfat: 4.31,
  }),
  honey: src('169640', 'Honey', {
    kcal: 304, protein: 0.3, fat: 0, carb: 82.4, fiber: 0.2, sugar: 82.12, sodium: 4, satfat: 0,
  }, { tbsp: 21, cup: 339 }),
  lemon: src('167746', 'Lemons, raw, without peel', {
    kcal: 29, protein: 1.1, fat: 0.3, carb: 9.32, fiber: 2.8, sugar: 2.5, sodium: 2, satfat: 0.039,
  }),
  oil: src('171411', 'Oil, soybean, salad or cooking', {
    kcal: 884, protein: 0, fat: 100, carb: 0, fiber: 0, sugar: 0, sodium: 0, satfat: 15.65,
  }, { tbsp: 13.6, tsp: 4.5, cup: 218 }),
  greenbeans: src('169961', 'Beans, snap, green, raw', {
    kcal: 31, protein: 1.83, fat: 0.22, carb: 6.97, fiber: 2.7, sugar: 3.26, sodium: 6, satfat: 0.05,
  }),
  carrot: src('170393', 'Carrots, raw', {
    kcal: 41, protein: 0.93, fat: 0.24, carb: 9.58, fiber: 2.8, sugar: 4.74, sodium: 69, satfat: 0.032,
  }, { piece: 61 }),
  potato: src('170026', 'Potatoes, flesh and skin, raw', {
    kcal: 77, protein: 2.05, fat: 0.09, carb: 17.49, fiber: 2.1, sugar: 0.82, sodium: 6, satfat: 0.025,
  }, { piece: 213, large: 369 }),
  onion: src('170000', 'Onions, raw', {
    kcal: 40, protein: 1.1, fat: 0.1, carb: 9.34, fiber: 1.7, sugar: 4.24, sodium: 4, satfat: 0.042,
  }),
  springonion: src('170005', 'Onions, spring or scallions (includes tops and bulb), raw', {
    kcal: 32, protein: 1.83, fat: 0.19, carb: 7.34, fiber: 2.6, sugar: 2.33, sodium: 16, satfat: 0.032,
  }),
  celery: src('169988', 'Celery, raw', {
    kcal: 14, protein: 0.69, fat: 0.17, carb: 2.97, fiber: 1.6, sugar: 1.34, sodium: 80, satfat: 0.042,
  }),
  mushroom: src('169251', 'Mushrooms, white, raw', {
    kcal: 22, protein: 3.09, fat: 0.34, carb: 3.26, fiber: 1, sugar: 1.98, sodium: 5, satfat: 0.05,
  }),
  butter: src('173430', 'Butter, without salt', {
    kcal: 717, protein: 0.85, fat: 81.11, carb: 0.06, fiber: 0, sugar: 0.06, sodium: 11, satfat: 50.489,
  }, { tbsp: 14.2, cup: 227 }),
  oliveoil: src('171413', 'Oil, olive, salad or cooking', {
    kcal: 884, protein: 0, fat: 100, carb: 0, fiber: 0, sugar: 0, sodium: 2, satfat: 13.808,
  }, { tbsp: 13.5, tsp: 4.5, cup: 216 }),
  egg: src('171287', 'Egg, whole, raw, fresh', {
    kcal: 143, protein: 12.56, fat: 9.51, carb: 0.72, fiber: 0, sugar: 0.37, sodium: 142, satfat: 3.126,
  }, { piece: 50, large: 50 }),
  eggyolk: src('172184', 'Egg, yolk, raw, fresh', {
    kcal: 322, protein: 15.86, fat: 26.54, carb: 3.59, fiber: 0, sugar: 0.56, sodium: 48, satfat: 9.551,
  }, { piece: 17, large: 17 }),
  milk: src('171265', 'Milk, whole, 3.25% milkfat, with added vitamin D', {
    kcal: 61, protein: 3.15, fat: 3.25, carb: 4.8, fiber: 0, sugar: 5.05, sodium: 43, satfat: 1.865,
  }, { tbsp: 15, cup: 244, floz: 30.5 }),
  chocolate70: src('170273', 'Chocolate, dark, 70-85% cacao solids', {
    kcal: 598, protein: 7.79, fat: 42.63, carb: 45.9, fiber: 10.9, sugar: 23.99, sodium: 20, satfat: 24.489,
  }),
  salt: src('173468', 'Salt, table', {
    kcal: 0, protein: 0, fat: 0, carb: 0, fiber: 0, sugar: 0, sodium: 38758, satfat: 0,
  }, { tsp: 6, tbsp: 18, dash: 0.4 }),
  vanilla: src('173471', 'Vanilla extract', {
    kcal: 288, protein: 0.06, fat: 0.06, carb: 12.65, fiber: 0, sugar: 12.65, sodium: 9, satfat: 0.01,
  }, { tsp: 4.2, tbsp: 13, cup: 208 }),
  sugar: src('169655', 'Sugars, granulated', {
    kcal: 387, protein: 0, fat: 0, carb: 99.98, fiber: 0, sugar: 99.8, sodium: 1, satfat: 0,
  }, { tsp: 4.2, cup: 200 }),
  strawberry: src('167762', 'Strawberries, raw', {
    kcal: 32, protein: 0.67, fat: 0.3, carb: 7.68, fiber: 2, sugar: 4.89, sodium: 1, satfat: 0.015,
  }),
  banana: src('173944', 'Bananas, raw', {
    kcal: 89, protein: 1.09, fat: 0.33, carb: 22.84, fiber: 2.6, sugar: 12.23, sodium: 1, satfat: 0.112,
  }),
  coffee: src('171890', 'Beverages, coffee, brewed, prepared with tap water', {
    kcal: 1, protein: 0.12, fat: 0.02, carb: 0, fiber: 0, sugar: 0, sodium: 2, satfat: 0.002,
  }),
  coconutmilk: src('170172', 'Nuts, coconut milk, raw (liquid expressed from grated meat and water)', {
    kcal: 230, protein: 2.29, fat: 23.84, carb: 5.54, fiber: 2.2, sugar: 3.34, sodium: 15, satfat: 21.14,
  }),
  pumpkin: src('168448', 'Pumpkin, raw', {
    kcal: 26, protein: 1, fat: 0.1, carb: 6.5, fiber: 0.5, sugar: 2.76, sodium: 1, satfat: 0.052,
  }),
  watermelon: src('167765', 'Watermelon, raw', {
    kcal: 30, protein: 0.61, fat: 0.15, carb: 7.55, fiber: 0.4, sugar: 6.2, sodium: 1, satfat: 0.016,
  }),
  cucumber: src('168409', 'Cucumber, with peel, raw', {
    kcal: 15, protein: 0.65, fat: 0.11, carb: 3.63, fiber: 0.5, sugar: 1.67, sodium: 2, satfat: 0.037,
  }),
  stock: src('172884', 'Soup, stock, chicken, home-prepared', {
    kcal: 36, protein: 2.52, fat: 1.2, carb: 3.53, fiber: 0, sugar: 1.58, sodium: 143, satfat: 0.321,
  }),
  oystersauce: src('174529', 'Sauce, oyster, ready-to-serve', {
    kcal: 51, protein: 1.35, fat: 0.25, carb: 10.92, fiber: 0.3, sugar: 0, sodium: 2733, satfat: 0.043,
  }, { tbsp: 18 }),
  water: {
    fdcId: null, name: 'Water', source: 'Water contributes no USDA food energy. Used only as a cooking liquid.',
    per100g: { kcal: 0, protein: 0, fat: 0, carb: 0, fiber: 0, sugar: 0, sodium: 0, satfat: 0 },
    grams: { ml: 1 },
  },
};

const ALIASES = [
  ['white tofu', 'tofu'], ['tofu', 'tofu'], ['tahu', 'tofu'],
  ['pakcoy', 'pakcoy'], ['pak choy', 'pakcoy'], ['bok choy', 'pakcoy'],
  ['garlic', 'garlic'], ['bawang putih', 'garlic'],
  ['oyster sauce', 'oystersauce'], ['saus tiram', 'oystersauce'],
  ['soy sauce', 'soysauce'], ['kecap asin', 'soysauce'],
  ['sesame oil', 'sesameoil'], ['minyak wijen', 'sesameoil'],
  ['cornstarch', 'cornstarch'], ['tepung maizena', 'cornstarch'], ['maizena', 'cornstarch'],
  ['chicken breast', 'chickenbreast'], ['boneless chicken breast', 'chickenbreast'],
  ['chicken', 'chicken'], ['ayam', 'chicken'],
  ['honey', 'honey'], ['madu', 'honey'],
  ['lemon', 'lemon'],
  ['cooking oil', 'oil'], ['oil', 'oil'], ['minyak', 'oil'],
  ['green beans', 'greenbeans'], ['buncis', 'greenbeans'],
  ['carrot', 'carrot'], ['carrots', 'carrot'], ['wortel', 'carrot'],
  ['potato', 'potato'], ['kentang', 'potato'],
  ['onion', 'onion'], ['bawang bombay', 'onion'],
  ['spring onion', 'springonion'], ['daun bawang', 'springonion'],
  ['celery', 'celery'], ['seledri', 'celery'],
  ['champignon', 'mushroom'], ['mushroom', 'mushroom'], ['jamur', 'mushroom'],
  ['butter', 'butter'], ['unsalted butter', 'butter'],
  ['olive oil', 'oliveoil'],
  ['egg yolk', 'eggyolk'], ['egg', 'egg'], ['eggs', 'egg'], ['telur', 'egg'],
  ['full cream milk', 'milk'], ['full cream uht milk', 'milk'], ['milk', 'milk'], ['susu', 'milk'],
  ['dark chocolate', 'chocolate70'], ['chocolate', 'chocolate70'],
  ['salt', 'salt'], ['garam', 'salt'],
  ['vanilla', 'vanilla'], ['vanilla extract', 'vanilla'],
  ['sugar', 'sugar'], ['gula', 'sugar'],
  ['strawberry', 'strawberry'], ['strawberries', 'strawberry'],
  ['banana', 'banana'],
  ['espresso', 'coffee'], ['coffee', 'coffee'],
  ['coconut milk', 'coconutmilk'], ['santan', 'coconutmilk'],
  ['pumpkin', 'pumpkin'], ['labu', 'pumpkin'],
  ['watermelon', 'watermelon'],
  ['cucumber', 'cucumber'], ['timun', 'cucumber'],
  ['stock', 'stock'], ['chicken stock', 'stock'],
  ['water', 'water'], ['air', 'water'],
];

const ADDED_SUGAR_KEYS = { sugar: 1, honey: 1 };
const SWEETENER_WORDS = /\b(sugar|gula|honey|madu|palm sugar|gula merah|coconut sugar|gula jawa|condensed milk|susu kental|syrup|sirup)\b/i;

export const KAI_BLOCK = [
  { key: 'chocolate', words: ['chocolate', 'cocoa', 'cokelat', 'coklat', 'cacao'], why: 'ASPCA: chocolate and cocoa contain methylxanthines that dogs cannot safely process.' },
  { key: 'coffee', words: ['coffee', 'caffeine', 'espresso', 'kopi', 'caffeine'], why: 'ASPCA: coffee and caffeine are methylxanthines, the same concern as chocolate.' },
  { key: 'xylitol', words: ['xylitol', 'birch sugar', 'gula birch'], why: 'ASPCA: xylitol can cause a dangerous insulin surge and liver injury in dogs.' },
  { key: 'grape', words: ['grape', 'grapes', 'raisin', 'raisins', 'kismis', 'anggur'], why: 'ASPCA: grapes and raisins are linked to kidney injury in dogs.' },
  { key: 'onion', words: ['onion', 'bawang bombay', 'bawang merah'], why: 'ASPCA: onion is an Allium and can damage red blood cells in dogs.' },
  { key: 'garlic', words: ['garlic', 'bawang putih'], why: 'ASPCA: garlic is an Allium and can damage red blood cells in dogs.' },
  { key: 'chive', words: ['chive', 'chives', 'kucai'], why: 'ASPCA: chives are an Allium, the same family as onion and garlic.' },
  { key: 'leek', words: ['leek', 'leeks', 'daun bawang prei', 'prei'], why: 'ASPCA plant list: leek is toxic to dogs.' },
  { key: 'macadamia', words: ['macadamia'], why: 'ASPCA: macadamia nuts can cause weakness, tremors and hyperthermia in dogs.' },
  { key: 'alcohol', words: ['alcohol', 'wine', 'beer', 'arak', 'rum'], why: 'ASPCA: alcohol can cause vomiting, incoordination, coma and death in pets.' },
  { key: 'yeast', words: ['yeast dough', 'raw dough', 'adonan ragi'], why: 'ASPCA: raw yeast dough can expand and produce alcohol in the stomach.' },
  { key: 'bones', words: ['cooked bone', 'cooked bones', 'tulang'], why: 'ASPCA: cooked bones can splinter and injure or obstruct the gut.' },
];

export const KAI_HIDDEN = [
  { words: ['stock cube', 'kaldu blok', 'bouillon'], why: 'Stock cubes often hide onion, garlic or a heavy salt load.' },
  { words: ['seasoning powder', 'penyedap', 'mushroom seasoning'], why: 'Seasoning powders are often salty and may hide onion or garlic.' },
  { words: ['peanut butter'], why: 'Some peanut butters contain xylitol. The label must be checked.' },
  { words: ['sauce', 'kecap', 'saus'], why: 'Sauces often hide onion, garlic, sugar or salt.' },
  { words: ['sweetened yogurt', 'yogurt manis'], why: 'Sweetened yogurt may contain xylitol or a heavy sugar load.' },
  { words: ['processed meat', 'sosis', 'ham', 'bacon'], why: 'Processed meats are often salty and heavily seasoned.' },
  { words: ['sugar-free', 'sugar free', 'bebas gula'], why: 'Sugar-free products may be sweetened with xylitol.' },
];

function src(fdcId, name, per100g, grams) {
  return {
    fdcId, name,
    source: 'USDA FoodData Central SR Legacy, FDC ID ' + fdcId + ', per 100 g edible portion.',
    per100g, grams: grams || {},
  };
}

export function fail(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  e.public = true;
  return e;
}

export function witaDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function witaStamp(d = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const g = {};
  fmt.formatToParts(d).forEach((p) => { g[p.type] = p.value; });
  const hh = g.hour === '24' ? '00' : g.hour;
  return g.year + '-' + g.month + '-' + g.day + 'T' + hh + ':' + g.minute + ':00+08:00';
}

export function notionUrl(id) {
  return 'https://www.notion.so/' + String(id || '').replace(/-/g, '');
}

export function normId(s) {
  const m = String(s || '').toLowerCase().replace(/-/g, '').match(/[0-9a-f]{32}/);
  return m ? m[0] : '';
}

export function clip(s, n) {
  let t = String(s == null ? '' : s).replace(/\r/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (t.length > n) t = t.slice(0, n).trim();
  return t;
}

export function uid(prefix) {
  return (prefix || 'k') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function databaseSchema() {
  const sel = (names) => ({ select: { options: names.map((name) => ({ name })) } });
  return {
    Name: { title: {} },
    Kind: sel(KINDS),
    RecipeId: { rich_text: {} },
    Status: sel(STATUSES),
    Audience: sel(['Human', 'Kai']),
    When: { date: {} },
    Updated: { date: {} },
    Archived: { checkbox: {} },
    Photo: { files: {} },
  };
}

export function chooseDb(blocks, title = DB_TITLE) {
  const hits = (blocks || []).filter((b) => b && b.type === 'child_database' && b.child_database && b.child_database.title === title && b.id);
  if (!hits.length) return null;
  return String(hits[0].id).replace(/-/g, '');
}

export function blocksFromBody(obj) {
  const raw = JSON.stringify(obj == null ? {} : obj);
  const blocks = [];
  for (let i = 0; i < raw.length; i += 1800) {
    blocks.push({
      object: 'block', type: 'code',
      code: { language: 'plain text', rich_text: [{ type: 'text', text: { content: raw.slice(i, i + 1800) } }] },
    });
  }
  return blocks.length ? blocks : [{
    object: 'block', type: 'code',
    code: { language: 'plain text', rich_text: [{ type: 'text', text: { content: '{}' } }] },
  }];
}

export function textFromBlocks(blocks) {
  let out = '';
  for (const b of blocks || []) {
    if (!b || b.type !== 'code') continue;
    const node = b.code || {};
    out += (node.rich_text || []).map((x) => (x && x.plain_text != null ? x.plain_text : ((x && x.text && x.text.content) || ''))).join('');
  }
  return out;
}

export function parseBody(text) {
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    return v;
  } catch (e) { return null; }
}

function rich(s) {
  s = String(s || '');
  if (!s) return { rich_text: [] };
  const out = [];
  for (let i = 0; i < s.length; i += 1900) out.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
  return { rich_text: out };
}

export function toProperties(row) {
  const kind = KINDS.indexOf(row.kind) !== -1 ? row.kind : 'Recipe';
  const status = STATUSES.indexOf(row.status) !== -1 ? row.status : 'To Try';
  return {
    Name: { title: [{ type: 'text', text: { content: clip(row.title || row.name || kind, 200) } }] },
    Kind: { select: { name: kind } },
    RecipeId: rich(row.recipeId || row.id || ''),
    Status: { select: { name: status } },
    Audience: { select: { name: row.audience === 'Kai' ? 'Kai' : 'Human' } },
    When: row.when ? { date: { start: String(row.when).slice(0, 10) } } : { date: null },
    Updated: { date: { start: witaDate() } },
    Archived: { checkbox: !!row.archived },
  };
}

function plain(arr) {
  return (arr || []).map((x) => (x && x.plain_text != null ? x.plain_text : ((x && x.text && x.text.content) || ''))).join('');
}

export function mapPage(pg) {
  const p = (pg && pg.properties) || {};
  const title = plain(p.Name && p.Name.title);
  return {
    notionId: String(pg.id || '').replace(/-/g, ''),
    title,
    kind: (p.Kind && p.Kind.select && p.Kind.select.name) || '',
    recipeId: plain(p.RecipeId && p.RecipeId.rich_text),
    status: (p.Status && p.Status.select && p.Status.select.name) || '',
    audience: (p.Audience && p.Audience.select && p.Audience.select.name) || 'Human',
    archived: !!(p.Archived && p.Archived.checkbox),
    url: notionUrl(pg.id),
    photo: (() => {
      const files = (p.Photo && p.Photo.files) || [];
      const f = files[0];
      if (!f) return '';
      const href = (f.type === 'file' && f.file && f.file.url)
        || (f.type === 'external' && f.external && f.external.url)
        || '';
      return /^https:\/\//.test(href) ? href : '';
    })(),
  };
}

export function defaultPrefs() {
  return JSON.parse(JSON.stringify(DEFAULT_PREFS));
}

export function cleanPrefs(raw) {
  const base = defaultPrefs();
  const srcPrefs = raw && typeof raw === 'object' ? raw : {};
  const out = Object.assign(base, srcPrefs);
  out.defaultServings = Math.max(1, Math.min(12, Number(out.defaultServings) || 2));
  out.dislike = Array.isArray(out.dislike) ? out.dislike.map((x) => clip(x, 40).toLowerCase()).filter(Boolean) : ['broccoli'];
  out.equipment = Array.isArray(out.equipment) ? out.equipment.map((x) => clip(x, 40).toLowerCase()).filter(Boolean) : ['stove', 'microwave'];
  out.unconfirmedEquipment = Array.isArray(out.unconfirmedEquipment) ? out.unconfirmedEquipment.map((x) => clip(x, 40).toLowerCase()) : base.unconfirmedEquipment;
  out.teaspoonMl = Number(out.teaspoonMl) || 5;
  out.tablespoonMl = Number(out.tablespoonMl) || 15;
  out.featuredHoldDays = Math.max(1, Math.min(60, Number(out.featuredHoldDays) || 14));
  out.badgeThresholds = Object.assign({}, base.badgeThresholds, out.badgeThresholds || {});
  out.assumeWeightLoss = false;
  return out;
}

function ing(name, quantity, unit, extra) {
  return Object.assign({
    name, quantity, unit, prep: '', brand: '', optional: false, substitutes: [],
    priceIdr: null, nutritionKey: matchNutrition(name), pantry: null, allergens: [],
  }, extra || {});
}

function step(n, text, extra) {
  return Object.assign({ n, text, minutes: null, heat: '', microwave: '', doneness: '', texture: '' }, extra || {});
}

function recipeBase(partial) {
  const now = witaStamp();
  return Object.assign({
    id: '', name: '', altName: '', description: '', cuisine: '', category: '',
    mealType: 'Dinner', audience: 'Human', source: 'Befa starter collection',
    sourceUrl: '', created: now, updated: now, prepMin: null, cookMin: null,
    difficulty: 'Easy', equipment: ['stove'], servings: 2, costIdr: null,
    rating: null, favorite: false, status: 'To Try', tags: [],
    ingredients: [], steps: [], tips: [], mistakes: [], troubleshooting: [],
    plating: '', storage: '', reheating: '', secretNotes: '',
    proposed: true, pendingVerification: [], photos: [], cover: '',
    originalLocked: true, currentVersionId: '', masterVersionId: '',
    parentId: '', variationOf: '', kaiCategory: '',
  }, partial);
}

export function seedHumanRecipes() {
  const puddingBase = 'kit-r-06';
  return [
    recipeBase({
      id: 'kit-r-01', name: 'Tahu Pakcoy Saus Bawang Putih', altName: 'Tofu and pakcoy in garlic sauce',
      description: 'A simple stove-top plate of tofu and pakcoy. Starter recipe, not yet cooked or rated.',
      cuisine: 'Indonesian', category: 'Savory', mealType: 'Dinner', servings: 2,
      prepMin: 10, cookMin: 15, equipment: ['stove'], tags: ['tofu', 'pakcoy', 'savory'],
      ingredients: [
        ing('white tofu', 250, 'g'), ing('pakcoy', 2, 'piece', { prep: 'heads' }),
        ing('garlic', 3, 'clove'), ing('oyster sauce', 1, 'tbsp'), ing('soy sauce', 1, 'tsp'),
        ing('sesame oil', 0.5, 'tsp'), ing('cornstarch', 0.5, 'tsp'), ing('water', 100, 'ml'),
        ing('pepper', null, '', { optional: true, prep: 'to taste' }),
      ],
      steps: [
        step(1, 'Cut 250 g white tofu into bite-size pieces and separate 2 heads of pakcoy.', { minutes: 8 }),
        step(2, 'Warm a little water or the 1/2 tsp sesame oil in a pan on the stove. Cook 3 cloves garlic until fragrant. Do not deep fry.', { heat: 'medium', minutes: 2 }),
        step(3, 'Add tofu and pakcoy. Stir in 1 tbsp oyster sauce, 1 tsp soy sauce and 100 ml water mixed with 1/2 tsp cornstarch.', { minutes: 8 }),
        step(4, 'Cook until the pakcoy stems are tender and the sauce lightly coats a spoon. Season with pepper if using.', { doneness: 'Sauce lightly coats; pakcoy stems yield but stay green.' }),
      ],
      tips: ['Keep the oil minimal. A splash of water is enough to start the garlic.'],
      storage: 'Cool and refrigerate. Best eaten the same day.',
    }),
    recipeBase({
      id: 'kit-r-02', name: 'Honey Garlic Chicken',
      description: 'Stove-cooked chicken breast with honey, garlic and vegetables. Starter recipe, not yet cooked or rated.',
      cuisine: 'Western', category: 'Savory', mealType: 'Dinner', servings: 2,
      prepMin: 15, cookMin: 20, equipment: ['stove'], tags: ['chicken', 'savory'],
      ingredients: [
        ing('boneless chicken breast', 300, 'g'), ing('garlic', 3, 'clove'), ing('honey', 1, 'tbsp'),
        ing('soy sauce', 1, 'tbsp'), ing('lemon', 0.5, 'piece'), ing('cooking oil', 1, 'tsp'),
        ing('green beans', 100, 'g'), ing('carrot', 1, 'piece'),
        ing('pepper', null, '', { optional: true }), ing('salt', null, '', { optional: true, prep: 'as needed' }),
      ],
      steps: [
        step(1, 'Marinate 300 g chicken breast with 3 cloves garlic, 1 tbsp honey, 1 tbsp soy sauce and juice of 1/2 lemon for 10 minutes in the refrigerator.', { minutes: 10 }),
        step(2, 'Warm 1 tsp cooking oil on the stove. Cook the chicken until thoroughly cooked, with no pink in the centre.', { heat: 'medium', doneness: 'Chicken is opaque throughout and juices run clear.' }),
        step(3, 'Cook 100 g green beans and 1 carrot on the stove until just tender. Season with pepper and salt as needed.'),
      ],
      tips: ['Honey burns easily. Keep the heat moderate and add a spoon of water if the pan darkens too fast.'],
    }),
    recipeBase({
      id: 'kit-r-03', name: 'Clear Chicken Soup', altName: 'Sup Ayam Bening',
      description: 'A clear chicken soup with carrot, potato and aromatics. Starter recipe, not yet cooked or rated.',
      cuisine: 'Indonesian', category: 'Savory', mealType: 'Lunch', servings: 2,
      prepMin: 15, cookMin: 35, equipment: ['stove'], tags: ['chicken', 'soup', 'savory'],
      ingredients: [
        ing('chicken', 300, 'g'), ing('carrot', 2, 'piece'), ing('potato', 1, 'piece', { prep: 'large' }),
        ing('onion', 0.5, 'piece'), ing('garlic', 3, 'clove'), ing('spring onion', 1, 'piece'),
        ing('celery', 1, 'piece', { prep: 'stalk' }), ing('water', 800, 'ml'),
        ing('salt', null, '', { optional: true }), ing('pepper', null, '', { optional: true }),
        ing('mushroom seasoning', null, '', { optional: true }),
      ],
      steps: [
        step(1, 'Put 300 g chicken in a pot with 800 ml water. Bring to a gentle simmer and skim the foam.', { heat: 'medium' }),
        step(2, 'Add 1/2 onion, 3 cloves garlic, 1 celery stalk, 2 carrots and 1 large potato. Simmer until the chicken is cooked and the vegetables are tender.', { minutes: 30, doneness: 'Chicken is cooked through; potato is tender.' }),
        step(3, 'Finish with 1 spring onion, salt and pepper. Mushroom seasoning is optional.'),
      ],
    }),
    recipeBase({
      id: 'kit-r-04', name: 'Lemon Garlic Dori',
      description: 'Stove-cooked dori with lemon, garlic and vegetables. Starter recipe, not yet cooked or rated. Dori nutrition stays incomplete until a verified pangasius record or product label is added.',
      cuisine: 'Western', category: 'Savory', mealType: 'Dinner', servings: 2,
      prepMin: 10, cookMin: 15, equipment: ['stove'], tags: ['fish', 'savory'],
      pendingVerification: ['Dori / pangasius nutrition record'],
      ingredients: [
        ing('dori fillet', 300, 'g'), ing('garlic', 3, 'clove'), ing('lemon', 0.5, 'piece'),
        ing('unsalted butter', 1, 'tsp', { substitutes: ['olive oil'] }),
        ing('green beans', 100, 'g'), ing('champignon mushrooms', 100, 'g'),
        ing('salt', null, '', { optional: true }), ing('pepper', null, '', { optional: true }),
        ing('parsley', null, '', { optional: true }),
      ],
      steps: [
        step(1, 'Pat 300 g dori dry. Season lightly with salt and pepper.'),
        step(2, 'Warm 1 tsp unsalted butter or olive oil on the stove. Cook 3 cloves garlic, then the dori, until the fish flakes.', { heat: 'medium', doneness: 'Fish flakes easily and is opaque.' }),
        step(3, 'Cook 100 g green beans and 100 g champignon mushrooms until tender. Finish with juice of 1/2 lemon and parsley if using.'),
      ],
    }),
    recipeBase({
      id: 'kit-r-05', name: 'Japanese Steamed Egg', altName: 'Chawanmushi',
      description: 'Silky egg custard. No dedicated steamer is assumed: use a covered pot and a raised heatproof rack. Starter recipe, not yet cooked or rated.',
      cuisine: 'Japanese', category: 'Savory', mealType: 'Dinner', servings: 2,
      prepMin: 15, cookMin: 20, equipment: ['stove'], tags: ['egg', 'japanese', 'savory'],
      ingredients: [
        ing('eggs', 3, 'piece'), ing('cooled stock', 250, 'ml'), ing('champignon mushrooms', 50, 'g'),
        ing('soy sauce', 1, 'tsp'), ing('sesame oil', 0.5, 'tsp'), ing('spring onion', 1, 'piece'),
      ],
      steps: [
        step(1, 'Beat 3 eggs gently with 250 ml cooled stock, 1 tsp soy sauce and 1/2 tsp sesame oil. Do not whip in foam.'),
        step(2, 'Divide into heatproof cups with 50 g champignon mushrooms. Cover each cup.'),
        step(3, 'Set a rack in a covered pot with a little simmering water. Steam until the custard is just set and still trembles.', { heat: 'low', doneness: 'Centre is set but still soft, not bubbled or spongy.' }),
        step(4, 'Finish with 1 spring onion.'),
      ],
      tips: ['A dedicated steamer is not required. Keep the water at a bare simmer so the egg does not turn honeycomb.'],
    }),
    recipeBase({
      id: puddingBase, name: 'Belgian Chocolate Pudding',
      description: 'Base chocolate pudding. The packet brand, weight and printed instructions are unknown and pending verification. Proposed method only.',
      cuisine: 'Western', category: 'Dessert', mealType: 'Dessert', servings: 2,
      prepMin: 10, cookMin: 10, equipment: ['stove'], tags: ['chocolate', 'pudding', 'dessert'],
      pendingVerification: ['Instant pudding brand', 'Packet weight', 'Packet liquid instructions'],
      ingredients: [
        ing('instant chocolate pudding', 1, 'pack', { prep: 'brand and weight pending verification' }),
        ing('full cream UHT milk', null, 'ml', { prep: 'quantity pending packet instructions' }),
        ing('dark chocolate', 50, 'g'), ing('salt', 1, 'pinch'), ing('vanilla extract', 0.5, 'tsp'),
        ing('sugar', null, 'g', { optional: true, prep: 'only if needed' }),
      ],
      steps: [
        step(1, 'Read the packet. Use the milk quantity printed for that brand. Do not guess a weight that is not on the pack.'),
        step(2, 'Warm the milk on the stove. Whisk in the pudding mix until it thickens.', { heat: 'medium-low' }),
        step(3, 'Melt 50 g dark chocolate into the pudding with a pinch of salt and 1/2 tsp vanilla. Add sugar only if needed.'),
        step(4, 'Cool, then chill. The texture should be creamy, not rubbery.', { texture: 'Creamy and spoonable.' }),
      ],
    }),
    recipeBase({
      id: 'kit-r-07', name: 'Homemade Vanilla Vla',
      description: 'A simple vanilla custard for pouring. Starter recipe, not yet cooked or rated.',
      cuisine: 'Western', category: 'Dessert', mealType: 'Dessert', servings: 2,
      prepMin: 5, cookMin: 12, equipment: ['stove'], tags: ['custard', 'dessert'],
      ingredients: [
        ing('full cream milk', 300, 'ml'), ing('sugar', 2, 'tbsp'), ing('egg yolk', 1, 'piece'),
        ing('cornstarch', 1, 'tbsp'), ing('vanilla extract', 0.5, 'tsp'), ing('salt', 1, 'pinch'),
        ing('butter', 1, 'tsp', { optional: true }),
      ],
      steps: [
        step(1, 'Whisk 1 egg yolk with 2 tbsp sugar, 1 tbsp cornstarch and a pinch of salt.'),
        step(2, 'Warm 300 ml full cream milk on the stove. Temper the yolk mix, then cook until the vla coats a spoon.', { heat: 'medium-low', doneness: 'Coats the back of a spoon; do not boil hard.' }),
        step(3, 'Take off the heat. Stir in 1/2 tsp vanilla and 1 tsp optional butter.'),
      ],
    }),
    variation('kit-r-08', 'Chocolate Strawberry Pudding', puddingBase, 'Dessert', [
      ing('strawberries', 150, 'g', { prep: 'hulled' }),
    ], 'Spoon the chocolate pudding into glasses and finish with 150 g strawberries. Proposed and untested.'),
    variation('kit-r-09', 'Chocolate Banana Banoffee Pudding', puddingBase, 'Dessert', [
      ing('banana', 1, 'piece'),
    ], 'Layer chocolate pudding with sliced banana. A biscuit base is optional and pending a product choice. Proposed and untested.'),
    variation('kit-r-10', 'Oreo Chocolate Pudding', puddingBase, 'Dessert', [
      ing('Oreo biscuits', 4, 'piece', { prep: 'product label pending' }),
    ], 'Fold crushed Oreo biscuits through the chocolate pudding. Confirm the biscuit label before relying on nutrition. Proposed and untested.'),
    variation('kit-r-11', 'Chocolate Espresso Pudding', puddingBase, 'Dessert', [
      ing('espresso', 30, 'ml', { prep: 'cooled' }),
    ], 'Stir 30 ml cooled espresso into the chocolate pudding. Proposed and untested.'),
    variation('kit-r-12', 'Chocolate Coconut Pudding', puddingBase, 'Dessert', [
      ing('coconut milk', 100, 'ml'),
    ], 'Replace part of the milk with 100 ml coconut milk after the packet quantity is known. Proposed and untested.'),
    variation('kit-r-13', 'Chocolate Regal Pudding with Homemade Vanilla Custard, Fresh Strawberries and Dark Chocolate Shavings', puddingBase, 'Dessert', [
      ing('Regal biscuits', 4, 'piece', { prep: 'product label pending' }),
      ing('strawberries', 100, 'g'),
      ing('dark chocolate', 10, 'g', { prep: 'shavings' }),
    ], 'Layer chocolate pudding with homemade vanilla vla, Regal biscuits, 100 g strawberries and 10 g dark chocolate shavings. Proposed and untested.'),
  ];
}

function variation(id, name, parentId, mealType, extraIng, description) {
  return recipeBase({
    id, name, description, cuisine: 'Western', category: 'Dessert', mealType,
    servings: 2, prepMin: 15, cookMin: 10, equipment: ['stove'],
    tags: ['chocolate', 'pudding', 'variation'], variationOf: parentId, parentId,
    ingredients: extraIng,
    steps: [step(1, description), step(2, 'Use the Belgian Chocolate Pudding base. Keep that original recipe unchanged.')],
    pendingVerification: ['Base pudding packet details'],
  });
}

export function seedKaiRecipes() {
  const items = [
    ['kit-k-01', 'Plain Cooked Chicken Training Bites', 'Homemade Training Treats', [ing('chicken breast', 100, 'g', { prep: 'plain, no salt, no garlic, no onion' })]],
    ['kit-k-02', 'Plain Pumpkin Purée', 'Healthy Snacks', [ing('pumpkin', 150, 'g', { prep: 'plain, cooked, no seasoning' })]],
    ['kit-k-03', 'Soft Cooked Carrot Bites', 'Healthy Snacks', [ing('carrot', 2, 'piece', { prep: 'plain, cooked until soft' })]],
    ['kit-k-04', 'Frozen Seedless Watermelon Treats', 'Frozen Treats', [ing('watermelon', 150, 'g', { prep: 'seedless flesh only, no rind' })]],
    ['kit-k-05', 'Plain Cucumber Snacks', 'Healthy Snacks', [ing('cucumber', 1, 'piece', { prep: 'plain, washed' })]],
    ['kit-k-06', 'Dog-Friendly Puppuccino Variation', 'Dog-Friendly Puppuccino', [ing('plain unsweetened milk alternative or water foam', null, '', { prep: 'pending product check; no xylitol, no chocolate, no whipped dairy default' })]],
    ['kit-k-07', 'Pumpkin and Chicken Treats', 'Homemade Training Treats', [ing('chicken breast', 80, 'g', { prep: 'plain' }), ing('pumpkin', 80, 'g', { prep: 'plain' })]],
  ];
  return items.map(([id, name, kaiCategory, ingredients]) => recipeBase({
    id, name, audience: 'Kai', kaiCategory, category: kaiCategory, mealType: 'Snack',
    cuisine: 'Kai', servings: null, status: 'To Try', proposed: true,
    description: 'Kai treat idea for ingredient screening. Portions stay pending until Kai\'s profile and a calorie target are known. Not a complete meal.',
    ingredients,
    steps: [step(1, 'Prepare plain, unseasoned, and keep separate from human seasoning.'), step(2, 'Do not set a portion until weight, life stage and a veterinarian calorie target are known.')],
    tags: ['kai', 'treat'],
  }));
}

export function matchNutrition(name) {
  const n = String(name || '').toLowerCase();
  for (const [alias, key] of ALIASES) {
    if (n === alias || n.indexOf(alias) !== -1) return key;
  }
  return '';
}

export function unitKey(unit) {
  const u = String(unit || '').toLowerCase().trim();
  if (u === 'sdt' || u === 'teaspoon' || u === 'teaspoons') return 'tsp';
  if (u === 'sdm' || u === 'tablespoon' || u === 'tablespoons') return 'tbsp';
  if (u === 'liter' || u === 'litre' || u === 'liters') return 'l';
  if (u === 'gram' || u === 'grams') return 'g';
  if (u === 'kilogram' || u === 'kilograms') return 'kg';
  if (u === 'pieces' || u === 'pcs') return 'piece';
  if (u === 'cloves') return 'clove';
  if (u === 'pinches') return 'pinch';
  if (u === 'packs' || u === 'packet' || u === 'packets') return 'pack';
  if (u === 'cups') return 'cup';
  return u;
}

export function toMl(qty, unit, prefs) {
  const q = Number(qty);
  if (!Number.isFinite(q)) return null;
  const u = unitKey(unit);
  const p = prefs || DEFAULT_PREFS;
  if (u === 'ml') return q;
  if (u === 'l') return q * 1000;
  if (u === 'tsp') return q * (p.teaspoonMl || 5);
  if (u === 'tbsp') return q * (p.tablespoonMl || 15);
  if (u === 'cup') return q * (p.cupMl || 240);
  return null;
}

export function toGrams(qty, unit) {
  const q = Number(qty);
  if (!Number.isFinite(q)) return null;
  const u = unitKey(unit);
  if (u === 'g') return q;
  if (u === 'kg') return q * 1000;
  return null;
}

export function ingredientGrams(item, prefs) {
  const key = item.nutritionKey || matchNutrition(item.name);
  const rec = key && NUTRITION[key];
  const q = item.quantity;
  if (q == null || q === '') return { grams: null, reason: 'Quantity is missing.' };
  const g = toGrams(q, item.unit);
  if (g != null) return { grams: g, reason: '' };
  const u = unitKey(item.unit);
  if (key === 'potato' && /large/i.test(item.prep || '') && rec && rec.grams.large) {
    return { grams: Number(q) * rec.grams.large, reason: '', source: rec.source + ' USDA large potato = 369 g.' };
  }
  if (rec && rec.grams && rec.grams[u] != null) {
    return { grams: Number(q) * rec.grams[u], reason: '', source: rec.source };
  }
  if (u === 'tbsp' && rec && rec.grams && rec.grams.tsp != null) {
    return { grams: Number(q) * 3 * rec.grams.tsp, reason: '', source: rec.source + ' Tablespoon taken as 3 teaspoons.' };
  }
  const ml = toMl(q, item.unit, prefs);
  if (ml != null && rec && rec.grams && rec.grams.ml != null) {
    return { grams: ml * rec.grams.ml, reason: '' };
  }
  if (ml != null && key === 'milk') {
    // USDA: 1 cup whole milk = 244 g, and the kitchen cup default is 240 ml.
    return { grams: ml * (244 / 240), reason: '', source: 'USDA household measure: 1 cup whole milk = 244 g; kitchen cup = 240 ml.' };
  }
  if (ml != null && (key === 'water' || key === 'stock' || key === 'coffee')) {
    if (key === 'water') return { grams: ml, reason: '', source: 'Water counted as 1 g per ml for kitchen use.' };
    return { grams: null, reason: 'Need a documented density or household weight for this liquid.' };
  }
  if (ml != null) return { grams: null, reason: 'Cannot convert millilitres to grams without a documented density or USDA household weight.' };
  return { grams: null, reason: 'Need a gram weight or a USDA household measure for this unit.' };
}

const JUDGMENT = /\b(salt|pepper|seasoning|cornstarch|maizena|thickener|yeast|baking powder|chilli|chili|cayenne)\b/i;

export function scaleRecipe(recipe, servings, prefs) {
  const from = Number(recipe.servings) || 2;
  const to = Math.max(0.5, Number(servings) || from);
  const factor = to / from;
  const flags = [];
  const ingredients = (recipe.ingredients || []).map((item) => {
    const copy = Object.assign({}, item);
    if (copy.quantity == null || copy.quantity === '') return copy;
    if (JUDGMENT.test(copy.name || '')) {
      copy.scaledQuantity = roundQty(Number(copy.quantity) * factor);
      copy.judgment = true;
      flags.push(copy.name + ' should be tasted and adjusted, not blindly multiplied.');
      return copy;
    }
    copy.scaledQuantity = roundQty(Number(copy.quantity) * factor);
    return copy;
  });
  if (factor !== 1) flags.push('Cooking time is not multiplied automatically. Watch doneness.');
  const scaled = Object.assign({}, recipe, { servings: to, ingredients, scaleFactor: factor, scaleFlags: flags });
  scaled.nutrition = estimateNutrition(scaled, prefs);
  scaled.badges = healthBadges(scaled, prefs);
  scaled.sugar = sugarAwareness(scaled, prefs);
  return scaled;
}

function roundQty(n) {
  if (!Number.isFinite(n)) return n;
  return Math.round(n * 100) / 100;
}

function addNut(target, key, value) {
  if (value == null || !Number.isFinite(value)) {
    target.missing[key] = true;
    return;
  }
  target[key] = (target[key] || 0) + value;
}

export function estimateNutrition(recipe, prefs) {
  const servings = Number(recipe.servings) || 2;
  const batch = { missing: {}, sources: [], incomplete: [] };
  const keys = ['kcal', 'protein', 'carb', 'sugar', 'addedSugar', 'fiber', 'fat', 'satfat', 'sodium'];
  keys.forEach((k) => { batch[k] = 0; });
  for (const item of recipe.ingredients || []) {
    if (item.optional && (item.quantity == null || item.quantity === '')) continue;
    const key = item.nutritionKey || matchNutrition(item.name);
    const rec = key && NUTRITION[key];
    const weighed = ingredientGrams(item, prefs);
    if (!rec) {
      batch.incomplete.push({ name: item.name, reason: 'No verified nutrition record for this ingredient.' });
      keys.forEach((k) => { if (k !== 'addedSugar') batch.missing[k] = true; });
      if (SWEETENER_WORDS.test(item.name || '')) batch.missing.addedSugar = true;
      continue;
    }
    if (weighed.grams == null) {
      batch.incomplete.push({ name: item.name, reason: weighed.reason });
      keys.forEach((k) => { if (k !== 'addedSugar') batch.missing[k] = true; });
      if (SWEETENER_WORDS.test(item.name || '') || ADDED_SUGAR_KEYS[key]) batch.missing.addedSugar = true;
      continue;
    }
    const factor = weighed.grams / 100;
    batch.sources.push({ name: item.name, fdcId: rec.fdcId, source: rec.source, grams: roundQty(weighed.grams) });
    ['kcal', 'protein', 'carb', 'sugar', 'fiber', 'fat', 'satfat', 'sodium'].forEach((k) => {
      if (rec.per100g[k] == null) batch.missing[k] = true;
      else addNut(batch, k, rec.per100g[k] * factor);
    });
    if (ADDED_SUGAR_KEYS[key] && rec.per100g.sugar != null) addNut(batch, 'addedSugar', rec.per100g.sugar * factor);
    else if (SWEETENER_WORDS.test(item.name || '') && rec.per100g.sugar != null) addNut(batch, 'addedSugar', rec.per100g.sugar * factor);
    else if (SWEETENER_WORDS.test(item.name || '')) batch.missing.addedSugar = true;
    else if (rec.per100g.sugar == null && /chocolate|pudding|oyster|biscuit|oreo|regal/i.test(item.name || '')) batch.missing.addedSugar = true;
  }
  const per = {};
  keys.forEach((k) => {
    if (batch.missing[k]) per[k] = null;
    else per[k] = roundQty(batch[k] / servings);
    if (batch.missing[k]) batch[k] = null;
    else batch[k] = roundQty(batch[k]);
  });
  const complete = batch.incomplete.length === 0 && keys.every((k) => !batch.missing[k] || k === 'addedSugar');
  return {
    estimate: true,
    label: 'Estimate from USDA FoodData Central where a match and weight exist. Not a laboratory analysis.',
    servings,
    batch, perServing: per,
    incomplete: batch.incomplete,
    missing: batch.missing,
    complete: complete && !batch.missing.kcal,
    sources: batch.sources,
  };
}

export function healthBadges(recipe, prefs) {
  const p = cleanPrefs(prefs);
  const t = p.badgeThresholds;
  const n = recipe.nutrition || estimateNutrition(recipe, p);
  const badges = [];
  const add = (id, color, title, rule, explanation, source) => {
    badges.push({
      id, color, title, rule, explanation, source,
      perServing: true,
      confidence: n.complete ? 'complete' : 'incomplete',
    });
  };
  if (!n.complete || n.perServing.kcal == null) {
    add('incomplete', 'gray', 'Nutrition Data Incomplete', 'Any required nutrient or ingredient weight is unknown.', 'Unknown values are left blank. They are not treated as zero.', 'Kitchen nutrition rule');
  }
  if ((recipe.pendingVerification || []).length) {
    add('label', 'gray', 'Ingredient Label Needed', 'A branded packet or product is unverified.', 'Scan or type the label before relying on the estimate.', 'Kitchen nutrition rule');
  }
  if (n.perServing.protein != null && n.perServing.protein >= t.proteinRichG) {
    add('protein', 'green', 'Protein Rich', 'Protein per serving ≥ ' + t.proteinRichG + ' g.', 'Personal kitchen threshold, not an official claim.', 'Personal preference threshold');
  }
  if (n.perServing.fiber != null && n.perServing.fiber >= t.fiberRichG) {
    add('fiber', 'green', 'Fiber Rich', 'Fiber per serving ≥ ' + t.fiberRichG + ' g.', 'Personal kitchen threshold, not an official claim.', 'Personal preference threshold');
  }
  const veg = (recipe.ingredients || []).some((i) => /pakcoy|carrot|green bean|celery|spinach|cucumber|pumpkin|tomato|vegetable/i.test(i.name || ''));
  if (veg) add('veg', 'green', 'Vegetable Rich', 'Recipe includes a vegetable ingredient.', 'Based on the ingredient list, not a nutrient assay.', 'Ingredient list');
  if (n.perServing.addedSugar != null && n.perServing.addedSugar <= t.lowAddedSugarG) {
    add('lowsugar', 'green', 'Low Added Sugar', 'Added sugar per serving ≤ ' + t.lowAddedSugarG + ' g.', 'Counts identified sweeteners such as sugar and honey. Honey is not treated as sugar-free.', 'Personal preference threshold');
  }
  const oilQty = (recipe.ingredients || []).filter((i) => /oil|butter/i.test(i.name || '') && i.quantity != null);
  if (p.preferMinimalOil && oilQty.length && oilQty.every((i) => Number(i.quantity) <= 1 && /tsp|sdt/.test(unitKey(i.unit) || i.unit))) {
    add('oil', 'green', 'Minimal Oil', 'Added fat is about 1 teaspoon or less in the written recipe.', 'Personal cooking preference.', 'Personal preference');
  }
  if (p.avoidDeepFry && !(recipe.tags || []).includes('deep-fried') && !/deep fry/i.test(recipe.description || '')) {
    add('nofry', 'green', 'No Deep Frying', 'Recipe is not written as a deep-fry method.', 'Personal cooking preference.', 'Personal preference');
  }
  const totalMin = (Number(recipe.prepMin) || 0) + (Number(recipe.cookMin) || 0);
  if (totalMin && totalMin <= 15) add('quick15', 'blue', 'Quick Meal', 'Prep + cook ≤ 15 minutes.', 'Uses the recipe times as written.', 'Recipe times');
  else if (totalMin && totalMin <= t.quickMealMin) add('quick', 'blue', 'Quick Meal', 'Prep + cook ≤ ' + t.quickMealMin + ' minutes.', 'Uses the recipe times as written.', 'Recipe times');
  if (recipe.difficulty === 'Easy') add('beginner', 'blue', 'Beginner Friendly', 'Difficulty is Easy.', 'As marked on the recipe.', 'Recipe field');
  if (n.perServing.addedSugar != null && n.perServing.addedSugar > t.lowAddedSugarG && n.perServing.addedSugar <= t.moderateAddedSugarG) {
    add('modsugar', 'yellow', 'Moderate Added Sugar', 'Added sugar per serving is above ' + t.lowAddedSugarG + ' g and at most ' + t.moderateAddedSugarG + ' g.', 'Awareness only. Not a diagnosis.', 'Personal preference threshold');
  }
  if (n.perServing.carb != null && n.perServing.carb >= t.higherCarbG) {
    add('carb', 'yellow', 'Higher Carbohydrate', 'Carbohydrate per serving ≥ ' + t.higherCarbG + ' g.', 'Awareness only.', 'Personal preference threshold');
  }
  if (n.perServing.sodium != null && n.perServing.sodium >= t.higherSodiumMg) {
    add('sodium', 'yellow', 'Higher Sodium', 'Sodium per serving ≥ ' + t.higherSodiumMg + ' mg.', 'Awareness only.', 'Personal preference threshold');
  }
  if (n.perServing.satfat != null && n.perServing.satfat >= t.higherSatFatG) {
    add('sat', 'yellow', 'Higher Saturated Fat', 'Saturated fat per serving ≥ ' + t.higherSatFatG + ' g.', 'Awareness only.', 'Personal preference threshold');
  }
  if (n.perServing.addedSugar != null && n.perServing.addedSugar > t.highAddedSugarG) {
    add('highsugar', 'orange', 'High Added Sugar', 'Added sugar per serving > ' + t.highAddedSugarG + ' g.', 'Honey and other natural sweeteners still count as added sugar here.', 'Personal preference threshold');
  }
  if ((recipe.mealType === 'Dessert' || recipe.category === 'Dessert') && n.perServing.addedSugar != null && n.perServing.addedSugar > t.lowAddedSugarG) {
    add('treat', 'orange', 'Occasional Treat', 'Dessert with more than a low amount of added sugar.', 'Enjoyable foods stay on the menu. This is a frequency cue, not a ban.', 'Personal preference');
  }
  if ((recipe.tags || []).includes('deep-fried')) {
    add('fried', 'orange', 'Deep Fried', 'Recipe is tagged deep-fried.', 'Default preference is to avoid deep frying.', 'Recipe tags');
  }
  return badges;
}

export function sugarAwareness(recipe, prefs) {
  const n = recipe.nutrition || estimateNutrition(recipe, prefs);
  const contributors = [];
  for (const item of recipe.ingredients || []) {
    if (SWEETENER_WORDS.test(item.name || '') || /chocolate|honey|pudding/i.test(item.name || '')) {
      contributors.push({
        name: item.name,
        quantity: item.scaledQuantity != null ? item.scaledQuantity : item.quantity,
        unit: item.unit,
        note: /honey|madu|coconut sugar|palm sugar|gula/i.test(item.name || '')
          ? 'This sweetener still counts toward sugar. It is not treated as sugar-free.'
          : '',
      });
    }
  }
  let explanation = 'Sugar and carbohydrate figures are estimates for awareness. They do not predict a glucose spike and they are not a diagnosis.';
  if (n.perServing.addedSugar != null && n.perServing.addedSugar > 10) {
    explanation = 'This recipe contains a substantial amount of added sugar from the sweeteners listed. A smaller serving or less added sweetener may be worth trying. Texture and taste can change.';
  } else if (n.missing && n.missing.addedSugar) {
    explanation = 'Added sugar cannot be fully calculated yet because a sweet ingredient has no verified added-sugar figure. Missing values are not treated as zero.';
  }
  return {
    title: 'Sugar & Carb Awareness',
    totalSugar: n.perServing.sugar,
    addedSugar: n.perServing.addedSugar,
    naturalSugar: (n.perServing.sugar != null && n.perServing.addedSugar != null) ? roundQty(Math.max(0, n.perServing.sugar - n.perServing.addedSugar)) : null,
    carb: n.perServing.carb,
    fiber: n.perServing.fiber,
    protein: n.perServing.protein,
    portion: recipe.servings,
    contributors,
    explanation,
    glycemicIndex: null,
    glycemicLoad: null,
    glycemicNote: 'Glycemic index and glycemic load are shown only when a credible ingredient-specific method is available. Mixed meals are not given invented numbers.',
    actions: ['Make it less sweet', 'Reduce added sugar by 25%', 'Reduce added sugar by 50%', 'Increase fiber', 'Add protein', 'Suggest a smaller portion', 'Compare original and lighter versions'],
  };
}

export function kaiScreen(ingredients) {
  const flags = [];
  const blocked = [];
  const review = [];
  for (const item of ingredients || []) {
    const name = String(item.name || item || '').toLowerCase();
    if (!name) continue;
    let hit = false;
    for (const rule of KAI_BLOCK) {
      if (rule.words.some((w) => name.indexOf(w) !== -1)) {
        blocked.push({ name: item.name || item, rule: rule.key, why: rule.why, badge: 'Unsafe for Dogs' });
        hit = true;
      }
    }
    for (const rule of KAI_HIDDEN) {
      if (rule.words.some((w) => name.indexOf(w) !== -1)) {
        review.push({ name: item.name || item, why: rule.why, badge: 'Veterinary Review Needed' });
        hit = true;
      }
    }
    if (!hit && !matchNutrition(name) && !/chicken|pumpkin|carrot|watermelon|cucumber|water|rice/.test(name)) {
      review.push({ name: item.name || item, why: 'This ingredient is not on the verified Kai list. It is flagged for review, not assumed safe.', badge: 'Ingredient Information Missing' });
    }
  }
  const passed = blocked.length === 0 && review.length === 0;
  if (passed) flags.push({ badge: 'Ingredient Screen Passed', why: 'No blocked or hidden-risk ingredient was found. This is not a universal safety guarantee.' });
  if (blocked.length) flags.push({ badge: 'Unsafe for Dogs', why: 'One or more blocked ingredients are present.' });
  if (review.length) flags.push({ badge: 'Veterinary Review Needed', why: 'At least one ingredient needs a label check or veterinary review.' });
  flags.push({ badge: 'Treat Only', why: 'Homemade extras stay extras. They do not replace a complete diet.' });
  flags.push({ badge: 'Portion Control', why: 'Treats and toppers generally stay within 10% of daily calories unless a veterinarian advises otherwise.' });
  return { passedScreen: passed, blocked, review, flags, safeClaim: false };
}

export function kaiPortionAdvice(profile, recipeNutrition) {
  const p = profile || {};
  if (!p.weightKg || !p.lifeStage) {
    return { ok: false, reason: 'Portions stay pending until Kai\'s current weight and life stage are recorded. Historical values are not assumed.' };
  }
  if (String(p.lifeStage).toLowerCase() === 'puppy' && !p.vetCalorieTarget) {
    return { ok: false, reason: 'Adult calorie estimates are not used for a growing puppy. A veterinarian-approved target is required.' };
  }
  if (!p.vetCalorieTarget) {
    return { ok: false, reason: 'A personalized portion needs a veterinarian-approved daily calorie target. None is stored.' };
  }
  if (!recipeNutrition || recipeNutrition.perServing.kcal == null) {
    return { ok: false, reason: 'Treat calories are unknown, so a portion is not calculated.' };
  }
  const cap = Number(p.vetCalorieTarget) * 0.1;
  return {
    ok: true,
    dailyTreatCapKcal: roundQty(cap),
    note: 'Homemade treats and toppers generally stay within 10% of the veterinarian daily calorie target, unless the veterinarian advises otherwise.',
  };
}

export function toxicIngestionReply(text) {
  if (/\b(ate|eaten|makan|keracunan|poison|toxic|xylitol|chocolate|cokelat)\b/i.test(text || '') && /\b(kai|dog|anjing)\b/i.test(text || '')) {
    return {
      urgent: true,
      text: 'If Kai may have eaten something toxic, contact a veterinarian or emergency clinic now. This kitchen will not give a home remedy or a recipe for that.',
    };
  }
  return null;
}

function canonName(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function shopGroup(name, audience) {
  if (audience === 'Kai') return "Kai's Ingredients";
  const n = String(name || '').toLowerCase();
  if (/chicken|beef|pork|ayam|daging/.test(n)) return 'Meat & Poultry';
  if (/dori|fish|ikan|prawn|udang|seafood/.test(n)) return 'Seafood';
  if (/pakcoy|carrot|potato|onion|celery|bean|mushroom|cucumber|pumpkin|spinach|vegetable|wortel|kentang/.test(n)) return 'Vegetables';
  if (/lemon|strawberry|banana|watermelon|fruit|mango/.test(n)) return 'Fruit';
  if (/milk|butter|cream|yogurt|cheese|susu/.test(n)) return 'Dairy';
  if (/egg|telur/.test(n)) return 'Eggs';
  if (/rice|potato|noodle|bread|oat|flour|cornstarch/.test(n)) return 'Carbohydrates';
  if (/salt|pepper|garlic|vanilla|spice/.test(n)) return 'Herbs & Spices';
  if (/sauce|soy|oyster|honey|kecap/.test(n)) return 'Sauces & Condiments';
  if (/sugar|chocolate|pudding|biscuit|oreo|regal|cocoa|coconut/.test(n)) return 'Baking & Dessert';
  return 'Other';
}

function compatibleAdd(a, b, prefs) {
  const g1 = toGrams(a.quantity, a.unit);
  const g2 = toGrams(b.quantity, b.unit);
  if (g1 != null && g2 != null) return { quantity: g1 + g2, unit: 'g' };
  const m1 = toMl(a.quantity, a.unit, prefs);
  const m2 = toMl(b.quantity, b.unit, prefs);
  if (m1 != null && m2 != null) return { quantity: m1 + m2, unit: 'ml' };
  if (unitKey(a.unit) === unitKey(b.unit) && a.quantity != null && b.quantity != null) {
    return { quantity: Number(a.quantity) + Number(b.quantity), unit: a.unit };
  }
  return null;
}

export function buildShoppingList(recipes, pantry, prefs) {
  const p = prefs || DEFAULT_PREFS;
  const map = new Map();
  for (const recipe of recipes || []) {
    for (const item of recipe.ingredients || []) {
      if (item.optional && (item.quantity == null || item.quantity === '')) continue;
      const key = canonName(item.name) + '|' + (recipe.audience === 'Kai' ? 'kai' : 'human');
      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          name: item.name, quantity: item.scaledQuantity != null ? item.scaledQuantity : item.quantity,
          unit: item.unit, group: shopGroup(item.name, recipe.audience),
          audience: recipe.audience || 'Human', recipes: [recipe.name],
          estimatedPriceIdr: item.priceIdr == null ? null : item.priceIdr,
          priceNote: item.priceIdr == null ? 'Estimated price not set. Current supermarket prices are not invented.' : 'Estimate only.',
        });
      } else {
        const add = compatibleAdd(
          { quantity: prev.quantity, unit: prev.unit },
          { quantity: item.scaledQuantity != null ? item.scaledQuantity : item.quantity, unit: item.unit },
          p,
        );
        if (add) { prev.quantity = add.quantity; prev.unit = add.unit; }
        prev.recipes.push(recipe.name);
      }
    }
  }
  const items = [];
  for (const row of map.values()) {
    const have = pantryMatch(row, pantry, p);
    const need = row.quantity == null ? null : Math.max(0, Number(row.quantity) - (have.quantity || 0));
    items.push(Object.assign(row, {
      available: have.quantity,
      availableUnit: have.unit,
      remaining: need,
      buy: need,
      checked: false,
      actualPriceIdr: null,
    }));
  }
  items.sort((a, b) => SHOP_GROUPS.indexOf(a.group) - SHOP_GROUPS.indexOf(b.group) || a.name.localeCompare(b.name));
  return {
    items,
    estimatedTotalIdr: items.every((i) => i.estimatedPriceIdr == null) ? null : items.reduce((s, i) => s + (i.estimatedPriceIdr || 0), 0),
    actualTotalIdr: null,
    note: 'Planning a recipe does not deduct pantry stock. Inventory changes only when a purchase or a cook is confirmed.',
  };
}

function pantryMatch(row, pantry, prefs) {
  const hits = (pantry || []).filter((p) => canonName(p.name) === canonName(row.name));
  if (!hits.length) return { quantity: 0, unit: row.unit };
  let totalG = 0; let totalMl = 0; let same = 0; let usedG = false; let usedMl = false;
  for (const h of hits) {
    const g = toGrams(h.quantity, h.unit);
    const m = toMl(h.quantity, h.unit, prefs);
    if (g != null) { totalG += g; usedG = true; }
    else if (m != null) { totalMl += m; usedMl = true; }
    else if (unitKey(h.unit) === unitKey(row.unit)) same += Number(h.quantity) || 0;
  }
  if (usedG && toGrams(row.quantity, row.unit) != null) return { quantity: totalG, unit: 'g' };
  if (usedMl && toMl(row.quantity, row.unit, prefs) != null) return { quantity: totalMl, unit: 'ml' };
  return { quantity: same, unit: row.unit };
}

export function shoppingWhatsApp(list) {
  const lines = ["Befa's Kitchen shopping list", ''];
  let group = '';
  for (const item of list.items || []) {
    if (item.group !== group) { group = item.group; lines.push(group); }
    const buy = item.buy == null ? '?' : (roundQty(item.buy) + ' ' + (item.unit || ''));
    lines.push('- ' + item.name + ': buy ' + buy.trim() + (item.available ? ' (have ' + item.available + ' ' + (item.availableUnit || '') + ')' : ''));
  }
  lines.push('');
  lines.push('Prices are estimates only when I have entered them.');
  return lines.join('\n');
}

export function cookbookHtml(recipes, title) {
  const masters = (recipes || []).filter((r) => r.status === 'Master Recipe' && r.audience !== 'Kai');
  const body = masters.map((r) => {
    const ings = (r.ingredients || []).map((i) => '<li>' + escapeHtml((i.quantity == null ? '' : i.quantity + ' ') + (i.unit || '') + ' ' + i.name) + '</li>').join('');
    const steps = (r.steps || []).map((s) => '<li>' + escapeHtml(s.text) + '</li>').join('');
    return '<article><h2>' + escapeHtml(r.name) + '</h2><p>' + escapeHtml(r.description || '') + '</p><h3>Ingredients</h3><ul>' + ings + '</ul><h3>Method</h3><ol>' + steps + '</ol>' +
      (r.secretNotes ? '<h3>Befa\'s Secret Notes</h3><p>' + escapeHtml(r.secretNotes) + '</p>' : '') + '</article>';
  }).join('');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + escapeHtml(title || "Befa's Master Cookbook") + '</title>' +
    '<style>body{font-family:Georgia,serif;max-width:720px;margin:40px auto;color:#2b2118;background:#fbf6ee;padding:24px}h1,h2{font-weight:600}article{page-break-after:always;margin-bottom:48px}</style></head><body>' +
    '<h1>' + escapeHtml(title || "Befa's Master Cookbook") + '</h1><p>Personally approved master recipes only. Original versions stay in the recipe history.</p>' +
    (body || '<p>No master recipes yet. A recipe becomes a master only when you approve it.</p>') +
    '</body></html>';
}

export function recipeHtml(recipe) {
  return cookbookHtml([Object.assign({}, recipe, { status: 'Master Recipe' })], recipe.name);
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function canPromoteToMaster(recipe, explicit) {
  if (!explicit) return { ok: false, reason: 'A recipe becomes a Master Recipe only when you explicitly approve it.' };
  if (!recipe) return { ok: false, reason: 'Recipe not found.' };
  if (recipe.status === 'To Try' || recipe.status === 'Wishlist') {
    return { ok: false, reason: 'Cook and review this recipe before approving a master version.' };
  }
  return { ok: true };
}

export function applyStatus(recipe, status) {
  if (STATUSES.indexOf(status) === -1) throw fail('Choose a recipe status from the list.');
  if (status === 'Master Recipe') throw fail('Use Approve master to promote a recipe. Status alone cannot do that.');
  const next = Object.assign({}, recipe, { status, updated: witaStamp() });
  return next;
}

export function snapshotVersion(recipe, label, kind) {
  return {
    id: uid('ver'),
    recipeId: recipe.id,
    label: label || 'Version',
    kind: kind || 'snapshot',
    created: witaStamp(),
    servings: recipe.servings,
    ingredients: JSON.parse(JSON.stringify(recipe.ingredients || [])),
    steps: JSON.parse(JSON.stringify(recipe.steps || [])),
    secretNotes: recipe.secretNotes || '',
    notes: '',
  };
}

export function compareVersions(a, b) {
  const left = {};
  (a.ingredients || []).forEach((i) => { left[canonName(i.name)] = i; });
  const rows = [];
  const seen = {};
  (b.ingredients || []).forEach((i) => {
    const key = canonName(i.name);
    seen[key] = 1;
    const prev = left[key];
    const changed = !prev || String(prev.quantity) !== String(i.quantity) || unitKey(prev.unit) !== unitKey(i.unit);
    rows.push({ name: i.name, from: prev ? ((prev.quantity == null ? '' : prev.quantity) + ' ' + (prev.unit || '')) : '—', to: (i.quantity == null ? '' : i.quantity) + ' ' + (i.unit || ''), changed });
  });
  Object.keys(left).forEach((key) => {
    if (!seen[key]) rows.push({ name: left[key].name, from: (left[key].quantity || '') + ' ' + (left[key].unit || ''), to: '—', changed: true });
  });
  return rows;
}

export function cleanLog(raw, today) {
  const srcLog = raw || {};
  const ratings = {};
  RATING_KEYS.forEach((k) => {
    if (srcLog.ratings && srcLog.ratings[k] != null && srcLog.ratings[k] !== '') {
      const n = Number(srcLog.ratings[k]);
      if (!Number.isFinite(n) || n < 1 || n > 10) throw fail('Ratings use a 1 to 10 scale.');
      ratings[k] = n;
    }
  });
  return {
    id: srcLog.id || uid('log'),
    recipeId: clip(srcLog.recipeId, 40),
    versionId: clip(srcLog.versionId, 40),
    when: srcLog.when || witaStamp(),
    day: (srcLog.when || today || witaDate()).slice(0, 10),
    actualIngredients: Array.isArray(srcLog.actualIngredients) ? srcLog.actualIngredients : [],
    durationMin: srcLog.durationMin == null || srcLog.durationMin === '' ? null : Number(srcLog.durationMin),
    equipment: clip(srcLog.equipment, 200),
    changes: clip(srcLog.changes, 2000),
    substitutions: clip(srcLog.substitutions, 1000),
    worked: clip(srcLog.worked, 2000),
    didNotWork: clip(srcLog.didNotWork, 2000),
    improve: clip(srcLog.improve, 2000),
    photos: Array.isArray(srcLog.photos) ? srcLog.photos.slice(0, 8) : [],
    people: clip(srcLog.people, 200),
    feedback: clip(srcLog.feedback, 1000),
    cookAgain: srcLog.cookAgain == null ? null : !!srcLog.cookAgain,
    nextExperiment: clip(srcLog.nextExperiment, 1000),
    ratings,
    quick: Array.isArray(srcLog.quick) ? srcLog.quick.filter((q) => QUICK_FEEDBACK.indexOf(q) !== -1) : [],
    planned: !!srcLog.planned,
    aiSuggestion: null,
    approved: false,
  };
}

export function parseNaturalLanguage(text, state) {
  const raw = clip(text, 4000);
  if (!raw) throw fail('Write or say what you want the kitchen to do.');
  const urgent = toxicIngestionReply(raw);
  if (urgent) return { intent: 'urgent', urgent, summary: urgent.text };
  const recipes = (state && state.recipes) || [];
  const named = findRecipes(raw, recipes);
  const planned = /\b(next time|lain kali|nanti|besok coba|should|cukup|kurangi)\b/i.test(raw) && !/\b(tadi|today|hari ini|i tried|aku tadi|just cooked)\b/i.test(raw);
  const cooked = /\b(tadi|today|hari ini|i tried|aku tadi|i made|aku bikin|just cooked|selesai masak)\b/i.test(raw);
  const master = /\b(master recipe|save this as my master|jadikan master)\b/i.test(raw);
  const shop = /\b(shopping list|daftar belanja|belanja besok)\b/i.test(raw);
  const pantry = parsePantryUtterance(raw);
  const compare = /\b(difference|compare|bandingkan|perbedaan)\b/i.test(raw);
  const cookWith = /\b(what can i cook|bisa masak apa|with chicken|pakai ayam)\b/i.test(raw);
  if (named.ambiguous) {
    return { intent: 'clarify', question: 'Which recipe do you mean?', choices: named.choices, summary: 'More than one recipe matches that name.' };
  }
  if (pantry.length) return { intent: 'pantry', items: pantry, summary: 'Add these items to the pantry after you confirm.' };
  if (master) return { intent: 'master', recipeId: named.one && named.one.id, summary: 'Master promotion still needs your explicit approval.' };
  if (shop) return { intent: 'shopping', summary: "Prepare tomorrow's shopping list from the meal plan." };
  if (compare) return { intent: 'compare', recipeId: named.one && named.one.id, summary: 'Compare the first and latest versions.' };
  if (cookWith) return { intent: 'whatcanicook', query: raw, summary: 'Find recipes that fit the ingredients you named.' };
  if (cooked) {
    return {
      intent: 'log',
      recipeId: named.one && named.one.id,
      recipeName: named.one && named.one.name,
      planned: false,
      extracted: extractAdjustments(raw),
      summary: 'Save a cooking log of what you actually did. AI suggestions stay separate.',
    };
  }
  if (planned) {
    return {
      intent: 'planned',
      recipeId: named.one && named.one.id,
      extracted: extractAdjustments(raw),
      planned: true,
      summary: 'Store this as a planned experiment, not a completed cook.',
    };
  }
  if (/\b(save this recipe|simpan resep)\b/i.test(raw)) return { intent: 'save', summary: 'Save the recipe as To Try, not as cooked or mastered.' };
  return { intent: 'chef', query: raw, recipeId: named.one && named.one.id, summary: 'Ask My Chef can help. Nothing is saved until you confirm.' };
}

function findRecipes(text, recipes) {
  const t = String(text || '').toLowerCase();
  const hits = (recipes || []).filter((r) => {
    const names = [r.name, r.altName].filter(Boolean).map((n) => n.toLowerCase());
    return names.some((n) => n.length > 3 && t.indexOf(n) !== -1);
  });
  if (hits.length === 1) return { one: hits[0], ambiguous: false, choices: hits };
  if (hits.length > 1) return { one: null, ambiguous: true, choices: hits.map((r) => ({ id: r.id, name: r.name })) };
  if (/\bpuding|pudding\b/i.test(t)) {
    const puddings = (recipes || []).filter((r) => /pudding|puding/i.test(r.name));
    if (puddings.length > 1) return { one: null, ambiguous: true, choices: puddings.map((r) => ({ id: r.id, name: r.name })) };
    if (puddings.length === 1) return { one: puddings[0], ambiguous: false, choices: puddings };
  }
  return { one: null, ambiguous: false, choices: [] };
}

function extractAdjustments(text) {
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)\s*(ml|l|g|kg|tbsp|tsp|sdm|sdt|sendok makan|sendok teh)\s+(?:of\s+)?([a-zA-Z\u00C0-\u024F ]{2,40})/gi;
  let m;
  while ((m = re.exec(text))) {
    out.push({ quantity: Number(String(m[1]).replace(',', '.')), unit: m[2], name: m[3].trim() });
  }
  const id = text.match(/susu\s+(\d+(?:[.,]\d+)?)\s*ml/i);
  if (id) out.push({ quantity: Number(id[1].replace(',', '.')), unit: 'ml', name: 'milk' });
  const sugar = text.match(/gula(?:nya)?\s+(?:cukup\s+)?(?:satu|1)\s+sendok makan/i);
  if (sugar) out.push({ quantity: 1, unit: 'tbsp', name: 'sugar' });
  return out;
}

export function parsePantryUtterance(text) {
  const items = [];
  const re = /(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|liter|litre)?\s+(?:of\s+)?([a-zA-Z\u00C0-\u024F]+(?:\s+[a-zA-Z\u00C0-\u024F]+)?)/gi;
  if (!/\b(bought|beli|i have|punya|kulkas|fridge|pantry)\b/i.test(text || '')) return items;
  let m;
  while ((m = re.exec(text))) {
    const unit = m[2] ? unitKey(m[2]) : 'piece';
    items.push({ name: m[3].trim(), quantity: Number(String(m[1]).replace(',', '.')), unit: unit === 'liter' ? 'l' : unit });
  }
  return items;
}

function equipmentOk(recipe, prefs) {
  const have = (prefs.equipment || []).map((x) => x.toLowerCase());
  return (recipe.equipment || []).every((eq) => have.indexOf(String(eq).toLowerCase()) !== -1);
}

function disliked(recipe, prefs) {
  const blob = JSON.stringify(recipe).toLowerCase();
  return (prefs.dislike || []).some((d) => blob.indexOf(d) !== -1);
}

export function dailyRecommendations(state, day, prefs, opts) {
  const p = cleanPrefs(prefs);
  const recipes = ((state && state.recipes) || []).filter((r) => r.audience !== 'Kai' && r.status !== 'Archived');
  const kai = ((state && state.recipes) || []).filter((r) => r.audience === 'Kai');
  const history = (state && state.recos) || [];
  const held = {};
  history.forEach((row) => {
    if (row.day && dayDiff(row.day, day) < p.featuredHoldDays) held[row.featuredId] = 1;
  });
  const usable = recipes.filter((r) => equipmentOk(r, p) && !disliked(r, p) && !(r.ingredients || []).some((i) => /broccoli/i.test(i.name || '')));
  const filter = (opts && opts.filter) || '';
  let pool = usable.slice();
  if (filter === 'under15') pool = pool.filter((r) => ((r.prepMin || 0) + (r.cookMin || 0)) <= 15);
  if (filter === 'under30') pool = pool.filter((r) => ((r.prepMin || 0) + (r.cookMin || 0)) <= 30);
  if (filter === 'sweet') pool = pool.filter((r) => r.mealType === 'Dessert' || r.category === 'Dessert');
  if (filter === 'indonesian') pool = pool.filter((r) => r.cuisine === 'Indonesian');
  if (filter === 'japanese') pool = pool.filter((r) => r.cuisine === 'Japanese');
  if (filter === 'highprotein') pool = pool.filter((r) => /chicken|egg|tofu|fish|dori/i.test(JSON.stringify(r.ingredients)));
  if (filter === 'kai') pool = kai.filter((r) => kaiScreen(r.ingredients).blocked.length === 0);
  const seed = hashDay(day + '|' + filter);
  const pick = (list, offset) => list.length ? list[(seed + offset) % list.length] : null;
  const featuredPool = pool.filter((r) => !held[r.id] && r.status === 'To Try');
  const featured = pick(featuredPool.length ? featuredPool : pool, 0);
  const savory = pool.filter((r) => r.category !== 'Dessert' && r.mealType !== 'Dessert' && r.mealType !== 'Drinks');
  const byMeal = (meal, offset, fallback) => pick(pool.filter((r) => r.mealType === meal), offset) || pick(fallback || [], offset);
  return {
    day, filter, stable: true,
    featured,
    breakfast: byMeal('Breakfast', 1, savory),
    lunch: byMeal('Lunch', 2, savory),
    dinner: byMeal('Dinner', 3, savory),
    snack: byMeal('Snack', 4, savory),
    dessert: p.enjoySweet ? (byMeal('Dessert', 5, pool.filter((r) => r.category === 'Dessert'))) : null,
    drink: pick(pool.filter((r) => r.mealType === 'Drinks'), 6),
    kai: kai.filter((r) => kaiScreen(r.ingredients).blocked.length === 0)[seed % Math.max(1, kai.length)] || null,
    excluded: {
      broccoli: true,
      unavailableEquipment: p.unconfirmedEquipment,
    },
    note: 'Recommendations stay the same for this WITA day until you refresh or replace them.',
  };
}

function hashDay(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function dayDiff(a, b) {
  const da = Date.parse(a + 'T00:00:00+08:00');
  const db = Date.parse(b + 'T00:00:00+08:00');
  return Math.round(Math.abs(db - da) / 86400000);
}

export function whatCanICook(recipes, pantry, prefs) {
  const have = (pantry || []).map((p) => canonName(p.name));
  return (recipes || []).filter((r) => r.audience !== 'Kai' && equipmentOk(r, prefs || DEFAULT_PREFS)).map((r) => {
    const needed = (r.ingredients || []).filter((i) => !i.optional && i.quantity != null);
    const missing = needed.filter((i) => !have.some((h) => h.indexOf(canonName(i.name)) !== -1 || canonName(i.name).indexOf(h) !== -1));
    return { id: r.id, name: r.name, missing: missing.map((m) => m.name), canCook: missing.length === 0 };
  }).sort((a, b) => a.missing.length - b.missing.length);
}

export function dashboardStats(state) {
  const recipes = (state.recipes || []).filter((r) => r.audience !== 'Kai' && r.status !== 'Archived');
  const logs = (state.logs || []).filter((l) => !l.planned);
  const cookedIds = {};
  logs.forEach((l) => { if (l.recipeId) cookedIds[l.recipeId] = 1; });
  const ratings = recipes.map((r) => r.rating).filter((n) => n != null);
  const times = recipes.map((r) => (Number(r.prepMin) || 0) + (Number(r.cookMin) || 0)).filter((n) => n > 0);
  const month = witaDate().slice(0, 7);
  const triedMonth = {};
  logs.forEach((l) => { if ((l.day || '').slice(0, 7) === month) triedMonth[l.recipeId] = 1; });
  const freq = {};
  logs.forEach((l) => { freq[l.recipeId] = (freq[l.recipeId] || 0) + 1; });
  let top = null; let topN = 0;
  Object.keys(freq).forEach((id) => { if (freq[id] > topN) { topN = freq[id]; top = id; } });
  const spend = (state.purchases || []).reduce((s, p) => s + (Number(p.actualPriceIdr) || 0), 0);
  return {
    totalRecipes: recipes.length,
    uniqueCooked: Object.keys(cookedIds).length,
    perfected: recipes.filter((r) => r.status === 'Master Recipe').length,
    triedThisMonth: Object.keys(triedMonth).length,
    averageRating: ratings.length ? roundQty(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null,
    averagePrepMin: times.length ? roundQty(times.reduce((a, b) => a + b, 0) / times.length) : null,
    grocerySpendIdr: (state.purchases || []).length ? spend : null,
    mostCookedId: top,
    note: 'Statistics use stored recipes, logs and purchases only. Empty history stays empty.',
  };
}

export function humanNutritionTotal(planItems, recipes) {
  const totals = { kcal: 0, missing: false, audience: 'Human' };
  (planItems || []).forEach((item) => {
    const recipe = (recipes || []).find((r) => r.id === item.recipeId);
    if (!recipe || recipe.audience === 'Kai') return;
    const n = estimateNutrition(scaleRecipe(recipe, item.servings || recipe.servings));
    if (n.perServing.kcal == null) totals.missing = true;
    else totals.kcal += n.perServing.kcal * (item.servings || recipe.servings || 1);
  });
  if (totals.missing) totals.kcal = null;
  return totals;
}

export function kaiNutritionTotal(planItems, recipes) {
  const totals = { kcal: 0, missing: false, audience: 'Kai' };
  (planItems || []).forEach((item) => {
    const recipe = (recipes || []).find((r) => r.id === item.recipeId);
    if (!recipe || recipe.audience !== 'Kai') return;
    const n = estimateNutrition(recipe);
    if (n.batch.kcal == null) totals.missing = true;
    else totals.kcal += n.batch.kcal;
  });
  if (totals.missing) totals.kcal = null;
  return totals;
}

export function lighterVersion(recipe, mode) {
  const next = JSON.parse(JSON.stringify(recipe));
  next.id = uid('var');
  next.name = recipe.name + ' · lighter idea';
  next.status = 'To Try';
  next.proposed = true;
  next.parentId = recipe.id;
  const notes = [];
  (next.ingredients || []).forEach((item) => {
    if (!/sugar|honey|gula|madu/i.test(item.name || '') || item.quantity == null) return;
    if (mode === '25') item.quantity = roundQty(Number(item.quantity) * 0.75);
    if (mode === '50' || mode === 'less') item.quantity = roundQty(Number(item.quantity) * 0.5);
    notes.push(item.name + ' reduced. Sweetness, browning and texture may change. This is a proposal, not a cooked result.');
  });
  next.secretNotes = notes.join(' ');
  return next;
}

export function presentRecipe(recipe, prefs) {
  const scaled = scaleRecipe(recipe, recipe.servings || 2, prefs);
  return Object.assign({}, recipe, {
    nutrition: scaled.nutrition,
    badges: scaled.badges,
    sugar: scaled.sugar,
    kai: recipe.audience === 'Kai' ? kaiScreen(recipe.ingredients) : null,
  });
}

export function emptyKaiProfile() {
  return {
    name: 'Kai', sex: 'female', rescue: true,
    dob: '', ageNote: '', weightKg: null, weightHistory: [],
    breed: '', lifeStage: '', activity: '', bodyCondition: '',
    allergies: [], intolerances: [], conditions: [],
    commercialFood: '', treatPreferences: '', vetNotes: '',
    vetCalorieTarget: null,
  };
}

export function counts(rows) {
  const c = { recipes: 0, logs: 0, pantry: 0, shop: 0 };
  (rows || []).forEach((r) => {
    if (r.kind === 'Recipe') c.recipes += 1;
    if (r.kind === 'Log') c.logs += 1;
    if (r.kind === 'Pantry') c.pantry += 1;
    if (r.kind === 'Shop') c.shop += 1;
  });
  return c;
}
