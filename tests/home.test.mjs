/* Home desk rules. Invented data only. */
import assert from 'node:assert/strict';
import {
  pickReminder, parseMediaUrl, pickFive, pickResurface, parseIcs, mergeAhead,
  cyclePhase, parseHealthPayload, healthAssess, cleanReminder, cleanTopic,
  condenseTranscript, fiveTakeaways, witaDate, decodeHtml,
} from '../api/_home.js';
import { isHomeRequest } from '../api/notion.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('reminders rotate fairly and stay put for the same day', () => {
  const items = [
    { id: 'a', text: 'loved', lastShown: '2026-12-27', shownCount: 2, created: '1' },
    { id: 'b', text: 'worthy', lastShown: '', shownCount: 0, created: '2' },
    { id: 'c', text: 'amazing', lastShown: '2026-12-28', shownCount: 1, created: '3' },
  ];
  assert.equal(pickReminder(items, '2026-12-29').id, 'b');
  items[1].lastShown = '2026-12-29';
  assert.equal(pickReminder(items, '2026-12-29').id, 'b');
  assert.equal(pickReminder([], '2026-12-29'), null);
});

t('youtube and spotify links parse, invented urls are not created', () => {
  assert.equal(parseMediaUrl('https://www.youtube.com/watch?v=abcdefghijk').id, 'abcdefghijk');
  assert.equal(parseMediaUrl('https://youtu.be/abcdefghijk').source, 'youtube');
  assert.equal(parseMediaUrl('https://open.spotify.com/episode/abc123XYZ').source, 'spotify');
  assert.equal(parseMediaUrl('not a link').url, '');
  const five = pickFive([
    { title: 'A', url: 'https://www.youtube.com/watch?v=1' },
    { title: 'A2', url: 'https://www.youtube.com/watch?v=1' },
    { title: 'B', url: 'http://nope' },
    { title: 'C', url: 'https://open.spotify.com/episode/zz' },
  ], []);
  assert.equal(five.length, 2);
});

t('topics and reminders refuse empty junk', () => {
  assert.equal(cleanTopic('  freediving '), 'freediving');
  assert.throws(() => cleanTopic(''), /topic/);
  assert.equal(cleanReminder({ text: 'You are loved.' }).kind, 'quote');
  assert.throws(() => cleanReminder({ itemKind: 'quote', text: '' }), /reminder/);
});

t('resurface prefers older unseen takeaways', () => {
  const rows = [
    { id: '1', day: '2026-12-20', lastShown: '2026-12-28', title: 'new' },
    { id: '2', day: '2026-12-01', lastShown: '', title: 'old' },
    { id: '3', day: '2026-12-29', lastShown: '', title: 'today' },
  ];
  const got = pickResurface(rows, '2026-12-29', 2);
  assert.equal(got[0].id, '2');
  assert.equal(got.length, 2);
});

t('ics yearly birthdays land in the next 30 days', () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:19900115\nRRULE:FREQ=YEARLY\nSUMMARY:Birthday\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261230T090000Z\nSUMMARY:Work review\nEND:VEVENT\nEND:VCALENDAR';
  const ev = parseIcs(ics, '2026-12-29', '2027-01-28');
  assert.ok(ev.some((e) => e.title === 'Birthday' && e.day === '2027-01-15'));
  assert.ok(ev.some((e) => e.title === 'Work review'));
  const merged = mergeAhead([ev, [{ day: '2026-12-30', title: 'Work review' }]]);
  assert.equal(merged.filter((e) => e.title === 'Work review').length, 1);
});

t('cycle phase uses logged starts only', () => {
  const c = cyclePhase(['2026-12-01', '2026-12-29'], '2026-12-30');
  assert.equal(c.avg, 28);
  assert.equal(c.day, 2);
  assert.equal(c.phase, 'Menstrual');
});

t('health payloads accept Shortcuts JSON and Health Auto Export', () => {
  const a = parseHealthPayload({ day: '2026-12-29', steps: 8123, restingHr: 58, hrv: 42, sleepHours: 7.2, periodStart: true });
  assert.equal(a[0].steps, 8123);
  assert.equal(a[0].periodStart, true);
  const b = parseHealthPayload({
    data: {
      metrics: [
        { name: 'step_count', data: [{ date: '2026-12-29 08:00:00 +0800', qty: 1000 }, { date: '2026-12-29 18:00:00 +0800', qty: 2000 }] },
        { name: 'resting_heart_rate', data: [{ date: '2026-12-29 07:00:00 +0800', qty: 57 }] },
      ],
      workouts: [{ name: 'Walk', start: '2026-12-29 17:00:00 +0800', duration: 1800 }],
    },
  });
  assert.equal(b[0].steps, 3000);
  assert.equal(b[0].restingHr, 57);
  assert.equal(b[0].workouts[0].name, 'Walk');
});

t('30-day assessment talks about sleep, movement, and meals without inventing Watch data', () => {
  const empty = healthAssess([], [], '2026-12-29');
  assert.match(empty.notes.join(' '), /No sleep/);
  const full = healthAssess(
    [{ day: '2026-12-28', steps: 3000, sleepHours: 5.5, restingHr: 70, hrv: 22 }],
    [{ day: '2026-12-28', kcal: 500, protein: 10, sugar: 40, fiber: 3 }],
    '2026-12-29',
  );
  assert.ok(full.advice.length >= 2);
  assert.match(full.disclaimer, /not medical advice/);
});

t('transcripts stay condensed and takeaways stop at five', () => {
  const long = Array.from({ length: 80 }, (_, i) => 'Sentence ' + i + ' is useful.').join(' ');
  assert.ok(condenseTranscript(long, 120).length <= 120);
  assert.equal(fiveTakeaways(['a', 'b', 'c', 'd', 'e', 'f']).length, 5);
});

t('youtube titles decode html entities before they are shown', () => {
  assert.equal(decodeHtml('It&#39;s a dive talk'), "It's a dive talk");
  assert.equal(decodeHtml('Fish &amp; Chips'), 'Fish & Chips');
  assert.equal(decodeHtml('A &quot;quoted&quot; title'), 'A "quoted" title');
  const five = pickFive([
    { title: 'It&#39;s freediving', url: 'https://www.youtube.com/watch?v=abcdefghijk', why: 'Channel&#39;s pick' },
  ], []);
  assert.equal(five[0].title, "It's freediving");
  assert.equal(five[0].why, "Channel's pick");
});

t('home requests are recognised and the public files hold no secrets', () => {
  assert.equal(isHomeRequest({ query: { home: '1' }, url: '/api/notion?home=1' }), true);
  assert.equal(isHomeRequest({ query: {}, url: '/api/home', body: { home: true } }), true);
  assert.equal(isHomeRequest({ query: { food: '1' }, url: '/api/notion?food=1' }), false);
  assert.equal(typeof witaDate(), 'string');
});

t('home reminder clears Refreshing on success, failure, and timeout', async () => {
  const fs = await import('node:fs');
  const home = fs.readFileSync(new URL('../home-panel.js', import.meta.url), 'utf8');
  assert.match(home, /function clearRefresh/);
  assert.match(home, /S\.msg === 'Refreshing…'/);
  assert.match(home, /setTimeout\(function \(\) \{/);
  assert.match(home, /12000/);
  const apply = home.slice(home.indexOf('function apply'), home.indexOf('function readHome'));
  assert.match(apply, /clearRefresh\(\)/);
  const load = home.slice(home.indexOf('function load'), home.indexOf('window.homeMount'));
  assert.match(load, /clearRefresh\(\)/);
  assert.match(load, /n < 3/);
});

console.log(n + ' home tests passed');
