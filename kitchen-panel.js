/* kitchen-panel.js — Befa's Kitchen (28 Dec 2026).
   Living recipe book on its own Kitchen tab. Data stays behind the OS key
   and is kept in the private Notion database "Befa's Kitchen". Starter
   recipes are To Try. Nothing here invents ratings, inventory or history. */
(function () {
  'use strict';
  var ROOT = 'kitchen-root';
  var AREAS = [
    ['dash', 'Dashboard'], ['daily', 'Daily'], ['library', 'Library'], ['master', 'Master'],
    ['exp', 'Experiments'], ['plan', 'Planner'], ['shop', 'Shopping'], ['pantry', 'Pantry'],
    ['nutri', 'Nutrition'], ['kai', "Kai"], ['hist', 'History'], ['set', 'Settings']
  ];
  var FILTERS = [
    ['', 'Surprise Me'], ['healthy', 'Healthy & Easy'], ['under15', 'Under 15 Minutes'],
    ['under30', 'Under 30 Minutes'], ['highprotein', 'High Protein'], ['sweet', 'Something Sweet'],
    ['indonesian', 'Indonesian Food'], ['japanese', 'Japanese Food'], ['comfort', 'Comfort Food'],
    ['have', 'Use What I Have'], ['budget', 'Budget Friendly'], ['two', 'Cooking for Two'],
    ['dive', 'Post-Diving Meal'], ['kai', 'Something for Kai']
  ];
  var S = {
    area: 'dash', data: null, err: '', msg: '', loading: false, saving: false,
    recipeId: '', servings: 0, view: 'grid', q: '', status: '', cook: null, filling: false,
    photoQueue: [], photoActive: 0, photoBlobs: {},
    shopText: '', compare: null, chef: '', chefOut: null, filter: '',
    pantry: null, pantryQ: '', pantryLoading: false, scan: null, ideas: null, cookNote: '',
    cookAsk: { mealType: '', time: '', cuisine: '', servings: '2', mode: 'flex', buyLimit: '3' }
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function recipeName(r) {
    var name = String((r && r.name) || '').trim();
    if (!name) name = String((r && (r.title || r.altName)) || '').trim();
    return name || 'Recipe';
  }
  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function unauth() { if (typeof osUnauthorised === 'function') osUnauthorised(); }
  function toast(msg) { S.msg = msg || ''; }

  function css() {
    if (document.getElementById('kitchen-css')) return;
    var s = document.createElement('style');
    s.id = 'kitchen-css';
    s.textContent = [
      '#kitchen-root{margin-top:10px;padding-bottom:28px}',
      '.k-nav{display:flex;gap:8px;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 0 12px;position:sticky;top:52px;z-index:20;background:linear-gradient(180deg,rgba(3,7,15,.96),rgba(3,7,15,.82))}',
      '.k-nav button,.k-btn,.k-chip{min-height:44px;border-radius:999px;border:1px solid var(--aqualine);background:rgba(46,230,255,.06);color:var(--ink);padding:10px 14px;font:600 13px/1.2 var(--sans);cursor:pointer}',
      '.k-nav button.on,.k-chip.on{background:linear-gradient(180deg,var(--aqua),var(--aqua2));color:#04121f;border-color:var(--aqua)}',
      '.k-btn.gold{background:linear-gradient(180deg,#e8d7a8,#cbb57a);color:#2b2118;border-color:#e8d7a8}',
      '.k-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}',
      '.k-card{background:linear-gradient(165deg,rgba(18,48,62,.55),rgba(8,22,32,.7));border:1px solid rgba(232,215,168,.18);border-radius:20px;padding:16px;box-shadow:var(--shadow)}',
      '.k-card h3{margin:0 0 6px;font-family:var(--serif);color:#f3e6c4;font-size:20px}',
      '.k-muted{color:var(--muted);font-size:13px;line-height:1.45}',
      '.k-row{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}',
      '.k-badge{display:inline-flex;align-items:center;min-height:28px;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;margin:0 6px 6px 0}',
      '.k-badge.green{background:#1f4d3a;color:#c9f5dc}.k-badge.blue{background:#16384d;color:#b9ecff}',
      '.k-badge.yellow{background:#4d4316;color:#ffe9a8}.k-badge.orange{background:#4d2c16;color:#ffd0b0}',
      '.k-badge.gray{background:#2a3340;color:#d5dee8}',
      '.k-field,textarea.k-field,select.k-field{width:100%;min-height:44px;border-radius:12px;border:1px solid var(--aqualine);background:rgba(255,255,255,.04);color:var(--ink);padding:10px 12px;font:15px var(--sans)}',
      'textarea.k-field{min-height:96px}',
      '.k-stat{font-variant-numeric:tabular-nums;font-size:22px;color:var(--aquasoft);font-family:var(--serif)}',
      '.k-cook{position:fixed;inset:0;z-index:200;background:#071018;color:#f4efe4;padding:calc(18px + env(safe-area-inset-top)) 18px calc(18px + env(safe-area-inset-bottom));overflow:auto}',
      '.k-cook h2{font-size:28px;line-height:1.25;font-family:var(--serif)}',
      '.k-cook .k-btn{min-height:52px;font-size:16px}',
      '.k-list .k-card{display:flex;justify-content:space-between;gap:12px;align-items:center}',
      '.k-photo-wrap{position:relative;display:block;width:100%;height:168px;margin:0 0 12px}',
      '.k-photo{display:block;width:100%;height:168px;object-fit:cover;object-position:center;border-radius:14px;margin:0 0 12px;background:linear-gradient(160deg,#3a2a1c,#1a2830)}',
      '.k-photo-wrap .k-photo-ph{width:100%;height:100%;margin:0}',
      '.k-photo-wrap img.k-photo{position:absolute;inset:0;margin:0;opacity:0;object-fit:cover;object-position:center}',
      '.k-photo-wrap img.k-photo.is-on{opacity:1}',
      '.k-photo-ph{display:flex;align-items:center;justify-content:center;color:#f3e6c4;font-family:var(--serif);font-size:42px}',
      '.k-list .k-photo,.k-list .k-photo-wrap{width:88px;height:88px;margin:0;flex:none}',
      '.k-detail-photo,.k-photo-wrap.k-detail-photo{height:240px}',
      '.k-today-photo,.k-photo-wrap.k-today-photo{width:min(100%,480px);height:auto;aspect-ratio:16/10;max-height:280px}',
      '.k-soon{border-color:#e8d7a8;box-shadow:0 0 0 1px rgba(232,215,168,.35)}',
      '.k-amt{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}',
      '.k-amt button{min-height:40px;padding:8px 10px}',
      '.k-qty{display:flex;gap:8px;align-items:center;margin-top:8px}',
      '.k-qty button{min-width:44px}',
      '@media(max-width:720px){.k-grid{grid-template-columns:1fr}.k-nav{top:168px}}'
    ].join('');
    document.head.appendChild(s);
  }

  function pantryApi(method, body) {
    return fetch('/api/notion?pantry=1', { method: method, headers: headers(), body: body ? JSON.stringify(Object.assign({ pantry: true }, body)) : undefined })
      .then(function (r) {
        if (r.status === 401) { unauth(); throw new Error('OS key refused'); }
        return r.text().then(function (t) {
          var j = {};
          try { j = t ? JSON.parse(t) : {}; } catch (e) { throw new Error('Pantry could not be reached. Try Reload.'); }
          if (!r.ok || j.error) throw new Error(j.error || 'Pantry request failed');
          return j;
        });
      });
  }

  function api(method, body, query) {
    var url = '/api/notion?kitchen=1' + (query || '');
    return fetch(url, { method: method, headers: headers(), body: body ? JSON.stringify(Object.assign({ kitchen: true }, body)) : undefined })
      .then(function (r) {
        if (r.status === 401) { unauth(); throw new Error('OS key refused'); }
        return r.text().then(function (t) {
          var j = {};
          try { j = t ? JSON.parse(t) : {}; } catch (e) { throw new Error('Kitchen could not be reached. Try Reload.'); }
          if (!r.ok || j.error) throw new Error(j.error || 'Kitchen request failed');
          return j;
        });
      });
  }

  function readDesk() {
    try {
      var d = JSON.parse(localStorage.getItem('plos_kitchen_desk') || 'null');
      return d && d.ok && Array.isArray(d.recipes) ? d : null;
    } catch (e) { return null; }
  }
  function writeDesk(d) {
    try { if (d && d.ok && Array.isArray(d.recipes)) localStorage.setItem('plos_kitchen_desk', JSON.stringify(d)); } catch (e) { /* quota or private mode */ }
  }
  function savedArea() {
    var ids = AREAS.map(function (a) { return a[0]; });
    try {
      var hash = String(window.location.hash || '').replace(/^#/, '').split('/');
      if (hash[0] === 'kitchen' && ids.indexOf(hash[1]) !== -1) return hash[1];
      var stored = localStorage.getItem('plos_kitchen_area') || '';
      if (ids.indexOf(stored) !== -1) return stored;
    } catch (e) { /* storage blocked */ }
    return 'dash';
  }
  function rememberArea() {
    try { localStorage.setItem('plos_kitchen_area', S.area); } catch (e) { /* storage blocked */ }
    try { window.history.replaceState(null, '', '#kitchen' + (S.area && S.area !== 'dash' ? '/' + S.area : '')); } catch (e) { /* file preview */ }
  }
  function applyDesk(d) {
    S.data = d; S.err = ''; S.loading = false;
    var build = document.getElementById('build-id');
    if (build && d.build) build.textContent = 'Build ' + d.build;
    draw(); fillPhotos();
  }

  function load() {
    var cached = readDesk();
    if (cached) applyDesk(cached);
    else { S.loading = true; draw(); }
    return api('GET').then(function (d) {
      writeDesk(d);
      applyDesk(d);
    })
      .catch(function (e) {
      S.loading = false;
      if (S.data) { S.msg = 'Refreshing…'; S.err = ''; }
      else S.err = e.message;
      draw();
    });
  }

  function act(body) {
    S.saving = true; draw();
    return api('POST', body).then(function (d) {
      if (d.recipes) { S.data = d; writeDesk(d); }
      S.msg = d.message || 'Saved.';
      S.saving = false;
      if (d.shop) S.data.shops = d.shops || S.data.shops;
      if (d.whatsapp) S.shopText = d.whatsapp;
      if (d.html) openHtml(d.html);
      if (d.text) { S.shopText = d.text; copyText(d.text); }
      if (d.recipes) fillPhotos();
      if (d.recipe && body.action === 'scale') {
        S.data.recipes = (S.data.recipes || []).map(function (r) { return r.id === d.recipe.id ? Object.assign({}, r, d.recipe) : r; });
      }
      draw();
      return d;
    }).catch(function (e) { S.err = e.message; S.saving = false; draw(); });
  }

  function openHtml(html) {
    var w = window.open('', '_blank');
    if (!w) { S.msg = 'Allow pop-ups to export, or copy the text instead.'; return; }
    w.document.write(html); w.document.close();
  }
  function copyText(text) {
    try { navigator.clipboard.writeText(text); S.msg = 'Copied. You can paste this into WhatsApp.'; } catch (e) { S.msg = text; }
  }

  function recipes() { return (S.data && S.data.recipes) || []; }
  function recipeKey(r) { return String((r && (r.id || r.notionId || r.recipeId)) || ''); }
  function recipe() { return recipes().filter(function (r) { return recipeKey(r) === S.recipeId; })[0]; }
  function human() { return recipes().filter(function (r) { return r.audience !== 'Kai'; }); }

  function badges(list) {
    return (list || []).map(function (b) {
      var title = b.title || b.badge || '';
      var color = b.color || (title === 'Unsafe for Dogs' ? 'orange' : title.indexOf('Review') !== -1 || title.indexOf('Missing') !== -1 ? 'gray' : 'green');
      var why = (b.explanation || b.why || '') + (b.rule ? ' Rule: ' + b.rule : '') + (b.source ? ' Source: ' + b.source : '');
      return '<button type="button" class="k-badge ' + esc(color) + '" data-act="badge" data-why="' + esc(why) + '">' + esc(title) + '</button>';
    }).join('');
  }

  function nav() {
    return '<div class="k-nav">' + AREAS.map(function (a) {
      return '<button type="button" data-act="area" data-id="' + a[0] + '" class="' + (S.area === a[0] ? 'on' : '') + '">' + a[1] + '</button>';
    }).join('') + '</div>';
  }

  function setup() {
    return '<div class="k-card"><h3>Open Befa’s Kitchen</h3><p class="k-muted">This creates a private Notion database under Health and adds the starter recipes as To Try. Nothing is marked cooked, rated or mastered.</p><button class="k-btn gold" data-act="setup">Start my Kitchen</button></div>';
  }

  function dash() {
    var st = (S.data && S.data.stats) || {};
    var reco = (S.data && S.data.reco) || {};
    var feat = liveRecipe(reco.featured);
    return '<div class="k-grid">' +
      cardStat('Recipes saved', st.totalRecipes) + cardStat('Unique cooked', st.uniqueCooked) +
      cardStat('Master recipes', st.perfected) + cardStat('Tried this month', st.triedThisMonth) +
      cardStat('Average rating', st.averageRating == null ? '—' : st.averageRating) +
      cardStat('Grocery spend', st.grocerySpendIdr == null ? '—' : ('Rp ' + st.grocerySpendIdr)) +
      '</div><p class="k-muted">' + esc(st.note || '') + '</p>' +
      '<div class="k-card"><h3>Today</h3>' + (feat ? recipeMini(feat, ' k-today-photo') : '<p class="k-muted">Open Daily Inspiration to store today’s suggestions.</p>') +
      '<div class="k-row"><button class="k-btn" data-act="area" data-id="daily">Daily Inspiration</button><button class="k-btn" data-act="new">Quick add recipe</button><button class="k-btn" data-act="area" data-id="exp">Quick cooking log</button></div></div>' +
      chefBox();
  }
  function cardStat(label, value) {
    return '<div class="k-card"><div class="k-muted">' + esc(label) + '</div><div class="k-stat">' + esc(value == null ? '—' : value) + '</div></div>';
  }
  function https(u) { return /^https:\/\//.test(String(u || '')) ? String(u) : ''; }
  function durable(u) { return https(u) && String(u).indexOf('image.pollinations.ai') === -1; }
  function liveRecipe(r) {
    if (!r || !r.id) return r;
    return recipes().filter(function (x) { return x.id === r.id; })[0] || r;
  }
  function recipePhoto(r, extra) {
    r = liveRecipe(r) || r;
    var stored = durable(r && r.cover) ? r.cover : '';
    var generated = https(r && r.photoUrl);
    var cached = r && r.id && S.photoBlobs[r.id];
    var src = stored || cached || generated;
    var name = esc((r && r.name) || 'Recipe');
    var letter = String((r && r.name) || 'R').trim().charAt(0).toUpperCase() || 'R';
    var ph = '<div class="k-photo k-photo-ph' + (extra || '') + '" aria-hidden="true">' + esc(letter) + '</div>';
    if (!src) return ph;
    var poll = !stored && !cached && generated ? ' data-poll="1" data-src="' + esc(generated) + '" data-id="' + esc(r.id || '') + '"' : ' src="' + esc(src) + '"';
    return '<div class="k-photo-wrap' + (extra || '') + '">' + ph +
      '<img class="k-photo' + (extra || '') + '" alt="' + name + '"' + poll + ' onload="this.classList.add(\'is-on\');if(this.previousElementSibling)this.previousElementSibling.style.display=\'none\'" onerror="this.remove()">' +
      '</div>';
  }
  function recipeMini(r, extra) {
    r = liveRecipe(r) || r;
    return recipePhoto(r, extra) + '<p><b>' + esc(recipeName(r)) + '</b></p><p class="k-muted">' + esc(r.status) + ' · ' + esc(r.cuisine || '') + '</p><button class="k-btn" data-act="open" data-id="' + esc(r.id) + '">Open recipe</button>';
  }
  function armPhotos() {
    var root = document.getElementById(ROOT);
    if (!root) return;
    var pending = [].slice.call(root.querySelectorAll('img.k-photo[data-poll="1"]'));
    pending.forEach(function (img) {
      var id = img.getAttribute('data-id') || '';
      if (id && S.photoBlobs[id]) {
        img.onload = function () {
          img.classList.add('is-on');
          if (img.previousElementSibling) img.previousElementSibling.style.display = 'none';
        };
        img.src = S.photoBlobs[id];
        img.removeAttribute('data-poll');
      } else if (S.photoQueue.indexOf(img) === -1) {
        S.photoQueue.push(img);
      }
    });
    pumpPhotos();
  }
  function pumpPhotos() {
    if (S.photoActive >= 1) return;
    var img = S.photoQueue.shift();
    if (!img || !img.getAttribute) return;
    if (!img.isConnected) { pumpPhotos(); return; }
    var url = img.getAttribute('data-src') || '';
    var id = img.getAttribute('data-id') || '';
    S.photoActive += 1;
    fetch(url).then(function (r) {
      var type = String(r.headers.get('content-type') || '');
      var wait = parseInt(r.headers.get('retry-after') || '0', 10);
      if (r.status === 402 || r.status === 429 || !r.ok || type.indexOf('image/') !== 0) {
        var err = new Error('wait');
        err.retryAfter = wait > 0 ? wait : 46;
        throw err;
      }
      return r.blob();
    }).then(function (blob) {
      if (!blob || String(blob.type || '').indexOf('image/') !== 0) throw new Error('wait');
      var obj = URL.createObjectURL(blob);
      if (id) S.photoBlobs[id] = obj;
      img.onload = function () {
        img.classList.add('is-on');
        if (img.previousElementSibling) img.previousElementSibling.style.display = 'none';
      };
      img.src = obj;
      S.photoActive = Math.max(0, S.photoActive - 1);
      pumpPhotos();
    }).catch(function (e) {
      S.photoActive = Math.max(0, S.photoActive - 1);
      S.photoQueue.unshift(img);
      clearTimeout(S.pollTimer);
      S.pollTimer = setTimeout(pumpPhotos, Math.max(1, (e && e.retryAfter) || 46) * 1000);
    });
  }
  function visibleRecipes() {
    var all = recipes().filter(function (r) { return r.status !== 'Archived'; });
    if (S.recipeId) return all.filter(function (r) { return r.id === S.recipeId; });
    if (S.area === 'kai') return all.filter(function (r) { return r.audience === 'Kai'; });
    if (S.area === 'library' || S.area === 'master' || S.area === 'daily' || S.area === 'dash') {
      return all.filter(function (r) { return r.audience !== 'Kai'; });
    }
    return [];
  }
  function fillPhotos() {
    if (S.filling || !S.data || S.data.needsSetup) return;
    var missing = visibleRecipes().filter(function (r) { return !durable(r.cover); });
    if (!missing.length) return;
    var last = 0;
    try { last = Number(localStorage.getItem('plos_kitchen_photo_at') || 0) || 0; } catch (e) { last = 0; }
    if (Date.now() - last < 10 * 60 * 1000) return;
    try { localStorage.setItem('plos_kitchen_photo_at', String(Date.now())); } catch (e) { /* storage blocked */ }
    S.filling = true;
    api('POST', { kitchen: true, action: 'ensurePhotos' }).then(function (d) {
      S.filling = false;
      if (d.recipes) { S.data = d; writeDesk(d); }
      draw();
      if ((d.photosLeft || 0) <= 0) return;
      if (d.photoReason === 'capped') return;
      var wait = Math.max(1, Number(d.retryAfter) || 46) * 1000;
      clearTimeout(S.photoTimer);
      S.photoTimer = setTimeout(fillPhotos, wait);
    }).catch(function () {
      S.filling = false;
      clearTimeout(S.photoTimer);
      S.photoTimer = setTimeout(fillPhotos, 46000);
    });
  }
  function resizePhoto(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        var scale = Math.max(w, h) > 1400 ? 1400 / Math.max(w, h) : 1;
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * scale));
        cv.height = Math.max(1, Math.round(h * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        try { resolve(cv.toDataURL('image/jpeg', 0.84)); } catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
      img.src = url;
    });
  }

  function daily() {
    var reco = (S.data && S.data.reco) || {};
    var slots = [['featured', 'Featured'], ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack'], ['dessert', 'Dessert'], ['drink', 'Drink'], ['kai', 'Kai']];
    return '<div class="k-row">' + FILTERS.map(function (f) {
      return '<button class="k-chip' + (S.filter === f[0] ? ' on' : '') + '" data-act="filter" data-id="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '</div><p class="k-muted">' + esc(reco.note || 'Suggestions stay for today until you refresh.') + '</p>' +
      '<div class="k-grid">' + slots.map(function (s) {
        var r = liveRecipe(reco[s[0]]);
        return '<div class="k-card"><div class="k-muted">' + s[1] + '</div>' + (r ? recipeMini(r) + actionRow(r) : '<p class="k-muted">No saved recipe for this slot yet.</p>') + '</div>';
      }).join('') + '</div><button class="k-btn gold" data-act="refresh">Refresh today</button>';
  }
  function actionRow(r) {
    return '<div class="k-row"><button class="k-btn" data-act="open" data-id="' + esc(r.id) + '">Save / open</button><button class="k-btn" data-act="cook" data-id="' + esc(r.id) + '">Cook Now</button><button class="k-btn" data-act="planone" data-id="' + esc(r.id) + '">Meal plan</button><button class="k-btn" data-act="shopone" data-id="' + esc(r.id) + '">Shopping</button></div>';
  }

  function library(masterOnly) {
    var list = human().filter(function (r) {
      if (masterOnly && r.status !== 'Master Recipe') return false;
      if (S.status && r.status !== S.status) return false;
      if (S.q && (r.name + ' ' + (r.tags || []).join(' ')).toLowerCase().indexOf(S.q.toLowerCase()) === -1) return false;
      return r.status !== 'Archived';
    });
    return '<div class="k-row"><input class="k-field" id="k-search" name="k-search" data-field="q" placeholder="Search recipes" value="' + esc(S.q) + '"><select class="k-field" data-field="status"><option value="">All statuses</option>' +
      ['Wishlist', 'To Try', 'Planned', 'Tried', 'Needs Improvement', 'Testing Again', 'Approved', 'Master Recipe'].map(function (s) { return '<option' + (S.status === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
      '</select><button class="k-btn" data-act="view" data-id="grid">Grid</button><button class="k-btn" data-act="view" data-id="list">List</button><button class="k-btn gold" data-act="new">Add recipe</button></div>' +
      (masterOnly ? '<div class="k-row"><button class="k-btn gold" data-act="exportbook">Export master cookbook</button></div>' : '') +
      '<div class="' + (S.view === 'list' ? 'k-list' : 'k-grid') + '">' + (list.length ? list.map(function (r) {
        return '<div class="k-card" data-act="open" data-id="' + esc(recipeKey(r)) + '">' + recipePhoto(r) + '<div><h3>' + esc(recipeName(r)) + '</h3><p class="k-muted">' + esc(r.status || 'To Try') + (r.mealType ? ' · ' + esc(r.mealType) : '') + (r.proposed ? ' · proposed / untested' : '') + '</p>' + badges(r.badges) +
          '<div class="k-row"><button type="button" class="k-btn" data-act="open" data-id="' + esc(recipeKey(r)) + '">Open</button><button type="button" class="k-btn" data-act="cook" data-id="' + esc(recipeKey(r)) + '">Cook</button></div></div></div>';
      }).join('') : '<div class="k-card"><p class="k-muted">No recipes in this view yet.</p></div>') + '</div>';
  }

  function detail() {
    var r = recipe();
    if (!r) return '<button class="k-btn" data-act="back">Back</button><div class="k-card"><p class="k-muted">That recipe is not in this view.</p></div>';
    var servings = S.servings || r.servings || 2;
    var ings = (r.ingredients || []).map(function (i) {
      var q = i.scaledQuantity != null ? i.scaledQuantity : i.quantity;
      return '<li>' + esc((q == null ? '' : q + ' ') + (i.unit || '') + ' ' + i.name + (i.prep ? ' · ' + i.prep : '') + (i.optional ? ' · optional' : '') + (i.judgment ? ' · taste and adjust' : '')) + '</li>';
    }).join('');
    var steps = (r.steps || []).map(function (s) { return '<li>' + esc(s.text) + '</li>'; }).join('');
    var n = r.nutrition || {};
    var per = n.perServing || {};
    return '<button class="k-btn" data-act="back">Back</button><div class="k-card">' + recipePhoto(r, ' k-detail-photo') + '<h3>' + esc(recipeName(r)) + '</h3><p class="k-muted">' + esc(r.description || '') + '</p>' +
      '<div class="k-row"><button class="k-btn" data-act="regenphoto">New photo</button><label class="k-btn" for="k-photo-file">Upload photo</label><input id="k-photo-file" type="file" accept="image/*" style="display:none"></div>' +
      '<p class="k-muted">' + esc(r.status) + (r.altName ? ' · ' + esc(r.altName) : '') + (r.proposed ? ' · AI-proposed and untested' : '') + '</p>' +
      ((r.pendingVerification || []).length ? '<p class="k-muted">Pending verification: ' + esc(r.pendingVerification.join(', ')) + '</p>' : '') +
      badges(r.badges) +
      '<div class="k-row"><label class="k-muted">Servings <input class="k-field" style="width:88px;display:inline-block" data-field="servings" type="number" min="1" max="12" value="' + servings + '"></label><button class="k-btn" data-act="scale">Recalculate</button></div>' +
      ((r.scaleFlags || []).length ? '<p class="k-muted">' + esc(r.scaleFlags.join(' ')) + '</p>' : '') +
      '<h3>Ingredients</h3><ul>' + ings + '</ul><h3>Method</h3><ol>' + steps + '</ol>' +
      '<h3>Nutrition estimate</h3><p class="k-muted">' + esc(n.label || '') + '</p><p>Per serving: ' + nutLine(per) + '</p><p>Batch: ' + nutLine(n.batch || {}) + '</p>' +
      ((n.incomplete || []).length ? '<p class="k-muted">Incomplete: ' + esc(n.incomplete.map(function (x) { return x.name + ' (' + x.reason + ')'; }).join('; ')) + '</p>' : '') +
      sugarBox(r.sugar) +
      '<h3>Befa’s Secret Notes</h3><textarea class="k-field" data-field="secret">' + esc(r.secretNotes || '') + '</textarea>' +
      '<div class="k-row"><button class="k-btn gold" data-act="cook" data-id="' + esc(r.id) + '">Cooking mode</button><button class="k-btn" data-act="tried">Mark Tried</button><button class="k-btn" data-act="master">Approve master</button><button class="k-btn" data-act="dup">Duplicate</button><button class="k-btn" data-act="exportone">Export recipe</button><button class="k-btn" data-act="compare">Compare versions</button><button class="k-btn" data-act="restore">Restore previous</button><button class="k-btn" data-act="less">Lighter idea</button></div>' +
      versionList(r) + '</div>';
  }
  function nutLine(n) {
    function v(x, u) { return x == null ? 'unknown' : (x + (u || '')); }
    return 'kcal ' + v(n.kcal) + ' · protein ' + v(n.protein, ' g') + ' · carb ' + v(n.carb, ' g') + ' · sugar ' + v(n.sugar, ' g') + ' · added sugar ' + v(n.addedSugar, ' g') + ' · fiber ' + v(n.fiber, ' g') + ' · sodium ' + v(n.sodium, ' mg');
  }
  function sugarBox(s) {
    if (!s) return '';
    return '<div class="k-card"><h3>' + esc(s.title) + '</h3><p>' + esc(s.explanation) + '</p><p class="k-muted">' + esc(s.glycemicNote) + '</p></div>';
  }
  function versionList(r) {
    var vers = ((S.data && S.data.versions) || []).filter(function (v) { return v.recipeId === r.id; });
    return '<h3>Version history</h3>' + (vers.length ? '<ul>' + vers.map(function (v) { return '<li>' + esc(v.label) + ' · ' + esc((v.created || '').slice(0, 16)) + '</li>'; }).join('') + '</ul>' : '<p class="k-muted">The original snapshot is kept when the recipe is saved.</p>');
  }

  function experiments() {
    var logs = ((S.data && S.data.logs) || []);
    return '<div class="k-card"><h3>Log a cook</h3><select class="k-field" data-field="logRecipe">' + human().map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.name) + '</option>'; }).join('') + '</select>' +
      '<textarea class="k-field" data-field="changes" placeholder="What you actually changed, e.g. milk 700 ml, sugar 25 g"></textarea>' +
      '<textarea class="k-field" data-field="worked" placeholder="What worked"></textarea>' +
      '<textarea class="k-field" data-field="improve" placeholder="What to improve next time"></textarea>' +
      '<div class="k-row"><button class="k-btn gold" data-act="savelog">Save cooking log</button><button class="k-btn" data-act="saveplan">Save as planned experiment</button></div>' +
      '<p class="k-muted">A planned change is not stored as a completed cook.</p></div>' +
      logs.map(function (l) { return '<div class="k-card"><b>' + esc(l.planned ? 'Planned experiment' : 'Cooking log') + '</b><p class="k-muted">' + esc(l.recipeId) + ' · ' + esc(l.day || '') + '</p><p>' + esc(l.changes || l.nextExperiment || '') + '</p></div>'; }).join('');
  }

  function planner() {
    var plans = (S.data && S.data.plans) || [];
    return '<div class="k-card"><h3>Plan a meal</h3><input class="k-field" data-field="planDay" type="date"><select class="k-field" data-field="planMeal"><option>Breakfast</option><option>Lunch</option><option selected>Dinner</option><option>Snack</option><option>Dessert</option><option>Drinks</option></select>' +
      '<select class="k-field" data-field="planRecipe">' + recipes().map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.name) + (r.audience === 'Kai' ? ' · Kai' : '') + '</option>'; }).join('') + '</select>' +
      '<button class="k-btn gold" data-act="savemeal">Add to plan</button><button class="k-btn" data-act="shopplan">Shopping list from plan</button></div>' +
      plans.map(function (p) { return '<div class="k-card">' + esc(p.day) + ' · ' + esc(p.mealType) + ' · ' + esc(p.recipeId) + (p.audience === 'Kai' ? ' · Kai' : '') + '</div>'; }).join('') +
      '<p class="k-muted">Kai meals stay out of human nutrition totals.</p>';
  }

  function shopping() {
    var shop = ((S.data && S.data.shops) || []).slice(-1)[0];
    var items = shop && shop.list ? shop.list.items : [];
    return '<div class="k-row"><button class="k-btn gold" data-act="shopsavory">List from five savory starters</button><button class="k-btn" data-act="exportshop">WhatsApp export</button></div>' +
      (S.shopText ? '<textarea class="k-field">' + esc(S.shopText) + '</textarea>' : '') +
      items.map(function (i) {
        return '<label class="k-card" style="display:block"><input type="checkbox" data-act="check" data-name="' + esc(i.name) + '"' + (i.checked ? ' checked' : '') + '> ' + esc(i.group + ' · ' + i.name + ' · need ' + (i.buy == null ? '?' : i.buy) + ' ' + (i.unit || '') + (i.available ? ' · have ' + i.available : '')) + '<div class="k-muted">' + esc(i.priceNote || '') + '</div></label>';
      }).join('') || '<p class="k-muted">No shopping list yet.</p>';
  }

  function pantryCats() {
    return (S.pantry && S.pantry.categories) || ['Oils & fats', 'Sauces', 'Chili & tomato', 'Spices & seasoning', 'Dry goods', 'Canned', 'Fridge', 'Freezer', 'Fresh produce', 'Drinks', 'Other'];
  }
  function pantryAmounts() { return (S.pantry && S.pantry.amounts) || ['Full', 'Half', 'Low', 'Out']; }
  function pantryItems() {
    var q = String(S.pantryQ || '').trim().toLowerCase();
    return ((S.pantry && S.pantry.items) || []).filter(function (item) {
      if (!q) return true;
      return String(item.name || '').toLowerCase().indexOf(q) !== -1 || String(item.notes || '').toLowerCase().indexOf(q) !== -1;
    });
  }
  function soon(item) {
    return S.pantry && (S.pantry.expiring || []).indexOf(item.id) !== -1;
  }
  function loadPantry() {
    if (S.pantryLoading) return Promise.resolve();
    S.pantryLoading = true;
    if (!S.pantry) draw();
    return pantryApi('GET').then(function (d) {
      S.pantry = d; S.pantryLoading = false; S.err = '';
      draw();
    }).catch(function (e) {
      S.pantryLoading = false; S.err = e.message; draw();
    });
  }
  function pantryAct(body) {
    S.saving = true; draw();
    return pantryApi('POST', body).then(function (d) {
      if (d.items) S.pantry = d;
      S.msg = d.message || '';
      S.saving = false;
      draw();
      return d;
    }).catch(function (e) { S.err = e.message; S.saving = false; draw(); });
  }

  function pantry() {
    if (!S.pantry && !S.pantryLoading) loadPantry();
    if (S.pantryLoading && !S.pantry) return '<p class="k-muted">Loading pantry…</p>';
    var cats = pantryCats();
    var amounts = pantryAmounts();
    var html = '<div class="k-card"><h3>Pantry</h3><p class="k-muted">What is at home. Items due within 7 days are marked.</p>' +
      '<input class="k-field" data-field="pantryQ" placeholder="Search pantry" value="' + esc(S.pantryQ) + '">' +
      '<div class="k-row"><input class="k-field" id="k-pantry-file" type="file" accept="image/*" multiple>' +
      '<button class="k-btn" data-act="scanpantry">Add from photo</button></div></div>';
    html += '<div class="k-card"><h3>Add item</h3><input class="k-field" data-field="pname" placeholder="Name">' +
      '<select class="k-field" data-field="pcat">' + cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<input class="k-field" data-field="pqty" type="number" min="0" step="0.1" placeholder="Qty">' +
      '<select class="k-field" data-field="pamt">' + amounts.map(function (a) { return '<option>' + a + '</option>'; }).join('') + '</select>' +
      '<input class="k-field" data-field="pexp" type="date">' +
      '<input class="k-field" data-field="pnotes" placeholder="Notes">' +
      '<button class="k-btn gold" data-act="savepantry">Save item</button></div>';
    if (S.scan && S.scan.length) {
      html += '<div class="k-card"><h3>Review photo items</h3><p class="k-muted">Uncheck anything that is wrong, then add the rest. Photos are not stored.</p>' +
        S.scan.map(function (item, i) {
          return '<label class="k-card" style="display:block;margin-top:8px"><input type="checkbox" data-scan="' + i + '"' + (item.on === false ? '' : ' checked') + '> ' +
            '<input class="k-field" data-scan-name="' + i + '" value="' + esc(item.name) + '">' +
            '<select class="k-field" data-scan-cat="' + i + '">' + cats.map(function (c) { return '<option' + (c === item.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
            '<select class="k-field" data-scan-amt="' + i + '">' + amounts.map(function (a) { return '<option' + (a === item.amount ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select></label>';
        }).join('') +
        '<div class="k-row"><button class="k-btn gold" data-act="confirmpantry">Add checked items</button><button class="k-btn" data-act="discardscan">Discard</button></div></div>';
    }
    var grouped = {};
    pantryItems().forEach(function (item) {
      var cat = item.category || 'Other';
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(item);
    });
    cats.forEach(function (cat) {
      var rows = grouped[cat] || [];
      if (!rows.length) return;
      html += '<h3 style="margin:16px 0 8px;font-family:var(--serif);color:#f3e6c4">' + esc(cat) + '</h3>';
      html += rows.map(function (item) {
        return '<div class="k-card' + (soon(item) ? ' k-soon' : '') + '"><strong>' + esc(item.name) + '</strong>' +
          '<div class="k-muted">' + esc(item.amount || '') + (item.qty != null ? ' · qty ' + esc(item.qty) : '') + (item.expiry ? ' · ' + esc(item.expiry) : '') + (soon(item) ? ' · use soon' : '') + '</div>' +
          (item.notes ? '<div class="k-muted">' + esc(item.notes) + '</div>' : '') +
          '<div class="k-amt">' + amounts.map(function (a) { return '<button class="k-chip' + (item.amount === a ? ' on' : '') + '" data-act="pamt" data-id="' + esc(item.id) + '" data-amt="' + a + '">' + a + '</button>'; }).join('') + '</div>' +
          '<div class="k-qty"><button class="k-btn" data-act="pqty" data-id="' + esc(item.id) + '" data-delta="-1">−</button><span>' + esc(item.qty == null ? '0' : item.qty) + '</span><button class="k-btn" data-act="pqty" data-id="' + esc(item.id) + '" data-delta="1">+</button>' +
          '<button class="k-btn" data-act="pout" data-id="' + esc(item.id) + '">Out</button><button class="k-btn" data-act="pdel" data-id="' + esc(item.id) + '">Remove</button></div></div>';
      }).join('');
    });
    if (!pantryItems().length) html += '<p class="k-muted">No pantry items yet.</p>';
    var ask = S.cookAsk || {};
    html += '<div class="k-card"><h3>What can I cook?</h3>' +
      '<select class="k-field" data-field="cmeal"><option value="">Any meal</option>' + ['Breakfast', 'Lunch', 'Dinner', 'Snack'].map(function (m) { return '<option' + (ask.mealType === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>' +
      '<input class="k-field" data-field="ctime" placeholder="Time, e.g. 30 minutes" value="' + esc(ask.time || '') + '">' +
      '<input class="k-field" data-field="ccuisine" placeholder="Cuisine mood, e.g. Indonesian home cooking" value="' + esc(ask.cuisine || '') + '">' +
      '<input class="k-field" data-field="cserv" type="number" min="1" max="12" value="' + esc(ask.servings || '2') + '" placeholder="Servings">' +
      '<select class="k-field" data-field="cmode"><option value="flex"' + (ask.mode === 'strict' ? '' : ' selected') + '>OK to buy up to 3 items</option><option value="strict"' + (ask.mode === 'strict' ? ' selected' : '') + '>Use only what I have</option></select>' +
      '<input class="k-field" data-field="cbuy" type="number" min="0" max="8" value="' + esc(ask.buyLimit || '3') + '" placeholder="Buy limit">' +
      '<button class="k-btn gold" data-act="whatcook">Suggest meals</button>' +
      (S.cookNote ? '<p class="k-muted">' + esc(S.cookNote) + '</p>' : '') +
      ((S.ideas || []).map(function (idea, i) {
        return '<div class="k-card" style="margin-top:10px"><h3>' + esc(idea.title) + '</h3><p>' + esc(idea.why || '') + '</p>' +
          '<p class="k-muted">Have: ' + esc((idea.have || []).join(', ') || '—') + '</p>' +
          '<p class="k-muted">To buy: ' + esc((idea.toBuy || []).join(', ') || 'nothing') + '</p>' +
          '<p class="k-muted">' + esc(idea.minutes != null ? idea.minutes + ' min' : '') + '</p>' +
          '<ol>' + (idea.steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
          '<button class="k-btn gold" data-act="saveidea" data-id="' + i + '">Save as recipe</button></div>';
      }).join('')) + '</div>';
    return html;
  }

  function nutrition() {
    return human().map(function (r) {
      return '<div class="k-card"><h3>' + esc(r.name) + '</h3>' + badges(r.badges) + '<p class="k-muted">' + nutLine((r.nutrition && r.nutrition.perServing) || {}) + '</p>' + sugarBox(r.sugar) + '</div>';
    }).join('');
  }

  function kai() {
    var k = (S.data && S.data.kai) || {};
    var recs = recipes().filter(function (r) { return r.audience === 'Kai'; });
    return '<div class="k-card"><h3>Kai’s profile</h3><p class="k-muted">Leave unknown fields empty. Historical age and weight are not assumed. Portions stay pending without current weight, life stage and a veterinarian calorie target.</p>' +
      '<input class="k-field" data-field="kweight" placeholder="Current weight kg" value="' + esc(k.weightKg || '') + '"><input class="k-field" data-field="kstage" placeholder="Life stage" value="' + esc(k.lifeStage || '') + '"><input class="k-field" data-field="kvet" placeholder="Vet daily calorie target" value="' + esc(k.vetCalorieTarget || '') + '"><button class="k-btn gold" data-act="savekai">Save profile</button></div>' +
      recs.map(function (r) { return '<div class="k-card">' + recipePhoto(r) + '<h3>' + esc(r.name) + '</h3><p class="k-muted">' + esc(r.kaiCategory || '') + '</p>' + badges((r.kai && r.kai.flags) || []) + '<p class="k-muted">Portions pending profile information.</p><button class="k-btn" data-act="open" data-id="' + esc(r.id) + '">Open</button></div>'; }).join('') +
      '<div class="k-card"><h3>Kai log</h3><textarea class="k-field" data-field="klog" placeholder="Treats given, appetite, stool, reactions"></textarea><button class="k-btn" data-act="savekailog">Save Kai log</button></div>' +
      '<p class="k-muted">If Kai may have eaten something toxic, contact a veterinarian. This screen will not give a home remedy.</p>';
  }

  function history() {
    var logs = ((S.data && S.data.logs) || []).filter(function (l) { return !l.planned; });
    if (!logs.length) return '<div class="k-card"><p class="k-muted">No cooking history yet. Starter recipes have not been cooked.</p></div>';
    return logs.map(function (l) { return '<div class="k-card">' + esc(l.day) + ' · ' + esc(l.recipeId) + '<p>' + esc(l.changes || '') + '</p></div>'; }).join('');
  }

  function settings() {
    var p = (S.data && S.data.prefs) || {};
    return '<div class="k-card"><h3>Kitchen settings</h3><p class="k-muted">Bali · IDR · metric · Asia/Makassar. broccoli stays disliked until you change it. Oven, air fryer, blender and steamer stay unconfirmed until you add them.</p>' +
      '<label class="k-muted">Default servings</label><input class="k-field" data-field="servingsPref" value="' + esc(p.defaultServings || 2) + '">' +
      '<label class="k-muted">Disliked foods, comma separated</label><input class="k-field" data-field="dislike" value="' + esc((p.dislike || []).join(', ')) + '">' +
      '<label class="k-muted">Equipment you have, comma separated</label><input class="k-field" data-field="equip" value="' + esc((p.equipment || []).join(', ')) + '">' +
      '<button class="k-btn gold" data-act="saveprefs">Save settings</button>' +
      '<p class="k-muted">' + esc(((S.data && S.data.schedule) || {}).note || '') + '</p>' +
      (function () {
        var db = S.data && S.data.notion && S.data.notion.database;
        var href = db || 'https://app.notion.com/p/444eb411ed7a817c94e7ee190dd14ca2';
        return '<p class="k-muted"><a href="' + esc(href) + '" target="_blank" rel="noopener">Open Befa’s Kitchen in Notion →</a></p>';
      })() + '<p class="k-muted">Build ' + esc((S.data && S.data.build) || 'dev') + '</p></div>';
  }

  function chefBox() {
    return '<div class="k-card"><h3>Ask My Chef</h3><textarea class="k-field" data-field="chef" placeholder="English or Bahasa Indonesia. Example: Aku tadi bikin puding cokelat…">' + esc(S.chef) + '</textarea>' +
      '<div class="k-row"><button class="k-btn gold" data-act="chef">Ask</button><button class="k-btn" data-act="confirmnl">Confirm save</button></div>' +
      (S.chefOut ? '<p>' + esc(S.chefOut.reply || (S.chefOut.parsed && S.chefOut.parsed.summary) || '') + '</p>' : '') +
      '<p class="k-muted">Suggestions stay separate from what you approve. Voice uses the phone keyboard dictation where available.</p></div>';
  }

  function cookView() {
    var c = S.cook; if (!c) return '';
    var r = recipes().filter(function (x) { return x.id === c.id; })[0];
    if (!r) return '';
    var step = (r.steps || [])[c.step] || { text: 'No steps yet.' };
    return '<div class="k-cook"><p class="k-muted">Cooking mode · ' + esc(r.name) + '</p><h2>' + esc(step.text) + '</h2>' +
      '<div class="k-row"><button class="k-btn" data-act="prevstep">Previous</button><button class="k-btn gold" data-act="nextstep">Next</button><button class="k-btn" data-act="finishcook">Finish cooking</button><button class="k-btn" data-act="closecook">Close</button></div>' +
      '<p class="k-muted">Step ' + (c.step + 1) + ' of ' + ((r.steps || []).length || 1) + '. Keep the screen awake from your phone settings if needed.</p>' +
      '<div class="k-row"><input class="k-field" style="width:110px" data-field="timerMin" type="number" min="1" value="5"><button class="k-btn" data-act="timer">Start timer</button><span class="k-muted" id="k-timer">' + esc(c.timerText || '') + '</span></div>' +
      (c.done ? '<div class="k-card"><h3>How did it turn out, Befa?</h3><textarea class="k-field" data-field="finishnote" placeholder="Notes, adjustments, whether you would cook it again"></textarea><button class="k-btn gold" data-act="savelog">Save feedback</button></div>' : '') +
      '</div>';
  }

  function draw() {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    if (S.press && S.data) { S.redraw = true; return; }
    if (S.loading && !S.data) { root.innerHTML = '<p class="k-muted">Loading Kitchen…</p>'; return; }
    if (S.err && !S.data) { root.innerHTML = '<p class="k-muted">' + esc(S.err) + '</p><button class="k-btn" data-act="reload">Reload</button>'; return; }
    var html = nav();
    if (S.msg) html += '<p class="k-muted">' + esc(S.msg) + '</p>';
    if (S.err) html += '<p class="k-muted">' + esc(S.err) + '</p>';
    if (!S.data || S.data.needsSetup) html += setup();
    else if (S.recipeId) html += detail();
    else if (S.area === 'dash') html += dash();
    else if (S.area === 'daily') html += daily();
    else if (S.area === 'library') html += library(false);
    else if (S.area === 'master') html += library(true);
    else if (S.area === 'exp') html += experiments();
    else if (S.area === 'plan') html += planner();
    else if (S.area === 'shop') html += shopping();
    else if (S.area === 'pantry') html += pantry();
    else if (S.area === 'nutri') html += nutrition();
    else if (S.area === 'kai') html += kai();
    else if (S.area === 'hist') html += history();
    else html += settings();
    html += cookView();
    root.innerHTML = html;
    armPhotos();
  }

  function val(name) {
    var el = document.querySelector('#kitchen-root [data-field="' + name + '"]');
    return el ? el.value : '';
  }

  function onClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var actName = b.getAttribute('data-act');
    var id = b.getAttribute('data-id');
    if (actName === 'area') { S.area = id; S.recipeId = ''; rememberArea(); draw(); if (S.area === 'pantry') loadPantry(); }
    else if (actName === 'setup') act({ action: 'bootstrap' });
    else if (actName === 'reload') load();
    else if (actName === 'open') { S.recipeId = id || (b.closest('[data-id]') && b.closest('[data-id]').getAttribute('data-id')) || ''; S.servings = 0; S.press = false; S.redraw = false; draw(); }
    else if (actName === 'back') { S.recipeId = ''; draw(); }
    else if (actName === 'view') { S.view = id; draw(); }
    else if (actName === 'filter') { S.filter = id; act({ action: 'reco', filter: id === 'kai' ? 'kai' : id }); }
    else if (actName === 'refresh') act({ action: 'reco', filter: S.filter });
    else if (actName === 'new') {
      var name = prompt('Recipe name');
      if (name) act({ action: 'save', recipe: { name: name, status: 'To Try', servings: 2, ingredients: [], steps: [] } });
    }
    else if (actName === 'scale') {
      S.servings = Number(val('servings') || 2);
      act({ action: 'scale', id: S.recipeId, servings: S.servings });
    }
    else if (actName === 'cook') { S.cook = { id: id, step: 0, done: false }; S.recipeId = id; draw(); }
    else if (actName === 'nextstep') { if (S.cook) S.cook.step += 1; draw(); }
    else if (actName === 'timer') {
      var mins = Math.max(1, Number(val('timerMin') || 5));
      var left = mins * 60;
      if (S.cook) S.cook.timerText = mins + ':00';
      draw();
      clearInterval(S.timer);
      S.timer = setInterval(function () {
        left -= 1;
        var m = Math.floor(left / 60); var s = left % 60;
        var label = m + ':' + (s < 10 ? '0' : '') + s;
        if (S.cook) S.cook.timerText = left <= 0 ? 'Timer done' : label;
        var el = document.getElementById('k-timer');
        if (el) el.textContent = S.cook ? S.cook.timerText : '';
        if (left <= 0) clearInterval(S.timer);
      }, 1000);
    }
    else if (actName === 'prevstep') { if (S.cook) S.cook.step = Math.max(0, S.cook.step - 1); draw(); }
    else if (actName === 'finishcook') { if (S.cook) S.cook.done = true; draw(); }
    else if (actName === 'closecook') { S.cook = null; draw(); }
    else if (actName === 'savelog') {
      var rid = (S.cook && S.cook.id) || val('logRecipe') || S.recipeId;
      act({ action: 'log', log: { recipeId: rid, changes: val('changes') || val('finishnote'), worked: val('worked'), improve: val('improve') } }).then(function () { S.cook = null; });
    }
    else if (actName === 'saveplan') act({ action: 'planexp', log: { recipeId: val('logRecipe'), nextExperiment: val('improve') || val('changes'), planned: true } });
    else if (actName === 'tried') act({ action: 'status', id: S.recipeId, status: 'Tried' });
    else if (actName === 'master') act({ action: 'master', id: S.recipeId, approve: true, secretNotes: val('secret') });
    else if (actName === 'dup') act({ action: 'duplicate', id: S.recipeId });
    else if (actName === 'exportone') act({ action: 'export', kind: 'recipe', id: S.recipeId });
    else if (actName === 'exportbook') act({ action: 'export', kind: 'book' });
    else if (actName === 'exportshop') act({ action: 'export', kind: 'shop' });
    else if (actName === 'compare') api('POST', { kitchen: true, action: 'compare', id: S.recipeId }).then(function (d) { S.msg = (d.rows || []).filter(function (r) { return r.changed; }).map(function (r) { return r.name + ': ' + r.from + ' → ' + r.to; }).join(' · ') || 'No measurement changes.'; draw(); });
    else if (actName === 'restore') {
      var vers = ((S.data && S.data.versions) || []).filter(function (v) { return v.recipeId === S.recipeId; });
      if (vers.length) act({ action: 'restore', id: S.recipeId, versionId: vers[0].id });
    }
    else if (actName === 'less') api('POST', { kitchen: true, action: 'lighter', id: S.recipeId, mode: '50' }).then(function (d) { S.msg = d.note; draw(); });
    else if (actName === 'planone') act({ action: 'meal', recipeId: id, mealType: 'Dinner' });
    else if (actName === 'shopone') act({ action: 'shop', recipeIds: [id] }).then(function () { S.area = 'shop'; S.recipeId = ''; rememberArea(); draw(); });
    else if (actName === 'shopsavory') act({ action: 'shop', recipeIds: ['kit-r-01', 'kit-r-02', 'kit-r-03', 'kit-r-04', 'kit-r-05'] });
    else if (actName === 'savemeal') act({ action: 'meal', day: val('planDay'), mealType: val('planMeal'), recipeId: val('planRecipe') });
    else if (actName === 'shopplan') act({ action: 'shop', recipeIds: ((S.data && S.data.plans) || []).map(function (p) { return p.recipeId; }) });
    else if (actName === 'savepantry') pantryAct({ action: 'upsert', item: { name: val('pname'), category: val('pcat'), qty: val('pqty'), amount: val('pamt'), expiry: val('pexp'), notes: val('pnotes') } });
    else if (actName === 'pamt') pantryAct({ action: 'patch', id: id, amount: b.getAttribute('data-amt') });
    else if (actName === 'pqty') pantryAct({ action: 'patch', id: id, delta: Number(b.getAttribute('data-delta') || 0) });
    else if (actName === 'pout') pantryAct({ action: 'out', id: id });
    else if (actName === 'pdel') pantryAct({ action: 'delete', id: id });
    else if (actName === 'scanpantry') {
      var input = document.getElementById('k-pantry-file');
      var files = input && input.files ? Array.prototype.slice.call(input.files, 0, 4) : [];
      if (!files.length) { S.msg = 'Choose one or more photos first.'; draw(); return; }
      S.msg = 'Reading photos…'; draw();
      Promise.all(files.map(resizePhoto)).then(function (photos) {
        return pantryApi('POST', { action: 'scan', photos: photos.map(function (data) { return { mime: 'image/jpeg', data: data }; }) });
      }).then(function (d) {
        S.scan = (d.items || []).map(function (item) { item.on = true; return item; });
        S.msg = S.scan.length ? 'Check the photo list before adding.' : 'No products were clear in those photos.';
        draw();
      }).catch(function (e) { S.err = e.message; draw(); });
    }
    else if (actName === 'confirmpantry') {
      var picked = [];
      (S.scan || []).forEach(function (item, i) {
        var box = document.querySelector('#kitchen-root [data-scan="' + i + '"]');
        if (box && !box.checked) return;
        var nameEl = document.querySelector('#kitchen-root [data-scan-name="' + i + '"]');
        var catEl = document.querySelector('#kitchen-root [data-scan-cat="' + i + '"]');
        var amtEl = document.querySelector('#kitchen-root [data-scan-amt="' + i + '"]');
        picked.push({ name: nameEl ? nameEl.value : item.name, category: catEl ? catEl.value : item.category, amount: amtEl ? amtEl.value : item.amount, qty: item.qty, expiry: item.expiry, notes: item.notes });
      });
      if (!picked.length) { S.msg = 'Check at least one item.'; draw(); return; }
      pantryAct({ action: 'bulk', items: picked }).then(function () { S.scan = null; draw(); });
    }
    else if (actName === 'discardscan') { S.scan = null; S.msg = 'Photo list discarded.'; draw(); }
    else if (actName === 'whatcook') {
      S.cookAsk = { mealType: val('cmeal'), time: val('ctime'), cuisine: val('ccuisine'), servings: val('cserv') || '2', mode: val('cmode') || 'flex', buyLimit: val('cbuy') || '3' };
      S.msg = 'Looking at the pantry…'; draw();
      pantryApi('POST', { action: 'cook', mealType: S.cookAsk.mealType, time: S.cookAsk.time, cuisine: S.cookAsk.cuisine, servings: S.cookAsk.servings, strict: S.cookAsk.mode === 'strict', buyLimit: S.cookAsk.buyLimit }).then(function (d) {
        S.ideas = d.ideas || [];
        S.cookNote = d.note || (S.ideas.length ? '' : 'Nothing sensible fits this pantry yet.');
        S.msg = '';
        draw();
      }).catch(function (e) { S.err = e.message; S.msg = ''; draw(); });
    }
    else if (actName === 'saveidea') {
      var idea = (S.ideas || [])[Number(id)];
      if (!idea) return;
      var ask = S.cookAsk || {};
      var strict = ask.mode === 'strict';
      var names = (idea.have || []).concat(strict ? [] : (idea.toBuy || []));
      act({ action: 'save', recipe: { name: idea.title, servings: Number(ask.servings || 2), mealTypes: ask.mealType ? [ask.mealType] : [], ingredients: names.map(function (name) { return { name: name, quantity: null, unit: '' }; }), steps: (idea.steps || []).map(function (text, n) { return { n: n + 1, text: text }; }), notes: idea.why || '', status: 'To Try' } }).then(function () { S.area = 'library'; rememberArea(); });
    }
    else if (actName === 'savekai') act({ action: 'kai', profile: { weightKg: val('kweight') ? Number(val('kweight')) : null, lifeStage: val('kstage'), vetCalorieTarget: val('kvet') ? Number(val('kvet')) : null } });
    else if (actName === 'savekailog') act({ action: 'kailog', treats: val('klog') });
    else if (actName === 'saveprefs') act({ action: 'prefs', prefs: { defaultServings: Number(val('servingsPref') || 2), dislike: val('dislike').split(',').map(function (x) { return x.trim(); }).filter(Boolean), equipment: val('equip').split(',').map(function (x) { return x.trim(); }).filter(Boolean) } });
    else if (actName === 'chef') { S.chef = val('chef'); api('POST', { kitchen: true, action: 'chef', text: S.chef }).then(function (d) { S.chefOut = d; draw(); }); }
    else if (actName === 'confirmnl') act({ action: 'confirm', text: S.chef || val('pbuy'), parsed: S.chefOut && S.chefOut.parsed });
    else if (actName === 'regenphoto') act({ action: 'regenPhoto', id: S.recipeId });
    else if (actName === 'badge') { S.msg = b.getAttribute('data-why'); draw(); }
    else if (actName === 'check') act({ action: 'shopcheck', name: b.getAttribute('data-name'), checked: b.checked });
  }

  function onInput(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    if (el.getAttribute('data-field') === 'q') { S.q = el.value; draw(); }
    if (el.getAttribute('data-field') === 'pantryQ') { S.pantryQ = el.value; draw(); }
    if (el.getAttribute('data-field') === 'status') { S.status = el.value; draw(); }
    if (el.getAttribute('data-field') === 'chef') S.chef = el.value;
    if (el.id === 'k-photo-file') {
      var file = el.files && el.files[0];
      el.value = '';
      if (!file || !S.recipeId) return;
      resizePhoto(file).then(function (photo) {
        return act({ action: 'uploadPhoto', id: S.recipeId, photo: photo });
      }).catch(function () { S.msg = 'Could not read that photo.'; draw(); });
    }
  }

  function bind(root) {
    if (root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('pointerdown', function () { S.press = true; });
    root.addEventListener('pointerup', function () { setTimeout(function () { S.press = false; if (S.redraw) { S.redraw = false; draw(); } }, 0); });
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onInput);
  }

  window.kitchenOpen = function () {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css(); bind(root);
    if (!S.data && !S.loading) { S.area = savedArea(); load(); if (S.area === 'pantry') loadPantry(); }
    else { draw(); if (S.area === 'pantry' && !S.pantry) loadPantry(); }
  };
})();
