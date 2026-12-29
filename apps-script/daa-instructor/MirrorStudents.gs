/* ---------------------------------------------------------------
   ONE-WAY MIRROR: Input Data → 2. STUDENTS         30 December 2026

   Befa's workbook copy drifted from ADMIN Input Data. This file keeps
   the student/status columns of "2. STUDENTS" in step with Input Data.
   Direction is one way only. Accounting and Befa-only columns are
   never written.

   Match key: the DAA invoice / student ID is primary. Name is only a
   fallback for legacy rows that have no ID. Names are compared after
   case, whitespace, punctuation and middle-name normalisation.
   A second course on the same invoice is appended; an existing row's
   course is never overwritten.
   A blank Input Data value is never written over a non-blank cell.
   Status uses the 2. STUDENTS vocabulary. "Course Done - Waiting for
   Certificate" stays a waiting-for-certificate value, not COMPLETED.
   A completed dest status is never downgraded; the row is flagged.
   Cancelled Input Data courses stay matched; their status is not written.
   Unknown statuses are not written and are listed in the dry run.
   A cell whose dropdown rejects the value is skipped. One bad cell
   does not abort the run.
   Photoshoots, performances, talent and events are in scope, because
   2. STUDENTS already stores them. Equipment and costume rentals are not.
   The legacy Input Data block (rows 75-105, shifted service columns)
   is not matched and dest rows that belong to it are not flagged.
   Rows with no Input Data match are kept and flagged
   "Not in Input Data". Nothing is deleted.

   syncStudentsDryRun()  writes nothing; prints a compact summary
   syncStudentsNow()     applies the diff
   listMirrorDuplicates()  lists duplicate dest rows; deletes nothing
   installStudentsMirror()  time trigger every 15 minutes

   Deploy: paste into "DAA Instructor - scripts", run
   syncStudentsDryRun once, then installStudentsMirror. clasp is not
   set up in this repo, so Befa or Brian must push/install it.
   --------------------------------------------------------------- */
var MIRROR_BOOK_ID = '1Hv6_w--b8-2HzxbF-b7hmOHpDx4Cv5Kx3gmimNcW7dU';
var MIRROR_TAB = '2. STUDENTS';
var MIRROR_HEAD = 5;
var MIRROR_LEGACY_START = 75;
var MIRROR_LEGACY_END = 105;
var MIRROR_NOTE = 'MIRRORED from ADMIN Input Data. Do not edit Status, Name, INV No., Course, session dates or certificate status here. Edit Input Data. Accounting columns stay yours.';
var MIRROR_PROTECT = 'Mirrored from Input Data';
var MIRROR_WAIT = 'course done, waiting for certificate';
var MIRROR_DOWNGRADE = 'Status downgrade blocked';

