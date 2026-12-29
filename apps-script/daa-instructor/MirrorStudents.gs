/* ---------------------------------------------------------------
   ONE-WAY MIRROR: Input Data → 2. STUDENTS         30 December 2026

   Befa's workbook copy drifted from ADMIN Input Data. This file keeps
   the student/status columns of "2. STUDENTS" in step with Input Data.
   Direction is one way only. Accounting and Befa-only columns are
   never written.

   Match key: INV No. + Name + Course. A second course on the same
   invoice is appended; an existing row's course is never overwritten.
   A blank Input Data value is never written over a non-blank cell.
   Cancelled Input Data courses stay matched and the Cancelled status
   is copied. Rows with no Input Data match are kept and flagged
   "Not in Input Data". Nothing is deleted.

   syncStudentsDryRun()  writes nothing; prints a compact summary
   syncStudentsNow()     applies the diff
   installStudentsMirror()  time trigger every 15 minutes

   Deploy: paste into "DAA Instructor - scripts", run
   syncStudentsDryRun once, then installStudentsMirror. clasp is not
   set up in this repo, so Befa or Brian must push/install it.
   --------------------------------------------------------------- */
var MIRROR_BOOK_ID = '1Hv6_w--b8-2HzxbF-b7hmOHpDx4Cv5Kx3gmimNcW7dU';
var MIRROR_TAB = '2. STUDENTS';
var MIRROR_HEAD = 5;
var MIRROR_NOTE = 'MIRRORED from ADMIN Input Data. Do not edit Status, Name, INV No., Course, session dates or certificate status here. Edit Input Data. Accounting columns stay yours.';
var MIRROR_PROTECT = 'Mirrored from Input Data';

function mirStr_(v) { return String(v == null ? '' : v).trim(); }
function mirNorm_(v) { return mirStr_(v).toLowerCase().replace(/\s+/g, ' '); }
function mirName_(v) { return mirNorm_(v).replace(/\./g, ''); }
function mirCourse_(v) { return mirNorm_(String(v == null ? '' : v).split('\n')[0]); }
function mirKey_(inv, name, course) { return mirNorm_(inv) + '|' + mirName_(name) + '|' + mirCourse_(course); }
function mirCourseMatch_(a, b) {
  var x = mirCourse_(a), y = mirCourse_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var short = x.length < y.length ? x : y, long = x.length < y.length ? y : x;
  return short.length >= 12 && long.indexOf(short) === 0;
}

function mirIsAccounting_(header) {
  var t = mirStr_(header).replace(/\s+/g, ' ');
  return /price|income|cost|cogs|profit|% based|^befa$|^daa$|referal|keterangan|after class-note|^note$/i.test(t);
}
function mirIsMirrored_(header) {
  var t = mirStr_(header).replace(/\s+/g, ' ');
  if (!t || mirIsAccounting_(t)) return false;
  return /^(status|name|student id|whatsapp|e-mail|date of 1st course|inv no\.?|course|date|location|session)/i.test(t)
    || /certificate|e-card|passing|pass the course|assign code/i.test(t);
}

function mirStatus_(k) {
  var s = mirStr_(k);
  if (!s) return '';
  if (/^cancelled\b/i.test(s)) return s;
  if (/^done\b/i.test(s)) return 'done (certificate issued-if required)';
  if (/^course done,\s*waiting for certificate$/i.test(s)) return 'course done, waiting for certificate';
  if (/^scheduled,\s*in progress$/i.test(s) || /^in progress$/i.test(s) || /^\d+\s*\/\s*\d+\s+pool done$/i.test(s)) return 'In Progress';
  if (/^waiting for schedule to be fixed$/i.test(s) || /^not started yet$/i.test(s)) return 'Not Started yet';
  if (/^not passed$/i.test(s)) return 'Not Passed';
  return s;
}

function mirBefa_(v) {
  var s = mirNorm_(v);
  return s === 'befalia' || s === 'befaliaa@gmail.com' || /^befalia\b/.test(s);
}

function mirNamed_(invoice, name) {
  var inv = mirNorm_(invoice), nm = mirName_(name);
  return (inv === '265' && nm === 'meiske')
    || (inv === 'daadec26-2' && nm === 'enti wijayanti')
    || (inv === 'daadec26-4' && nm === 'chitra nurkhansa wiravatni');
}

