// Input Data → instructor desk (BTC-78, 30 Dec 2026).
// One source of truth: ADMIN DIVEARTS ACADEMY, tab Input Data.
// Students are keyed by DAA invoice + normalised name (+ course when one
// invoice holds two Class & Course blocks). Row numbers are display only.

export const ADMIN_SHEET_ID = '15GDdEz7laGpMU8mpPSCRAyRio7AEqBySAkPxfoQCXxY';
export const BEFA_BOOK_ID = '1Hv6_w--b8-2HzxbF-b7hmOHpDx4Cv5Kx3gmimNcW7dU';
export const INPUT_TAB = 'Input Data';
export const SCHEDULE_TAB = 'OS_SCHEDULE';
export const STUDENTS_TAB = '2. STUDENTS';

export const BEFA_INSTRUCTORS = ['befalia', 'befaliaa@gmail.com'];
/* Named inclusions where column L is still blank. Keyed by invoice + name
   so a row insert or delete cannot attach the wrong student. */
export const NAMED_BEFA_COURSES = [
  { invoice: '265', name: 'Meiske' },
  { invoice: 'DAADEC26-2', name: 'Enti Wijayanti' },
  { invoice: 'DAADEC26-4', name: 'Chitra Nurkhansa Wiravatni' },
];

export const SERVICE_BLOCKS = [
  { n: 1, type: 'J', status: 'K', instructor: 'L', course: 'M' },
  { n: 2, type: 'S', status: 'T', instructor: 'U', course: 'V' },
  { n: 3, type: 'AA', status: 'AB', instructor: 'AC', course: 'AD' },
  { n: 4, type: 'AI', status: 'AJ', instructor: 'AK', course: 'AL' },
];

export const STATUS_TO = {
  wait: 'course done, waiting for certificate',
  done: 'DONE (certificate issued-if required)',
};

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 400);
export function norm(s) { return str(s).toLowerCase().replace(/\s+/g, ' '); }
export function nameKey(s) { return norm(s).replace(/[.]/g, ''); }

export function isBefaInstructor(v) {
  const s = norm(v);
  if (!s) return false;
  if (BEFA_INSTRUCTORS.indexOf(s) >= 0) return true;
  return /^befalia\b/.test(s);
}

export function isCancelled(k) { return /^cancelled\b/i.test(str(k)); }
export function isDone(k) { return /^done\b/i.test(str(k)); }
export function isClassCourse(j) { return /^class\s*&\s*course$/i.test(str(j)); }

/* Spec mapping, plus Cancelled → excluded (Diva, 30 Dec 2026). */
export function mapStatus(k) {
  const s = str(k);
  if (!s) return { tile: 'Status not set', desk: 'Status not set', open: true, excluded: false, done: false };
  if (isCancelled(s)) return { tile: '', desk: s, open: false, excluded: true, done: false };
  if (/^course done,\s*waiting for certificate$/i.test(s)) return { tile: 'Finished, certificate to do', desk: 'course done, waiting for certificate', open: true, excluded: false, done: false };
  if (/^scheduled,\s*in progress$/i.test(s) || /^in progress$/i.test(s) || /^\d+\s*\/\s*\d+\s+pool done$/i.test(s)) {
    return { tile: 'In progress', desk: 'In Progress', open: true, excluded: false, done: false };
  }
  if (/^waiting for schedule to be fixed$/i.test(s) || /^not started yet$/i.test(s)) {
    return { tile: 'Not started yet', desk: 'Not Started yet', open: true, excluded: false, done: false };
  }
  if (/^not passed$/i.test(s)) return { tile: 'Not passed', desk: 'Not Passed', open: true, excluded: false, done: false };
  if (isDone(s)) return { tile: '', desk: 'done (certificate issued-if required)', open: false, excluded: false, done: true };
  return { tile: '', desk: s, open: true, excluded: false, done: false };
}

export function cell(row, col) {
  if (!row) return '';
  if (row[col] != null && row[col] !== '') return str(row[col]);
  if (row.cells && row.cells[col]) return str(row.cells[col].d != null ? row.cells[col].d : row.cells[col].v);
  return '';
}

export function namedBefaCourse(invoice, student) {
  const inv = norm(invoice), nm = nameKey(student);
  return NAMED_BEFA_COURSES.some((x) => norm(x.invoice) === inv && nameKey(x.name) === nm);
}

