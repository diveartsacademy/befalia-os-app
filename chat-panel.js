/* chat-panel.js — Chat Report on the Relationship tab (29 Dec 2026).
   ---------------------------------------------------------------------------
   Upload a chat export. Pick the kind of chat. Say which name is you.
   The server reads every message and writes an honest report: effort split,
   your half, red flags, where you stand, the turning point, a section per
   person. Reports save to Notion so they can be reopened. The raw chat is
   not kept. Private mode blurs the report like the other sensitive cards.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  var ROOT = 'chat-root';
  var TYPES = [
    { id: 'relationship', label: 'Your relationship', emoji: '❤️' },
    { id: 'friends', label: 'Friend group', emoji: '🍻' },
    { id: 'ex', label: 'Your ex', emoji: '🥀' },
    { id: 'family', label: 'Family group', emoji: '🏡' },
    { id: 'crush', label: 'Your crush', emoji: '👀' },
    { id: 'situationship', label: 'Situationship', emoji: '🫠' },
    { id: 'bestfriend', label: 'Best friend', emoji: '👯' },
    { id: 'longdistance', label: 'Long-distance', emoji: '✈️' },
    { id: 'work', label: 'Work chat', emoji: '💼' }
  ];
  var S = {
    screen: 'home', reports: [], ai: true, notion: '', loaded: false, loading: false,
    err: '', msg: '', busy: false, chatType: '', you: '', filename: '', text: '',
    zipBase64: '', preview: null, record: null, paste: '', images: [],
    personId: '', person: '', circle: ''
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function unauth() { if (typeof osUnauthorised === 'function') osUnauthorised(); }
  function pretty(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
    var p = iso.split('-');
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return (+p[2]) + ' ' + months[+p[1] - 1] + ' ' + p[0];
  }
  function typeMeta(id) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === id) return TYPES[i];
    return { id: id, label: id || 'Chat', emoji: '💬' };
  }

  function css() {
    if (document.getElementById('chat-css')) return;
    var s = document.createElement('style');
    s.id = 'chat-css';
    s.textContent = [
      '#chat-root{margin:8px 0 18px;}',
      '#chat-root .card{animation:none;opacity:1;background:linear-gradient(165deg,#14506c,#0e3a50 58%,#0c3144);backdrop-filter:none;-webkit-backdrop-filter:none;border-color:rgba(46,230,255,.42);}',
      '#chat-root .card:hover{transform:none;}',
      '#chat-root h2{color:#f3fdff;}',
      '#chat-root .blurb,#chat-root .cr-sub,#chat-root .hint,#chat-root .note-hint{color:#d7eef8;}',
      '#chat-root .cr-sub{margin:0 0 12px;font-size:15px;line-height:1.45;}',
      '#chat-root .cr-kicker{margin:0 0 4px;font:700 12px var(--sans);letter-spacing:1.2px;text-transform:uppercase;color:#9aefff;}',
      '#chat-root h3{font-family:var(--serif);font-weight:600;font-size:22px;color:#fff;margin:0 0 6px;}',
      '#chat-root .cr-types,#chat-root .cr-who{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px;}',
      '#chat-root .cr-chip{border:1px solid var(--aqualine);background:rgba(46,230,255,.04);color:var(--ink);border-radius:999px;padding:10px 12px;font:600 13px var(--sans);cursor:pointer;text-align:left;min-height:44px;}',
      '#chat-root .cr-chip.on{background:var(--aqua);color:#04121f;border-color:var(--aqua);}',
      '#chat-root .cr-drop{display:block;border:1px dashed rgba(186,246,255,.55);border-radius:16px;padding:18px 14px;text-align:center;background:rgba(46,230,255,.06);cursor:pointer;margin:0 0 12px;}',
      '#chat-root .cr-drop strong{display:block;font-family:var(--serif);font-size:18px;color:#fff;margin-bottom:4px;}',
      '#chat-root .cr-drop span{font-size:13px;color:#d7eef8;}',
      '#chat-root .fld{background:#071e30;color:#f7fdff;border-color:rgba(186,246,255,.5);font-size:16px;}',
      '#chat-root textarea.fld{min-height:110px;resize:vertical;line-height:1.4;}',
      '#chat-root .gold-btn{background:linear-gradient(180deg,#8ff7ff,#2ee6ff 42%,#14c6ea);color:#04121f;opacity:1;box-shadow:0 8px 22px rgba(46,230,255,.35);}',
      '#chat-root .gold-btn[disabled]{opacity:.55;}',
      '#chat-root .cr-ghost{height:44px;padding:0 14px;border-radius:11px;border:1px solid var(--aqualine);background:transparent;color:var(--aqua);font-weight:700;font-family:var(--sans);cursor:pointer;}',
      '#chat-root .cr-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;}',
      '#chat-root .cr-row{display:flex;gap:8px;justify-content:space-between;align-items:center;margin:8px 0;}',
      '#chat-root .cr-item{width:100%;text-align:left;border-radius:16px;padding:12px 14px;margin:0 0 8px;border:1px solid rgba(46,230,255,.32);background:rgba(46,230,255,.08);color:#f4fcff;font-family:var(--sans);cursor:pointer;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;}',
      '#chat-root .cr-item .ttl{font-weight:700;flex:1 1 100%;}',
      '#chat-root .cr-meta{font-size:13px;color:#d7eef8;}',
      '#chat-root .err{color:#ff9db0;}',
      '#chat-root .cr-report{border-radius:20px;padding:16px 14px 14px;background:linear-gradient(180deg,rgba(8,28,44,.9),rgba(6,20,34,.95));border:1px solid rgba(186,246,255,.4);}',
      '#chat-root .cr-report h3{font-size:24px;line-height:1.2;}',
      '#chat-root .cr-line{font-family:var(--serif);font-style:italic;font-size:17px;line-height:1.4;color:#f2c97d;margin:10px 0 14px;}',
      '#chat-root .cr-verdict{font-size:15px;line-height:1.5;color:#f7fdff;white-space:pre-wrap;margin:0 0 14px;}',
      '#chat-root .cr-sec{border-radius:16px;padding:12px;margin:0 0 10px;background:rgba(46,230,255,.08);border:1px solid rgba(46,230,255,.28);}',
      '#chat-root .cr-sec h4{margin:0 0 8px;font-family:var(--serif);font-size:16px;color:#d9fbff;font-weight:600;}',
      '#chat-root .cr-sec p{margin:0 0 8px;font-size:14.5px;line-height:1.45;color:#f4fcff;white-space:pre-wrap;}',
      '#chat-root .cr-bar{margin:0 0 10px;}',
      '#chat-root .cr-bar .lab{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#e7f9ff;margin-bottom:4px;}',
      '#chat-root .cr-track{height:12px;border-radius:99px;background:rgba(46,230,255,.12);overflow:hidden;display:flex;}',
      '#chat-root .cr-track span{display:block;height:100%;}',
      '#chat-root .cr-a{background:linear-gradient(90deg,#2ee6ff,#7fe3c6);}',
      '#chat-root .cr-b{background:linear-gradient(90deg,#f2c97d,#ff8fa3);}',
      '#chat-root .cr-c{background:linear-gradient(90deg,#c9b6ff,#8df3ff);}',
      '#chat-root .cr-quote{margin:6px 0 0;padding:8px 10px;border-left:3px solid #f2c97d;color:#ffe9b8;font-size:14px;line-height:1.4;}',
      '#chat-root .cr-flag{border-left:3px solid #ff8fa3;}',
      '#chat-root .cr-flag h4{color:#ffb3c0;}',
      '#chat-root ul.cr-list{margin:0;padding:0 0 0 18px;color:#f4fcff;font-size:14.5px;line-height:1.45;}',
      '#chat-root .cr-busy{padding:18px 4px;text-align:center;color:#d7eef8;}',
      '@media(max-width:720px){#chat-root .card{padding:16px 14px 14px;}#chat-root .cr-report h3{font-size:22px;}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function homeHtml() {
    var html = '<h2><span class="ic">💬</span>Chat Report</h2>';
    html += '<p class="blurb">Paste a chat, upload an export, or add screenshots. Get an honest read of what ' + esc(S.person || 'they') + ' likely means, the tone, flags, and replies in your voice.</p>';
    html += '<div class="cr-actions"><button type="button" class="gold-btn" data-act="new" style="height:46px;padding:0 18px">+ Read a chat</button></div>';
    if (!S.ai) html += '<p class="cr-sub" style="margin-top:10px">Reports need ANTHROPIC_API_KEY on the server. Past reports still open.</p>';
    html += '<div class="sensitive" style="margin-top:12px">';
    if (!S.reports.length) html += '<p class="note-hint">No reports yet. WhatsApp .txt or .zip, plus iMessage, Instagram, Messenger, LINE and KakaoTalk exports.</p>';
    S.reports.forEach(function (r) {
      var t = typeMeta(r.chatType);
      html += '<button type="button" class="cr-item" data-act="open" data-id="' + esc(r.id) + '">';
      html += '<span class="ttl">' + esc(t.emoji + ' ' + (r.title || t.label)) + '</span>';
      html += '<span class="cr-meta">' + esc(r.people || '') + '</span>';
      html += '<span class="cr-meta">' + esc(pretty(r.when || r.updated)) + '</span></button>';
    });
    html += '</div>';
    if (S.notion) html += '<div class="foot"><a href="' + esc(S.notion) + '" target="_blank" rel="noopener">Reports in Notion →</a></div>';
    html += '<div class="cr-actions"><button type="button" class="link-btn" data-act="refresh">Refresh</button></div>';
    return html;
  }

  function setupHtml() {
    var html = '<div class="cr-row"><button type="button" class="link-btn" data-act="home">All reports</button></div>';
    html += '<p class="cr-kicker">New report</p><h3>Upload a chat</h3>';
    html += '<p class="cr-sub">The file is read on the server. Message text is not logged, and the raw chat is not saved.</p>';
    html += '<label class="cr-drop"><strong>' + (S.filename ? esc(S.filename) : 'Choose a chat export') + '</strong>';
    html += '<span>WhatsApp .txt or .zip · iMessage · Instagram · Messenger · LINE · KakaoTalk</span>';
    html += '<input type="file" data-file accept=".txt,.zip,.json,text/plain,application/zip,application/json" hidden></label>';
    html += '<label class="cr-drop"><strong>' + (S.images.length ? (S.images.length + ' screenshot' + (S.images.length === 1 ? '' : 's')) : 'Or add chat screenshots') + '</strong>';
    html += '<span>Up to 4 photos. They are read, then not stored.</span>';
    html += '<input type="file" data-shots accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden></label>';
    html += '<p class="hint">Or paste the chat</p>';
    html += '<textarea class="fld" data-field="paste" placeholder="Paste the exported chat here">' + esc(S.paste) + '</textarea>';
    html += '<p class="cr-kicker" style="margin-top:14px">What kind of chat is this?</p><div class="cr-types">';
    TYPES.forEach(function (t) {
      html += '<button type="button" class="cr-chip' + (S.chatType === t.id ? ' on' : '') + '" data-act="type" data-v="' + esc(t.id) + '">' + esc(t.emoji + ' ' + t.label) + '</button>';
    });
    html += '</div>';
    if (S.preview) {
      html += '<p class="cr-sub">' + S.preview.messages + ' messages · ' + esc((S.preview.speakers || []).map(function (p) { return p.name; }).join(', ')) + '</p>';
      html += '<p class="cr-kicker">Which name is you?</p><div class="cr-who">';
      (S.preview.speakers || []).forEach(function (p) {
        html += '<button type="button" class="cr-chip' + (S.you === p.name ? ' on' : '') + '" data-act="you" data-v="' + esc(p.name) + '">' + esc(p.name) + '</button>';
      });
      html += '</div>';
    }
    html += '<div class="cr-actions">';
    html += '<button type="button" class="cr-ghost" data-act="parse"' + (S.busy ? ' disabled' : '') + '>' + (S.busy && !S.preview ? 'Reading…' : 'Read names') + '</button>';
    html += '<button type="button" class="gold-btn" data-act="analyze" style="height:46px;padding:0 16px"' + (S.busy ? ' disabled' : '') + '>' + (S.busy && S.preview ? 'Writing the report…' : 'Write the report') + '</button>';
    html += '</div>';
    if (S.busy && S.preview) html += '<p class="cr-busy">Reading every message. This can take a minute on a long chat.</p>';
    return html;
  }

  function bars(split, key) {
    var colors = ['cr-a', 'cr-b', 'cr-c'];
    var html = '<div class="cr-track" role="img" aria-label="' + esc(key) + '">';
    (split || []).forEach(function (p, i) {
      html += '<span class="' + colors[i % 3] + '" style="width:' + (p[key] || 0) + '%"></span>';
    });
    html += '</div>';
    (split || []).forEach(function (p) {
      html += '<div class="cr-bar"><div class="lab"><span>' + esc(p.name) + (p.isYou ? ' · you' : '') + '</span><span>' + (p[key] || 0) + '%</span></div></div>';
    });
    return html;
  }

  function reportHtml(rec) {
    var body = (rec && rec.body) || {};
    var r = body.report || rec.report || {};
    var t = typeMeta(r.chatType || rec.chatType);
    var html = '<div class="cr-row"><button type="button" class="link-btn" data-act="home">All reports</button>';
    html += '<button type="button" class="link-btn" data-act="delete" data-id="' + esc(rec.id || '') + '">Delete</button></div>';
    html += '<article class="cr-report">';
    html += '<p class="cr-kicker">' + esc(t.emoji + ' ' + (r.chatType ? t.label : (rec.chatTypeLabel || 'Chat report'))) + (rec.when ? ' · ' + esc(pretty(rec.when)) : '') + '</p>';
    html += '<h3>' + esc(r.title || rec.title || 'Chat report') + '</h3>';
    if (r.line) html += '<p class="cr-line">“' + esc(r.line) + '”</p>';
    if (r.verdict) html += '<p class="cr-verdict">' + esc(r.verdict) + '</p>';
    if (r.split && r.split.length) {
      html += '<section class="cr-sec"><h4>Effort split</h4>';
      if (r.splitLine) html += '<p>' + esc(r.splitLine) + '</p>';
      html += bars(r.split, 'effortPct');
      html += '<h4 style="margin-top:12px">Interest</h4>' + bars(r.split, 'interestPct');
      html += '</section>';
    }
    if (r.tone) html += '<section class="cr-sec"><h4>Tone</h4><p>' + esc(r.tone) + '</p></section>';
    if (r.theirRead) html += '<section class="cr-sec"><h4>What they likely mean</h4><p>' + esc(r.theirRead) + '</p></section>';
    if (r.yourHalf) html += '<section class="cr-sec"><h4>Your half</h4><p>' + esc(r.yourHalf) + '</p></section>';
    if (r.whereYouStand) html += '<section class="cr-sec"><h4>Where you stand</h4><p>' + esc(r.whereYouStand) + '</p></section>';
    if (r.whoDidTheWork) html += '<section class="cr-sec"><h4>Who did the work</h4><p>' + esc(r.whoDidTheWork) + '</p></section>';
    if (r.turningPoint && (r.turningPoint.quote || r.turningPoint.why)) {
      html += '<section class="cr-sec"><h4>The moment it changed</h4>';
      if (r.turningPoint.when || r.turningPoint.who) html += '<p>' + esc([r.turningPoint.when, r.turningPoint.who].filter(Boolean).join(' · ')) + '</p>';
      if (r.turningPoint.quote) html += '<p class="cr-quote">“' + esc(r.turningPoint.quote) + '”</p>';
      if (r.turningPoint.why) html += '<p>' + esc(r.turningPoint.why) + '</p>';
      html += '</section>';
    }
    if (r.redFlags && r.redFlags.length) {
      html += '<section class="cr-sec cr-flag"><h4>Red flags</h4>';
      r.redFlags.forEach(function (f) {
        html += '<p><strong>' + esc(f.title || 'Red flag') + '</strong> — ' + esc(f.detail || '') + '</p>';
        if (f.quote) html += '<p class="cr-quote">“' + esc(f.quote) + '”</p>';
      });
      html += '</section>';
    } else {
      html += '<section class="cr-sec"><h4>Red flags</h4><p>None that rise to a clear flag in this export.</p></section>';
    }
    if (r.greenFlags && r.greenFlags.length) {
      html += '<section class="cr-sec"><h4>Green flags</h4><ul class="cr-list">';
      r.greenFlags.forEach(function (x) { html += '<li>' + esc(x) + '</li>'; });
      html += '</ul></section>';
    }
    (r.people || []).forEach(function (p) {
      html += '<section class="cr-sec"><h4>' + esc(p.name) + (p.isYou ? ' · you' : '') + '</h4><p>' + esc(p.read || '') + '</p>';
      (p.quotes || []).forEach(function (q) { html += '<p class="cr-quote">“' + esc(q) + '”</p>'; });
      html += '</section>';
    });
    function listBlock(title, list) {
      if (!list || !list.length) return '';
      var out = '<section class="cr-sec"><h4>' + esc(title) + '</h4><ul class="cr-list">';
      list.forEach(function (x) { out += '<li>' + esc(x) + '</li>'; });
      return out + '</ul></section>';
    }
    html += listBlock('Keep doing', r.keepDoing);
    html += listBlock('Stop doing', r.stopDoing);
    html += listBlock('Try saying', r.trySaying);
    html += listBlock('Replies in your voice', r.replies);
    if (r.stats) {
      html += '<section class="cr-sec"><h4>Counted from the chat</h4>';
      html += '<p>' + (r.stats.messages || 0) + ' messages' + (r.stats.from ? ' · ' + esc(pretty(r.stats.from)) + ' to ' + esc(pretty(r.stats.to)) : '') + '</p>';
      (r.stats.people || []).forEach(function (p) {
        html += '<p>' + esc(p.name) + ': ' + p.messages + ' messages · ' + p.sharePct + '%' + (p.medianReplyMin != null ? ' · median reply ' + p.medianReplyMin + ' min' : '') + '</p>';
      });
      html += '</section>';
    }
    html += '<p class="hint">A sharp outside read of the text, not a diagnosis. Calls, voice notes and photos are not in the export.</p>';
    html += '</article>';
    return html;
  }

  function html() {
    var inner = '';
    if (S.loading && !S.loaded && S.screen === 'home') inner = '<h2><span class="ic">💬</span>Chat Report</h2><p class="blurb">Upload a chat. Get an honest read.</p><div class="loading">Loading reports…</div>';
    else if (S.screen === 'setup') inner = '<div class="sensitive">' + setupHtml() + '</div>';
    else if (S.screen === 'report') inner = '<div class="sensitive">' + reportHtml(S.record || {}) + '</div>';
    else inner = homeHtml();
    var err = S.err ? '<p class="err" role="alert">' + esc(S.err) + '</p>' : '';
    var msg = S.msg ? '<p class="caption">' + esc(S.msg) + '</p>' : '';
    return '<div class="card feature cr-app" data-no-tools>' + inner + err + msg + '</div>';
  }

  function draw() {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    root.innerHTML = html();
  }

  function api(method, body, query) {
    var extra = query || '';
    if (S.personId) extra += '&personId=' + encodeURIComponent(S.personId);
    else if (S.person) extra += '&name=' + encodeURIComponent(S.person);
    return fetch('/api/notion?chat=1' + extra, {
      method: method,
      headers: headers(),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 401) { unauth(); throw new Error('key'); }
      return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j || {} }; });
    });
  }

  function takeList(j) {
    S.reports = j.reports || [];
    S.ai = j.ai !== false;
    S.notion = j.notion && j.notion.database || S.notion || '';
    S.loaded = true;
  }

  function load() {
    S.loading = true;
    if (!S.loaded) draw();
    api('GET').then(function (x) {
      S.loading = false;
      if (!x.ok || x.j.ok === false) { S.err = (x.j && x.j.error) || 'Could not load.'; draw(); return; }
      S.err = '';
      takeList(x.j);
      if (S.screen === 'home') draw();
    }).catch(function (e) {
      S.loading = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not load. Try Refresh.';
      if (!S.loaded) draw();
    });
  }

  function payload() {
    var body = { chat: true, filename: S.filename || 'chat.txt', personId: S.personId || '', person: S.person || '', relation: S.circle || '' };
    if (S.images && S.images.length) body.images = S.images;
    else if (S.zipBase64) body.zipBase64 = S.zipBase64;
    else body.text = S.text || S.paste || '';
    return body;
  }

  function readFile(file) {
    if (!file) return;
    S.err = '';
    S.filename = file.name || 'chat.txt';
    S.preview = null;
    S.you = '';
    S.images = [];
    var zip = /\.zip$/i.test(S.filename) || file.type === 'application/zip';
    var reader = new FileReader();
    reader.onload = function () {
      if (zip) {
        var buf = reader.result;
        var bytes = new Uint8Array(buf);
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        S.zipBase64 = btoa(bin);
        S.text = '';
        S.paste = '';
      } else {
        S.text = String(reader.result || '');
        S.paste = S.text;
        S.zipBase64 = '';
      }
      draw();
    };
    reader.onerror = function () { S.err = 'Could not read that file.'; draw(); };
    if (zip) reader.readAsArrayBuffer(file);
    else reader.readAsText(file);
  }

  function parseNow() {
    if (S.busy) return;
    var body = payload();
    if (!body.zipBase64 && !(body.images && body.images.length) && !String(body.text || '').trim()) { S.err = 'Upload a chat export, add screenshots, or paste the chat.'; draw(); return; }
    S.busy = true;
    S.err = '';
    draw();
    api('POST', Object.assign({ action: 'parse' }, body)).then(function (x) {
      S.busy = false;
      if (!x.ok || x.j.ok === false || !x.j.preview) { S.err = (x.j && x.j.error) || 'Could not read that chat.'; draw(); return; }
      if (x.j.text) { S.text = x.j.text; S.paste = x.j.text; S.images = []; }
      S.preview = x.j.preview;
      S.ai = x.j.ai !== false;
      if (!S.you && S.preview.speakers && S.preview.speakers.length === 2) {
        var guess = S.preview.speakers.filter(function (p) { return /befa|befalia/i.test(p.name); })[0];
        if (guess) S.you = guess.name;
      }
      draw();
    }).catch(function (e) {
      S.busy = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not read that chat.';
      draw();
    });
  }

  function analyzeNow() {
    if (S.busy) return;
    if (!S.chatType) { S.err = 'Pick what kind of chat this is.'; draw(); return; }
    if (!S.preview) { parseThenAnalyze(); return; }
    if (!S.you) { S.err = 'Say which name is you.'; draw(); return; }
    S.busy = true;
    S.err = '';
    draw();
    api('POST', Object.assign({ action: 'analyze', chatType: S.chatType, you: S.you }, payload())).then(function (x) {
      S.busy = false;
      if (x.j && x.j.ai === false) { S.ai = false; S.err = (x.j && x.j.error) || 'AI is off on this server.'; draw(); return; }
      if (!x.ok || x.j.ok === false || !x.j.record) { S.err = (x.j && x.j.error) || 'The report did not come back.'; draw(); return; }
      takeList(x.j);
      S.record = x.j.record;
      S.screen = 'report';
      S.msg = 'Saved.';
      S.text = '';
      S.paste = '';
      S.zipBase64 = '';
      S.images = [];
      draw();
    }).catch(function (e) {
      S.busy = false;
      if (e && e.message === 'key') return;
      S.err = 'The report did not come back. Try again.';
      draw();
    });
  }

  function parseThenAnalyze() {
    var body = payload();
    if (!body.zipBase64 && !(body.images && body.images.length) && !String(body.text || '').trim()) { S.err = 'Upload a chat export, add screenshots, or paste the chat.'; draw(); return; }
    S.busy = true;
    S.err = '';
    draw();
    api('POST', Object.assign({ action: 'parse' }, body)).then(function (x) {
      S.busy = false;
      if (!x.ok || x.j.ok === false || !x.j.preview) { S.err = (x.j && x.j.error) || 'Could not read that chat.'; draw(); return; }
      if (x.j.text) { S.text = x.j.text; S.paste = x.j.text; S.images = []; }
      S.preview = x.j.preview;
      if (!S.you && S.preview.speakers) {
        var guess = S.preview.speakers.filter(function (p) { return /befa|befalia/i.test(p.name); })[0];
        if (guess) S.you = guess.name;
      }
      if (!S.you) { S.err = 'Say which name is you.'; draw(); return; }
      analyzeNow();
    }).catch(function (e) {
      S.busy = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not read that chat.';
      draw();
    });
  }

  function openReport(id) {
    S.err = '';
    S.busy = true;
    draw();
    api('GET', null, '&id=' + encodeURIComponent(id)).then(function (x) {
      S.busy = false;
      if (!x.ok || !x.j.record) { S.err = (x.j && x.j.error) || 'Could not open that report.'; draw(); return; }
      S.record = x.j.record;
      S.screen = 'report';
      draw();
    }).catch(function (e) {
      S.busy = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not open that report.';
      draw();
    });
  }

  function deleteReport(id) {
    if (!id) return;
    if (!window.confirm('Delete this report? The chat itself was never stored.')) return;
    api('POST', { chat: true, action: 'delete', id: id }).then(function (x) {
      if (!x.ok || x.j.ok === false) { S.err = (x.j && x.j.error) || 'Not deleted.'; draw(); return; }
      takeList(x.j);
      S.record = null;
      S.screen = 'home';
      S.msg = 'Deleted.';
      draw();
    }).catch(function (e) {
      if (e && e.message === 'key') return;
      S.err = 'Not deleted.';
      draw();
    });
  }

  function startNew() {
    S.screen = 'setup';
    S.err = '';
    S.msg = '';
    S.preview = null;
    S.you = '';
    S.chatType = S.chatType || '';
    draw();
  }

  function onClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'new') { startNew(); return; }
    if (act === 'refresh') { load(); return; }
    if (act === 'home') { S.screen = 'home'; S.err = ''; S.msg = ''; draw(); return; }
    if (act === 'open') { openReport(btn.getAttribute('data-id') || ''); return; }
    if (act === 'type') { S.chatType = btn.getAttribute('data-v') || ''; draw(); return; }
    if (act === 'you') { S.you = btn.getAttribute('data-v') || ''; draw(); return; }
    if (act === 'parse') {
      var root = document.getElementById(ROOT);
      var ta = root && root.querySelector('[data-field="paste"]');
      if (ta && ta.value && !S.zipBase64) { S.paste = ta.value; S.text = ta.value; }
      parseNow();
      return;
    }
    if (act === 'analyze') {
      var root2 = document.getElementById(ROOT);
      var ta2 = root2 && root2.querySelector('[data-field="paste"]');
      if (ta2 && ta2.value && !S.zipBase64) { S.paste = ta2.value; S.text = ta2.value; }
      analyzeNow();
      return;
    }
    if (act === 'delete') { deleteReport(btn.getAttribute('data-id') || ''); }
  }

  function onChange(e) {
    var el = e.target;
    if (!el) return;
    if (el.hasAttribute && el.hasAttribute('data-file') && el.files && el.files[0]) readFile(el.files[0]);
    if (el.hasAttribute && el.hasAttribute('data-shots') && el.files && el.files.length) readShots(el.files);
    if (el.getAttribute && el.getAttribute('data-field') === 'paste') {
      S.paste = el.value;
      S.text = el.value;
      S.zipBase64 = '';
      S.filename = S.filename || 'pasted chat';
    }
  }

  function bind(root) {
    if (root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-field') === 'paste') {
        S.paste = e.target.value;
        S.text = e.target.value;
      }
    });
  }

  function readShots(files) {
    var list = Array.prototype.slice.call(files || [], 0, 4);
    if (!list.length) return;
    S.err = '';
    S.preview = null;
    S.you = '';
    S.zipBase64 = '';
    S.text = '';
    S.paste = '';
    S.filename = list.length + ' screenshot' + (list.length === 1 ? '' : 's');
    S.images = [];
    var left = list.length;
    list.forEach(function (file) {
      var reader = new FileReader();
      reader.onload = function () {
        var raw = String(reader.result || '');
        var comma = raw.indexOf(',');
        S.images.push({ mediaType: file.type || 'image/jpeg', data: comma >= 0 ? raw.slice(comma + 1) : raw });
        left -= 1;
        if (!left) draw();
      };
      reader.onerror = function () { S.err = 'Could not read that screenshot.'; draw(); };
      reader.readAsDataURL(file);
    });
  }

  window.chatOpenFor = function (person) {
    person = person || {};
    var nextId = person.id || '';
    var nextName = person.name || '';
    if (S.personId !== nextId || S.person !== nextName) {
      S.personId = nextId;
      S.person = nextName;
      S.circle = person.circle || person.relation || '';
      S.screen = 'home';
      S.loaded = false;
      S.reports = [];
      S.record = null;
      S.preview = null;
      S.images = [];
      S.err = '';
      S.msg = '';
    }
    window.chatOpen();
  };
  window.chatOpen = function () {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    if (!S.loaded && !S.loading) load();
    else if (!root.querySelector('.cr-app')) draw();
  };
  window.__chatPreview = function (state) {
    if (state) {
      var keys = Object.keys(state);
      for (var i = 0; i < keys.length; i++) S[keys[i]] = state[keys[i]];
    }
    return html();
  };
})();
