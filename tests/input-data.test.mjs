/* Input Data desk mapping and BTC-78 acceptance cases.
   Run: node tests/input-data.test.mjs */
import assert from 'node:assert/strict';
import {
  buildDesk, counters, mapStatus, findUniqueBlock, classifyStudentsHeader,
  STUDENTS_HEADER, parseSheetDate,
} from '../api/_input-data.js';

const today = '2026-12-30';
const row = (n, o) => ({ row_no: n, A: 'PAID', J: 'Class & Course', L: 'Befalia', ...o });

const INPUT = [
  row(270, { B: '265', D: 'Meiske', K: 'DONE (certificate issued-if required)', L: '', M: 'M1 (Advanced Mermaid) - MFI' }),
  row(392, { B: 'DAADEC25-3', D: 'Teneille Douglas', K: 'Scheduled, In Progress', M: 'Elite Performance' }),
  row(402, { B: 'DAAJAN26-1', D: 'Viola', K: '2/3 Pool done', M: 'PADI Mermaid' }),
  row(416, { B: 'DAAMar26-3', D: 'Meiske', K: 'DONE (certificate issued-if required)', M: 'MFI M2 (Master Mermaid)' }),
  row(436, { B: 'DAAMAY26-14', D: 'Michaella Neyssa', K: 'DONE (certificate issued-if required)', M: 'PADI Mermaid' }),
  row(447, { B: 'DAAJUN26-25', D: 'Violet', K: 'Scheduled, In Progress', M: 'PADI Basic Mermaid' }),
  row(448, { B: 'DAAJUN26-26', D: 'Laura Elizabeth Fitzallen', K: 'Scheduled, In Progress', M: 'PADI Advanced Mermaid 2D' }),
  row(450, { B: 'DAAJUN26-9', D: 'Samruddhi Devalekar', K: '', M: 'PADI Mermaid Instructor + EFR (Bundle)',
    S: 'Class & Course', T: 'Waiting for Payment', V: 'PADI Advanced Mermaid 2D',
    AA: 'Class & Course', AB: 'Done', AD: 'PADI Instructor (Zero to Hero)' }),
  row(452, { B: 'DAAJUL26-5', D: 'Naomi Wiliady', K: 'DONE (certificate issued-if required)', M: 'MFI J2 (Mermaid Pioneers)' }),
  row(454, { B: 'DAAAUG26-2', D: 'Benazir Amriza Dini', K: 'Scheduled, In Progress', M: 'Freediving AIDA 2' }),
  row(455, { B: 'DAAAUG26-3', D: 'Daria Dmitrievna Bokova.', K: 'Waiting for Schedule to be fixed', M: 'Zero to Hero' }),
  row(456, { B: 'DAAAUG26-4', D: 'Ching Chien', K: 'Waiting for Schedule to be fixed', M: 'Underwater Dance Course - Adult - PADI Instructor (Zero to Hero)' }),
  row(460, { B: 'DAASEP26-4', D: 'Swastika Exodian Florentina', K: 'Scheduled, In Progress', M: 'PADI Mermaid Instructor + EFR (Bundle)' }),
  row(462, { B: 'DAASEP26-7', D: 'Emily Wiliady', K: 'Waiting for Schedule to be fixed', M: 'MFI J1' }),
  row(463, { B: 'DAASEP26-9', D: 'Ezrah Cohen', K: '', M: 'PADI Mermaid', S: 'Class & Course', T: '', U: 'Befalia', V: 'PADI Advanced Mermaid 1D' }),
  row(464, { B: 'DAAOCT26-1', D: 'Nova ria Wulandari', K: '', M: 'PADI Mermaid Instructor' }),
  row(465, { B: 'DAAOCT26-2', D: 'Meiske Demitria Wahju', K: '', L: 'Befaliaa@gmail.com', M: 'Regular Training 1x' }),
  row(467, { B: 'DAAOCT26-4', D: 'Michaella Neyssa', K: '', L: 'Befaliaa@gmail.com', M: 'Private coaching' }),
  row(468, { B: 'DAAOCT26-5', D: 'Delphine Putri Oka', K: '', L: 'Befaliaa@gmail.com', M: 'Competition Preparation' }),
  row(469, { B: 'DAAOCT26-6', D: 'Delphine Putri Oka', K: 'Scheduled, In Progress', L: 'Befaliaa@gmail.com', M: 'PADI Advanced Mermaid 1D' }),
  row(470, { B: 'DAAOCT26-7', D: 'Holly', J: 'Talent', K: 'Scheduled, In Progress', L: 'Befaliaa@gmail.com', M: 'Birthday Party' }),
  row(471, { B: 'DAAOCT26-8', D: 'Emily Wiliady', K: 'Scheduled, In Progress', M: 'MFI J2' }),
  row(472, { B: 'DAAOCT26-9', D: 'Naomi Wiliady', K: 'Scheduled, In Progress', M: 'Mermaid Course - Kids - MFI J3 (Mermaid Star)' }),
  row(473, { B: 'DAAOCT26-10', D: 'Meiske Demitria Wahju', K: '', L: 'Befaliaa@gmail.com', M: 'UW Dance Trial' }),
  row(474, { B: 'DAADEC26-1', D: "Dannie O'Brien", K: 'Waiting for Schedule to be fixed', L: 'Befalia', M: 'PADI Mermaid + Advanced Bundle',
    S: 'Class & Course', T: 'Waiting for Schedule to be fixed', V: 'Freedive Open Water - AIDA 2' }),
  row(475, { B: 'DAADEC26-2', D: 'Enti Wijayanti', K: 'Waiting for Schedule to be fixed', L: '', M: 'PADI Beginner Dance' }),
  row(476, { B: 'DAADEC26-3', D: 'Herawati Serlianna', K: 'Cancelled - Follow-up lead', L: '', M: 'PADI Mermaid Instructor' }),
  row(477, { B: 'DAADEC26-4', D: 'Chitra Nurkhansa Wiravatni', K: 'Waiting for Schedule to be fixed', L: '', M: 'MFI D1 Beginner' }),
  row(419, { B: 'DAAMar26-6', D: 'Vanessa Jane Revilla', K: 'DONE (certificate issued-if required)', M: 'PADI Mermaid' }),
];

