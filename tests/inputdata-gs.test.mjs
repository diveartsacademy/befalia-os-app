/* Apps Script Input Data write + 2. STUDENTS mirror.
   Run: node tests/inputdata-gs.test.mjs */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

function sheet(values) {
  const rows = values.map((r) => r.slice());
  const written = [];
  return {
    rows, written,
    getLastRow: () => rows.length,
    getLastColumn: () => Math.max(...rows.map((r) => r.length), 1),
    getMaxRows: () => Math.max(rows.length, 20),
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getDisplayValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const line = rows[r - 1 + i] || [];
            out.push(Array.from({ length: nc }, (_, j) => String(line[c - 1 + j] == null ? '' : line[c - 1 + j])));
          }
          return out;
        },
        setValue(v) {
          while (rows.length < r) rows.push([]);
          rows[r - 1][c - 1] = v;
          written.push([r, c, v]);
        },
        setNote() {},
        clearContent() {},
        protect() { return { setDescription() {}, setWarningOnly() {} }; },
        getDataValidation: () => null,
      };
    },
    getProtections: () => [],
  };
}

const input = [
  ['', '', '', ''],
  ['', '', '', ''],
  ['', '', '', ''],
  ['', '', '', ''],
  ['Payment', 'Invoice No', '', 'Full Name', '', '', '', '', '', 'SERVICE TYPE', 'Status', 'Instructor', 'Item'],
];
while (input.length < 472) input.push([]);
input[471] = ['PAID', 'DAAOCT26-9', '', 'Naomi Wiliady', '', '', '', '', '', 'Class & Course', 'Scheduled, In Progress', 'Befalia', 'MFI J3'];

const students = [
  [], [], [], [],
  ['Status', 'Name', 'Student ID', 'Whatsapp', 'E-mail', 'Date of 1st course', 'INV No.', 'Course', '', '', '', 'Price (IDR)', 'TOTAL INCOME PRICE (IDR)', 'Referal', '', 'Date', 'Location', 'SESSION', 'Cost'],
  ['Not Started yet', 'Naomi Wiliady', '', '', '', '', 'DAAOCT26-9', 'MFI J3', '', '', '', 'Rp2,750,000'],
  ['Not Started yet', 'Ghost Student', '', '', '', '', 'OLD-1', 'Old course', '', '', '', 'Rp1'],
];

const inputSh = sheet(input);
const studSh = sheet(students);
const ctx = vm.createContext({
  console,
  SpreadsheetApp: {
    openById: (id) => ({
      getSheetByName: (n) => {
        if (n === 'Input Data') return inputSh;
        if (n === '2. STUDENTS') return studSh;
        return null;
      },
    }),
    flush() {},
    ProtectionType: { RANGE: 'RANGE' },
    DataValidationCriteria: { VALUE_IN_LIST: 'VALUE_IN_LIST' },
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
  Logger: { log() {} },
});
vm.runInContext('var WRITES_ = {}; var SS_ADMIN = "ADMIN";', ctx);
vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/InputData.gs', import.meta.url), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/MirrorStudents.gs', import.meta.url), 'utf8'), ctx);

const setStatus = vm.runInContext('WRITES_.setInputDataStatus', ctx);
const dry = vm.runInContext('syncStudentsDryRun', ctx);
const now = vm.runInContext('syncStudentsNow', ctx);

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('setInputDataStatus writes column K by invoice + name, not by row number', () => {
  const out = setStatus({ student: 'Naomi Wiliady', invoice_no: 'DAAOCT26-9', course: 'MFI J3', status: 'course done, waiting for certificate' }, 'test');
  assert.equal(out.body.ok, true);
  assert.equal(out.body.sheet_row, 472);
  assert.equal(inputSh.rows[471][10], 'course done, waiting for certificate');
});

t('a missing or ambiguous match writes nothing', () => {
  assert.throws(() => setStatus({ student: 'Nobody', invoice_no: 'DAAOCT26-9', status: 'done' }), /No Input Data row/);
});

