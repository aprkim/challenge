import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryLabel, groupSeasons, koDate, koMeta, koRange, lastDay, metaLine, seasonNote, seasonState, seasonWeeks } from '../assets/seasons.js';

const s3 = { category: 'exercise', slug: '3', start_date: '2026-11-20', end_date: '2026-12-31', bonus_date: '2027-01-01' };
const plain = { category: 'english', slug: '1', start_date: '2027-02-01', end_date: '2027-02-28' };

test('state comes from dates: upcoming, live through the bonus day, then ended', () => {
  assert.equal(seasonState(s3, '2026-11-19'), 'upcoming');
  assert.equal(seasonState(s3, '2026-11-20'), 'live');
  assert.equal(seasonState(s3, '2026-12-31'), 'live');
  assert.equal(seasonState(s3, '2027-01-01'), 'live');
  assert.equal(seasonState(s3, '2027-01-02'), 'ended');
  assert.equal(lastDay(plain), '2027-02-28');
  assert.equal(seasonState(plain, '2027-03-01'), 'ended');
});

test('Korean dates and status notes', () => {
  assert.equal(koDate('2026-11-20'), '11월 20일');
  assert.equal(koRange(s3), '11월 20일 ~ 12월 31일');
  assert.equal(koRange(s3, true), '2026년 11월 20일 ~ 12월 31일');
  assert.equal(koRange({ start_date: '2026-12-20', end_date: '2027-01-31' }, true), '2026년 12월 20일 ~ 2027년 1월 31일');
  assert.equal(metaLine({ ...s3, weekly_target: 4, goal: 24 }, 'en', true), 'Nov 20 to Dec 31, 2026 · 4 times a week · Goal 24');
  assert.equal(koMeta({ ...s3, weekly_target: 4, goal: 24 }), '11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회');
  assert.equal(metaLine({ ...s3, weekly_target: 4, goal: 24 }, 'en'), 'Nov 20 to Dec 31 · 4 times a week · Goal 24');
  assert.equal(metaLine({ start_date: '2027-01-01', end_date: '2027-01-14', weekly_target: 7, goal: 14 }, 'en'), 'Jan 1 to Jan 14 · Every day · Goal 14');
  assert.equal(seasonNote(s3, '2026-12-27', 'en'), '4 days left');
  assert.equal(seasonNote(s3, '2026-11-19', 'en'), 'Starts tomorrow');
  assert.equal(categoryLabel('english', 'en'), 'English');
  assert.equal(koMeta({ start_date: '2027-01-01', end_date: '2027-01-14', weekly_target: 7, goal: 14 }), '1월 1일 ~ 1월 14일 · 매일 · 목표 14회');
  assert.equal(koMeta({ start_date: '2027-01-01', end_date: '2027-01-14', weekly_target: 5, goal: 10, days: 'weekdays' }), '1월 1일 ~ 1월 14일 · 주중 매일 · 목표 10회');
  assert.equal(seasonWeeks(s3), 6);
  assert.equal(seasonNote(s3, '2026-11-19'), '내일 시작');
  assert.equal(seasonNote(s3, '2026-11-10'), '10일 뒤에 시작');
  assert.equal(seasonNote(s3, '2026-12-27'), '4일 남았어요');
  assert.equal(seasonNote(s3, '2026-12-31'), '오늘이 마지막 날이에요');
  assert.equal(seasonNote(s3, '2027-01-01'), '보너스 데이예요');
  assert.equal(seasonNote(s3, '2027-01-02'), '종료');
});

test('grouping hides hidden seasons and sorts each group', () => {
  const old = { ...s3, slug: '2', start_date: '2026-09-01', end_date: '2026-10-12', bonus_date: undefined };
  const g = groupSeasons([plain, { ...s3, slug: 'test', hidden: true }, s3, old], '2027-01-05');
  assert.deepEqual(g.live, []);
  assert.deepEqual(g.upcoming.map((c) => c.slug), ['1']);
  assert.deepEqual(g.ended.map((c) => c.slug), ['3', '2']);
});