function mirInputBlocks_() {
  var sh = SpreadsheetApp.openById(typeof SS_ADMIN !== 'undefined' && SS_ADMIN ? SS_ADMIN : '15GDdEz7laGpMU8mpPSCRAyRio7AEqBySAkPxfoQCXxY').getSheetByName('Input Data');
  var last = sh.getLastRow();
  var vals = sh.getRange(1, 1, last, Math.max(sh.getLastColumn(), 38)).getDisplayValues();
  var blocks = [];
  var services = [
    { n: 1, type: 9, status: 10, instr: 11, course: 12 },
    { n: 2, type: 18, status: 19, instr: 20, course: 21 },
    { n: 3, type: 26, status: 27, instr: 28, course: 29 },
    { n: 4, type: 34, status: 35, instr: 36, course: 37 }
  ];
  for (var r = 5; r < vals.length; r++) {
    var rowNo = r + 1;
    var invoice = mirStr_(vals[r][1]), name = mirStr_(vals[r][3]);
    if (!invoice || !name) continue;
    var named = mirNamed_(invoice, name);
    var rowBefa = named || mirBefa_(vals[r][11]);
    services.forEach(function(sv) {
      if (!/^class\s*&\s*course$/i.test(mirStr_(vals[r][sv.type]))) return;
      var course = mirStr_(vals[r][sv.course]);
      if (!course) return;
      var instr = mirStr_(vals[r][sv.instr]) || mirStr_(vals[r][11]);
      if (!rowBefa && !mirBefa_(instr)) return;
      if (sv.n === 1 && !mirBefa_(instr) && !named) return;
      var raw = mirStr_(vals[r][sv.status]);
      blocks.push({
        row_no: rowNo, invoice: invoice, name: name, course: course,
        whatsapp: mirStr_(vals[r][4]), email: mirStr_(vals[r][5]),
        status: mirStatus_(raw), raw: raw, cancelled: /^cancelled\b/i.test(raw),
        key: mirKey_(invoice, name, course)
      });
    });
  }
  return blocks;
}

function mirStudentBlocks_(vals) {
  var blocks = [];
  for (var i = MIRROR_HEAD; i < vals.length; i++) {
    if (!(mirStr_(vals[i][1]) && mirStr_(vals[i][6]))) continue;
    var end = i + 1;
    while (end < vals.length && !mirStr_(vals[end][1])) end++;
    blocks.push({
      start: i + 1, end: end,
      status: mirStr_(vals[i][0]), name: mirStr_(vals[i][1]),
      invoice: mirStr_(vals[i][6]), course: mirStr_(vals[i][7]),
      key: mirKey_(vals[i][6], vals[i][1], vals[i][7])
    });
    i = end - 1;
  }
  return blocks;
}

function mirFindDest_(dest, used, src) {
  var i, d;
  for (i = 0; i < dest.length; i++) {
    d = dest[i];
    if (used[d.start]) continue;
    if (mirNorm_(d.invoice) === mirNorm_(src.invoice) && mirName_(d.name) === mirName_(src.name) && mirCourseMatch_(d.course, src.course)) return d;
  }
  return null;
}

function mirMaybeChange_(changes, col, header, from, to) {
  if (!mirStr_(to)) return; /* never write a blank over a non-blank, and never blank a cell */
  if (mirStr_(from) === mirStr_(to)) return;
  changes.push({ col: col, from: from, to: to, header: header });
}

function mirPlan_(dry) {
  var src = mirInputBlocks_();
  var book = SpreadsheetApp.openById(MIRROR_BOOK_ID);
  var sh = book.getSheetByName(MIRROR_TAB);
  var last = Math.max(sh.getLastRow(), MIRROR_HEAD);
  var width = Math.max(sh.getLastColumn(), 52);
  var vals = sh.getRange(1, 1, last, width).getDisplayValues();
  var headers = vals[MIRROR_HEAD - 1] || [];
  var dest = mirStudentBlocks_(vals);
  var used = {};
  var matched = {};
  var updates = [], adds = [], flags = [];
  src.forEach(function(s, si) {
    var d = mirFindDest_(dest, used, s);
    if (!d) return;
    used[d.start] = true;
    matched[si] = d;
  });
  /* Same invoice + name, and only one unused row and one unmatched course left:
     treat a spelling drift as the same course. Never do this when a second course is waiting. */
  src.forEach(function(s, si) {
    if (matched[si]) return;
    var leftSrc = src.filter(function(o, oi) {
      return !matched[oi] && mirNorm_(o.invoice) === mirNorm_(s.invoice) && mirName_(o.name) === mirName_(s.name);
    });
    var leftDest = dest.filter(function(d) {
      return !used[d.start] && mirNorm_(d.invoice) === mirNorm_(s.invoice) && mirName_(d.name) === mirName_(s.name);
    });
    if (leftSrc.length === 1 && leftDest.length === 1) {
      used[leftDest[0].start] = true;
      matched[si] = leftDest[0];
    }
  });
  src.forEach(function(s, si) {
    var d = matched[si];
    if (d) {
      var changes = [];
      mirMaybeChange_(changes, 1, 'Status', d.status, s.status);
      mirMaybeChange_(changes, 2, 'Name', d.name, s.name);
      mirMaybeChange_(changes, 7, 'INV No.', d.invoice, s.invoice);
      /* Course is part of the match key. Never rewrite an existing row onto a different course. */
      if (changes.length) updates.push({ row: d.start, student: s.name, invoice: s.invoice, changes: changes });
    } else if (!s.cancelled) {
      adds.push(s);
    }
  });
  dest.forEach(function(d) {
    if (!used[d.start]) flags.push({ row: d.start, student: d.name, invoice: d.invoice, course: d.course });
  });
  var accounting = [], mirrored = [];
  headers.forEach(function(h, i) {
    if (mirIsAccounting_(h)) accounting.push({ col: i + 1, header: mirStr_(h).replace(/\s+/g, ' ') });
    else if (mirIsMirrored_(h)) mirrored.push({ col: i + 1, header: mirStr_(h).replace(/\s+/g, ' ') });
  });
  return { dry: !!dry, updates: updates, adds: adds, flags: flags, accounting: accounting, mirrored: mirrored, source: src.length, dest: dest.length };
}