t('dry-run reports updates, adds and unmatched rows without writing', () => {
  const before = studSh.written.length;
  const plan = dry();
  assert.equal(studSh.written.length, before);
  assert.ok(plan.updates.some((u) => u.invoice === 'DAAOCT26-9'));
  assert.ok(plan.flags.some((f) => f.student === 'Ghost Student'));
  assert.ok(plan.accounting.some((c) => /Price/.test(c.header)));
});

t('sync writes status and flags unmatched rows, never Price', () => {
  now();
  assert.equal(studSh.rows[5][0], 'course done, waiting for certificate');
  assert.equal(studSh.rows[5][11], 'Rp2,750,000', 'accounting Price is left alone');
  assert.equal(studSh.rows[6][1], 'Ghost Student', 'unmatched row is not deleted');
});

t('blank Input Data status does not erase an existing 2. STUDENTS status', () => {
  inputSh.rows[471][10] = '';
  studSh.rows[5][0] = 'Not Started yet';
  const plan = dry();
  const hit = plan.updates.find((u) => u.invoice === 'DAAOCT26-9');
  assert.equal(!!(hit && hit.changes.some((c) => c.header === 'Status')), false);
  assert.equal(studSh.rows[5][0], 'Not Started yet');
});

t('a second course on the same invoice is appended and does not overwrite the first course', () => {
  const ez = [];
  while (ez.length < 463) ez.push([]);
  ez[0] = input[0]; ez[1] = input[1]; ez[2] = input[2]; ez[3] = input[3]; ez[4] = input[4];
  ez[462] = ['PAID', 'DAASEP26-9', '', 'Ezrah Cohen', '', '', '', '', '', 'Class & Course', '', 'Befalia', 'PADI Mermaid', '', '', '', '', '', 'Class & Course', '', 'Befalia', 'PADI Advanced Mermaid 1D'];
  const ezSh = sheet(ez);
  const dest = [
    [], [], [], [],
    ['Status', 'Name', 'Student ID', 'Whatsapp', 'E-mail', 'Date of 1st course', 'INV No.', 'Course'],
    ['done (certificate issued-if required)', 'Ezrah Cohen', '', '', '', '', 'DAASEP26-9', 'PADI Mermaid'],
  ];
  const destSh = sheet(dest);
  const local = vm.createContext({
    console,
    SpreadsheetApp: {
      openById: (id) => ({ getSheetByName: (n) => n === 'Input Data' ? ezSh : destSh }),
      flush() {},
      ProtectionType: { RANGE: 'RANGE' },
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    Logger: { log() {} },
  });
  vm.runInContext('var WRITES_ = {}; var SS_ADMIN = "ADMIN";', local);
  vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/MirrorStudents.gs', import.meta.url), 'utf8'), local);
  const plan = vm.runInContext('syncStudentsDryRun', local)();
  assert.equal(plan.adds.length, 1);
  assert.equal(plan.adds[0].course, 'PADI Advanced Mermaid 1D');
  assert.equal(destSh.rows[5][7], 'PADI Mermaid');
});

t('a cancelled Input Data course matches the existing row and is not flagged', () => {
  inputSh.rows[471][10] = 'Cancelled - Follow-up lead';
  studSh.rows[5][0] = 'Not Started yet';
  const plan = dry();
  assert.equal(plan.flags.some((f) => f.invoice === 'DAAOCT26-9'), false);
  const hit = plan.updates.find((u) => u.invoice === 'DAAOCT26-9');
  assert.equal(!!(hit && hit.changes.some((c) => c.header === 'Status')), false);
  assert.equal(studSh.rows[5][0], 'Not Started yet');
});

t('a dest status already in the same bucket is not rewritten', () => {
  inputSh.rows[471][10] = 'DONE (certificate issued-if required)';
  studSh.rows[5][0] = 'done (certificate issued-if required)';
  const plan = dry();
  const hit = plan.updates.find((u) => u.invoice === 'DAAOCT26-9');
  assert.equal(!!(hit && hit.changes.some((c) => c.header === 'Status')), false);
});

t('a dropdown that rejects the status skips that cell and the run continues', () => {
  const destSh = sheet([
    [], [], [], [],
    ['Status', 'Name', 'Student ID', 'Whatsapp', 'E-mail', 'Date of 1st course', 'INV No.', 'Course'],
    ['Not Started yet', 'Naomi Wiliady', '', '', '', '', 'DAAOCT26-9', 'MFI J3'],
  ]);
  const baseGet = destSh.getRange.bind(destSh);
  destSh.getRange = (r, c, nr, nc) => {
    const range = baseGet(r, c, nr, nc);
    range.getDataValidation = () => c === 1 ? {
      getCriteriaType: () => 'VALUE_IN_LIST',
      getCriteriaValues: () => [['In Progress', 'Not Passed', 'Not Started yet']],
    } : null;
    const set = range.setValue.bind(range);
    range.setValue = (v) => {
      if (c === 1 && !['In Progress', 'Not Passed', 'Not Started yet'].includes(v)) throw new Error('validation');
      set(v);
    };
    return range;
  };
  inputSh.rows[471][10] = 'DONE (certificate issued-if required)';
  const local = vm.createContext({
    console,
    SpreadsheetApp: {
      openById: () => ({ getSheetByName: (n) => n === 'Input Data' ? inputSh : destSh }),
      flush() {},
      ProtectionType: { RANGE: 'RANGE' },
      DataValidationCriteria: { VALUE_IN_LIST: 'VALUE_IN_LIST' },
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    Logger: { log() {} },
  });
  vm.runInContext('var SS_ADMIN = "ADMIN";', local);
  vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/MirrorStudents.gs', import.meta.url), 'utf8'), local);
  const plan = vm.runInContext('syncStudentsDryRun', local)();
  assert.ok(plan.skipped.some((s) => /validation rejects/.test(s.reason)));
  assert.match(plan.summary, /skipped \(validation\/unknown\)/);
  const applied = vm.runInContext('syncStudentsNow', local)();
  assert.equal(destSh.rows[5][0], 'Not Started yet');
  assert.equal(applied.failures.length, 0);
});

t('installStudentsMirror leaves one trigger when run twice', () => {
  const triggers = [];
  const local = vm.createContext({
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (name) => ({ timeBased: () => ({ everyMinutes: () => ({ create() { const t = { getHandlerFunction: () => name }; triggers.push(t); return t; } }) }) }),
    },
  });
  vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/MirrorStudents.gs', import.meta.url), 'utf8'), local);
  vm.runInContext('installStudentsMirror', local)();
  vm.runInContext('installStudentsMirror', local)();
  assert.equal(triggers.length, 1);
  assert.equal(triggers[0].getHandlerFunction(), 'syncStudentsNow');
});

t('a lone spelling drift on invoice + name still matches, a second course does not', () => {
  const ez = [];
  while (ez.length < 463) ez.push([]);
  ez[4] = input[4];
  ez[462] = ['PAID', 'DAASEP26-9', '', 'Ezrah Cohen', '', '', '', '', '', 'Class & Course', 'DONE', 'Befalia', 'Mermaid Course - Adult - Advanced Open Water - PADI Advanced Mermaid 1D'];
  const ezSh = sheet(ez);
  const destSh = sheet([
    [], [], [], [],
    ['Status', 'Name', 'Student ID', 'Whatsapp', 'E-mail', 'Date of 1st course', 'INV No.', 'Course'],
    ['COMPLETED', 'Ezrah Cohen', '', '', '', '', 'DAASEP26-9', 'Mermaid Course - Adult - Avanced Open Water - PADI Advanced Mermaid 1D'],
  ]);
  const local = vm.createContext({
    console,
    SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => n === 'Input Data' ? ezSh : destSh }), flush() {}, ProtectionType: { RANGE: 'RANGE' } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    Logger: { log() {} },
  });
  vm.runInContext('var SS_ADMIN = "ADMIN";', local);
  vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/MirrorStudents.gs', import.meta.url), 'utf8'), local);
  const plan = vm.runInContext('syncStudentsDryRun', local)();
  assert.equal(plan.adds.length, 0);
  assert.equal(plan.flags.length, 0);
  assert.equal(destSh.rows[5][7], 'Mermaid Course - Adult - Avanced Open Water - PADI Advanced Mermaid 1D');
});

