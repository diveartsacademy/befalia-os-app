/* ---------------------------------------------------------------
   ONE-WAY MIRROR: Input Data → 2. STUDENTS         30 December 2026

   Befa's workbook copy drifted from ADMIN Input Data. This file keeps
   the student/status columns of "2. STUDENTS" in step with Input Data.
   Direction is one way only. Accounting and Befa-only columns are
   never written.

   Match key: INV No. + Name (course when one invoice has two blocks).
   Rows in 2. STUDENTS with no Input Data match are kept and flagged
   in a "Not in Input Data" column. Nothing is deleted.

   syncStudentsDryRun()  writes nothing; logs the diff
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

function mirStr_(v) { return String(v == null ? '' : v).trim(); }
function mirNorm_(v) { return mirStr_(v).toLowerCase().replace(/\s+/g, ' '); }
function mirName_(v) { return mirNorm_(v).replace(/\./g, ''); }
function mirKey_(inv, name, course) { return mirNorm_(inv) + '|' + mirName_(name) + '|' + mirNorm_(course); }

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
  if (/^cancelled\b/i.test(s)) return '';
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

function mirNamed_(row) { return row === 270 || row === 475 || row === 477; }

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
    var rowBefa = mirNamed_(rowNo) || mirBefa_(vals[r][11]);
    services.forEach(function(sv) {
      if (!/^class\s*&\s*course$/i.test(mirStr_(vals[r][sv.type]))) return;
      var course = mirStr_(vals[r][sv.course]);
      if (!course) return;
      var instr = mirStr_(vals[r][sv.instr]) || mirStr_(vals[r][11]);
      if (!rowBefa && !mirBefa_(instr)) return;
      if (sv.n === 1 && !mirBefa_(instr) && !mirNamed_(rowNo)) return;
      var raw = mirStr_(vals[r][sv.status]);
      if (/^cancelled\b/i.test(raw)) return;
      blocks.push({
        row_no: rowNo, invoice: invoice, name: name, course: course,
        whatsapp: mirStr_(vals[r][4]), email: mirStr_(vals[r][5]),
        status: mirStatus_(raw), raw: raw,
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

function mirPlan_(dry) {
  var src = mirInputBlocks_();
  var book = SpreadsheetApp.openById(MIRROR_BOOK_ID);
  var sh = book.getSheetByName(MIRROR_TAB);
  var last = Math.max(sh.getLastRow(), MIRROR_HEAD);
  var width = Math.max(sh.getLastColumn(), 52);
  var vals = sh.getRange(1, 1, last, width).getDisplayValues();
  var headers = vals[MIRROR_HEAD - 1] || [];
  var dest = mirStudentBlocks_(vals);
  var byKey = {};
  dest.forEach(function(b) { (byKey[b.key] = byKey[b.key] || []).push(b); });
  var used = {};
  var updates = [], adds = [], flags = [];
  src.forEach(function(s) {
    var hits = byKey[s.key] || [];
    if (!hits.length) {
      var loose = dest.filter(function(d) { return mirNorm_(d.invoice) === mirNorm_(s.invoice) && mirName_(d.name) === mirName_(s.name); });
      if (loose.length === 1) hits = loose;
    }
    if (hits.length === 1) {
      var d = hits[0];
      used[d.start] = true;
      var changes = [];
      if (d.status !== s.status) changes.push({ col: 1, from: d.status, to: s.status, header: 'Status' });
      if (d.name !== s.name) changes.push({ col: 2, from: d.name, to: s.name, header: 'Name' });
      if (d.invoice !== s.invoice) changes.push({ col: 7, from: d.invoice, to: s.invoice, header: 'INV No.' });
      if (mirNorm_(d.course) !== mirNorm_(s.course)) changes.push({ col: 8, from: d.course, to: s.course, header: 'Course' });
      if (changes.length) updates.push({ row: d.start, student: s.name, invoice: s.invoice, changes: changes });
    } else if (!hits.length) {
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
      sh.getRange(u.row, c.col).setValue(c.to);
    });
  });
  plan.adds.forEach(function(s) {
    var row = sh.getLastRow() + 1;
    sh.getRange(row, 1).setValue(s.status);
    sh.getRange(row, 2).setValue(s.name);
    sh.getRange(row, 4).setValue(s.whatsapp);
    sh.getRange(row, 5).setValue(s.email);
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
  var protections = sh.getProtections(SpreadsheetApp.ProtectionType.RANGE);
  protections.forEach(function(p) {
    if (p.getDescription() === 'Mirrored from Input Data') p.remove();
  });
  headers.forEach(function(h, i) {
    if (!mirIsMirrored_(h) && (i + 1) !== flagCol) return;
    var p = sh.getRange(MIRROR_HEAD, i + 1, Math.max(sh.getMaxRows() - MIRROR_HEAD + 1, 1), 1).protect();
    p.setDescription('Mirrored from Input Data');
    p.setWarningOnly(true);
  });
}

function syncStudentsDryRun() {
  var plan = mirPlan_(true);
  Logger.log(JSON.stringify(plan, null, 2));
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