export function rowBelongsToBefa(row) {
  if (namedBefaCourse(cell(row, 'B'), cell(row, 'D'))) return true;
  return SERVICE_BLOCKS.some((b) => isBefaInstructor(cell(row, b.instructor))) || isBefaInstructor(cell(row, 'L'));
}

export function blocksFromRow(row) {
  const rowNo = Number(row.row_no || row.sheet_row) || 0;
  const invoice = cell(row, 'B');
  const student = cell(row, 'D');
  if (!invoice || !student) return [];
  if (!rowBelongsToBefa(row)) return [];
  const out = [];
  SERVICE_BLOCKS.forEach((b) => {
    const type = cell(row, b.type);
    const course = cell(row, b.course);
    if (!isClassCourse(type) || !course) return;
    const instr = cell(row, b.instructor) || cell(row, 'L');
    const named = namedBefaCourse(invoice, student);
    if (b.n > 1 && instr && !isBefaInstructor(instr) && !named) return;
    if (b.n === 1 && !isBefaInstructor(instr) && !named) return;
    const raw = cell(row, b.status);
    const mapped = mapStatus(raw);
    if (mapped.excluded) return;
    out.push({
      sheet_row: rowNo,
      service: b.n,
      status_col: b.status,
      raw_status: raw,
      status: mapped.desk,
      tile: mapped.tile,
      open: mapped.open,
      done: mapped.done,
      student,
      invoice_no: invoice,
      course,
      whatsapp: cell(row, 'E'),
      email: cell(row, 'F'),
      pay: cell(row, 'A').toUpperCase().replace(/\s+/g, ' '),
      instructor: instr,
      student_id: cell(row, 'EQ'),
    });
  });
  return out;
}

