/* people-panel.js — Relationship profiles (30 Dec 2026).
   Each person has a profile: name, relation, notes. Chat Report and
   Problem Solver live inside that profile, with that person's history.
   People stay on the existing Love, Friendship and Family pages.
   Pet and Other use those same pages, with the relation stored on the
   profile. Nothing here is written to the public repo.
*/
(function () {
  'use strict';
  var ROOT = 'people-root';
  var ARCH = '🗄️ ';
  var REL = [
    { key: 'love', label: 'Love', icon: '💗', parent: '3a2eb411ed7a81919ba0c70f35ee974b' },
    { key: 'friend', label: 'Friendship', icon: '🤝', parent: '3a2eb411ed7a81f89789e1a2df267ee3' },
    { key: 'family', label: 'Family', icon: '👪', parent: '3a2eb411ed7a81398b04e61062b876f7' },
    { key: 'pet', label: 'Pet', icon: '🐾', parent: '3a2eb411ed7a81398b04e61062b876f7' },
    { key: 'other', label: 'Other', icon: '👤', parent: '3a2eb411ed7a81f89789e1a2df267ee3' }
  ];
  var BOXES = [
    ['Personality', 'Personality'], ['Story', 'How we met / our story'], ['Love', 'What I love about them'],
    ['Tolerate', 'What I tolerate'], ['Watch', 'Watch-outs'], ['Need', 'What I need from them'],
    ['Conflict', 'Conflicts and how we resolved them'], ['Memory', 'Memorable moments'],
    ['Question', 'Questions I still have'], ['Journal', 'Journal']
  ];
  var S = {
    screen: 'list', people: [], archived: [], showArchived: false, loaded: false, loading: false,
    err: '', msg: '', person: null, notes: '', relation: '', nameDraft: '', notesDraft: '',
    relationDraft: '', saving: false, addName: '', addRelation: 'Love'
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function unauth() { if (typeof osUnauthorised === 'function') osUnauthorised(); }
  function today() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function relMeta(label) {
    for (var i = 0; i < REL.length; i++) if (REL[i].label === label) return REL[i];
    return REL[0];
  }
  function parseRelation(text, fallback) {
    var m = String(text || '').match(/^Relation:\s*(.+)$/m);
    var v = m ? String(m[1] || '').trim() : '';
    if (REL.some(function (r) { return r.label === v; })) return v;
    return fallback || 'Love';
  }
  function parseNotes(text) {
    var s = String(text || '');
    var m = s.match(/^Notes:\s*([\s\S]*?)(?:\n(?:Relation:|Personality:|- \d{4}-\d{2}-\d{2})|$)/m);
    if (m) return String(m[1] || '').trim();
    return '';
  }

  function css() {
    if (document.getElementById('people-css')) return;
    var s = document.createElement('style');
    s.id = 'people-css';
    s.textContent = [
      '#people-root{margin:8px 0 18px;}',
      '#people-root .card{animation:none;opacity:1;background:linear-gradient(165deg,#14506c,#0e3a50 58%,#0c3144);backdrop-filter:none;-webkit-backdrop-filter:none;border-color:rgba(46,230,255,.42);}',
      '#people-root .card:hover{transform:none;}',
      '#people-root h2,#people-root h3{color:#f3fdff;}',
      '#people-root .blurb,#people-root .hint,#people-root .note-hint,#people-root .pp-sub{color:#d7eef8;}',
      '#people-root .pp-sub{margin:0 0 12px;font-size:15px;line-height:1.45;}',
      '#people-root .pp-kicker{margin:0 0 4px;font:700 12px var(--sans);letter-spacing:1.2px;text-transform:uppercase;color:#9aefff;}',
      '#people-root .pp-item{width:100%;text-align:left;border-radius:16px;padding:12px 14px;margin:0 0 8px;border:1px solid rgba(46,230,255,.32);background:rgba(46,230,255,.08);color:#f4fcff;font-family:var(--sans);cursor:pointer;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;min-height:44px;}',
      '#people-root .pp-item .nm{font-weight:700;flex:1;}',
      '#people-root .pp-meta{font-size:13px;color:#d7eef8;}',
      '#people-root .pp-chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px;}',
      '#people-root .pp-chip{border:1px solid var(--aqualine);background:rgba(46,230,255,.04);color:var(--ink);border-radius:999px;padding:10px 12px;font:600 13px var(--sans);cursor:pointer;min-height:44px;}',
      '#people-root .pp-chip.on{background:var(--aqua);color:#04121f;border-color:var(--aqua);}',
      '#people-root .fld{background:#071e30;color:#f7fdff;border-color:rgba(186,246,255,.5);font-size:16px;}',
      '#people-root textarea.fld{min-height:88px;resize:vertical;line-height:1.4;}',
      '#people-root .gold-btn{background:linear-gradient(180deg,#8ff7ff,#2ee6ff 42%,#14c6ea);color:#04121f;opacity:1;}',
      '#people-root .pp-ghost{height:44px;padding:0 14px;border-radius:11px;border:1px solid var(--aqualine);background:transparent;color:var(--aqua);font-weight:700;font-family:var(--sans);cursor:pointer;}',
      '#people-root .pp-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;}',
      '#people-root .err{color:#ff9db0;}',
      '#people-root .pp-tools{margin-top:14px;}',
      '@media(max-width:720px){#people-root .card{padding:16px 14px 14px;}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function notion(body) {
    return fetch('/api/notion', { method: 'POST', headers: headers(), body: JSON.stringify(body) }).then(function (r) {
      if (r.status === 401) { unauth(); throw new Error('key'); }
      return r.json();
    });
  }

  function kidsFrom(text) {
    var out = [];
    var re = /<page\s+url="([^"]+)"[^>]*>([^<]*)<\/page>/g;
    var m;
    while ((m = re.exec(String(text || '')))) {
      var title = String(m[2] || '').trim();
      var id = ((m[1].match(/([0-9a-f]{32})/i)) || [])[1] || '';
      if (!title || !id) continue;
      out.push({ id: id, title: title, url: m[1], archived: title.indexOf(ARCH) === 0, name: title.replace(ARCH, '') });
    }
    return out;
  }

  function listHtml() {
    var html = '<h2><span class="ic">💗</span>Your people</h2>';
    html += '<p class="blurb">Open a person for their profile, Chat Report, and Problem Solver. Each person keeps their own history.</p>';
    html += '<div class="sensitive">';
    if (S.loading && !S.loaded) html += '<div class="loading">Loading people…</div>';
    if (S.loaded && !S.people.length) html += '<p class="note-hint">No one here yet. Add a person below.</p>';
    S.people.forEach(function (p) {
      html += '<button type="button" class="pp-item" data-act="open" data-id="' + esc(p.id) + '">';
      html += '<span class="nm">' + esc(p.icon + ' ' + p.name) + '</span>';
      html += '<span class="pp-meta">' + esc(p.relation) + '</span></button>';
    });
    html += '</div>';
    html += '<p class="pp-kicker" style="margin-top:14px">Add a person</p>';
    html += '<input class="fld" data-field="addName" placeholder="Their name" value="' + esc(S.addName) + '">';
    html += '<div class="pp-chips">';
    REL.forEach(function (r) {
      html += '<button type="button" class="pp-chip' + (S.addRelation === r.label ? ' on' : '') + '" data-act="add-rel" data-v="' + esc(r.label) + '">' + esc(r.icon + ' ' + r.label) + '</button>';
    });
    html += '</div>';
    html += '<div class="pp-actions"><button type="button" class="gold-btn" data-act="add" style="height:46px;padding:0 18px">Add</button>';
    html += '<button type="button" class="link-btn" data-act="refresh">Refresh</button>';
    html += '<button type="button" class="link-btn" data-act="arch">' + (S.showArchived ? 'Hide archived' : 'Show archived (' + S.archived.length + ')') + '</button></div>';
    if (S.showArchived) {
      S.archived.forEach(function (p) {
        html += '<button type="button" class="pp-item" data-act="open" data-id="' + esc(p.id) + '"><span class="nm">' + esc(p.name) + '</span><span class="pp-meta">archived · ' + esc(p.relation) + '</span></button>';
      });
    }
    return html;
  }

  function profileHtml() {
    var p = S.person || {};
    var html = '<div class="pp-actions"><button type="button" class="link-btn" data-act="list">All people</button></div>';
    html += '<p class="pp-kicker">Profile</p><h3>' + esc(p.name || 'Person') + '</h3>';
    html += '<p class="pp-sub">' + esc(p.relation || '') + '</p>';
    html += '<label class="hint">Name</label><input class="fld" data-field="nameDraft" value="' + esc(S.nameDraft) + '">';
    html += '<p class="pp-kicker" style="margin-top:12px">Relation</p><div class="pp-chips">';
    REL.forEach(function (r) {
      html += '<button type="button" class="pp-chip' + (S.relationDraft === r.label ? ' on' : '') + '" data-act="rel" data-v="' + esc(r.label) + '">' + esc(r.icon + ' ' + r.label) + '</button>';
    });
    html += '</div>';
    html += '<label class="hint">Notes and context</label>';
    html += '<textarea class="fld" data-field="notesDraft" placeholder="Who they are to you, and anything advice should remember">' + esc(S.notesDraft) + '</textarea>';
    html += '<div class="pp-actions"><button type="button" class="gold-btn" data-act="save"' + (S.saving ? ' disabled' : '') + ' style="height:46px;padding:0 16px">' + (S.saving ? 'Saving…' : 'Save profile') + '</button>';
    if (p.url) html += '<a class="link-btn" href="' + esc(p.url) + '" target="_blank" rel="noopener">Open in Notion →</a>';
    html += '<button type="button" class="pp-ghost" data-act="archive">' + (p.archived ? 'Unarchive' : 'Archive') + '</button></div>';
    html += '<div class="sensitive" style="margin-top:14px"><p class="pp-kicker">Dated notes</p>';
    BOXES.forEach(function (b) {
      html += '<div class="state-row"><div class="lab"><span>' + esc(b[1]) + '</span></div><div class="todo-add"><textarea class="fld" data-box="' + esc(b[0]) + '" rows="2" placeholder="Write and save"></textarea><button class="gold-btn" data-act="box" data-v="' + esc(b[0]) + '">+</button></div></div>';
    });
    html += '</div>';
    html += '<div class="pp-tools"><div class="section-label">Chat Report</div><div id="chat-root"></div></div>';
    html += '<div class="pp-tools"><div class="section-label">Problem Solver</div><div id="relate-root"></div></div>';
    return html;
  }

  function html() {
    var inner = S.screen === 'profile' ? profileHtml() : listHtml();
    var err = S.err ? '<p class="err" role="alert">' + esc(S.err) + '</p>' : '';
    var msg = S.msg ? '<p class="caption">' + esc(S.msg) + '</p>' : '';
    return '<div class="card feature pp-app" data-no-tools>' + inner + err + msg + '</div>';
  }

  function draw() {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    root.innerHTML = html();
    if (S.screen === 'profile' && S.person) mountTools();
  }

  function mountTools() {
    var p = S.person;
    if (typeof window.chatOpenFor === 'function') window.chatOpenFor({ id: p.id, name: p.name, circle: p.relation });
    else if (typeof window.chatOpen === 'function') window.chatOpen();
    if (typeof window.relateOpenFor === 'function') window.relateOpenFor({ id: p.id, name: p.name, circle: p.relation });
    else if (typeof window.relateOpen === 'function') window.relateOpen();
  }

  function load() {
    S.loading = true;
    if (!S.loaded) draw();
    var seen = {};
    var jobs = [];
    REL.forEach(function (r) {
      if (seen[r.parent]) return;
      seen[r.parent] = r;
      jobs.push(notion({ name: 'notion-fetch', args: { id: r.parent } }).then(function (j) {
        return { parent: r.parent, kids: kidsFrom((j && j.text) || '') };
      }));
    });
    Promise.all(jobs).then(function (groups) {
      var byParent = {};
      groups.forEach(function (g) { byParent[g.parent] = g.kids; });
      var active = [];
      var archived = [];
      var used = {};
      REL.forEach(function (r) {
        (byParent[r.parent] || []).forEach(function (k) {
          if (used[k.id]) return;
          used[k.id] = 1;
          var row = { id: k.id, name: k.name, url: k.url, archived: k.archived, relation: r.label, icon: r.icon, parent: r.parent };
          if (k.archived) archived.push(row);
          else active.push(row);
        });
      });
      S.people = active;
      S.archived = archived;
      S.loaded = true;
      S.loading = false;
      S.err = '';
      if (S.screen === 'list') draw();
      fillRelations();
    }).catch(function (e) {
      S.loading = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not load people. Try Refresh.';
      draw();
    });
  }

  function fillRelations() {
    var all = S.people.concat(S.archived);
    all.forEach(function (p) {
      notion({ name: 'notion-fetch', args: { id: p.id } }).then(function (j) {
        var text = (j && j.text) || '';
        var rel = parseRelation(text, '');
        if (!rel) return;
        p.relation = rel;
        p.icon = relMeta(rel).icon;
        if (S.screen === 'list') draw();
        if (S.screen === 'profile' && S.person && S.person.id === p.id) {
          S.person.relation = rel;
          S.relationDraft = rel;
        }
      }).catch(function () {});
    });
  }

  function openPerson(id) {
    var hit = S.people.concat(S.archived).filter(function (p) { return p.id === id; })[0];
    if (!hit) return;
    S.person = hit;
    S.screen = 'profile';
    S.nameDraft = hit.name;
    S.relationDraft = hit.relation;
    S.notesDraft = '';
    S.err = '';
    S.msg = '';
    draw();
    notion({ name: 'notion-fetch', args: { id: hit.id } }).then(function (j) {
      var text = (j && j.text) || '';
      S.notes = text;
      S.notesDraft = parseNotes(text);
      var rel = parseRelation(text, hit.relation);
      S.relationDraft = rel;
      S.person.relation = rel;
      draw();
    }).catch(function () {});
  }

  function addPerson() {
    var name = String(S.addName || '').trim();
    if (!name) { S.err = 'Write their name.'; draw(); return; }
    var meta = relMeta(S.addRelation);
    S.err = '';
    notion({
      name: 'notion-create-pages',
      args: {
        parent: { type: 'page_id', page_id: meta.parent },
        pages: [{ icon: meta.icon, properties: { title: name }, content: 'Relation: ' + meta.label + '\nNotes:\n\n_A dated log written from the dashboard. Chat Report and Problem Solver use this profile._\n' }]
      }
    }).then(function () {
      S.addName = '';
      S.msg = 'Added.';
      S.loaded = false;
      load();
    }).catch(function (e) {
      if (e && e.message === 'key') return;
      S.err = 'Could not add that person.';
      draw();
    });
  }

  function saveProfile() {
    var p = S.person;
    if (!p) return;
    var name = String(S.nameDraft || '').trim();
    if (!name) { S.err = 'A profile needs a name.'; draw(); return; }
    S.saving = true;
    S.err = '';
    draw();
    var jobs = [];
    if (name !== p.name) {
      jobs.push(notion({ name: 'notion-update-page', args: { page_id: p.id, command: 'update_properties', properties: { title: (p.archived ? ARCH : '') + name } } }));
    }
    var block = 'Relation: ' + (S.relationDraft || p.relation) + '\nNotes: ' + String(S.notesDraft || '').trim();
    jobs.push(notion({ name: 'notion-update-page', args: { page_id: p.id, command: 'insert_content', position: { type: 'end' }, content: block } }));
    Promise.all(jobs).then(function () {
      S.saving = false;
      p.name = name;
      p.relation = S.relationDraft || p.relation;
      p.icon = relMeta(p.relation).icon;
      S.msg = 'Saved.';
      draw();
    }).catch(function (e) {
      S.saving = false;
      if (e && e.message === 'key') return;
      S.err = 'Could not save the profile.';
      draw();
    });
  }

  function saveBox(tag) {
    var p = S.person;
    var root = document.getElementById(ROOT);
    var ta = root && root.querySelector('textarea[data-box="' + tag + '"]');
    var text = ta ? String(ta.value || '').trim() : '';
    if (!p || !text) return;
    var lab = (BOXES.filter(function (b) { return b[0] === tag; })[0] || [tag, tag])[1];
    notion({ name: 'notion-update-page', args: { page_id: p.id, command: 'insert_content', position: { type: 'end' }, content: '- ' + today() + ' · ' + lab + ': ' + text } }).then(function () {
      if (ta) ta.value = '';
      S.msg = 'Saved to Notion.';
      draw();
    }).catch(function (e) {
      if (e && e.message === 'key') return;
      S.err = 'That note was not saved.';
      draw();
    });
  }

  function archivePerson() {
    var p = S.person;
    if (!p) return;
    var toArch = !p.archived;
    notion({ name: 'notion-update-page', args: { page_id: p.id, command: 'update_properties', properties: { title: (toArch ? ARCH : '') + p.name } } }).then(function () {
      S.screen = 'list';
      S.person = null;
      S.loaded = false;
      load();
    }).catch(function (e) {
      if (e && e.message === 'key') return;
      S.err = 'Archive failed.';
      draw();
    });
  }

  function onClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'open') { openPerson(btn.getAttribute('data-id') || ''); return; }
    if (act === 'list') { S.screen = 'list'; S.person = null; S.err = ''; S.msg = ''; draw(); return; }
    if (act === 'refresh') { S.loaded = false; load(); return; }
    if (act === 'arch') { S.showArchived = !S.showArchived; draw(); return; }
    if (act === 'add-rel') { S.addRelation = btn.getAttribute('data-v') || 'Love'; draw(); return; }
    if (act === 'add') { addPerson(); return; }
    if (act === 'rel') { S.relationDraft = btn.getAttribute('data-v') || S.relationDraft; draw(); return; }
    if (act === 'save') { saveProfile(); return; }
    if (act === 'box') { saveBox(btn.getAttribute('data-v') || ''); return; }
    if (act === 'archive') { archivePerson(); }
  }

  function onField(el) {
    if (!el || !el.getAttribute) return;
    var f = el.getAttribute('data-field');
    if (f && Object.prototype.hasOwnProperty.call(S, f)) S[f] = el.value;
  }

  function bind(root) {
    if (root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('input', function (e) { onField(e.target); });
  }

  window.peopleOpen = function () {
    var root = document.getElementById(ROOT);
    if (!root) return;
    css();
    bind(root);
    if (!S.loaded && !S.loading) load();
    else if (!root.querySelector('.pp-app')) draw();
    else if (S.screen === 'profile') mountTools();
  };
  window.__peoplePreview = function (state) {
    if (state) {
      var keys = Object.keys(state);
      for (var i = 0; i < keys.length; i++) S[keys[i]] = state[keys[i]];
    }
    return html();
  };
})();