function mirSummary_(plan) {
  var lines = [];
  lines.push('DRY RUN 2. STUDENTS mirror');
  lines.push('source blocks ' + plan.source + ' · dest blocks ' + plan.dest);
  lines.push('updates ' + plan.updates.length + ' · adds ' + plan.adds.length + ' · flags ' + plan.flags.length);
  var changes = [];
  plan.updates.forEach(function(u) {
    u.changes.forEach(function(c) {
      changes.push({ tab: MIRROR_TAB, row: u.row, column: c.header, old: c.from, neu: c.to });
    });
  });
  plan.adds.forEach(function(s) {
    changes.push({ tab: MIRROR_TAB, row: 'append', column: 'row', old: '', neu: s.name + ' / ' + s.invoice + ' / ' + s.course });
  });
  plan.flags.forEach(function(f) {
    changes.push({ tab: MIRROR_TAB, row: f.row, column: 'Not in Input Data', old: '', neu: f.student + ' / ' + f.invoice });
  });
  lines.push('first ' + Math.min(30, changes.length) + ' of ' + changes.length + ' changes:');
  changes.slice(0, 30).forEach(function(c) {
    lines.push(c.tab + ' · row ' + c.row + ' · ' + c.column + ' · "' + c.old + '" -> "' + c.neu + '"');
  });
  return lines.join('\n');
}

function mirFlagCol_(sh, headers) {
  for (var i = 0; i < headers.length; i++) if (/^not in input data$/i.test(mirStr_(headers[i]))) return i + 1;
  var col = headers.length + 1;
  sh.getRange(MIRROR_HEAD, col).setValue('Not in Input Data');
  return col;
}

function mirApply_(plan) {
  var sh = SpreadsheetApp.openById(MIRROR_BOOK_ID).getSheetByName(MIRROR_TAB);
  var headers = sh.getRange(MIRROR_HEAD, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0];
  plan.updates.forEach(function(u) {
    u.changes.forEach(function(c) {
      if (mirIsAccounting_(headers[c.col - 1])) return;
      if (!mirStr_(c.to)) return;
      sh.getRange(u.row, c.col).setValue(c.to);
    });
  });
  plan.adds.forEach(function(s) {
    var row = sh.getLastRow() + 1;
    if (mirStr_(s.status)) sh.getRange(row, 1).setValue(s.status);
    sh.getRange(row, 2).setValue(s.name);
    if (mirStr_(s.whatsapp)) sh.getRange(row, 4).setValue(s.whatsapp);
    if (mirStr_(s.email)) sh.getRange(row, 5).setValue(s.email);
    sh.getRange(row, 7).setValue(s.invoice);
    sh.getRange(row, 8).setValue(s.course);
  });
  var flagCol = mirFlagCol_(sh, headers);
  var last = sh.getLastRow();
  if (last > MIRROR_HEAD) sh.getRange(MIRROR_HEAD + 1, flagCol, last - MIRROR_HEAD, 1).clearContent();
  plan.flags.forEach(function(f) { sh.getRange(f.row, flagCol).setValue('Not in Input Data'); });
  sh.getRange(4, 1).setNote(MIRROR_NOTE);
  mirProtect_(sh, headers, flagCol);
  SpreadsheetApp.flush();
}

function mirProtect_(sh, headers, flagCol) {
  var have = {};
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function(p) {
    if (p.getDescription() === MIRROR_PROTECT) have[p.getRange().getColumn()] = true;
  });
  headers.forEach(function(h, i) {
    var col = i + 1;
    if (!mirIsMirrored_(h) && col !== flagCol) return;
    if (have[col]) return;
    var p = sh.getRange(MIRROR_HEAD, col, Math.max(sh.getMaxRows() - MIRROR_HEAD + 1, 1), 1).protect();
    p.setDescription(MIRROR_PROTECT);
    p.setWarningOnly(true);
  });
}

function syncStudentsDryRun() {
  var plan = mirPlan_(true);
  plan.summary = mirSummary_(plan);
  Logger.log(plan.summary);
  return plan;
}

function syncStudentsNow() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var plan = mirPlan_(false);
    mirApply_(plan);
    return plan;
  } finally {
    lock.releaseLock();
  }
}

function installStudentsMirror() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'syncStudentsNow') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncStudentsNow').timeBased().everyMinutes(15).create();
  return { ok: true, everyMinutes: 15 };
}