function mirStr_(v) { return String(v == null ? '' : v).trim(); }
function mirNorm_(v) { return mirStr_(v).toLowerCase().replace(/\s+/g, ' '); }
function mirName_(v) {
  return mirNorm_(v).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function mirNameMatch_(a, b) {
  var x = mirName_(a), y = mirName_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var xt = x.split(' '), yt = y.split(' ');
  if (xt[0] !== yt[0]) return false;
  if (xt.length === 1 || yt.length === 1) return true;
  return xt[xt.length - 1] === yt[yt.length - 1];
}
function mirCourse_(v) { return mirNorm_(String(v == null ? '' : v).split('\n')[0]); }
function mirCourseMatch_(a, b) {
  var x = mirCourse_(a), y = mirCourse_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var short = x.length < y.length ? x : y, long = x.length < y.length ? y : x;
  return short.length >= 12 && long.indexOf(short) === 0;
}
function mirId_(v) {
  var s = mirNorm_(v);
  if (!s || s === 'true' || s === 'false') return '';
  var legacy = s.match(/^(\d+)\s*\/\s*\d{4}$/);
  if (legacy) return legacy[1];
  if (/^daa[a-z0-9-]+$/.test(s) || /^\d+$/.test(s)) return s;
  return s;
}
function mirHasId_(v) { return !!mirId_(v); }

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
function mirServiceOk_(type) {
  return /^(class\s*&\s*course|photoshoot\s*&\s*video shoot|talent|special workshop\s*\/\s*event|performance|aquarium experience|e-learning for students)$/i.test(mirStr_(type));
}
function mirKnownType_(type) {
  return /^(class\s*&\s*course|photoshoot\s*&\s*video shoot|talent|special workshop\s*\/\s*event|performance|aquarium experience|e-learning for students|equipment product|costume rental|service type)$/i.test(mirStr_(type));
}
function mirStatusWord_(v) {
  return /^(done\b|completed|in progress|not started|not passed|waiting|cancelled|course done|scheduled)/i.test(mirStr_(v));
}

/* Dest vocabulary. Waiting for certificate is its own bucket, not COMPLETED. */
function mirBucket_(v) {
  var s = mirNorm_(v);
  if (!s) return '';
  if (/^cancelled\b/.test(s)) return 'cancelled';
  if (/not passed|failed/.test(s)) return 'Not Passed';
  if (/course done|waiting for certificate/.test(s)) return 'wait';
  if (/^done\b|completed|certified/.test(s)) return 'COMPLETED';
  if (/in progress|scheduled|ongoing|\d+\s*\/\s*\d+\s+pool done/.test(s)) return 'In Progress';
  if (/not started|registered|waiting/.test(s)) return 'Not Started yet';
  return '';
}
function mirRank_(bucket) {
  if (bucket === 'COMPLETED') return 3;
  if (bucket === 'wait') return 2;
  if (bucket === 'In Progress') return 1;
  if (bucket === 'Not Started yet' || bucket === 'Not Passed') return 0;
  return -1;
}
function mirWriteStatus_(bucket) {
  if (bucket === 'wait') return MIRROR_WAIT;
  if (bucket === 'cancelled' || !bucket) return '';
  return bucket;
}

function mirBefa_(v) {
  var s = mirNorm_(v);
  return s === 'befalia' || s === 'befaliaa@gmail.com' || /^befalia\b/.test(s);
}
function mirNamed_(invoice, name) {
  var inv = mirId_(invoice), nm = mirName_(name);
  return (inv === '265' && nm === 'meiske')
    || (inv === 'daadec26-2' && mirNameMatch_(name, 'Enti Wijayanti'))
    || (inv === 'daadec26-4' && mirNameMatch_(name, 'Chitra Nurkhansa Wiravatni'));
}

function mirLegacyLayout_(row) {
  var slots = [9, 18, 26, 34];
  for (var i = 0; i < slots.length; i++) {
    var type = mirStr_(row[slots[i]]);
    if (type && !mirKnownType_(type) && mirStatusWord_(type)) return true;
  }
  return false;
}
function mirLegacyRow_(rowNo, row) {
  if (rowNo >= MIRROR_LEGACY_START && rowNo <= MIRROR_LEGACY_END) return true;
  return mirLegacyLayout_(row);
}

function mirInputScan_() {
  var sh = SpreadsheetApp.openById(typeof SS_ADMIN !== 'undefined' && SS_ADMIN ? SS_ADMIN : '15GDdEz7laGpMU8mpPSCRAyRio7AEqBySAkPxfoQCXxY').getSheetByName('Input Data');
  var last = sh.getLastRow();
  var vals = sh.getRange(1, 1, last, Math.max(sh.getLastColumn(), 38)).getDisplayValues();
  var blocks = [], legacy = [];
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
    if (mirLegacyRow_(rowNo, vals[r])) {
      legacy.push({ invoice: invoice, name: name, id: mirId_(invoice) });
      continue;
    }
    var named = mirNamed_(invoice, name);
    var rowBefa = named || mirBefa_(vals[r][11]);
    services.forEach(function(sv) {
      if (!mirServiceOk_(vals[r][sv.type])) return;
      var course = mirStr_(vals[r][sv.course]);
      if (!course) return;
      var instr = mirStr_(vals[r][sv.instr]) || mirStr_(vals[r][11]);
      if (!rowBefa && !mirBefa_(instr)) return;
      if (sv.n === 1 && !mirBefa_(instr) && !named) return;
      var raw = mirStr_(vals[r][sv.status]);
      var bucket = mirBucket_(raw);
      blocks.push({
        row_no: rowNo, invoice: invoice, name: name, course: course,
        whatsapp: mirStr_(vals[r][4]), email: mirStr_(vals[r][5]),
        status: mirWriteStatus_(bucket),
        raw: raw, bucket: bucket, cancelled: bucket === 'cancelled',
        unknown: !!raw && !bucket,
        id: mirId_(invoice)
      });
    });
  }
  return { blocks: blocks, legacy: legacy };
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
      id: mirId_(vals[i][6])
    });
    i = end - 1;
  }
  return blocks;
}

