import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendar, countIn, pickCurrent, progress, todayLocal } from '../assets/dates.js';

const c = { start_date: '2026-11-20', end_date: '2026-12-31', bonus_date: '2027-01-01', goal: 24, weekly_target: 4, week_start: 'start' };

test('6 Fri-Thu rows from Nov 20 to Dec 31, plus a Jan 1 bonus cell', () => {
  const cal = buildCalendar(c, new Set(), '2026-12-03');
  assert.deepEqual(cal.weekdays, ['금', '토', '일', '월', '화', '수', '목']);
  const en = buildCalendar(c, new Set(), '2026-11-20', 'en');
  assert.deepEqual(en.weekdays, ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu']);
  assert.equal(en.weeks[0][0].label, 'Nov 20');
  assert.equal(en.weeks[0][0].aria, 'Nov 20, today');
  assert.equal(cal.weeks.length, 6);
  assert.equal(cal.weeks[0][0].label, '11/20');
  assert.equal(cal.weeks[0][1].label, '21');
  assert.equal(cal.weeks[1][4].label, '12/1');
  assert.equal(cal.weeks[5][6].date, '2026-12-31');
  assert.equal(cal.bonus.label, '1/1');
  assert.equal(cal.bonus.future, true);
});

test('today and future flags come from the given local date', () => {
  const cal = buildCalendar(c, new Set(), '2026-12-03');
  const flat = cal.weeks.flat();
  const today = flat.find((d) => d.today);
  assert.equal(today.date, '2026-12-03');
  assert.equal(today.future, false);
  assert.equal(flat.find((d) => d.date === '2026-12-04').future, true);
  assert.equal(flat.find((d) => d.date === '2026-12-02').future, false);
});

test('this-week count uses the Fri-Thu week containing today', () => {
  const checked = new Set(['2026-11-26', '2026-11-27', '2026-11-28', '2026-12-03']);
  // Nov 27 (Fri) .. Dec 3 (Thu) is week 2
  assert.equal(buildCalendar(c, checked, '2026-12-01').weekCount, 3);
  assert.equal(buildCalendar(c, checked, '2026-11-26').weekCount, 1);
  // Before the start, show week 1 (Nov 26 is in it); after the end, the last week.
  assert.equal(buildCalendar(c, checked, '2026-11-17').weekCount, 1);
  assert.equal(buildCalendar(c, new Set(['2026-12-31']), '2027-01-05').weekCount, 1);
});

test('count includes the bonus day and ignores dates outside the challenge', () => {
  assert.equal(countIn(c, new Set(['2026-11-19', '2026-11-20', '2027-01-01', '2027-01-02'])), 2);
});

test('status text', () => {
  assert.equal(progress(8, 24).status, '16번 남았어요');
  assert.equal(progress(24, 24).status, '목표를 해냈어요!');
  assert.equal(progress(27, 24).status, '24번 + 보너스 3번');
  assert.equal(progress(8, 24, 'en').status, '16 to go');
  assert.equal(progress(24, 24, 'en').status, 'You did it!');
  assert.equal(progress(27, 24, 'en').status, '24 + 3 bonus');
  assert.equal(progress(27, 24).shown, 24);
  assert.equal(progress(17, 24).boardText, '17/24');
  assert.equal(progress(24, 24).boardText, '24 ✓');
  assert.equal(progress(28, 24).boardText, '24 +4');
});

test('pickCurrent: latest started, else next upcoming', () => {
  const list = [
    { slug: '02', start_date: '2026-09-01' },
    { slug: '03', start_date: '2026-11-20' },
    { slug: '04', start_date: '2027-02-01' },
  ];
  assert.equal(pickCurrent(list, '2026-12-01').slug, '03');
  assert.equal(pickCurrent(list, '2027-01-15').slug, '03');
  assert.equal(pickCurrent(list, '2027-02-01').slug, '04');
  assert.equal(pickCurrent([list[1]], '2026-11-17').slug, '03');
  assert.equal(pickCurrent([], '2026-11-17'), null);
  const withTest = [{ slug: 'test', start_date: '2026-11-10', hidden: true }, list[1]];
  assert.equal(pickCurrent(withTest, '2026-11-17').slug, '03'); // hidden is never picked
});

test('todayLocal uses local calendar fields', () => {
  assert.equal(todayLocal(new Date(2026, 10, 20, 23, 59)), '2026-11-20');
  assert.equal(todayLocal(new Date(2026, 0, 1, 0, 0)), '2026-01-01');
});

test('weeks run Monday to Sunday by default, with empty cells outside the season', () => {
  const eng = { start_date: '2027-01-01', end_date: '2027-01-14', goal: 14, weekly_target: 7 };
  const cal = buildCalendar(eng, new Set(['2027-01-01', '2027-01-02', '2027-01-04']), '2027-01-01');
  assert.deepEqual(cal.weekdays, ['월', '화', '수', '목', '금', '토', '일']);
  assert.deepEqual(cal.weeks.map((w) => w.map((d) => (d ? d.label : ''))), [
    ['', '', '', '', '1/1', '2', '3'],
    ['4', '5', '6', '7', '8', '9', '10'],
    ['11', '12', '13', '14', '', '', ''],
  ]);
  assert.equal(cal.weeks[0][4].today, true); // Friday column
  assert.equal(cal.weekCount, 2); // Jan 1 and 2; Jan 4 is next week
  assert.equal(buildCalendar(eng, new Set(['2027-01-01', '2027-01-02', '2027-01-04']), '2027-01-05').weekCount, 1);
  assert.equal(buildCalendar(eng, new Set(['2027-01-01']), '2026-12-30').weekCount, 1); // the week of Dec 28 holds Jan 1
});

test('a season that starts on Monday and ends on Sunday has no empty cells; the week resets on Monday', () => {
  const ex4 = { start_date: '2027-01-04', end_date: '2027-02-14', goal: 24, weekly_target: 4 };
  const done = new Set(['2027-01-04', '2027-01-09', '2027-01-10', '2027-01-11']);
  const w1 = buildCalendar(ex4, done, '2027-01-10');
  assert.equal(w1.weeks.length, 6);
  assert.ok(w1.weeks.flat().every(Boolean));
  assert.equal(w1.weekCount, 3); // Mon Jan 4, Sat Jan 9, Sun Jan 10
  assert.equal(buildCalendar(ex4, done, '2027-01-11').weekCount, 1);
});

test('week_start "start" keeps the old rows and count', () => {
  const cal = buildCalendar(c, new Set(['2026-12-25', '2026-12-26', '2026-12-28']), '2026-12-28');
  assert.deepEqual(cal.weekdays, ['금', '토', '일', '월', '화', '수', '목']);
  assert.equal(cal.weekCount, 3); // Fri Dec 25 to Thu Dec 31
  assert.equal(cal.weeks.length, 6);
  assert.ok(cal.weeks.flat().every(Boolean));
});

test('days: "weekdays" marks Saturday and Sunday as rest days; they can be checked and count like any day', () => {
  const eng = { start_date: '2027-01-01', end_date: '2027-01-14', goal: 10, weekly_target: 5, days: 'weekdays' };
  const cal = buildCalendar(eng, new Set(['2027-01-01', '2027-01-02']), '2027-01-04');
  const all = cal.weeks.flat().filter(Boolean);
  assert.deepEqual(all.filter((d) => d.rest).map((d) => d.date), ['2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10']);
  assert.equal(all.filter((d) => !d.rest).length, 10); // the goal is every weekday of the season
  assert.equal(cal.weeks[0][5].future, false); // a past Saturday stays tappable
  assert.match(cal.weeks[0][5].aria, /쉬는 날$/);
  assert.equal(cal.count, 2); // the Saturday check-in counts toward the 10
  assert.equal(buildCalendar({ ...eng, days: undefined }, new Set(), '2027-01-04').weeks.flat().filter((d) => d && d.rest).length, 0);
});

test('weekdays-only season: "this week" asks for the weekdays of that week inside the season, and caps the count', () => {
  const eng = { start_date: '2027-01-01', end_date: '2027-01-14', goal: 10, weekly_target: 5, days: 'weekdays' };
  const wk = (today, dates) => { const c = buildCalendar(eng, new Set(dates), today); return `${c.weekCount}/${c.weekTarget}`; };
  assert.equal(wk('2027-01-01', []), '0/1');
  assert.equal(wk('2027-01-03', ['2027-01-01', '2027-01-02', '2027-01-03']), '1/1'); // weekend checks do not go past 1
  assert.equal(wk('2027-01-05', ['2027-01-01', '2027-01-04']), '1/5');
  assert.equal(wk('2027-01-10', ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-09', '2027-01-10']), '5/5');
  assert.equal(wk('2027-01-12', ['2027-01-11', '2027-01-12']), '2/4');
  assert.equal(buildCalendar(eng, new Set(['2027-01-01', '2027-01-02']), '2027-01-03').count, 2); // the total still counts every check-in
  // Seasons without `days` keep the fixed target and the raw count.
  const ex = { start_date: '2027-01-11', end_date: '2027-02-07', goal: 16, weekly_target: 4 };
  const c = buildCalendar(ex, new Set(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']), '2027-01-15');
  assert.equal(`${c.weekCount}/${c.weekTarget}`, '5/4');
});