function localMirror(inputRows, destRows) {
  const inputSh = sheet(inputRows);
  const destSh = sheet(destRows);
  const local = vm.createContext({
    console,
    SpreadsheetApp: {
      openById: () => ({ getSheetByName: (n) => n === 'Input Data' ? inputSh : destSh }),
      flush() {},
      ProtectionType: { RANGE: 'RANGE' },
      DataValidationCriteria: { VALUE_IN_LIST: 'VALUE_IN_LIST' },
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    Logger: { log() {} },
  });
  vm.runInContext('var SS_ADMIN = "ADMIN";', local);
  vm.runInContext(fs.readFileSync(new URL('../apps-script/daa-instructor/MirrorStudents.gs', import.meta.url), 'utf8'), local);
  return { inputSh, destSh, dry: vm.runInContext('syncStudentsDryRun', local), dups: vm.runInContext('listMirrorDuplicates', local) };
}
function inputBook(rows) {
  const book = [[], [], [], [], ['Payment', 'Invoice No', '', 'Full Name', '', '', '', '', '', 'SERVICE TYPE', 'Status', 'Instructor', 'Item']];
  rows.forEach((r) => { while (book.length < r.row - 1) book.push([]); book[r.row - 1] = r.cells; });
  return book;
}
const destHead = [[], [], [], [], ['Status', 'Name', 'Student ID', 'Whatsapp', 'E-mail', 'Date of 1st course', 'INV No.', 'Course']];

t('invoice ID matches even when the dest name differs', () => {
  const m = localMirror(
    inputBook([{ row: 460, cells: ['PAID', 'DAASEP26-4', '', 'Swastika Exodian Florentina', '', '', '', '', '', 'Class & Course', 'Scheduled, In Progress', 'Befalia', 'PADI Mermaid Instructor'] }]),
    destHead.concat([['Not Started yet', 'Swastika Exodia Florentina', '', '', '', '', 'DAASEP26-4', 'PADI Mermaid Instructor']]),
  );
  const plan = m.dry();
  assert.equal(plan.adds.length, 0);
  assert.equal(plan.flags.length, 0);
  assert.ok(plan.updates.some((u) => u.row === 6 && u.changes.some((c) => c.header === 'Status' && c.to === 'In Progress')));
});

t('a shorter dest name matches the same invoice and is listed as a duplicate when both rows exist', () => {
  const m = localMirror(
    inputBook([{ row: 466, cells: ['PAID', 'DAAOCT26-3', '', 'Delphine Putri Oka', '', '', '', '', '', 'Class & Course', 'DONE', 'Befalia', 'Regular Training'] }]),
    destHead.concat([
      ['done (certificate issued-if required)', 'Delphine', '', '', '', '', 'DAAOCT26-3', 'Regular Training'],
      ['COMPLETED', 'Delphine Putri Oka', '', '', '', '', 'DAAOCT26-3', 'Regular Training'],
    ]),
  );
  const plan = m.dry();
  assert.equal(plan.adds.length, 0);
  const dups = m.dups();
  assert.equal(dups.duplicates.length, 1);
  assert.equal(dups.duplicates[0].rows.length, 2);
  assert.match(dups.summary, /not deleted/);
  assert.equal(plan.duplicates.length, 1);
  assert.equal(plan.flags.length, 0);
});

t('Anik matches Holly when the invoice ID matches', () => {
  const m = localMirror(
    inputBook([{ row: 470, cells: ['PAID', 'DAAOCT26-7', 'Anik - Bali Kids Party', 'Holly Sian Truszkowska', '', '', '', '', '', 'Talent', 'Scheduled, In Progress', 'Befaliaa@gmail.com', 'Mermaid Birthday Party'] }]),
    destHead.concat([['done (certificate issued-if required)', 'Anik - Bali Kids Party', '', '', '', '', 'DAAOCT26-7', 'Mermaid Birthday Party']]),
  );
  const plan = m.dry();
  assert.equal(plan.adds.length, 0);
  assert.equal(plan.flags.length, 0);
});

t('a completed dest status is not downgraded', () => {
  const m = localMirror(
    inputBook([{ row: 448, cells: ['PAID', 'DAAJUN26-26', '', 'Laura Elizabeth Fitzallen', '', '', '', '', '', 'Class & Course', 'Scheduled, In Progress', 'Befalia', 'Advanced Mermaid 2D'] }]),
    destHead.concat([['done (certificate issued-if required)', 'Laura Elizabeth Fitzallen', '', '', '', '', 'DAAJUN26-26', 'Advanced Mermaid 2D']]),
  );
  const plan = m.dry();
  assert.equal(plan.downgrades.length, 1);
  assert.equal(plan.updates.some((u) => u.changes.some((c) => c.header === 'Status')), false);
  assert.match(plan.summary, /downgrades blocked: 1/);
});

t('a photoshoot dest row is not flagged when Input Data has that service', () => {
  const m = localMirror(
    inputBook([{ row: 420, cells: ['PAID', 'DAAMAY26-5', '', 'Katie Mcdermott', '', '', '', '', '', 'Aquarium Experience', 'DONE', 'Befalia', 'Aquarium Performance'] }]),
    destHead.concat([['COMPLETED', 'Katie Mcdermott', '', '', '', '', 'DAAMAY26-5', 'Aquarium Performance']]),
  );
  const plan = m.dry();
  assert.equal(plan.flags.length, 0);
  assert.equal(plan.adds.length, 0);
});

t('legacy Input Data rows 75-105 are not matched and their dest rows are not flagged', () => {
  const rows = inputBook([{ row: 80, cells: ['PAID', '75', '', 'Waameeka Samuel', '', '', '', '', '', 'Class & Course', 'DONE', '', 'PADI Mermaid'] }]);
  const m = localMirror(rows, destHead.concat([['COMPLETED', 'Waameeka Samuel', '', '', '', '', '75', 'PADI Mermaid']]));
  const plan = m.dry();
  assert.equal(plan.source, 0);
  assert.equal(plan.flags.length, 0);
  assert.equal(plan.adds.length, 0);
});

t('Course Done - Waiting for Certificate does not map to COMPLETED', () => {
  const m = localMirror(
    inputBook([{ row: 456, cells: ['PAID', 'DAAAUG26-4', '', 'Ching Chien', '', '', '', '', '', 'Class & Course', 'Course Done - Waiting for Certificate', 'Befalia', 'Zero to Hero'] }]),
    destHead.concat([['Not Started yet', 'Ching Chien', '', '', '', '', 'DAAAUG26-4', 'Zero to Hero']]),
  );
  const plan = m.dry();
  const hit = plan.updates.find((u) => u.invoice === 'DAAAUG26-4');
  assert.ok(hit.changes.some((c) => c.header === 'Status' && c.to === 'course done, waiting for certificate'));
  assert.equal(hit.changes.some((c) => c.to === 'COMPLETED'), false);
});

t('dry-run summary lists counts and the first changes', () => {
  const plan = dry();
  assert.equal(plan.dry, true);
  assert.match(plan.summary, /updates \d+/);
  assert.match(plan.summary, /skipped \(validation\/unknown\)/);
});

console.log('\n' + n + ' passed');