const SCHED = [
  { row_no: 51, A: 'scheduled', B: 'Swastika Exodian Florentina', F: 'DAASEP26-4', I: 'Befalia Aisarahmadani', M: 'Sat 2 Jan 2027', N: '09:00', O: '17:00', G: 'MI+EFR', H: 'Pool 1 of 3' },
  { row_no: 52, A: 'scheduled', B: 'Swastika Exodian Florentina', F: 'DAASEP26-4', I: 'Befalia Aisarahmadani', M: 'Sun 3 Jan 2027', N: '09:00', O: '17:00', G: 'MI+EFR', H: 'Pool 2 of 3' },
  { row_no: 53, A: 'scheduled', B: 'Swastika Exodian Florentina', F: 'DAASEP26-4', I: 'Befalia Aisarahmadani', M: 'Sat 9 Jan 2027', N: '09:00', O: '17:00', G: 'MI+EFR', H: 'Pool 3 of 3' },
  { row_no: 54, A: 'scheduled', B: 'Swastika Exodian Florentina', F: 'DAASEP26-4', I: 'Befalia Aisarahmadani', M: 'Sun 10 Jan 2027', N: '09:00', O: '17:00', G: 'MI+EFR', H: 'Open water 1 of 1' },
];

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('status mapping follows Input Data K, including Cancelled excluded', () => {
  assert.equal(mapStatus('Scheduled, In Progress').desk, 'In Progress');
  assert.equal(mapStatus('2/3 Pool done').tile, 'In progress');
  assert.equal(mapStatus('Waiting for Schedule to be fixed').desk, 'Not Started yet');
  assert.equal(mapStatus('').desk, 'Status not set');
  assert.equal(mapStatus('DONE (certificate issued-if required)').done, true);
  assert.equal(mapStatus('Cancelled - Follow-up lead').excluded, true);
  assert.equal(mapStatus('course done, waiting for certificate').tile, 'Finished, certificate to do');
});

t('Naomi J3 is Input Data row 472, DAAOCT26-9, In progress; J2 is not in the cert queue', () => {
  const d = buildDesk(INPUT, SCHED, today);
  const j3 = d.enrolments.find((e) => e.invoice_no === 'DAAOCT26-9');
  assert.ok(j3);
  assert.equal(j3.sheet_row, 472);
  assert.equal(j3.student, 'Naomi Wiliady');
  assert.match(j3.course, /J3/);
  assert.equal(j3.status, 'In Progress');
  assert.equal(d.certQueue.some((e) => e.invoice_no === 'DAAJUL26-5'), false);
  assert.equal([].concat(d.enrolments, d.certQueue, d.certified).some((e) => e.sheet_row === 158), false);
});

