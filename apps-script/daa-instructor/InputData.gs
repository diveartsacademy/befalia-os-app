/* ---------------------------------------------------------------
   INPUT DATA STATUS WRITE                         30 December 2026

   Befalia OS instructor desk buttons write ADMIN Input Data, not
   "2. STUDENTS". The row is found by invoice (column B) + student
   name (column D) + course when needed. Row numbers are never trusted.
   A match that is not unique is refused and nothing is written.

   Deploy: paste this file into "DAA Instructor - scripts" and deploy
   a new web-app version. Until then the Vercel route tries the
   existing Google OAuth Sheets write first.
   --------------------------------------------------------------- */
var INPUT_ADMIN_ID = '15GDdEz7laGpMU8mpPSCRAyRio7AEqBySAkPxfoQCXxY';
var INPUT_STATUS_COLS = { 1: 11, 2: 20, 3: 28, 4: 36 }; /* K T AB AJ */
var INPUT_COURSE_COLS = { 1: 13, 2: 22, 3: 30, 4: 38 }; /* M V AD AL */
var INPUT_TYPE_COLS = { 1: 10, 2: 19, 3: 27, 4: 35 };

function idStr_(v) { return String(v == null ? '' : v).trim(); }
function idNorm_(v) { return idStr_(v).toLowerCase().replace(/\s+/g, ' '); }
function idName_(v) { return idNorm_(v).replace(/\./g, ''); }

function idAdmin_() {
  var id = (typeof SS_ADMIN !== 'undefined' && SS_ADMIN) ? SS_ADMIN : INPUT_ADMIN_ID;
  return SpreadsheetApp.openById(id);
}

WRITES_.setInputDataStatus = function(p, actor) {
  var student = idStr_(p.student), invoice = idStr_(p.invoice_no), course = idStr_(p.course);
  var want = idStr_(p.status);
  if (!student || !invoice) throw new Error('The student name and invoice are required. Nothing changed.');
  if (!want) throw new Error('A status is required. Nothing changed.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = idAdmin_().getSheetByName('Input Data');
    if (!sh) throw new Error('Input Data is missing. Nothing changed.');
    var last = sh.getLastRow();
    var width = Math.max(sh.getLastColumn(), 38);
    var vals = sh.getRange(1, 1, last, width).getDisplayValues();
    var hits = [];
    for (var r = 5; r < vals.length; r++) {
      if (idNorm_(vals[r][1]) !== idNorm_(invoice) || idName_(vals[r][3]) !== idName_(student)) continue;
      for (var n = 1; n <= 4; n++) {
        var type = idStr_(vals[r][INPUT_TYPE_COLS[n] - 1]);
        var crs = idStr_(vals[r][INPUT_COURSE_COLS[n] - 1]);
        if (!/^class\s*&\s*course$/i.test(type) || !crs) continue;
        if (course && idNorm_(crs) !== idNorm_(course) && idNorm_(crs).indexOf(idNorm_(course)) < 0 && idNorm_(course).indexOf(idNorm_(crs)) < 0) continue;
        hits.push({ row: r + 1, col: INPUT_STATUS_COLS[n], course: crs, from: idStr_(vals[r][INPUT_STATUS_COLS[n] - 1]) });
      }
    }
    if (!course && hits.length > 1) {
      var open = hits.filter(function(h) { return !/^done\b/i.test(h.from); });
      if (open.length === 1) hits = open;
    }
    if (hits.length !== 1) {
      throw new Error(hits.length ? 'More than one Input Data course matches ' + student + ' / ' + invoice + '. Nothing changed.'
        : 'No Input Data row matches ' + student + ' / ' + invoice + '. Nothing changed.');
    }
    var hit = hits[0];
    var cell = sh.getRange(hit.row, hit.col);
    var write = want;
    try {
      var rule = cell.getDataValidation();
      if (rule && rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) {
        var opts = rule.getCriteriaValues()[0] || [];
        for (var k = 0; k < opts.length; k++) if (idNorm_(opts[k]) === idNorm_(want)) write = idStr_(opts[k]);
      }
    } catch (e) { /* no dropdown */ }
    cell.setValue(write);
    SpreadsheetApp.flush();
    return { id: 'Input Data row ' + hit.row,
             detail: student + ' ' + invoice + ': "' + hit.from + '" -> "' + write + '"',
             body: { ok: true, sheet_row: hit.row, from: hit.from, to: write, status_col: hit.col } };
  } finally {
    lock.releaseLock();
  }
};