function mirFindDest_(dest, used, src) {
  var i, d;
  if (src.id) {
    for (i = 0; i < dest.length; i++) {
      d = dest[i];
      if (used[d.start] || d.id !== src.id) continue;
      if (mirCourseMatch_(d.course, src.course)) return d;
    }
  }
  for (i = 0; i < dest.length; i++) {
    d = dest[i];
    if (used[d.start] || d.id) continue;
    if (mirNameMatch_(d.name, src.name) && mirCourseMatch_(d.course, src.course)) return d;
  }
  return null;
}

function mirLegacyDest_(d, legacy) {
  for (var i = 0; i < legacy.length; i++) {
    if (d.id && legacy[i].id && d.id === legacy[i].id) return true;
    if (!d.id && mirNameMatch_(d.name, legacy[i].name)) return true;
  }
  return false;
}

function mirMaybeChange_(changes, col, header, from, to) {
  if (!mirStr_(to)) return;
  if (mirStr_(from) === mirStr_(to)) return;
  changes.push({ col: col, from: from, to: to, header: header });
}

function mirAllows_(sh, row, col, value) {
  try {
    var rule = sh.getRange(row, col).getDataValidation();
    if (!rule) return { ok: true, value: value };
    if (rule.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return { ok: true, value: value };
    var opts = rule.getCriteriaValues()[0] || [];
    var i;
    for (i = 0; i < opts.length; i++) {
      if (mirNorm_(opts[i]) === mirNorm_(value)) return { ok: true, value: mirStr_(opts[i]) };
    }
    if (mirBucket_(value) === 'wait') {
      for (i = 0; i < opts.length; i++) {
        if (mirBucket_(opts[i]) === 'wait') return { ok: true, value: mirStr_(opts[i]) };
      }
    }
    if (mirBucket_(value) === 'COMPLETED') {
      for (i = 0; i < opts.length; i++) {
        if (mirBucket_(opts[i]) === 'COMPLETED') return { ok: true, value: mirStr_(opts[i]) };
      }
    }
    return { ok: false, reason: 'validation rejects "' + value + '"' };
  } catch (e) {
    return { ok: true, value: value };
  }
}

function mirPlan_(dry) {
  var scan = mirInputScan_();
  var src = scan.blocks;
  var book = SpreadsheetApp.openById(MIRROR_BOOK_ID);
  var sh = book.getSheetByName(MIRROR_TAB);
  var last = Math.max(sh.getLastRow(), MIRROR_HEAD);
  var width = Math.max(sh.getLastColumn(), 53);
  var vals = sh.getRange(1, 1, last, width).getDisplayValues();
  var headers = vals[MIRROR_HEAD - 1] || [];
  var dest = mirStudentBlocks_(vals);
  var used = {};
  var matched = {};
  var updates = [], adds = [], flags = [], skipped = [], downgrades = [];
  src.forEach(function(s, si) {
    var d = mirFindDest_(dest, used, s);
    if (!d) return;
    used[d.start] = true;
    matched[si] = d;
  });
  src.forEach(function(s, si) {
    if (matched[si] || !s.id) return;
    var leftSrc = src.filter(function(o, oi) { return !matched[oi] && o.id === s.id; });
    var leftDest = dest.filter(function(d) { return !used[d.start] && d.id === s.id; });
    if (leftSrc.length === 1 && leftDest.length === 1) {
      used[leftDest[0].start] = true;
      matched[si] = leftDest[0];
    }
  });
  src.forEach(function(s, si) {
    var d = matched[si];
    if (s.unknown) skipped.push({ row: d ? d.start : 'append', column: 'Status', value: s.raw, reason: 'unknown status' });
    if (d) {
      var changes = [];
      var destBucket = mirBucket_(d.status);
      if (!s.cancelled && s.bucket && destBucket !== s.bucket) {
        if (mirRank_(destBucket) >= 3 && mirRank_(s.bucket) < 3) {
          downgrades.push({ row: d.start, student: d.name, invoice: d.invoice, from: d.status, to: s.raw });
        } else {
          var want = mirWriteStatus_(s.bucket);
          var allow = mirAllows_(sh, d.start, 1, want);
          if (allow.ok) mirMaybeChange_(changes, 1, 'Status', d.status, allow.value);
          else skipped.push({ row: d.start, column: 'Status', value: want, reason: allow.reason });
        }
      }
      mirMaybeChange_(changes, 7, 'INV No.', d.invoice, s.invoice);
      var kept = [];
      changes.forEach(function(c) {
        var allow = mirAllows_(sh, d.start, c.col, c.to);
        if (allow.ok) { c.to = allow.value; kept.push(c); }
        else skipped.push({ row: d.start, column: c.header, value: c.to, reason: allow.reason });
      });
      if (kept.length) updates.push({ row: d.start, student: d.name, invoice: s.invoice, changes: kept });
    } else if (!s.cancelled) {
      var add = { row_no: s.row_no, invoice: s.invoice, name: s.name, course: s.course, whatsapp: s.whatsapp, email: s.email, status: '', raw: s.raw };
      if (s.status) {
        var sample = Math.min(Math.max(sh.getLastRow(), MIRROR_HEAD + 1), MIRROR_HEAD + 1);
        var allowAdd = mirAllows_(sh, sample, 1, s.status);
        if (allowAdd.ok) add.status = allowAdd.value;
        else skipped.push({ row: 'append', column: 'Status', value: s.status, reason: allowAdd.reason });
      }
      adds.push(add);
    }
  });
  var duplicates = [];
  dest.forEach(function(d) {
    if (used[d.start]) return;
    if (mirLegacyDest_(d, scan.legacy)) return;
    var twin = dest.filter(function(o) { return used[o.start] && d.id && o.id === d.id && mirCourseMatch_(o.course, d.course); })[0];
    if (twin) {
      duplicates.push({ row: d.start, keep: twin.start, student: d.name, invoice: d.invoice, course: d.course });
      return;
    }
    flags.push({ row: d.start, student: d.name, invoice: d.invoice, course: d.course });
  });
  var accounting = [], mirrored = [];
  headers.forEach(function(h, i) {
    if (mirIsAccounting_(h)) accounting.push({ col: i + 1, header: mirStr_(h).replace(/\s+/g, ' ') });
    else if (mirIsMirrored_(h)) mirrored.push({ col: i + 1, header: mirStr_(h).replace(/\s+/g, ' ') });
  });
  return { dry: !!dry, updates: updates, adds: adds, flags: flags, skipped: skipped, downgrades: downgrades, duplicates: duplicates, accounting: accounting, mirrored: mirrored, source: src.length, dest: dest.length };
}

function mirSummary_(plan) {
  var lines = [];
  lines.push('DRY RUN 2. STUDENTS mirror');
  lines.push('source blocks ' + plan.source + ' · dest blocks ' + plan.dest);
  lines.push('updates ' + plan.updates.length + ' · adds ' + plan.adds.length + ' · flags ' + plan.flags.length + ' · skipped ' + plan.skipped.length + ' · downgrades ' + plan.downgrades.length + ' · duplicates ' + plan.duplicates.length);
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
  lines.push('skipped (validation/unknown): ' + plan.skipped.length);
  plan.skipped.forEach(function(s) {
    lines.push('skip · row ' + s.row + ' · ' + s.column + ' · "' + s.value + '" · ' + s.reason);
  });
  lines.push('downgrades blocked: ' + plan.downgrades.length);
  plan.downgrades.forEach(function(d) {
    lines.push('downgrade · row ' + d.row + ' · ' + d.student + ' · "' + d.from + '" kept; source "' + d.to + '"');
  });
  lines.push('duplicates (not deleted): ' + plan.duplicates.length);
  plan.duplicates.forEach(function(d) {
    lines.push('duplicate · row ' + d.row + ' · keep row ' + d.keep + ' · ' + d.student + ' / ' + d.invoice);
  });
  return lines.join('\n');
}

function mirFlagCol_(sh, headers) {
  for (var i = 0; i < headers.length; i++) if (/^not in input data$/i.test(mirStr_(headers[i]))) return i + 1;
  var col = headers.length + 1;
  sh.getRange(MIRROR_HEAD, col).setValue('Not in Input Data');
  return col;
}

function mirWrite_(sh, row, col, value, failures) {
  if (!mirStr_(value)) return;
  var allow = mirAllows_(sh, row, col, value);
  if (!allow.ok) {
    failures.push({ row: row, col: col, value: value, reason: allow.reason });
    return;
  }
  try {
    sh.getRange(row, col).setValue(allow.value);
  } catch (e) {
    failures.push({ row: row, col: col, value: value, reason: String(e && e.message ? e.message : e) });
  }
}

function mirApply_(plan) {
  var sh = SpreadsheetApp.openById(MIRROR_BOOK_ID).getSheetByName(MIRROR_TAB);
  var headers = sh.getRange(MIRROR_HEAD, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0];
  var failures = [];
  plan.updates.forEach(function(u) {
    u.changes.forEach(function(c) {
      if (mirIsAccounting_(headers[c.col - 1])) return;
      mirWrite_(sh, u.row, c.col, c.to, failures);
    });
  });
  plan.adds.forEach(function(s) {
    var row = sh.getLastRow() + 1;
    mirWrite_(sh, row, 1, s.status, failures);
    mirWrite_(sh, row, 2, s.name, failures);
    mirWrite_(sh, row, 4, s.whatsapp, failures);
    mirWrite_(sh, row, 5, s.email, failures);
    mirWrite_(sh, row, 7, s.invoice, failures);
    mirWrite_(sh, row, 8, s.course, failures);
  });
  var flagCol = mirFlagCol_(sh, headers);
  var last = sh.getLastRow();
  try {
    if (last > MIRROR_HEAD) sh.getRange(MIRROR_HEAD + 1, flagCol, last - MIRROR_HEAD, 1).clearContent();
    plan.flags.forEach(function(f) { mirWrite_(sh, f.row, flagCol, 'Not in Input Data', failures); });
    plan.downgrades.forEach(function(d) { mirWrite_(sh, d.row, flagCol, MIRROR_DOWNGRADE, failures); });
    sh.getRange(4, 1).setNote(MIRROR_NOTE);
    mirProtect_(sh, headers, flagCol);
    SpreadsheetApp.flush();
  } catch (e) {
    failures.push({ row: 0, col: 0, value: '', reason: String(e && e.message ? e.message : e) });
  }
  plan.failures = failures;
  if (failures.length) Logger.log('mirror write failures: ' + JSON.stringify(failures));
  if (plan.downgrades.length) Logger.log('mirror downgrades blocked: ' + JSON.stringify(plan.downgrades));
  return plan;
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

function listMirrorDuplicates() {
  var sh = SpreadsheetApp.openById(MIRROR_BOOK_ID).getSheetByName(MIRROR_TAB);
  var last = Math.max(sh.getLastRow(), MIRROR_HEAD);
  var vals = sh.getRange(1, 1, last, Math.max(sh.getLastColumn(), 8)).getDisplayValues();
  var dest = mirStudentBlocks_(vals);
  var groups = {};
  dest.forEach(function(d) {
    if (!d.id) return;
    var key = d.id + '|' + mirCourse_(d.course);
    (groups[key] = groups[key] || []).push(d);
  });
  var dups = [];
  Object.keys(groups).forEach(function(key) {
    if (groups[key].length < 2) return;
    dups.push({
      id: groups[key][0].id,
      course: groups[key][0].course,
      rows: groups[key].map(function(d) { return { row: d.start, name: d.name, status: d.status }; })
    });
  });
  var lines = ['DUPLICATE 2. STUDENTS rows (not deleted): ' + dups.length];
  dups.forEach(function(g) {
    lines.push(g.id + ' · ' + g.course + ' · ' + g.rows.map(function(r) { return 'row ' + r.row + ' ' + r.name; }).join(' | '));
  });
  var summary = lines.join('\n');
  Logger.log(summary);
  return { ok: true, dry: true, duplicates: dups, summary: summary };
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
