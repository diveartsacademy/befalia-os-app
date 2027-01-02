/* home-panel.js — reminder, podcasts, learned, resurface, 30-day ahead. */
(function () {
  'use strict';
  var S = { data: null, err: '', loading: false, msg: '', photo: '' };

  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function decodeHtml(s) {
    var t = String(s == null ? '' : s);
    for (var i = 0; i < 3; i++) {
      var next = t.replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&apos;/gi, "'").replace(/&#0*39;/g, "'").replace(/&#x0*27;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, function (_, n) { var c = Number(n); return c > 0 && c < 65536 ? String.fromCharCode(c) : _; }).replace(/&#x([0-9a-f]+);/gi, function (_, n) { var c = parseInt(n, 16); return c > 0 && c < 65536 ? String.fromCharCode(c) : _; }).replace(/&amp;/gi, '&');
      if (next === t) break;
      t = next;
    }
    return t;
  }
  function esc(s) { return decodeHtml(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg, ok) { try { if (typeof showToast === 'function') showToast(msg, ok); } catch (e) {} }
  function href(u) { return /^https?:\/\//.test(String(u || '')) ? String(u) : ''; }

  function api(method, body) {
    var opt = { method: method || 'GET', headers: headers() };
    if (body) opt.body = JSON.stringify(Object.assign({ home: true }, body));
    return fetch('/api/notion?home=1', opt).then(function (r) {
      if (r.status === 401) { if (typeof osUnauthorised === 'function') osUnauthorised(); throw new Error('key'); }
      return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; });
    });
  }

  function resize(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        var long = Math.max(w, h), scale = long > 1400 ? 1400 / long : 1;
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * scale));
        cv.height = Math.max(1, Math.round(h * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        try { resolve(cv.toDataURL('image/jpeg', 0.82)); } catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
      img.src = url;
    });
  }

  function drawReminder() {
    var box = document.getElementById('affirm-bubble');
    if (!box) return;
    var d = S.data || {};
    var r = d.reminder;
    var photo = r && href(r.photo) ? '<div class="sensitive"><img class="aff-photo" alt="Reminder photo" src="' + esc(r.photo) + '"></div>' : '';
    var quote = r && r.text ? r.text : 'You are loved. You are worthy. You are amazing.';
    box.className = 'affirm';
    box.innerHTML = '<div class="aff-mark">“</div>' + photo
      + '<div class="aff-quote">' + esc(quote) + '</div>'
      + '<div class="aff-bar"><span class="aff-label">A reminder for you today</span><span class="caption" style="margin:0">changes each morning</span></div>'
      + '<div class="todo-add"><input class="fld" id="rem-text" placeholder="A sentence someone said, or one thing I am grateful for today"></div>'
      + '<div class="todo-add"><label class="gold-btn" for="rem-file" style="flex:1;padding:11px;text-align:center;cursor:pointer">Add photo</label>'
      + '<input type="file" id="rem-file" accept="image/*" style="display:none">'
      + '<label class="gold-btn" for="rem-cam" style="padding:11px 14px;cursor:pointer;background:transparent;color:var(--aqua);border:1px solid var(--aqualine)">Camera</label>'
      + '<input type="file" id="rem-cam" accept="image/*" capture="environment" style="display:none">'
      + '<button class="gold-btn" type="button" id="rem-save">Save</button></div>'
      + (S.photo ? '<div class="note-hint">Photo ready to save.</div>' : '')
      + (S.msg ? '<div class="note-hint">' + esc(S.msg) + '</div>' : '')
      + '<div class="note-hint">Add kind messages, screenshots, and gratitude. Older notes come back over time.</div>';
    var save = document.getElementById('rem-save');
    if (save) save.onclick = saveReminder;
    ['rem-file', 'rem-cam'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.onchange = function (e) {
        var f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        S.msg = 'Reading photo…';
        drawReminder();
        resize(f).then(function (url) { S.photo = url; S.msg = ''; drawReminder(); }).catch(function () { S.msg = 'Could not read that photo.'; drawReminder(); });
      };
    });
  }

  function saveReminder() {
    var inp = document.getElementById('rem-text');
    var text = inp ? String(inp.value || '').trim() : '';
    if (!text && !S.photo) { S.msg = 'Write a sentence or add a photo.'; drawReminder(); return; }
    var grateful = /grateful/i.test(text);
    S.msg = 'Saving…';
    drawReminder();
    var payload = grateful && !S.photo
      ? { action: 'gratitude', text: text.replace(/^.*?grateful[:\s]*/i, '') || text }
      : { action: 'reminder', itemKind: S.photo ? 'photo' : 'quote', text: text, photo: S.photo };
    api('POST', payload).then(function (x) {
      if (!x.j.ok) { S.msg = x.j.error || 'Not saved.'; drawReminder(); return; }
      S.photo = '';
      S.msg = '';
      S.data = x.j;
      drawAll();
      toast('Saved to your reminders', true);
    }).catch(function (e) { if (e && e.message === 'key') return; S.msg = 'Not saved.'; drawReminder(); });
  }

  var HOME_NOTION = 'https://app.notion.com/p/445eb411ed7a81b6b04ceb61d1f8336a';
  function card(id, html) {
    var wrap = document.getElementById('command');
    if (!wrap) return null;
    var el = document.getElementById(id);
    if (!el) { el = document.createElement('div'); el.className = 'card'; el.id = id; wrap.appendChild(el); }
    el.setAttribute('data-notion', '445eb411ed7a81b6b04ceb61d1f8336a');
    el.innerHTML = html + '<div class="foot"><a href="' + HOME_NOTION + '" target="_blank" rel="noopener">Open in Notion →</a></div>';
    return el;
  }

  function drawPodcasts() {
    var d = S.data || {};
    var topics = (d.topics || []).map(function (t) {
      return '<button class="food-chip" type="button" data-untopic="' + esc(t.id) + '">' + esc(t.name) + ' ×</button>';
    }).join('');
    var picks = (d.picks || []).map(function (p) {
      var link = href(p.url);
      return '<li class="todo' + (p.done ? ' done' : '') + '"><button class="check" data-watch="' + esc(p.id) + '">' + (p.done ? '✓' : '') + '</button><span>'
        + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener" style="color:var(--aqua);font-weight:700">' + esc(p.title) + '</a>' : esc(p.title))
        + (p.why ? ' <span style="color:var(--muted);font-size:11px">' + esc(p.why) + '</span>' : '')
        + '</span></li>';
    }).join('');
    var keys = d.keys || {};
    var hint = (!keys.youtube && !keys.spotify)
      ? 'Daily picks need YOUTUBE_API_KEY and/or Spotify keys in Vercel. You can still paste a link.'
      : 'Five picks for today, biased by your topics.';
    card('home-pod', '<h2><span class="ic">🎧</span>Podcasts to watch<button class="link-btn" id="pod-refresh" style="margin-left:auto">Refresh picks →</button></h2>'
      + '<div class="blurb">Add topics you want to learn. Recommendations follow those topics. Tick a box after you watch.</div>'
      + '<div class="food-chips" id="pod-topics">' + topics + '</div>'
      + '<div class="todo-add" style="margin-top:8px"><input class="fld" id="pod-topic" placeholder="Add a topic"><button class="gold-btn" id="pod-topic-add">+</button></div>'
      + '<div class="todo-add"><input class="fld" id="pod-link" placeholder="Paste a YouTube or Spotify link"><button class="gold-btn" id="pod-link-add">+</button></div>'
      + '<div class="caption">' + esc(hint) + '</div>'
      + (picks ? '<ul class="todo-list">' + picks + '</ul>' : '<div class="note-hint">No picks yet today. Add a topic or paste a link.</div>'));
    var addT = document.getElementById('pod-topic-add');
    if (addT) addT.onclick = function () {
      var v = (document.getElementById('pod-topic').value || '').trim();
      if (!v) return;
      api('POST', { action: 'topic', name: v }).then(apply);
    };
    var addL = document.getElementById('pod-link-add');
    if (addL) addL.onclick = function () {
      var v = (document.getElementById('pod-link').value || '').trim();
      if (!v) return;
      api('POST', { action: 'saveLink', url: v }).then(apply);
    };
    var ref = document.getElementById('pod-refresh');
    if (ref) ref.onclick = function () { api('POST', { action: 'refresh' }).then(apply); };
    var box = document.getElementById('home-pod');
    if (box) box.onclick = function (e) {
      var u = e.target.getAttribute('data-untopic');
      if (u) { api('POST', { action: 'untopic', id: u }).then(apply); return; }
      var w = e.target.getAttribute('data-watch');
      if (w && e.target.classList.contains('check')) {
        e.target.textContent = '…';
        api('POST', { action: 'watch', id: w }).then(function (x) {
          apply(x);
          toast('Watched. Saved to To-Do and Today I Learned.', true);
          try { if (typeof tdLoad === 'function') tdLoad(true); } catch (err) {}
        });
      }
    };
  }

  function drawLearned() {
    var rows = (S.data && S.data.learned) || [];
    var html = rows.length ? rows.map(function (r) {
      var link = href(r.url);
      var takes = (r.takeaways || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      return '<div class="lrn-item"><div class="lrn-head">' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(r.title) + '</a>' : esc(r.title)) + '</div>'
        + (takes ? '<ul class="lrn-takes">' + takes + '</ul>' : '<div class="lrn-pending">Takeaways are still being written.</div>') + '</div>';
    }).join('') : '<div class="note-hint">Nothing yet today. Tick a podcast after you watch it — five takeaways land here.</div>';
    card('home-learn', '<h2><span class="ic">🧠</span>Today I Learned</h2><div class="blurb">Five takeaways from each podcast you ticked today. A short memory is kept in Notion.</div>' + html);
  }

  function drawResurface() {
    var rows = (S.data && S.data.resurface) || [];
    var html = rows.length ? rows.map(function (r) {
      var take = (r.takeaways && r.takeaways[0]) || r.notes || '';
      return '<div class="lrn-item"><div class="iv-from">' + esc(r.day || '') + '</div><div class="lrn-head">' + esc(r.title) + '</div>'
        + (take ? '<div class="feed-p">' + esc(take) + '</div>' : '') + '</div>';
    }).join('') : '<div class="note-hint">Once you have watched a few podcasts, older takeaways resurface here.</div>';
    card('home-res', '<h2><span class="ic">♻️</span>Resurface</h2><div class="blurb">Past takeaways, brought back so they stick.</div>' + html);
  }

  function drawAhead() {
    var rows = (S.data && S.data.ahead) || [];
    var html;
    if (!rows.length) html = '<div class="note-hint">Nothing in the next 30 days yet. Add GOOGLE_CALENDAR_ICS or Google Calendar sign-in so this fills itself. Dated to-dos still appear here.</div>';
    else {
      html = '<ul class="notes">';
      rows.slice(0, 24).forEach(function (e) {
        var link = href(e.href);
        html += '<li>' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener">' : '<span>')
          + '<span style="color:var(--aqua2)">' + esc(e.day || '') + '</span> · ' + esc(e.title || '')
          + (e.source ? ' <span style="color:var(--dim);font-size:11px">' + esc(e.source) + '</span>' : '')
          + (link ? '</a>' : '</span>') + '</li>';
      });
      html += '</ul>';
    }
    card('home-ahead', '<h2><span class="ic">📅</span>Today &amp; ahead<span class="badge">30 days</span></h2><div class="blurb">Calendar, work dates, birthdays, and dated to-dos. No manual upkeep once the calendar is connected.</div>' + html);
  }

  function drawAll() {
    drawReminder();
    drawPodcasts();
    drawLearned();
    drawResurface();
    drawAhead();
  }

  function clearRefresh() {
    if (S.msg === 'Refreshing…') S.msg = '';
  }

  function apply(x) {
    if (!x || !x.j || x.j.ok === false) {
      S.err = (x && x.j && x.j.error) || 'Could not load Home.';
      clearRefresh();
      toast(S.err, false);
      drawAll();
      return;
    }
    S.data = x.j;
    S.err = '';
    clearRefresh();
    drawAll();
  }

  function readHome() {
    try {
      var d = JSON.parse(localStorage.getItem('plos_home_desk') || 'null');
      return d && d.ok !== false ? d : null;
    } catch (e) { return null; }
  }
  function writeHome(d) {
    try { if (d && d.ok !== false) localStorage.setItem('plos_home_desk', JSON.stringify(d)); } catch (e) { /* quota */ }
  }
  function load(attempt) {
    if (S.loading) return;
    var cached = readHome();
    if (cached && !S.data) { S.data = cached; S.msg = 'Refreshing…'; drawAll(); }
    S.loading = true;
    drawReminder();
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      S.loading = false;
      clearRefresh();
      if (!S.data) S.err = 'Home is taking longer than usual.';
      drawAll();
    }, 12000);
    api('GET').then(function (x) {
      clearTimeout(timer);
      if (settled && !(x && x.j && x.j.ok !== false)) return;
      settled = true;
      S.loading = false;
      if (x && x.j && x.j.ok !== false) writeHome(x.j);
      apply(x);
    }).catch(function (e) {
      clearTimeout(timer);
      S.loading = false;
      if (e && e.message === 'key') { clearRefresh(); drawAll(); return; }
      var saved = S.data || readHome();
      var n = attempt || 0;
      if (saved) { S.data = saved; S.err = ''; }
      else {
        S.err = 'Could not load Home.';
        S.data = { reminder: { text: 'You are loved. You are worthy. You are amazing.' }, topics: [], picks: [], learned: [], resurface: [], ahead: [], keys: {} };
      }
      if (n < 3) {
        S.msg = 'Refreshing…';
        drawAll();
        setTimeout(function () { load(n + 1); }, 1500 * Math.pow(2, n));
        return;
      }
      clearRefresh();
      drawAll();
    });
  }

  window.homeMount = function () { load(); };
  window.homeOpen = function () { if (!S.data) load(); else drawAll(); };
  window.renderAffirm = function () { if (S.data) drawReminder(); else load(); };
  window.renderSchedule = function () { if (S.data) drawAhead(); };

  if (!document.getElementById('home-css')) {
    var s = document.createElement('style');
    s.id = 'home-css';
    s.textContent = '.aff-photo{display:block;width:100%;max-height:280px;object-fit:cover;border-radius:14px;margin:8px 0 12px;}body.private .aff-photo{filter:blur(16px);}#pod-topics{display:flex;flex-wrap:wrap;gap:6px;}#pod-topics .food-chip{cursor:pointer;}';
    document.head.appendChild(s);
  }
})();