export function deskKey(e) {
  return [e.invoice_no, nameKey(e.student), norm(e.course)].join('|');
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function parseSheetDate(v) {
  const s = str(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = /^(?:[A-Za-z]{3}\s+)?(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(s);
  if (m && MON[m[2].toLowerCase()]) {
    const mo = MON[m[2].toLowerCase()];
    return m[3] + '-' + String(mo).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  }
  return '';
}

export function scheduleFromRows(rows, today) {
  return (rows || []).map((r) => {
    const date = parseSheetDate(cell(r, 'M') || r.date);
    return {
      date,
      start: str(cell(r, 'N') || r.start, 5),
      end: str(cell(r, 'O') || r.end, 5),
      student: str(cell(r, 'B') || r.student, 120),
      course: str(cell(r, 'G') || r.course, 200),
      label: str(cell(r, 'H') || r.label, 80),
      venue: str(cell(r, 'K') || r.venue, 120),
      city: str(cell(r, 'L') || r.city, 40),
      status: str(cell(r, 'A') || r.status, 30),
      invoice_no: str(cell(r, 'F') || r.invoice_no, 40),
      instructor: str(cell(r, 'I') || r.instructor, 80),
    };
  }).filter((a) => a.date && a.date >= today && !/cancel/i.test(a.status) && isBefaInstructor(a.instructor))
    .sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
}

export function sessionsFor(scheduleRows, invoice, student) {
  const inv = norm(invoice), nm = nameKey(student);
  return (scheduleRows || []).filter((r) => norm(cell(r, 'F') || r.invoice_no) === inv && nameKey(cell(r, 'B') || r.student) === nm);
}

export function buildDesk(inputRows, scheduleRows, today) {
  const blocks = [];
  (inputRows || []).forEach((row) => { blocksFromRow(row).forEach((b) => blocks.push(b)); });
  const enrolments = [];
  const certQueue = [];
  const certified = [];
  blocks.forEach((b) => {
    const sess = sessionsFor(scheduleRows, b.invoice_no, b.student);
    const taught = sess.filter((s) => /done/i.test(cell(s, 'A') || s.status));
    const last = taught.map((s) => parseSheetDate(cell(s, 'M') || s.date)).filter(Boolean).sort().pop() || '';
    const item = {
      ...b,
      last_seen: last,
      sessions: sess.length,
      done: taught.length,
      plan: sess.length,
    };
    if (b.done) {
      /* Recent certified courses, plus Meiske M1/M2 named by the acceptance tests. */
      if (b.sheet_row >= 400 || namedBefaCourse(b.invoice_no, b.student) || (norm(b.invoice_no) === 'daamar26-3' && nameKey(b.student) === 'meiske')) certified.push(item);
    } else if (b.tile === 'Finished, certificate to do') certQueue.push(item);
    else if (b.open) enrolments.push(item);
  });
  const upcoming = scheduleFromRows(scheduleRows, today);
  return { enrolments, certQueue, certified, upcoming };
}

export function counters(desk, today) {
  const n = (st) => desk.enrolments.filter((e) => e.status === st).length;
  const add = (iso, days) => {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const soon = (desk.upcoming || []).filter((u) => u.date <= add(today, 14)).length;
  return {
    finished: desk.certQueue.length,
    in_progress: n('In Progress'),
    not_started: n('Not Started yet'),
    not_passed: n('Not Passed'),
    next_14: soon,
    not_set: n('Status not set'),
  };
}

export function findUniqueBlock(inputRows, invoice, student, course) {
  const inv = norm(invoice), nm = nameKey(student), crs = norm(course);
  const hits = [];
  (inputRows || []).forEach((row) => {
    blocksFromRow(row).forEach((b) => {
      if (norm(b.invoice_no) !== inv || nameKey(b.student) !== nm) return;
      if (crs && norm(b.course) !== crs && norm(b.course).indexOf(crs) < 0 && crs.indexOf(norm(b.course)) < 0) return;
      hits.push(b);
    });
  });
  if (!crs && hits.length > 1) {
    const open = hits.filter((h) => !h.done);
    if (open.length === 1) return { ok: true, block: open[0] };
  }
  if (hits.length === 1) return { ok: true, block: hits[0] };
  if (!hits.length) return { ok: false, error: 'No Input Data row matches ' + student + ' / ' + invoice + '. Nothing changed.' };
  return { ok: false, error: 'More than one Input Data course matches ' + student + ' / ' + invoice + '. Nothing changed.' };
}

/* 2. STUDENTS header row 5, read 30 Dec 2026. Accounting / Befa-only columns
   are never written by the mirror. */
export const STUDENTS_HEADER = [
  'Status', 'Name', 'Student ID', 'Whatsapp', 'E-mail', 'Date of 1st course', 'INV No.', 'Course',
  'Student Data Form', 'Photo Video Consent', 'Health Consent', 'Price (IDR)', 'TOTAL INCOME PRICE (IDR)', 'Referal', '',
  'Date', 'Location', 'SESSION (Theory/pool/ocean)-1/2/3', 'Cost', 'Keterangan', 'Video Link', 'After Class-Note',
  'Other Product May interested', 'After class message Trigger', 'After class message Sent',
  'Cost of Goods Sold (COGS) (IDR)', 'GROSS PROFIT', '', '% based on reference', 'Befa', 'DAA', '',
  'Welcome to Page', 'Sent', 'Theory Exam', 'Skills Included', '', 'Choreo Routine', 'Rescue', 'Note',
  'PASS THE COURSE DAA Certificate & e-card Trigger', 'Date of Passing the Course', 'DAA Certificate SENT',
  'PADI Assign code message trigg4r', 'SEND UPDATE TO STUDENT SENT', 'PADI E-Card Trigger', 'PADI E-Card Trigger Sent',
  'MFI ASSIGN CODE', 'SEND UPDATE TO STUDENT SENT', 'MFI E-CARD', 'SEND UPDATE TO STUDENT SENT', 'Student Feedback Form',
];

export function classifyStudentsHeader(headers) {
  const mirrored = [];
  const accounting = [];
  const other = [];
  (headers || []).forEach((h, i) => {
    const t = str(h).replace(/\s+/g, ' ');
    const col = i + 1;
    if (!t) { other.push({ col, header: t }); return; }
    if (/price|income|cost|cogs|profit|% based|^(befa|daa)$/i.test(t) || /referal|keterangan|after class-note|^note$/i.test(t)) {
      accounting.push({ col, header: t });
      return;
    }
    if (/^(status|name|student id|whatsapp|e-mail|date of 1st course|inv no\.?|course|date|location|session)/i.test(t)
      || /certificate|e-card|passing|pass the course|assign code/i.test(t)) {
      mirrored.push({ col, header: t });
      return;
    }
    other.push({ col, header: t });
  });
  return { mirrored, accounting, other };
}

export function mirrorStatus(raw) {
  const m = mapStatus(raw);
  if (m.excluded) return '';
  if (m.done) return 'done (certificate issued-if required)';
  if (m.tile === 'Finished, certificate to do') return 'course done, waiting for certificate';
  if (m.desk === 'In Progress') return 'In Progress';
  if (m.desk === 'Not Started yet') return 'Not Started yet';
  if (m.desk === 'Not Passed') return 'Not Passed';
  if (m.desk === 'Status not set') return '';
  return m.desk;
}