t('Ching is Input Data row 456, DAAAUG26-4, Not started yet', () => {
  const d = buildDesk(INPUT, SCHED, today);
  const c = d.enrolments.find((e) => e.invoice_no === 'DAAAUG26-4');
  assert.equal(c.sheet_row, 456);
  assert.equal(c.status, 'Not Started yet');
  assert.equal(d.enrolments.some((e) => e.sheet_row === 172), false);
});

t('Meiske M1 and M2 are certified by invoice + name; Tika is in progress with 2-10 Jan classes', () => {
  const d = buildDesk(INPUT, SCHED, today);
  assert.ok(d.certified.find((e) => e.invoice_no === '265' && e.student === 'Meiske' && /M1/.test(e.course)));
  assert.ok(d.certified.find((e) => e.invoice_no === 'DAAMar26-3' && /Meiske/.test(e.student)));
  const tika = d.enrolments.find((e) => e.invoice_no === 'DAASEP26-4');
  assert.equal(tika.status, 'In Progress');
  assert.deepEqual(d.upcoming.map((u) => u.date), ['2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10']);
});

t('counters after Diva decisions: cancelled excluded, Dannie/Enti/Chitra included', () => {
  const d = buildDesk(INPUT, SCHED, today);
  const c = counters(d, today);
  /* K-only spec tiles plus extra Class & Course services that are still open. */
  assert.equal(c.finished, 0);
  assert.equal(c.in_progress, 9);
  assert.equal(c.not_started, 7); /* Daria, Ching, Emily J1, Dannie x2, Enti, Chitra */
  assert.equal(c.not_passed, 0);
  assert.equal(c.next_14, 4);
  assert.equal(c.not_set, 8); /* original 7 minus Tika plus Meiske 473, plus Ezrah service 2 */
  assert.equal(d.enrolments.some((e) => e.invoice_no === 'DAADEC26-3'), false, 'Herawati cancelled is excluded');
  assert.ok(d.enrolments.find((e) => e.invoice_no === 'DAADEC26-1' && e.service === 1));
  assert.ok(d.enrolments.find((e) => /Enti/.test(e.student)));
  assert.ok(d.enrolments.find((e) => /Chitra/.test(e.student)));
  assert.equal(d.enrolments.some((e) => e.student === 'Holly'), false);
});

t('writes find a unique course by invoice + name, never by row number', () => {
  const one = findUniqueBlock(INPUT, 'DAAOCT26-9', 'Naomi Wiliady', 'Mermaid Course - Kids - MFI J3 (Mermaid Star)');
  assert.equal(one.ok, true);
  assert.equal(one.block.sheet_row, 472);
  const miss = findUniqueBlock(INPUT, 'DAAOCT26-9', 'Someone Else', '');
  assert.equal(miss.ok, false);
});

t('2. STUDENTS accounting columns are identified from the header and not treated as mirrored', () => {
  const c = classifyStudentsHeader(STUDENTS_HEADER);
  const acc = c.accounting.map((x) => x.header);
  assert.ok(acc.some((h) => /Price \(IDR\)/.test(h)));
  assert.ok(acc.some((h) => /TOTAL INCOME/.test(h)));
  assert.ok(acc.some((h) => /^Cost$/.test(h)));
  assert.ok(acc.some((h) => /COGS/.test(h)));
  assert.ok(acc.some((h) => /GROSS PROFIT/.test(h)));
  assert.ok(acc.some((h) => /% based/.test(h)));
  assert.ok(c.mirrored.some((x) => x.header === 'Status'));
  assert.ok(c.mirrored.some((x) => /INV No/.test(x.header)));
});

t('named Befa courses stay included when the sheet row number shifts', () => {
  const shifted = INPUT.map((r) => r.row_no === 270 || r.row_no === 475 || r.row_no === 477 ? { ...r, row_no: r.row_no + 20 } : r);
  const d = buildDesk(shifted, SCHED, today);
  assert.ok(d.certified.find((e) => e.invoice_no === '265' && e.student === 'Meiske'));
  assert.ok(d.enrolments.find((e) => e.invoice_no === 'DAADEC26-2' && /Enti/.test(e.student)));
  assert.ok(d.enrolments.find((e) => e.invoice_no === 'DAADEC26-4' && /Chitra/.test(e.student)));
});

t('schedule dates like Sat 2 Jan 2027 parse to ISO', () => {
  assert.equal(parseSheetDate('Sat 2 Jan 2027'), '2027-01-02');
});

console.log('\n' + n + ' passed');
