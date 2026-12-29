/* relate-panel.js — Relationship Problem Solver (16 Dec 2026).
   ---------------------------------------------------------------------------
   Understand the problem. See both sides. Decide what changes next.
   One conflict at a time, on the Relationship tab. People are the cards
   already kept under Love, Friendship and Family. This panel does not
   keep a second address book.
   Cases and next-time agreements go to a private Notion database,
   Relationship Cases, created on the first save. Nothing here is sent to
   the chief chat hook. If the server has no AI key, the five boxes are
   filled by hand.
   Private mode blurs the story like the other sensitive cards.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  var ROOT = 'relate-root';
  var UNKNOWN = 'Unknown / not yet confirmed';
  var TEACH = 'Facts are what happened. Interpretations are what we believe those events mean. Both matter, but they are not the same thing.';
  var SUBTITLE = 'Understand the problem. See both sides. Decide what changes next.';
  var CIRCLES = [
    { key: 'love', label: 'Love', parent: '3a2eb411ed7a81919ba0c70f35ee974b' },
    { key: 'friend', label: 'Friendship', parent: '3a2eb411ed7a81f89789e1a2df267ee3' },
    { key: 'family', label: 'Family', parent: '3a2eb411ed7a81398b04e61062b876f7' },
    { key: 'pet', label: 'Pet', parent: '3a2eb411ed7a81398b04e61062b876f7' },
    { key: 'other', label: 'Other', parent: '3a2eb411ed7a81f89789e1a2df267ee3' }
  ];
  var CIRCLE_NAMES = ['Love', 'Friendship', 'Family', 'Pet', 'Other'];
  var EMOTIONS = [
    ['Calm', 'Tenang'], ['Confused', 'Bingung'], ['Hurt', 'Terluka'], ['Angry', 'Marah'],
    ['Disappointed', 'Kecewa'], ['Anxious', 'Cemas'], ['Frustrated', 'Frustrasi'],
    ['Disconnected', 'Jauh'], ['Other', 'Lainnya']
  ];
  var HIGH = { Hurt: 1, Angry: 1, Disappointed: 1, Anxious: 1, Frustrated: 1 };
  var ISSUES = ['Misunderstanding', 'Behavior', 'Boundary', 'Communication', 'Expectation mismatch', 'Compatibility'];
  var STATUSES = ['Unresolved', 'Needs conversation', 'Waiting for information', 'Agreement reached', 'Testing solution', 'Resolved', 'Recurring'];
  var BUCKETS = [
    ['facts', 'Facts', 'Only what was said, done, or seen.', 'rp-facts'],
    ['interpretation', 'My interpretation', 'What I believe those events mean.', 'rp-interpretation'],
    ['feeling', 'Feeling / impact', 'What I felt, and how it landed.', 'rp-feeling'],
    ['assumption', 'Assumption', 'Unconfirmed. Not a fact.', 'rp-assumption'],
    ['theirs', 'Their stated perspective', 'Only words they actually said.', 'rp-theirs']
  ];
  var STEPS = ['What happened', 'Facts vs story', 'Both sides', 'Resolution', 'Next time'];
  var S = {
    screen: 'home', step: 1, ai: false, cases: [], agreements: [], people: [], notice: [],
    record: null, draft: null, pauseOk: false, err: '', msg: '', loading: false, saving: false,
    notion: '', generic: false, agEdit: '', agDraft: null, peopleLoaded: false, peopleLoading: false,
    lockId: '', lockName: '', lockCircle: ''
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function unauth() { if (typeof osUnauthorised === 'function') osUnauthorised(); }
  function nid() { return 's' + Math.random().toString(36).slice(2, 10); }
  function emptyBuckets() { return { facts: [], interpretation: [], feeling: [], assumption: [], theirs: [] }; }
  function emptyCard() {
    return { issue: '', mySide: '', theirSide: '', escalated: '', own: '', need: '', change: '', agreement: '', now: '', watch: '', status: 'Unresolved' };
  }
  function emptyProtocol() { return { id: '', trigger: '', iWill: '', theyWill: '', weWillNot: '', overwhelmed: '', resume: '', active: true }; }
  function emptyDraft() {
    return {
      id: '', what: '', when: '', emotion: '', personId: '', person: '', circle: '',
      buckets: emptyBuckets(), mine: { bothered: '', why: '', needed: '' }, issue: '',
      card: emptyCard(), protocol: emptyProtocol(), _new: { facts: '', interpretation: '', feeling: '', assumption: '', theirs: '' }
    };
  }
  function realTheirs(list) { return (list || []).filter(function (x) { return x && x.text && x.text !== UNKNOWN; }); }
  function pretty(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
    var p = iso.split('-');
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return (+p[2]) + ' ' + months[+p[1] - 1] + ' ' + p[0];
  }
  function personKey(row) { return (row.personId || '') + '|' + String(row.person || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function groups() {
    var map = {};
    var order = [];
    function slot(row) {
      var key = personKey(row);
      if (!map[key]) {
        map[key] = { key: key, person: row.person || 'Someone', personId: row.personId || '', circle: row.circle || '', cases: [], agreements: [] };
        order.push(key);
      }
      if (row.person) map[key].person = row.person;
      if (!map[key].circle && row.circle) map[key].circle = row.circle;
      return map[key];
    }
    (S.cases || []).forEach(function (r) { if (r && r.kind !== 'Agreement') slot(r).cases.push(r); });
    (S.agreements || []).forEach(function (r) { if (r) slot(r).agreements.push(r); });
    return order.map(function (k) {
      var g = map[k];
      g.cases.sort(function (a, b) { return (a.when || a.updated || '') < (b.when || b.updated || '') ? 1 : -1; });
      return g;
    });
  }
  function session() { try { return window.sessionStorage; } catch (e) { return null; } }
  function persist() {
    var box = session();
    if (!box || !S.draft) return;
    try { box.setItem('plos_relate_draft', JSON.stringify({ draft: S.draft, step: S.step, pauseOk: S.pauseOk })); } catch (e) {}
  }
  function clearPersist() { var box = session(); if (box) { try { box.removeItem('plos_relate_draft'); } catch (e) {} } }
  function savedDraft() {
    var box = session();
    if (!box) return null;
    try {
      var j = JSON.parse(box.getItem('plos_relate_draft') || 'null');
      if (!j || !j.draft || !String(j.draft.what || '').trim()) return null;
      return j;
    } catch (e) { return null; }
  }

  function css() {
    if (document.getElementById('relate-css')) return;
    var s = document.createElement('style');
    s.id = 'relate-css';
    s.textContent = [
      '#relate-root{margin:8px 0 18px;}',
      '#relate-root .card{animation:none;opacity:1;background:linear-gradient(165deg,#14506c,#0e3a50 58%,#0c3144);backdrop-filter:none;-webkit-backdrop-filter:none;border-color:rgba(46,230,255,.42);}',
      '#relate-root .card:hover{transform:none;}',
      '#relate-root h2{color:#f3fdff;}',
      '#relate-root .blurb,#relate-root .rp-sub,#relate-root .hint,#relate-root .note-hint{color:#d7eef8;}',
      '#relate-root .rp-sub{margin:0 0 12px;font-size:15px;line-height:1.45;}',
      '#relate-root .rp-kicker{margin:0 0 4px;font:700 12px var(--sans);letter-spacing:1.2px;text-transform:uppercase;color:#9aefff;}',
      '#relate-root h3{font-family:var(--serif);font-weight:600;font-size:22px;color:#fff;margin:0 0 6px;}',
      '#relate-root .rp-steps{display:flex;gap:8px;flex-wrap:wrap;list-style:none;margin:0 0 14px;padding:0;}',
      '#relate-root .rp-steps li{font-size:13px;line-height:1.25;color:#f4fcff;background:rgba(46,230,255,.14);padding:8px 11px;border-radius:999px;border:1px solid rgba(186,246,255,.55);}',
      '#relate-root .rp-steps li.on{color:#04121f;background:#2ee6ff;border-color:#2ee6ff;font-weight:800;}',
      '#relate-root .rp-bar{height:3px;border-radius:99px;background:rgba(46,230,255,.12);margin:0 0 14px;overflow:hidden;}',
      '#relate-root .rp-bar span{display:block;height:100%;background:linear-gradient(90deg,var(--aqua),#7fe3c6);}',
      '#relate-root .rp-emotions,#relate-root .rp-chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px;}',
      '#relate-root .rp-emo,#relate-root .rp-chip{border:1px solid var(--aqualine);background:rgba(46,230,255,.04);color:var(--ink);border-radius:999px;padding:8px 12px;font:600 13px var(--sans);cursor:pointer;text-align:left;}',
      '#relate-root .rp-emo small{display:block;font-weight:500;font-size:10.5px;color:var(--muted);}',
      '#relate-root .rp-emo.on small{color:#04323c;}',
      '#relate-root .rp-emo.on,#relate-root .rp-chip.on{background:var(--aqua);color:#04121f;border-color:var(--aqua);}',
      '#relate-root .rp-pause{border-radius:18px;padding:16px;margin:8px 0 12px;background:rgba(242,201,125,.08);border:1px solid rgba(242,201,125,.38);}',
      '#relate-root .rp-pause strong{font-family:var(--serif);font-size:18px;color:#f2c97d;}',
      '#relate-root .rp-pause p{margin:6px 0 12px;font-size:14px;line-height:1.45;color:var(--ink);}',
      '#relate-root .rp-teach{font-family:var(--serif);font-style:italic;font-size:15px;line-height:1.45;color:var(--aquasoft);margin:0 0 12px;}',
      '#relate-root .rp-bucket{border-radius:16px;padding:12px 12px 10px;margin:0 0 10px;background:rgba(46,230,255,.08);border:1px solid rgba(46,230,255,.28);}',
      '#relate-root .rp-facts{border-left:3px solid var(--aqua);}',
      '#relate-root .rp-interpretation{border-left:3px solid #f2c97d;}',
      '#relate-root .rp-feeling{border-left:3px solid #ff8fa3;}',
      '#relate-root .rp-assumption{border-left:3px solid #c9b6ff;}',
      '#relate-root .rp-theirs{border-left:3px solid #7fe3c6;}',
      '#relate-root .rp-bucket h4{margin:0;font-family:var(--serif);font-size:16px;color:#d9fbff;font-weight:600;}',
      '#relate-root .rp-bucket .hint{margin:2px 0 8px;font-size:13px;color:#d7eef8;}',
      '#relate-root .rp-line{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px;}',
      '#relate-root .rp-line .fld{flex:1 1 100%;min-width:0;min-height:72px;}',
      '#relate-root .rp-mini{flex:none;border:1px solid var(--aqualine);background:transparent;color:var(--aqua);border-radius:10px;height:38px;padding:0 8px;font:600 12px var(--sans);}',
      '#relate-root .rp-unknown{margin:0;font-size:14px;color:#f2c97d;}',
      '#relate-root .rp-add{display:flex;gap:6px;margin-top:6px;}',
      '#relate-root .rp-add .fld{flex:1;}',
      '#relate-root label.rp-lab{display:block;margin:10px 0 4px;font-size:13px;font-weight:700;letter-spacing:.2px;color:#e7f9ff;}',
      '#relate-root .fld{background:#071e30;color:#f7fdff;border-color:rgba(186,246,255,.5);}',
      '#relate-root .fld::placeholder{color:#d5ebf6;opacity:1;}',
      '#relate-root .gold-btn{background:linear-gradient(180deg,#8ff7ff,#2ee6ff 42%,#14c6ea);color:#04121f;opacity:1;box-shadow:0 8px 22px rgba(46,230,255,.35);}',
      '#relate-root textarea.fld{min-height:72px;resize:vertical;line-height:1.4;}',
      '#relate-root textarea.rp-story{min-height:150px;}',
      '#relate-root textarea.fld,#relate-root input.fld,#relate-root select.fld{font-size:16px;}',
      '#relate-root .rp-nav{display:flex;gap:8px;position:sticky;bottom:0;padding:12px 0 2px;background:linear-gradient(180deg,rgba(14,58,80,0),#0e3a50 28%);}',
      '#relate-root .rp-nav .gold-btn{flex:1;height:46px;font-size:15px;}',
      '#relate-root .rp-back,#relate-root .rp-ghost{flex:none;height:46px;padding:0 14px;border-radius:11px;border:1px solid var(--aqualine);background:transparent;color:var(--aqua);font-weight:700;font-family:var(--sans);cursor:pointer;}',
      '#relate-root .rp-nav .rp-back{height:46px;}',
      '#relate-root .gold-btn[disabled]{opacity:.55;}',
      '#relate-root .rp-person,#relate-root .rp-case{width:100%;text-align:left;border-radius:16px;padding:12px 14px;margin:0 0 8px;border:1px solid rgba(46,230,255,.32);background:rgba(46,230,255,.08);color:#f4fcff;font-family:var(--sans);cursor:pointer;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;}',
      '#relate-root .rp-person .nm,#relate-root .rp-case .ttl{font-weight:700;flex:1;min-width:0;}',
      '#relate-root .rp-person .nm{flex:0 0 auto;}',
      '#relate-root .rp-case{align-items:flex-start;}',
      '#relate-root .rp-case .ttl{flex:1 1 100%;}',
      '#relate-root .rp-meta{font-size:13px;color:#d7eef8;}',
      '#relate-root .rp-st{font-size:12px;font-weight:800;letter-spacing:.3px;border-radius:999px;padding:4px 9px;background:rgba(46,230,255,.2);color:#e9fbff;}',
      '#relate-root .rp-card{border-radius:16px;padding:12px 14px;margin:0 0 10px;background:rgba(46,230,255,.08);border:1px solid rgba(46,230,255,.28);}',
      '#relate-root .rp-card dt{font-size:12px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;color:#d8f6ff;margin-top:8px;}',
      '#relate-root .rp-card dt:first-child{margin-top:0;}',
      '#relate-root .rp-card dd{margin:2px 0 0;font-size:15px;line-height:1.45;color:#f7fdff;white-space:pre-wrap;}',
      '#relate-root .rp-agreed{border-radius:16px;padding:12px;margin:0 0 12px;background:rgba(127,227,198,.08);border:1px solid rgba(127,227,198,.28);}',
      '#relate-root .rp-agreed h4{margin:0 0 6px;font-family:var(--serif);font-size:16px;color:#7fe3c6;}',
      '#relate-root .rp-row{display:flex;gap:8px;justify-content:space-between;align-items:center;margin:8px 0;}',
      '#relate-root .err{color:#ff9db0;}',
      '#relate-root .rp-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;}',
      '@media(max-width:720px){#relate-root .card{padding:16px 14px 14px;}#relate-root .rp-steps li{font-size:13px;padding:8px 10px;}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function steps(n) {
    var html = '<div class="rp-bar" aria-hidden="true"><span style="width:' + (n * 20) + '%"></span></div><ol class="rp-steps">';
    STEPS.forEach(function (name, i) {
      html += '<li class="' + (i + 1 === n ? 'on' : '') + '">' + (i + 1) + ' ' + esc(name) + '</li>';
    });
    return html + '</ol>';
  }
  function field(label, inner) { return '<label class="rp-lab">' + esc(label) + '</label>' + inner; }
  function ta(fieldName, value, extra) {
    return '<textarea class="fld' + (extra || '') + '" data-field="' + esc(fieldName) + '" rows="3">' + esc(value || '') + '</textarea>';
  }
  function inp(fieldName, value, type, placeholder) {
    return '<input class="fld" type="' + (type || 'text') + '" data-field="' + esc(fieldName) + '" value="' + esc(value || '') + '" placeholder="' + esc(placeholder || '') + '" autocomplete="off">';
  }

  function bucketEditor(key, title, hint, cls, lines, draftNew) {
    var html = '<section class="rp-bucket ' + cls + '" data-bucket="' + key + '"><h4>' + esc(title) + '</h4><p class="hint">' + esc(hint) + '</p>';
    var shown = key === 'theirs' ? realTheirs(lines) : (lines || []);
    if (!shown.length && key === 'theirs') html += '<p class="rp-unknown">' + esc(UNKNOWN) + '</p>';
    else if (!shown.length) html += '<p class="hint">Nothing here yet.</p>';
    shown.forEach(function (line) {
      html += '<div class="rp-line"><textarea class="fld" rows="2" data-line="' + esc(line.id) + '" data-bucket="' + key + '">' + esc(line.text) + '</textarea>';
      html += '<select class="rp-mini" data-act="move" data-id="' + esc(line.id) + '" data-from="' + key + '" aria-label="Move line">';
      html += '<option value="">Move</option>';
      BUCKETS.forEach(function (b) { if (b[0] !== key) html += '<option value="' + b[0] + '">' + esc(b[1]) + '</option>'; });
      html += '</select><button type="button" class="rp-mini" data-act="del" data-id="' + esc(line.id) + '" data-bucket="' + key + '" aria-label="Delete line">✕</button></div>';
    });
    html += '<div class="rp-add"><input class="fld" data-new="' + key + '" value="' + esc(draftNew || '') + '" placeholder="Add a line" autocomplete="off">';
    html += '<button type="button" class="gold-btn" data-act="add" data-bucket="' + key + '" style="height:42px;padding:0 14px">Add</button></div></section>';
    return html;
  }

  function agreementBlock(a, editable) {
    var b = (a && a.body) || a || {};
    var rows = [
      ['IF', b.trigger], ['I will', b.iWill], ['They will', b.theyWill],
      ['We will not', b.weWillNot], ['If one person is overwhelmed', b.overwhelmed], ['We resume when', b.resume]
    ];
    if (!editable) {
      var html = '<div class="rp-card">';
      rows.forEach(function (r) { if (r[1]) html += '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; });
      if (html === '<div class="rp-card">') html += '<p class="hint">Empty agreement.</p>';
      return html + '</div>';
    }
    return agreementForm(b, a && a.id);
  }
  function agreementForm(b, id) {
    b = b || {};
    var html = '<div class="rp-card">';
    html += field('IF (trigger)', inp('ag.trigger', b.trigger, 'text', 'When this happens'));
    html += field('I will', ta('ag.iWill', b.iWill));
    html += field('They will', ta('ag.theyWill', b.theyWill));
    html += field('We will not', ta('ag.weWillNot', b.weWillNot));
    html += field('If one person is overwhelmed', ta('ag.overwhelmed', b.overwhelmed));
    html += field('We resume when', ta('ag.resume', b.resume));
    html += '<div class="rp-actions"><button type="button" class="gold-btn" data-act="save-ag" data-id="' + esc(id || '') + '" style="height:42px;padding:0 16px">Save agreement</button></div></div>';
    return html;
  }

  function homeHtml() {
    var html = '<h2><span class="ic">💗</span>Relationship Problem Solver</h2>';
    html += '<p class="blurb">' + esc(SUBTITLE) + (S.lockName ? ' Advice uses ' + esc(S.lockName) + '\'s profile and past reads.' : '') + '</p>';
    html += '<div class="rp-actions"><button type="button" class="gold-btn" data-act="new" style="height:46px;padding:0 18px">+ Solve a Problem</button></div>';
    var pending = savedDraft();
    if (pending) html += '<p class="rp-sub" style="margin-top:10px">A case is still open on this device. <button type="button" class="link-btn" data-act="resume">Continue it</button></p>';
    html += '<div class="sensitive" style="margin-top:12px">';
    var list = groups();
    if (!list.length) html += '<p class="note-hint">No cases yet. One conflict at a time. Facts stay separate from the story.</p>';
    list.forEach(function (g) {
      var latest = g.cases[0];
      var activeN = g.agreements.filter(function (a) { return a.active !== false; }).length;
      html += '<button type="button" class="rp-person" data-act="person" data-key="' + esc(g.key) + '">';
      html += '<span class="nm">' + esc(g.person) + '</span>';
      html += '<span class="rp-meta">' + g.cases.length + ' case' + (g.cases.length === 1 ? '' : 's');
      if (activeN) html += ' · ' + activeN + ' agreement' + (activeN === 1 ? '' : 's');
      html += '</span>';
      if (latest && latest.status) html += '<span class="rp-st">' + esc(latest.status) + '</span>';
      if (latest && (latest.when || latest.updated)) html += '<span class="rp-meta">' + esc(pretty(latest.when || latest.updated)) + '</span>';
      html += '</button>';
    });
    html += '</div>';
    if (S.notion) html += '<div class="foot"><a href="' + esc(S.notion) + '" target="_blank" rel="noopener">Cases in Notion →</a></div>';
    html += '<div class="rp-actions"><button type="button" class="link-btn" data-act="refresh">Refresh</button></div>';
    return html;
  }

  function flowHtml() {
    var d = S.draft || emptyDraft();
    var html = steps(S.step);
    if (S.step === 1) {
      html += '<p class="rp-kicker">Step 1 of 5</p><h3>What happened</h3>';
      html += '<p class="rp-sub">Tell it as it is, or paste the chat. Ceritakan apa yang terjadi. Nothing is saved yet.</p>';
      html += '<textarea class="fld rp-story" data-field="what" placeholder="What happened">' + esc(d.what) + '</textarea>';
      html += field('When', '<input class="fld" type="date" data-field="when" value="' + esc(d.when) + '">');
      if (S.lockName) html += '<p class="rp-sub">With ' + esc(S.lockName) + (S.lockCircle ? ' · ' + esc(S.lockCircle) : '') + '.</p>';
      else html += field('Who is involved', personSelect(d));
      if (!S.lockName && d.personId && d.person) html += '<p class="rp-sub">With ' + esc(d.person) + (d.circle ? ' · ' + esc(d.circle) : '') + '.</p>';
      if (!d.personId) {
        html += field('Name', inp('person', d.person, 'text', 'Their name'));
        html += '<div class="rp-chips">';
        CIRCLE_NAMES.forEach(function (c) {
          html += '<button type="button" class="rp-chip' + (d.circle === c ? ' on' : '') + '" data-act="circle" data-v="' + esc(c) + '">' + esc(c) + '</button>';
        });
        html += '</div>';
      }
      html += field('How I feel right now — optional', '');
      html += '<div class="rp-emotions">';
      EMOTIONS.forEach(function (e) {
        html += '<button type="button" class="rp-emo' + (d.emotion === e[0] ? ' on' : '') + '" data-act="emotion" data-v="' + esc(e[0]) + '">' + esc(e[0]) + '<small>' + esc(e[1]) + '</small></button>';
      });
      html += '</div>';
      var note = (S.notice || []).filter(function (a) { return a && a.active !== false; });
      if (d.person && note.length) {
        html += '<div class="rp-agreed"><h4>Already agreed with ' + esc(d.person) + '</h4>';
        note.forEach(function (a) { html += agreementBlock(a, false); });
        html += '</div>';
      }
      if (HIGH[d.emotion] && !S.pauseOk) {
        html += '<div class="rp-pause"><strong>Pause first.</strong><p>This feels hot. Minum air, jalan sebentar, atau tarik napas. Nothing is saved yet. Continue when you are ready.</p>';
        html += '<button type="button" class="gold-btn" data-act="paused" style="height:44px;padding:0 16px">I\'ve paused — continue</button></div>';
      }
    } else if (S.step === 2) {
      html += '<p class="rp-kicker">Step 2 of 5</p><h3>Facts vs story</h3>';
      html += '<p class="rp-teach">' + esc(TEACH) + '</p>';
      if (S.ai) html += '<div class="rp-actions" style="margin-bottom:10px"><button type="button" class="gold-btn" data-act="extract" style="height:42px;padding:0 14px"' + (S.saving ? ' disabled' : '') + '>Sort into the five boxes</button></div>';
      else html += '<p class="rp-sub">AI sorting is off on this server. Sort the lines yourself. The five boxes stay separate.</p>';
      BUCKETS.forEach(function (b) {
        html += bucketEditor(b[0], b[1], b[2], b[3], d.buckets[b[0]], d._new && d._new[b[0]]);
      });
    } else if (S.step === 3) {
      html += '<p class="rp-kicker">Step 3 of 5</p><h3>Both sides</h3>';
      html += '<p class="rp-sub">My side is mine. Their side is only what they actually said.</p>';
      html += field('What specifically bothered me', ta('mine.bothered', d.mine.bothered));
      html += field('Why that bothered me', ta('mine.why', d.mine.why));
      html += field('What I needed', ta('mine.needed', d.mine.needed));
      html += '<section class="rp-bucket rp-theirs" data-bucket="theirs"><h4>Their side</h4><p class="hint">Confirmed only. If they have not said it, it stays unknown.</p>';
      var said = realTheirs(d.buckets.theirs);
      if (!said.length) html += '<p class="rp-unknown">' + esc(UNKNOWN) + '</p>';
      else said.forEach(function (line) { html += '<p class="rp-sub" style="margin:0 0 6px">“' + esc(line.text) + '”</p>'; });
      html += '<div class="rp-add"><input class="fld" data-new="theirs" value="' + esc((d._new && d._new.theirs) || '') + '" placeholder="What they actually said" autocomplete="off">';
      html += '<button type="button" class="gold-btn" data-act="add" data-bucket="theirs" style="height:42px;padding:0 14px">Add</button></div></section>';
      html += field('What kind of issue is this?', '');
      html += '<div class="rp-chips">';
      ISSUES.forEach(function (name) {
        html += '<button type="button" class="rp-chip' + (d.issue === name ? ' on' : '') + '" data-act="issue" data-v="' + esc(name) + '">' + esc(name) + '</button>';
      });
      html += '</div>';
    } else if (S.step === 4) {
      html += '<p class="rp-kicker">Step 4 of 5</p><h3>Resolution card</h3>';
      html += '<p class="rp-sub">A behavior: who does what, and when. “Communicate better” is not a plan.</p>';
      if (S.ai) html += '<div class="rp-actions" style="margin-bottom:8px"><button type="button" class="gold-btn" data-act="draft-card" style="height:42px;padding:0 14px"' + (S.saving ? ' disabled' : '') + '>Draft the card</button></div>';
      else html += '<p class="rp-sub">AI is off. Write the card yourself.</p>';
      if (S.generic) html += '<p class="err">Make this a specific behavior. A generic line was cleared.</p>';
      var locked = !realTheirs(d.buckets.theirs).length;
      html += field('The real issue', inp('card.issue', d.card.issue, 'text', 'One line'));
      html += field('My side', ta('card.mySide', d.card.mySide));
      html += field('Their side', locked
        ? '<textarea class="fld" rows="2" readonly>' + esc(UNKNOWN) + '</textarea><p class="hint">Add what they said on the previous step before this can say more.</p>'
        : ta('card.theirSide', d.card.theirSide));
      html += field('What escalated it', ta('card.escalated', d.card.escalated));
      html += field('What I can own', ta('card.own', d.card.own));
      html += field('What I need from them', ta('card.need', d.card.need));
      html += field('What needs to change', ta('card.change', d.card.change));
      html += field('Agreement for next time', ta('card.agreement', d.card.agreement));
      html += field('What I should do now', ta('card.now', d.card.now));
      html += field('What to watch for', ta('card.watch', d.card.watch));
      html += field('Status', statusSelect('card.status', d.card.status || 'Unresolved'));
      html += field('Issue type', issueSelect(d.issue));
    } else {
      html += '<p class="rp-kicker">Step 5 of 5</p><h3>Next-time protocol</h3>';
      html += '<p class="rp-sub">A reusable agreement' + (d.person ? ' with ' + esc(d.person) : '') + '. Leave it blank if you are not ready to agree.</p>';
      var prior = (S.notice || []).filter(function (a) { return a && a.active !== false && (!d.protocol.id || a.id !== d.protocol.id); });
      if (prior.length) {
        html += '<div class="rp-agreed"><h4>Already in place</h4>';
        prior.forEach(function (a) { html += agreementBlock(a, false); });
        html += '</div>';
      }
      html += field('IF (trigger)', inp('protocol.trigger', d.protocol.trigger, 'text', 'When this happens'));
      html += field('I will', ta('protocol.iWill', d.protocol.iWill));
      html += field('They will', ta('protocol.theyWill', d.protocol.theyWill));
      html += field('We will not', ta('protocol.weWillNot', d.protocol.weWillNot));
      html += field('If one person is overwhelmed', ta('protocol.overwhelmed', d.protocol.overwhelmed));
      html += field('We resume when', ta('protocol.resume', d.protocol.resume));
    }
    html += '<div class="rp-nav"><button type="button" class="rp-back" data-act="back">Back</button>';
    if (!(S.step === 1 && HIGH[d.emotion] && !S.pauseOk)) {
      var label = S.step === 5 ? (S.saving ? 'Saving…' : 'Save this case') : 'Continue';
      html += '<button type="button" class="gold-btn" data-act="' + (S.step === 5 ? 'save' : 'next') + '"' + (S.saving ? ' disabled' : '') + '>' + label + '</button>';
    }
    html += '</div>';
    return html;
  }

  function personSelect(d) {
    var current = d.personId ? (d.personId + '\t' + (d.circle || '') + '\t' + d.person) : (d.person ? '__new' : '');
    var html = '<select class="fld" data-field="personPick"><option value="">Choose someone you already keep</option>';
    CIRCLES.forEach(function (c) {
      var people = (S.people || []).filter(function (p) { return p.circle === c.label; });
      if (!people.length) return;
      html += '<optgroup label="' + esc(c.label) + '">';
      people.forEach(function (p) {
        var val = p.id + '\t' + c.label + '\t' + p.name;
        html += '<option value="' + esc(val) + '"' + (d.personId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
      });
      html += '</optgroup>';
    });
    html += '<option value="__new"' + (current === '__new' ? ' selected' : '') + '>Someone else — type a name</option></select>';
    if (!S.peopleLoaded) html += '<p class="hint">Your people load from Love, Friendship and Family.</p>';
    return html;
  }
  function statusSelect(fieldName, value) {
    var html = '<select class="fld" data-field="' + fieldName + '">';
    STATUSES.forEach(function (name) { html += '<option value="' + esc(name) + '"' + (value === name ? ' selected' : '') + '>' + esc(name) + '</option>'; });
    return html + '</select>';
  }
  function issueSelect(value) {
    var html = '<select class="fld" data-field="issue"><option value="">Not sure yet</option>';
    ISSUES.forEach(function (name) { html += '<option value="' + esc(name) + '"' + (value === name ? ' selected' : '') + '>' + esc(name) + '</option>'; });
    return html + '</select>';
  }

  function caseHtml() {
    var rec = S.record || {};
    var b = rec.body || {};
    var card = b.card || {};
    var html = '<div class="rp-row"><button type="button" class="link-btn" data-act="home">All cases</button>';
    html += '<button type="button" class="link-btn" data-act="edit"' + (b ? '' : ' disabled') + '>Edit</button></div>';
    html += '<h3>' + esc(rec.person || 'Case') + '</h3>';
    html += '<p class="rp-sub">' + esc(pretty(rec.when || rec.updated)) + (rec.emotion ? ' · ' + esc(rec.emotion) : '') + (rec.issue ? ' · ' + esc(rec.issue) : '') + '</p>';
    html += field('Status', '<select class="fld" data-act="set-status">' + STATUSES.map(function (name) {
      return '<option value="' + esc(name) + '"' + (rec.status === name ? ' selected' : '') + '>' + esc(name) + '</option>';
    }).join('') + '</select>');
    if (!b) {
      html += '<p class="err">This case could not be read. Status can still be changed.</p>';
      return html;
    }
    html += '<article class="rp-card"><h4 style="margin:0 0 6px;font-family:var(--serif);color:var(--aquasoft)">Resolution card</h4>';
    var bits = [
      ['The real issue', card.issue], ['My side', card.mySide], ['Their side', card.theirSide || UNKNOWN],
      ['What escalated it', card.escalated], ['What I can own', card.own], ['What I need from them', card.need],
      ['What needs to change', card.change], ['Agreement for next time', card.agreement],
      ['What I should do now', card.now], ['What to watch for', card.watch]
    ];
    bits.forEach(function (bit) { if (bit[1]) html += '<dt>' + esc(bit[0]) + '</dt><dd>' + esc(bit[1]) + '</dd>'; });
    html += '</article>';
    html += '<p class="rp-teach">' + esc(TEACH) + '</p>';
    html += '<article class="rp-card"><dt>What happened</dt><dd>' + esc(b.what || '') + '</dd></article>';
    BUCKETS.forEach(function (meta) {
      var lines = meta[0] === 'theirs' ? realTheirs(b.buckets && b.buckets[meta[0]]) : ((b.buckets && b.buckets[meta[0]]) || []);
      html += '<section class="rp-bucket ' + meta[3] + '" data-bucket="' + meta[0] + '"><h4>' + esc(meta[1]) + '</h4>';
      if (!lines.length) html += '<p class="rp-unknown">' + (meta[0] === 'theirs' ? esc(UNKNOWN) : 'Nothing here.') + '</p>';
      lines.forEach(function (line) { html += '<p class="rp-sub" style="margin:0 0 4px">' + esc(line.text) + '</p>'; });
      html += '</section>';
    });
    if (b.protocol && (b.protocol.trigger || b.protocol.iWill || b.protocol.theyWill)) {
      html += '<h4 style="font-family:var(--serif);color:var(--aquasoft)">Next time</h4>' + agreementBlock({ body: b.protocol }, false);
    }
    return html;
  }

  function personHtml() {
    var g = null;
    groups().forEach(function (row) { if (row.key === S.personKey) g = row; });
    if (!g && S.personFocus) g = S.personFocus;
    if (!g) return '<button type="button" class="link-btn" data-act="home">All cases</button><p class="note-hint">No cases for this person yet.</p>';
    var html = '<div class="rp-row"><button type="button" class="link-btn" data-act="home">All cases</button>';
    html += '<button type="button" class="gold-btn" data-act="new" data-key="' + esc(g.key) + '" style="height:40px;padding:0 12px">+ Solve a Problem</button></div>';
    html += '<h3>' + esc(g.person) + '</h3>';
    if (g.circle) html += '<p class="rp-sub">' + esc(g.circle) + '</p>';
    html += '<div class="sensitive">';
    html += '<p class="rp-kicker">Active agreements</p>';
    if (S.personAgreements == null) html += '<p class="note-hint">Loading agreements…</p>';
    var active = (S.personAgreements || []).filter(function (a) { return a.active !== false; });
    if (S.personAgreements != null && !active.length) html += '<p class="note-hint">No agreement saved for next time yet.</p>';
    active.forEach(function (a) {
      html += agreementBlock(a, S.agEdit === a.id);
      if (S.agEdit !== a.id) html += '<button type="button" class="link-btn" data-act="edit-ag" data-id="' + esc(a.id) + '">Edit agreement</button>';
    });
    if (S.agEdit === 'new') html += agreementForm(S.agDraft || {}, '');
    else html += '<div class="rp-actions"><button type="button" class="rp-ghost" data-act="new-ag" style="height:40px">New agreement</button></div>';
    html += '<p class="rp-kicker" style="margin-top:16px">Past cases</p>';
    if (!g.cases.length) html += '<p class="note-hint">No case yet.</p>';
    g.cases.forEach(function (c) {
      html += '<button type="button" class="rp-case" data-act="open" data-id="' + esc(c.id) + '">';
      html += '<span class="ttl">' + esc(c.title || c.person || 'Case') + '</span>';
      if (c.status) html += '<span class="rp-st">' + esc(c.status) + '</span>';
      html += '<span class="rp-meta">' + esc(pretty(c.when || c.updated)) + '</span></button>';
    });
    html += '</div>';
    return html;
  }

  function html() {
    var inner = '';
    if (S.loading && !S.loaded && S.screen === 'home') inner = '<h2><span class="ic">💗</span>Relationship Problem Solver</h2><p class="blurb">' + esc(SUBTITLE) + '</p><div class="loading">Loading cases…</div>';
    else if (S.screen === 'flow') inner = '<div class="sensitive">' + flowHtml() + '</div>';
    else if (S.screen === 'case') inner = '<div class="sensitive">' + caseHtml() + '</div>';
    else if (S.screen === 'person') inner = personHtml();
    else inner = homeHtml();
    var err = S.err ? '<p class="err" role="alert">' + esc(S.err) + '</p>' : '';
    var msg = S.msg ? '<p class="caption">' + esc(S.msg) + '</p>' : '';
    return '<div class="card feature rp-app" data-no-tools>' + inner + err + msg + '</div>';
  }

  function draw() {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    root.innerHTML = html();
  }
  function liveTyping() {
    try {
      var root = document.getElementById(ROOT);
      var el = document.activeElement;
      if (!root || !el || !root.contains(el)) return false;
      var tag = (el.tagName || '').toLowerCase();
      return tag === 'textarea' || tag === 'input';
    } catch (e) { return false; }
  }

  function onField(el) {
    if (!el || !el.getAttribute) return;
    if (!S.draft && S.agEdit) {
      var agf = el.getAttribute('data-field') || '';
      if (agf.indexOf('ag.') === 0) {
        if (!S.agDraft) S.agDraft = {};
        S.agDraft[agf.slice(3)] = el.value;
      }
      return;
    }
    if (el.hasAttribute('data-new') && S.draft) {
      var nk = el.getAttribute('data-new');
      if (!S.draft._new) S.draft._new = {};
      S.draft._new[nk] = el.value;
      return;
    }
    if (el.hasAttribute('data-line') && S.draft) {
      var id = el.getAttribute('data-line');
      var bucket = el.getAttribute('data-bucket');
      var list = (S.draft.buckets && S.draft.buckets[bucket]) || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === id) list[i].text = el.value;
      persist();
      return;
    }
    var f = el.getAttribute('data-field');
    if (!f || !S.draft) return;
    if (f === 'personPick') { applyPerson(el.value); return; }
    if (f.indexOf('.') !== -1) {
      var p = f.split('.');
      if (S.draft[p[0]]) S.draft[p[0]][p[1]] = el.value;
    } else {
      S.draft[f] = el.value;
      if (f === 'person') S.draft.personId = '';
    }
    persist();
  }
  function flush(root) {
    if (!root) return;
    var nodes = root.querySelectorAll('[data-field],[data-new],[data-line]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('data-field') === 'personPick') continue;
      onField(nodes[i]);
    }
  }
  function applyPerson(value) {
    if (!S.draft) return;
    if (!value) {
      S.draft.personId = '';
      S.draft.person = '';
      S.draft.circle = '';
    } else if (value === '__new') {
      S.draft.personId = '';
    } else {
      var parts = value.split('\t');
      S.draft.personId = parts[0] || '';
      S.draft.circle = parts[1] || '';
      S.draft.person = parts.slice(2).join('\t') || '';
    }
    S.notice = [];
    persist();
    draw();
    loadNotice();
  }
  function findLine(id) {
    var d = S.draft;
    if (!d) return null;
    for (var i = 0; i < BUCKETS.length; i++) {
      var key = BUCKETS[i][0];
      var list = d.buckets[key] || [];
      for (var j = 0; j < list.length; j++) if (list[j].id === id) return { key: key, index: j };
    }
    return null;
  }

  function go(step) {
    S.err = '';
    var d = S.draft;
    if (step === 4) prefillCard();
    S.step = step;
    S.generic = step === 4 ? S.generic : false;
    persist();
    draw();
  }
  function prefillCard() {
    var d = S.draft;
    if (!d.card.mySide) d.card.mySide = [d.mine.bothered, d.mine.why, d.mine.needed].filter(Boolean).join('\n');
    if (!d.card.theirSide || d.card.theirSide === UNKNOWN) {
      var lines = realTheirs(d.buckets.theirs).map(function (x) { return x.text; });
      d.card.theirSide = lines.length ? lines.join('\n') : UNKNOWN;
    }
    if (!d.card.status) d.card.status = 'Unresolved';
  }
  function validateNext() {
    var d = S.draft;
    if (S.step === 1) {
      if (!String(d.what || '').trim()) return 'Say what happened.';
      if (!String(d.person || '').trim() && !d.personId) return 'Who is this with? Pick someone, or type a name.';
      if (HIGH[d.emotion] && !S.pauseOk) return 'Pause first, then continue.';
    }
    if (S.step === 3 && !String(d.mine.bothered || '').trim()) return 'What specifically bothered you?';
    if (S.step === 4 && !String(d.card.issue || '').trim()) return 'The real issue needs one line.';
    return '';
  }
  function payload() {
    var d = S.draft;
    return {
      id: d.id, what: d.what, when: d.when, emotion: d.emotion, person: d.person, personId: d.personId,
      circle: d.circle, buckets: {
        facts: d.buckets.facts, interpretation: d.buckets.interpretation, feeling: d.buckets.feeling,
        assumption: d.buckets.assumption, theirs: realTheirs(d.buckets.theirs)
      },
      mine: d.mine, issue: d.issue, card: d.card, protocol: d.protocol
    };
  }

  function api(method, body, query) {
    return fetch('/api/notion?relate=1' + (query || ''), {
      method: method,
      headers: headers(),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 401) { unauth(); throw new Error('key'); }
      return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j || {} }; });
    });
  }
  function takeList(j) {
    S.cases = j.cases || [];
    S.agreements = j.agreements || [];
    S.ai = !!j.ai;
    S.notion = j.notion && j.notion.database || S.notion || '';
    S.loaded = true;
  }
  function load() {
    S.loading = true;
    if (!S.loaded) draw();
    var q = '';
    if (S.lockId) q = '&personId=' + encodeURIComponent(S.lockId) + '&name=' + encodeURIComponent(S.lockName || '');
    else if (S.lockName) q = '&name=' + encodeURIComponent(S.lockName);
    api('GET', null, q).then(function (x) {
      S.loading = false;
      if (!x.ok || x.j.ok === false) { S.err = (x.j && x.j.error) || 'Could not load.'; draw(); return; }
      S.err = '';
      takeList(x.j);
      if (S.screen === 'home' || S.screen === 'person') draw();
    }).catch(function (e) {
      S.loading = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not load. Try Refresh.';
      if (!S.loaded) draw();
    });
  }
  function loadNotice() {
    var d = S.draft;
    if (!d || (!d.personId && !String(d.person || '').trim())) return;
    var q = '&personId=' + encodeURIComponent(d.personId || '') + '&name=' + encodeURIComponent(d.person || '');
    var stamp = (d.personId || '') + '|' + d.person;
    api('GET', null, q).then(function (x) {
      if (!S.draft) return;
      var now = (S.draft.personId || '') + '|' + S.draft.person;
      if (now !== stamp) return;
      S.notice = x.j.agreements || [];
      if (!liveTyping() && S.screen === 'flow' && (S.step === 1 || S.step === 5)) draw();
    }).catch(function () {});
  }
  function ensurePeople() {
    if (S.peopleLoaded || S.peopleLoading) return;
    S.peopleLoading = true;
    var jobs = CIRCLES.map(function (c) {
      return fetch('/api/notion', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ name: 'notion-fetch', args: { id: c.parent } })
      }).then(function (r) {
        if (r.status === 401) { unauth(); throw new Error('key'); }
        return r.json().then(function (j) { return peopleFrom((j && j.text) || '', c); });
      });
    });
    Promise.all(jobs).then(function (groups) {
      var all = [];
      groups.forEach(function (g) { all = all.concat(g); });
      S.people = all;
      S.peopleLoaded = true;
      S.peopleLoading = false;
      if (!liveTyping() && S.screen === 'flow' && S.step === 1) draw();
    }).catch(function (e) {
      S.peopleLoading = false;
      S.peopleLoaded = true;
      if (e && e.message === 'key') return;
    });
  }
  function peopleFrom(text, circle) {
    var out = [];
    var re = /<page\s+url="([^"]+)"[^>]*>([^<]*)<\/page>/g;
    var m;
    while ((m = re.exec(String(text || '')))) {
      var title = String(m[2] || '').trim();
      if (!title || title.indexOf('🗄️') === 0) continue;
      var id = ((m[1].match(/([0-9a-f]{32})/i)) || [])[1] || '';
      if (!id) continue;
      out.push({ id: id, name: title, circle: circle.label });
    }
    return out;
  }
  function startNew(key) {
    S.draft = emptyDraft();
    S.step = 1;
    S.screen = 'flow';
    S.pauseOk = false;
    S.err = '';
    S.generic = false;
    S.notice = [];
    if (key) {
      groups().forEach(function (g) {
        if (g.key === key) {
          S.draft.person = g.person;
          S.draft.personId = g.personId;
          S.draft.circle = g.circle;
        }
      });
    }
    ensurePeople();
    if (S.lockName) {
      S.draft.person = S.lockName;
      S.draft.personId = S.lockId;
      S.draft.circle = S.lockCircle;
    }
    if (S.draft.person || S.draft.personId) loadNotice();
    persist();
    draw();
  }
  function openCase(id) {
    S.err = '';
    S.saving = true;
    draw();
    api('GET', null, '&id=' + encodeURIComponent(id)).then(function (x) {
      S.saving = false;
      if (!x.ok || !x.j.record) { S.err = (x.j && x.j.error) || 'Could not open that case.'; draw(); return; }
      S.record = x.j.record;
      S.screen = 'case';
      S.personKey = personKey(x.j.record);
      draw();
    }).catch(function (e) {
      S.saving = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not open that case.';
      draw();
    });
  }
  function openPerson(key) {
    S.personKey = key;
    S.screen = 'person';
    S.agEdit = '';
    S.personAgreements = null;
    S.err = '';
    S.msg = '';
    var g = null;
    groups().forEach(function (row) { if (row.key === key) g = row; });
    S.personFocus = g;
    draw();
    if (!g) return;
    var q = '&personId=' + encodeURIComponent(g.personId || '') + '&name=' + encodeURIComponent(g.person || '');
    api('GET', null, q).then(function (x) {
      if (S.personKey !== key) return;
      S.personAgreements = x.j.agreements || [];
      if (x.j.cases) {
        S.cases = S.cases.filter(function (c) { return personKey(c) !== key; }).concat(x.j.cases || []);
      }
      if (S.screen === 'person') draw();
    }).catch(function () {});
  }
  function draftFrom(rec) {
    var b = rec.body || {};
    var d = emptyDraft();
    d.id = rec.id || '';
    d.what = b.what || '';
    d.when = rec.when || '';
    d.emotion = rec.emotion || '';
    d.person = rec.person || '';
    d.personId = rec.personId || '';
    d.circle = rec.circle || '';
    d.buckets = b.buckets || emptyBuckets();
    BUCKETS.forEach(function (meta) { if (!d.buckets[meta[0]]) d.buckets[meta[0]] = []; });
    d.buckets.theirs = realTheirs(d.buckets.theirs);
    d.mine = b.mine || d.mine;
    d.issue = b.issue || rec.issue || '';
    d.card = Object.assign(emptyCard(), b.card || {});
    d.card.status = rec.status || d.card.status || 'Unresolved';
    d.protocol = Object.assign(emptyProtocol(), b.protocol || {});
    return d;
  }
  function saveCase() {
    if (S.saving) return;
    var problem = validateNext();
    if (S.step === 5 && problem) { S.err = problem; draw(); return; }
    S.saving = true;
    S.err = '';
    draw();
    api('POST', { relate: true, action: 'save', record: payload() }).then(function (x) {
      S.saving = false;
      if (!x.ok || x.j.ok === false || !x.j.record) { S.err = (x.j && x.j.error) || 'Not saved.'; draw(); return; }
      takeList(x.j);
      S.record = x.j.record;
      S.screen = 'case';
      S.personKey = personKey(x.j.record);
      S.draft = null;
      S.msg = 'Saved.';
      clearPersist();
      draw();
    }).catch(function (e) {
      S.saving = false;
      if (e && e.message === 'key') return;
      S.err = 'Not saved. Your words are still on this screen.';
      draw();
    });
  }
  function setStatus(value) {
    if (!S.record || !S.record.id || STATUSES.indexOf(value) === -1) return;
    var id = S.record.id;
    S.record.status = value;
    api('POST', { relate: true, action: 'status', id: id, status: value }).then(function (x) {
      if (!x.ok || x.j.ok === false) { S.err = (x.j && x.j.error) || 'Status not saved.'; draw(); return; }
      S.record = x.j.record || S.record;
      S.cases.forEach(function (c) { if (c.id === id) c.status = value; });
      S.msg = 'Status saved.';
      S.err = '';
      draw();
    }).catch(function (e) {
      if (e && e.message === 'key') return;
      S.err = 'Status not saved.';
      draw();
    });
  }
  function saveAgreement(id) {
    var src = S.agDraft || {};
    var g = S.personFocus;
    if (!g) return;
    var body = {
      relate: true, action: 'agreement', agreement: {
        id: id || '', person: g.person, personId: g.personId, circle: g.circle,
        trigger: src.trigger || '', iWill: src.iWill || '', theyWill: src.theyWill || '',
        weWillNot: src.weWillNot || '', overwhelmed: src.overwhelmed || '', resume: src.resume || '', active: true
      }
    };
    api('POST', body).then(function (x) {
      if (!x.ok || x.j.ok === false) { S.err = (x.j && x.j.error) || 'Agreement not saved.'; draw(); return; }
      takeList(x.j);
      S.agEdit = '';
      S.agDraft = null;
      S.msg = 'Agreement saved.';
      openPerson(S.personKey);
    }).catch(function (e) {
      if (e && e.message === 'key') return;
      S.err = 'Agreement not saved.';
      draw();
    });
  }
  function askExtract() {
    S.saving = true;
    S.err = '';
    draw();
    api('POST', { relate: true, action: 'extract', what: S.draft.what, emotion: S.draft.emotion, person: S.draft.person, personId: S.draft.personId, circle: S.draft.circle }).then(function (x) {
      S.saving = false;
      if (x.j && x.j.ai === false) { S.ai = false; S.err = ''; draw(); return; }
      if (!x.j || x.j.ok === false || !x.j.buckets) {
        S.err = (x.j && x.j.error) || 'AI did not answer. Fill the boxes yourself.';
        draw();
        return;
      }
      var b = x.j.buckets;
      S.draft.buckets = emptyBuckets();
      BUCKETS.forEach(function (meta) {
        var list = b[meta[0]] || [];
        list.forEach(function (line) {
          var text = String((line && line.text) || '').trim();
          if (!text || text === UNKNOWN) return;
          S.draft.buckets[meta[0]].push({ id: (line && line.id) || nid(), text: text });
        });
      });
      persist();
      draw();
    }).catch(function (e) {
      S.saving = false;
      if (e && e.message === 'key') return;
      S.err = 'AI did not answer. Fill the boxes yourself.';
      draw();
    });
  }
  function askCard() {
    S.saving = true;
    S.err = '';
    S.generic = false;
    draw();
    api('POST', { relate: true, action: 'card', buckets: S.draft.buckets, mine: S.draft.mine, issue: S.draft.issue, person: S.draft.person, personId: S.draft.personId, circle: S.draft.circle }).then(function (x) {
      S.saving = false;
      if (x.j && x.j.ai === false) { S.ai = false; draw(); return; }
      if (!x.j || x.j.ok === false || !x.j.card) {
        S.err = (x.j && x.j.error) || 'AI did not answer. Write the card yourself.';
        draw();
        return;
      }
      S.draft.card = Object.assign(emptyCard(), x.j.card);
      if (!S.draft.card.status) S.draft.card.status = 'Unresolved';
      if (x.j.issue) S.draft.issue = x.j.issue;
      S.generic = !!x.j.generic;
      persist();
      draw();
    }).catch(function (e) {
      S.saving = false;
      if (e && e.message === 'key') return;
      S.err = 'AI did not answer. Write the card yourself.';
      draw();
    });
  }

  function onClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    var root = document.getElementById(ROOT);
    if (act === 'new') { startNew(btn.getAttribute('data-key') || ''); return; }
    if (act === 'refresh') { load(); return; }
    if (act === 'home') { S.screen = 'home'; S.err = ''; S.msg = ''; draw(); return; }
    if (act === 'person') { openPerson(btn.getAttribute('data-key') || ''); return; }
    if (act === 'open') { openCase(btn.getAttribute('data-id') || ''); return; }
    if (act === 'resume') {
      var saved = savedDraft();
      if (!saved) return;
      S.draft = saved.draft;
      if (!S.draft.buckets) S.draft.buckets = emptyBuckets();
      if (!S.draft._new) S.draft._new = {};
      S.step = saved.step || 1;
      S.pauseOk = !!saved.pauseOk;
      S.screen = 'flow';
      ensurePeople();
      draw();
      return;
    }
    if (act === 'back') {
      flush(root);
      if (S.step <= 1) { S.screen = 'home'; persist(); draw(); return; }
      go(S.step - 1);
      return;
    }
    if (act === 'paused') { S.pauseOk = true; draw(); return; }
    if (act === 'emotion') {
      if (!S.draft) return;
      S.draft.emotion = btn.getAttribute('data-v') || '';
      if (HIGH[S.draft.emotion]) S.pauseOk = false;
      persist();
      draw();
      return;
    }
    if (act === 'circle') { if (S.draft) { S.draft.circle = btn.getAttribute('data-v') || ''; persist(); draw(); } return; }
    if (act === 'issue') { if (S.draft) { S.draft.issue = btn.getAttribute('data-v') || ''; persist(); draw(); } return; }
    if (act === 'add') {
      flush(root);
      var bucket = btn.getAttribute('data-bucket');
      var text = String((S.draft._new && S.draft._new[bucket]) || '').trim();
      if (text && text !== UNKNOWN) S.draft.buckets[bucket].push({ id: nid(), text: text });
      if (S.draft._new) S.draft._new[bucket] = '';
      persist();
      draw();
      return;
    }
    if (act === 'del') {
      var hit = findLine(btn.getAttribute('data-id'));
      if (hit) S.draft.buckets[hit.key].splice(hit.index, 1);
      persist();
      draw();
      return;
    }
    if (act === 'next') {
      flush(root);
      var problem = validateNext();
      if (problem) { S.err = problem; draw(); return; }
      go(Math.min(5, S.step + 1));
      return;
    }
    if (act === 'save') { flush(root); saveCase(); return; }
    if (act === 'extract') { flush(root); askExtract(); return; }
    if (act === 'draft-card') { flush(root); askCard(); return; }
    if (act === 'edit') {
      if (!S.record || !S.record.body) return;
      S.draft = draftFrom(S.record);
      S.step = 1;
      S.screen = 'flow';
      S.pauseOk = true;
      S.err = '';
      ensurePeople();
      loadNotice();
      draw();
      return;
    }
    if (act === 'edit-ag') {
      var id = btn.getAttribute('data-id');
      var found = null;
      (S.personAgreements || []).forEach(function (a) { if (a.id === id) found = a; });
      S.agEdit = id;
      S.agDraft = Object.assign({}, (found && found.body) || {});
      draw();
      return;
    }
    if (act === 'new-ag') { S.agEdit = 'new'; S.agDraft = {}; draw(); return; }
    if (act === 'save-ag') {
      flush(root);
      var nodes = root.querySelectorAll('[data-field^="ag."]');
      S.agDraft = S.agDraft || {};
      for (var i = 0; i < nodes.length; i++) S.agDraft[nodes[i].getAttribute('data-field').slice(3)] = nodes[i].value;
      saveAgreement(btn.getAttribute('data-id') || '');
    }
  }
  function onChange(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    if (el.getAttribute('data-act') === 'move' && S.draft) {
      var dest = el.value;
      var hit = findLine(el.getAttribute('data-id'));
      if (hit && dest && S.draft.buckets[dest]) {
        var line = S.draft.buckets[hit.key].splice(hit.index, 1)[0];
        S.draft.buckets[dest].push(line);
        persist();
        draw();
      }
      return;
    }
    if (el.getAttribute('data-act') === 'set-status') { setStatus(el.value); return; }
    onField(el);
  }

  function bind(root) {
    if (root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('input', function (e) { onField(e.target); });
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
  }

  window.relateOpenFor = function (person) {
    person = person || {};
    var nextId = person.id || '';
    var nextName = person.name || '';
    if (S.lockId !== nextId || S.lockName !== nextName) {
      S.lockId = nextId;
      S.lockName = nextName;
      S.lockCircle = person.circle || person.relation || '';
      S.screen = 'home';
      S.loaded = false;
      S.cases = [];
      S.agreements = [];
      S.record = null;
      S.err = '';
      S.msg = '';
    }
    window.relateOpen();
  };
  window.relateOpen = function () {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    if (!S.loaded && !S.loading) load();
    else if (!root.querySelector('.rp-app')) draw();
  };
  window.__relatePreview = function (state) {
    if (state) {
      var keys = Object.keys(state);
      for (var i = 0; i < keys.length; i++) S[keys[i]] = state[keys[i]];
    }
    return html();
  };
  window.__relateHigh = function (name) { return !!HIGH[name]; };
})();
