/* health-panel.js — Apple Watch ingest status, 30-day assessment, cycle. */
(function () {
  'use strict';
  var S = { data: null, assess: null, meals: null };

  function headers() { return (typeof osHeaders === 'function') ? osHeaders() : { 'Content-Type': 'application/json' }; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function home(method, body) {
    var opt = { method: method || 'GET', headers: headers() };
    if (body) opt.body = JSON.stringify(Object.assign({ home: true }, body));
    return fetch('/api/notion?home=1', opt).then(function (r) {
      if (r.status === 401) { if (typeof osUnauthorised === 'function') osUnauthorised(); throw new Error('key'); }
      return r.json();
    });
  }

  function foodHistory() {
    return fetch('/api/notion?food=1', {
      method: 'POST', headers: headers(), body: JSON.stringify({ food: true, action: 'history', range: 'month' }),
    }).then(function (r) { return r.json(); }).catch(function () { return {}; });
  }

  function tile(label, value) {
    return '<div class="stat-tile"><div class="stat-num">' + esc(value == null || value === '' ? '—' : value) + '</div><div class="stat-lab">' + esc(label) + '</div></div>';
  }

  function draw() {
    var root = document.getElementById('health-auto');
    if (!root) return;
    var d = S.data || {};
    var today = d.healthToday || {};
    var a = S.assess || {};
    var c = d.cycle || {};
    var keys = d.keys || {};
    var html = '';
    html += '<div class="card sensitive" data-no-tools><h2><span class="ic">⌚</span>Apple Watch</h2>'
      + '<div class="blurb">Steps, heart rate, HRV, sleep and workouts land here after the daily Shortcut or Health Auto Export. There is no web login for HealthKit.</div>'
      + '<div class="stat-grid">'
      + tile('Steps', today.steps != null ? Math.round(today.steps) : null)
      + tile('Resting HR', today.restingHr != null ? Math.round(today.restingHr) : null)
      + tile('HRV', today.hrv != null ? Math.round(today.hrv) : null)
      + tile('Sleep h', today.sleepHours != null ? today.sleepHours : null)
      + '</div>'
      + '<div class="note-hint">' + (keys.healthIngest ? 'Ingest key is set. Follow the setup notes in the Health card below.' : 'Set HEALTH_INGEST_KEY in Vercel, then add the iPhone Shortcut.') + '</div>'
      + '<details class="note-hint"><summary>iPhone setup</summary>'
      + '<p>1. In Vercel add HEALTH_INGEST_KEY (a long random string) and redeploy.</p>'
      + '<p>2. On iPhone open Shortcuts → Automation → Time of Day → 21:30 → Run Immediately.</p>'
      + '<p>3. Add Find Health Samples for Steps, Resting Heart Rate, Heart Rate Variability, Sleep, and Workouts. Sum or average today.</p>'
      + '<p>4. Add Get Contents of URL: POST https://befalia-os-app.vercel.app/api/notion?home=1 with header x-health-key = your HEALTH_INGEST_KEY and JSON body {action:"health", day, steps, restingHr, hrv, sleepHours, heartRate}.</p>'
      + '<p>5. Optional: Health Auto Export → REST API, same URL and Bearer token, JSON v2.</p>'
      + '</details>'
      + '<div class="foot"><a href="https://app.notion.com/p/445eb411ed7a81b6b04ceb61d1f8336a" target="_blank" rel="noopener">Open in Notion →</a></div></div>';

    html += '<div class="card" data-no-tools><h2><span class="ic">🩺</span>Last 30 days</h2>'
      + '<div class="blurb">Stress from HRV and resting heart rate, plus sleep, movement, and meals. Guidance only.</div>'
      + (a.notes ? ('<div class="feed-p">' + a.notes.map(esc).join(' ') + '</div><ul class="lrn-takes">' + (a.advice || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><div class="caption">' + esc(a.disclaimer || '') + '</div>')
        : '<div class="note-hint">Open this tab after a few days of Watch or meal logs.</div>')
      + '</div>';

    html += '<div class="card feature sensitive" data-no-tools><h2><span class="ic">🌸</span>Cycle</h2>'
      + '<div class="blurb">Flo can read Apple Health, but Flo does not write period days back to Health. Log the first day here, or in Apple Health Cycle Tracking and send it with the Shortcut.</div>'
      + (c.phase ? ('<div class="cycle-big"><b>' + esc(String(c.day || '')) + '</b><span>day · ' + esc(c.phase) + '</span></div><div class="blurb">Next period ~ ' + esc(c.next || '') + ' · average ' + esc(String(c.avg || 28)) + ' days</div>')
        : '<div class="note-hint">Log a period start to see phase estimates.</div>')
      + '<div class="cyc-row"><input class="fld" type="date" id="cyc-auto-date"><button class="gold-btn" id="cyc-auto-log">Log start</button></div>'
      + '<div class="caption">Estimates only — not medical advice.</div>'
      + '<div class="foot"><a href="https://app.notion.com/p/445eb411ed7a81b6b04ceb61d1f8336a" target="_blank" rel="noopener">Open in Notion →</a></div></div>';

    root.innerHTML = html;
    var btn = document.getElementById('cyc-auto-log');
    if (btn) btn.onclick = function () {
      var v = (document.getElementById('cyc-auto-date') || {}).value;
      home('POST', { action: 'cycle', day: v }).then(function (j) { S.data = j; draw(); });
    };
  }

  function load() {
    Promise.all([home('GET'), foodHistory()]).then(function (pair) {
      S.data = pair[0] || {};
      S.meals = pair[1] && pair[1].history;
      return home('POST', { action: 'assess', meals: [] });
    }).then(function (j) {
      S.assess = j && j.assessment;
      draw();
    }).catch(function () { draw(); });
  }

  window.healthOpen = function () { load(); };
})();
