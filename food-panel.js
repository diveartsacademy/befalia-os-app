/* food-panel.js — Meals, diet and calories in one log.
   A meal is a still photo, a time, a note and tags. The server estimates
   calories and nutrients from the photo. History has week, month and year.
   This file holds no key. Private mode blurs the photos.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  var ROOT = 'food-root';
  var TZ = 'Asia/Makassar';
  var LONG_EDGE = 1600;
  var TAGS = ['breakfast', 'lunch', 'dinner', 'snack', 'drink', 'home', 'out'];
  var STILL_MIME = {
    'image/jpeg': 1, 'image/jpg': 1, 'image/pjpeg': 1, 'image/png': 1, 'image/webp': 1,
    'image/gif': 1, 'image/heic': 1, 'image/heif': 1, 'image/bmp': 1, 'image/avif': 1
  };
  var S = { data: null, err: '', loading: false, msg: '', saving: false, day: '', range: 'week', history: null, draft: emptyDraft() };

  function emptyDraft() { return { when: '', note: '', tags: '', preview: '' }; }
  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg, ok) { try { if (typeof showToast === 'function') showToast(msg, ok); } catch (e) {} }

  function stillImageError(file) {
    var type = String((file && file.type) || '').toLowerCase().trim();
    var name = String((file && file.name) || '').toLowerCase().trim();
    if (type.indexOf('video/') === 0 || type.indexOf('sequence') !== -1 || /\.(mov|mp4|m4v|qt)$/.test(name)) {
      return 'That is a Live Photo video, not a still. Choose the photo.';
    }
    if (type && !STILL_MIME[type]) return 'Choose a still photo.';
    if (!type && name && !/\.(jpe?g|png|webp|gif|heic|heif|bmp|avif)$/i.test(name)) return 'Choose a still photo.';
    if (!type && !name) return 'Choose a still photo.';
    return '';
  }

  function fitLongEdge(w, h) {
    w = Math.round(Number(w));
    h = Math.round(Number(h));
    if (!(w > 0) || !(h > 0)) return null;
    var long = Math.max(w, h);
    if (long <= LONG_EDGE) return { w: w, h: h };
    var scale = LONG_EDGE / long;
    return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
  }

  function addDays(iso, n) {
    var p = String(iso || '').split('-').map(Number);
    var x = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return x.toISOString().slice(0, 10);
  }

  function nowLocal() {
    var fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
    var g = {};
    fmt.formatToParts(new Date()).forEach(function (p) { g[p.type] = p.value; });
    var hh = g.hour === '24' ? '00' : g.hour;
    return g.year + '-' + g.month + '-' + g.day + 'T' + hh + ':' + g.minute;
  }

  function defaultWhen(data) {
    var day = (data && data.day) || '';
    var today = (data && data.today) || '';
    if (day && today && day === today) return nowLocal();
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day + 'T12:00';
    return nowLocal();
  }

  function css() {
    try {
      if (document.getElementById('food-css')) return;
      var s = document.createElement('style');
      s.id = 'food-css';
      s.textContent = [
        '#food-root{margin-top:8px;}',
        '#food-root .card:hover{transform:none;}',
        '#food-root .food-week{display:flex;gap:6px;align-items:stretch;margin:8px 0 12px;}',
        '#food-root .food-nav,#food-root .food-day{border:1px solid var(--aqualine);background:rgba(46,230,255,.04);color:var(--ink);border-radius:12px;cursor:pointer;font-family:var(--sans);}',
        '#food-root .food-nav{width:32px;flex:none;font-size:18px;}',
        '#food-root .food-day{flex:1;min-width:0;padding:6px 0 5px;display:flex;flex-direction:column;align-items:center;gap:1px;}',
        '#food-root .food-day .wd{font-size:10px;letter-spacing:.4px;color:var(--dim);text-transform:uppercase;}',
        '#food-root .food-day .n{font-family:var(--serif);font-size:16px;color:var(--aqua);}',
        '#food-root .food-day .c{font-size:10px;color:var(--aqua2);min-height:12px;}',
        '#food-root .food-day .c.quiet{color:transparent;}',
        '#food-root .food-day.on{background:rgba(46,230,255,.16);border-color:var(--aqua);}',
        '#food-root .food-day.today .n{text-decoration:underline;text-underline-offset:3px;}',
        '#food-root .food-meal{padding:12px 0;border-top:1px solid var(--line);}',
        '#food-root .food-shot{display:block;width:100%;padding:0;border:0;background:transparent;cursor:pointer;overflow:hidden;border-radius:16px;}',
        '#food-root .food-photo{display:block;width:100%;max-height:420px;object-fit:cover;border-radius:16px;}',
        'body.private #food-root .food-photo{filter:blur(22px);-webkit-filter:blur(22px);transform:scale(1.06);}',
        'body.private #food-root .sensitive.revealed .food-photo{filter:none;-webkit-filter:none;transform:none;}',
        '#food-root .food-time{margin-top:8px;color:var(--aqua2);font-weight:700;font-size:13px;}',
        '#food-root .food-note{margin:4px 0 0;font-size:14px;line-height:1.45;white-space:pre-wrap;}',
        '#food-root .food-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
        '#food-root .food-tag,#food-root .food-chip{font-size:11.5px;border-radius:999px;padding:4px 9px;border:1px solid var(--aqualine);color:var(--aquasoft);background:rgba(46,230,255,.06);}',
        '#food-root .food-chip{cursor:pointer;font-family:var(--sans);}',
        '#food-root .food-form{display:grid;gap:8px;margin-top:8px;}',
        '#food-root .food-form label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--muted);}',
        '#food-root input[type=file]{font-size:13px;color:var(--ink);}',
        '#food-root textarea.fld{min-height:74px;resize:vertical;}',
        '#food-root .food-chips{display:flex;flex-wrap:wrap;gap:6px;}',
        '#food-root .gold-btn:disabled,#food-root .gold-btn[disabled]{opacity:.45;cursor:not-allowed;filter:none;transform:none;box-shadow:none;}',
        '#food-root .food-preview{margin-top:8px;}',
        '#food-root .food-nut{margin-top:6px;font-size:12.5px;color:var(--aquasoft);}'
      ].join('\n');
      document.head.appendChild(s);
    } catch (e) {}
  }

  function weekHtml(week) {
    var days = (week || []).map(function (d) {
      var cls = 'food-day' + (d.selected ? ' on' : '') + (d.today ? ' today' : '');
      return '<button class="' + cls + '" type="button" data-act="day" data-day="' + esc(d.date) + '" aria-pressed="' + (d.selected ? 'true' : 'false') + '">'
        + '<span class="wd">' + esc(d.weekday) + '</span>'
        + '<span class="n">' + esc(String(d.dayNum)) + '</span>'
        + (d.count ? '<span class="c">' + esc(String(d.count)) + '</span>' : '<span class="c quiet">·</span>')
        + '</button>';
    }).join('');
    return '<div class="food-week" role="group" aria-label="Week">'
      + '<button class="food-nav" type="button" data-act="week" data-dir="-1" aria-label="Previous week">‹</button>'
      + days
      + '<button class="food-nav" type="button" data-act="week" data-dir="1" aria-label="Next week">›</button></div>';
  }

  function https(url) { return /^https:\/\//.test(String(url || '')) ? String(url) : ''; }

  function shot(src, label) {
    return '<div class="sensitive"><button class="food-shot" type="button" data-act="reveal" aria-label="' + esc(label) + '"><img class="food-photo" alt="' + esc(label) + '" draggable="false" src="' + esc(src) + '"></button></div>';
  }

  function mealHtml(m) {
    var src = https(m.photo);
    var img = src
      ? shot(src, 'Meal photo')
      : '<div class="note-hint">Photo link is not here. Refresh to load it again.</div>';
    var tags = (m.tags || []).map(function (t) { return '<span class="food-tag">' + esc(t) + '</span>'; }).join('');
    var nut = '';
    if (m.kcal != null) {
      nut = '<div class="food-nut">' + esc(m.food || 'Meal') + ' · ' + esc(String(m.kcal)) + ' kcal'
        + ' · P' + esc(String(m.protein || 0)) + ' F' + esc(String(m.fat || 0)) + ' C' + esc(String(m.carbs || 0))
        + (m.fiber != null ? ' · fiber ' + esc(String(m.fiber)) + 'g' : '')
        + (m.sugar != null ? ' · sugar ' + esc(String(m.sugar)) + 'g' : '')
        + (m.sodium != null ? ' · sodium ' + esc(String(m.sodium)) + 'mg' : '')
        + '</div>';
    }
    var open = https(m.url) ? '<div class="foot"><a href="' + esc(https(m.url)) + '" target="_blank" rel="noopener">Open in Notion</a></div>' : '';
    return '<article class="food-meal">' + img
      + '<div class="food-time">' + esc(m.time || '') + (m.time ? ' WITA' : '') + '</div>'
      + (m.note ? '<p class="food-note">' + esc(m.note) + '</p>' : '')
      + nut
      + (tags ? '<div class="food-tags">' + tags + '</div>' : '')
      + open + '</article>';
  }

  function chips() {
    return '<div class="food-chips">' + TAGS.map(function (t) {
      return '<button class="food-chip" type="button" data-act="tag" data-tag="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('') + '</div>';
  }

  function draw() {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    if (S.err && !S.data) {
      root.innerHTML = '<div class="card" data-no-tools><h2><span class="ic">🍽️</span>Meals</h2><div class="err">' + esc(S.err) + '</div><button class="gold-btn" type="button" data-act="refresh" style="margin-top:8px">Refresh</button></div>';
      return;
    }
    var d = S.data;
    if (!d) {
      root.innerHTML = '<div class="card" data-no-tools><div class="loading">Loading meals…</div></div>';
      return;
    }
    var db = d.notion && https(d.notion.database);
    var meals = d.meals || [];
    var when = S.draft.when || defaultWhen(d);
    var html = '';
    var tot = d.totals || {};
    var hist = S.history || d.history;
    html += '<div class="card" data-no-tools><h2><span class="ic">🍽️</span>Meals · Diet &amp; Calories</h2>'
      + '<div class="blurb">Snap or upload a meal. The photo is resized on this device. The server estimates calories and nutrients. This is the one food log.</div>'
      + (tot.kcal ? '<div class="stat-grid"><div class="stat-tile"><div class="stat-num">' + esc(String(Math.round(tot.kcal))) + '</div><div class="stat-lab">kcal today</div></div><div class="stat-tile"><div class="stat-num">' + esc(String(Math.round(tot.protein || 0))) + '</div><div class="stat-lab">protein g</div></div><div class="stat-tile"><div class="stat-num">' + esc(String(Math.round(tot.fiber || 0))) + '</div><div class="stat-lab">fiber g</div></div><div class="stat-tile"><div class="stat-num">' + esc(String(Math.round(tot.sugar || 0))) + '</div><div class="stat-lab">sugar g</div></div></div>' : '')
      + '<div class="food-chips" style="margin:8px 0"><button class="food-chip" type="button" data-act="range" data-range="week">Week</button><button class="food-chip" type="button" data-act="range" data-range="month">Month</button><button class="food-chip" type="button" data-act="range" data-range="year">Year</button></div>'
      + (hist ? '<div class="note-hint">' + esc(hist.range) + ': ' + esc(String(hist.totals && hist.totals.meals || 0)) + ' meals · ' + esc(String(Math.round((hist.totals && hist.totals.kcal) || 0))) + ' kcal. '
        + ((hist.add && hist.add.length) ? 'Add more ' + hist.add.join(', ') + '. ' : '')
        + ((hist.reduce && hist.reduce.length) ? 'Ease back on ' + hist.reduce.join(', ') + '.' : '')
        + '</div>' : '')
      + weekHtml(d.week)
      + '<h3 style="margin:0 0 4px;font-size:15px">' + esc(d.heading || '') + '</h3>'
      + (meals.length ? meals.map(mealHtml).join('') : '<div class="note-hint">Nothing logged for this day.</div>')
      + (meals.length ? '<div class="note-hint">Photo links expire. Refresh loads them again. In private mode the photos stay blurred until you tap one.</div>' : '')
      + '<div class="foot"><button class="link-btn" type="button" data-act="refresh">Refresh</button>'
      + (db ? '<a href="' + esc(db) + '" target="_blank" rel="noopener">Meals in Notion →</a>' : '<a href="https://app.notion.com/p/39eeb411ed7a81b8b7d3ff501f26a72b" target="_blank" rel="noopener">Health notes in Notion →</a>')
      + '</div></div>';
    html += '<div class="card" data-no-tools><h2><span class="ic">＋</span>Log a meal</h2>'
      + '<div class="blurb">Still photo only. A Live Photo video is not kept. Estimates are approximate, not lab values.</div>'
      + '<div class="food-form">'
      + '<label>Photo<input id="food-file" type="file" accept="image/*"></label>'
      + '<label>Camera<input id="food-cam" type="file" accept="image/*" capture="environment"></label>'
      + (S.draft.preview ? '<div class="food-preview">' + shot(S.draft.preview, 'Photo to save') + '</div>' : '')
      + '<label>Time<input class="fld" id="food-when" type="datetime-local" value="' + esc(when) + '"></label>'
      + '<label>Note<textarea class="fld" id="food-note" rows="2" maxlength="1000" placeholder="Optional">' + esc(S.draft.note || '') + '</textarea></label>'
      + '<label>Tags<input class="fld" id="food-tags" maxlength="200" placeholder="lunch, home" value="' + esc(S.draft.tags || '') + '"></label>'
      + chips()
      + '</div>'
      + (S.msg ? '<div class="note-hint" id="food-msg">' + esc(S.msg) + '</div>' : '<div class="note-hint" id="food-msg"></div>')
      + '<button class="gold-btn" type="button" data-act="save" style="margin-top:8px"' + (S.saving ? ' disabled' : '') + '>' + (S.saving ? 'Saving…' : 'Save meal') + '</button>'
      + '</div>';
    root.innerHTML = html;
  }

  function val(id) {
    var el = document.getElementById(id);
    if (!el) return '';
    return String(el.value == null ? '' : el.value).trim();
  }

  function readDraft() {
    var when = val('food-when');
    var note = val('food-note');
    var tags = val('food-tags');
    if (when) S.draft.when = when;
    S.draft.note = note;
    S.draft.tags = tags;
  }

  function resize(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var box = fitLongEdge(img.naturalWidth || img.width, img.naturalHeight || img.height);
        URL.revokeObjectURL(url);
        if (!box) { reject(new Error('size')); return; }
        var cv = document.createElement('canvas');
        cv.width = box.w;
        cv.height = box.h;
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, box.w, box.h);
        try { resolve(cv.toDataURL('image/jpeg', 0.82)); }
        catch (err) { reject(err); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
      img.src = url;
    });
  }

  function onFile(file) {
    if (!file || S.saving) return;
    readDraft();
    var why = stillImageError(file);
    if (why) { S.msg = why; S.draft.preview = ''; draw(); return; }
    if (file.size > 30 * 1024 * 1024) { S.msg = 'That photo is too large to read here.'; S.draft.preview = ''; draw(); return; }
    var heic = /heic|heif/i.test((file.type || '') + ' ' + (file.name || ''));
    S.msg = 'Reading photo…';
    draw();
    resize(file).then(function (url) {
      if (url.length > 3400000) { S.msg = 'That photo is still too large after resizing.'; S.draft.preview = ''; draw(); return; }
      S.draft.preview = url;
      S.msg = '';
      draw();
    }).catch(function () {
      S.draft.preview = '';
      S.msg = heic
        ? 'This browser cannot read that HEIC photo. Export it as a JPEG. A Live Photo video is not kept.'
        : 'Could not read that photo. Choose a JPEG or PNG.';
      draw();
    });
  }

  function post(payload) {
    return fetch('/api/notion?food=1', { method: 'POST', headers: headers(), body: JSON.stringify(Object.assign({ food: true }, payload || {})) })
      .then(function (r) {
        if (r.status === 401) { if (typeof osUnauthorised === 'function') osUnauthorised(); throw new Error('key'); }
        return r.json().then(function (j) { return { status: r.status, j: j || {} }; });
      });
  }

  function applyView(j) {
    if (j && j.view) { S.data = j.view; S.day = j.view.day || S.day; }
    S.err = '';
    S.msg = '';
    draw();
  }

  function save() {
    if (S.saving) return;
    readDraft();
    if (!S.draft.preview) { S.msg = 'Add a photo.'; draw(); return; }
    var when = S.draft.when || defaultWhen(S.data);
    if (!when) { S.msg = 'Choose a time.'; draw(); return; }
    S.saving = true;
    S.msg = 'Saving the photo and estimating nutrients…';
    draw();
    post({ action: 'meal', when: when, note: S.draft.note, tags: S.draft.tags, photo: S.draft.preview }).then(function (x) {
      S.saving = false;
      if (!x.j.ok) { S.msg = x.j.error || 'Not saved.'; draw(); return; }
      S.draft = emptyDraft();
      toast(x.j.estimate && x.j.estimate.kcal != null ? ('Meal saved · ' + x.j.estimate.kcal + ' kcal') : 'Meal saved', true);
      applyView(x.j);
      loadHistory(S.range);
    }).catch(function (e) {
      S.saving = false;
      if (e && e.message === 'key') return;
      S.msg = 'Not saved. Try again.';
      draw();
    });
  }

  function addTag(tag) {
    var el = document.getElementById('food-tags');
    if (!el || !tag) return;
    var cur = String(el.value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var has = cur.some(function (s) { return s.toLowerCase() === tag; });
    if (!has) cur.push(tag);
    el.value = cur.join(', ');
    S.draft.tags = el.value;
  }

  function onClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'refresh') { load(S.day || (S.data && S.data.day) || ''); return; }
    if (act === 'save') { save(); return; }
    if (act === 'range') { S.range = b.getAttribute('data-range') || 'week'; loadHistory(S.range); return; }
    if (act === 'tag') { addTag(b.getAttribute('data-tag')); return; }
    if (act === 'reveal') {
      var sec = b.closest('.sensitive');
      if (sec) sec.classList.toggle('revealed');
      return;
    }
    if (act === 'day') { load(b.getAttribute('data-day')); return; }
    if (act === 'week') {
      var base = (S.data && S.data.day) || S.day;
      if (!base) return;
      load(addDays(base, b.getAttribute('data-dir') === '-1' ? -7 : 7));
    }
  }

  function onChange(e) {
    var t = e.target;
    if (!t || (t.id !== 'food-file' && t.id !== 'food-cam')) return;
    var file = t.files && t.files[0];
    t.value = '';
    onFile(file);
  }

  function bind(root) {
    if (!root || !root.addEventListener) return;
    if (root.dataset && root.dataset.foodBound) return;
    if (root.dataset) root.dataset.foodBound = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
  }

  function load(day) {
    var root = document.getElementById(ROOT);
    if (!root || S.loading) return;
    if (day) S.day = day;
    css();
    bind(root);
    S.loading = true;
    if (!S.data) root.innerHTML = '<div class="card" data-no-tools><div class="loading">Loading meals…</div></div>';
    var q = '/api/notion?food=1' + (S.day ? '&day=' + encodeURIComponent(S.day) : '');
    fetch(q, { headers: headers() }).then(function (r) {
      if (r.status === 401) { if (typeof osUnauthorised === 'function') osUnauthorised(); throw new Error('key'); }
      return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; });
    }).then(function (x) {
      S.loading = false;
      if (!x.ok || x.j.ok === false) { S.err = (x.j && x.j.error) || 'Could not load.'; if (!S.data) draw(); else toast(S.err, false); return; }
      S.data = x.j;
      S.day = x.j.day || S.day;
      S.err = '';
      draw();
      loadHistory(S.range);
    }).catch(function (e) {
      S.loading = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not load. Try Refresh.';
      if (!S.data) draw();
    });
  }

  function loadHistory(range) {
    post({ action: 'history', range: range || 'week' }).then(function (x) {
      if (x.j && x.j.history) { S.history = x.j.history; draw(); }
    }).catch(function () {});
  }

  window.foodOpen = function () {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    if (!S.data && !S.loading) load('');
  };

  window.__foodStill = stillImageError;
  window.__foodFit = fitLongEdge;
  window.__foodAddDays = addDays;
  window.__foodRender = function (data) {
    S.data = data;
    S.err = '';
    S.msg = '';
    S.saving = false;
    S.draft = emptyDraft();
    css();
    var root = document.getElementById(ROOT);
    bind(root);
    draw();
    return root ? root.innerHTML : '';
  };
})();
