// Season helpers shared by the community pages. A season's state always comes from its
// dates and the viewer's local day; it is never stored.
import { diffDays, koDate } from './dates.js';

export { koDate };

export const CATEGORY_LABELS = { exercise: '운동', english: '영어' };
export const categoryLabel = (c) => CATEGORY_LABELS[c] || c;

/** The last day that counts: the bonus day if there is one, else the end date. */
export const lastDay = (c) => (c.bonus_date && c.bonus_date > c.end_date ? c.bonus_date : c.end_date);

/** 'upcoming' before the start date, 'ended' after the last day, otherwise 'live'. */
export function seasonState(c, today) {
  if (today < c.start_date) return 'upcoming';
  if (today > lastDay(c)) return 'ended';
  return 'live';
}

export const koRange = (c) => `${koDate(c.start_date)} ~ ${koDate(c.end_date)}`;
/** '주 4회', or '매일' for a season with a check-in every day. */
export const koPace = (c) => (c.weekly_target >= 7 ? '매일' : `주 ${c.weekly_target}회`);
/** '11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회' */
export const koMeta = (c) => `${koRange(c)} · ${koPace(c)} · 목표 ${c.goal}회`;
/** Whole weeks the season ran, e.g. 6. */
export const seasonWeeks = (c) => Math.max(1, Math.round((diffDays(c.start_date, c.end_date) + 1) / 7));

/** Visible seasons grouped by state: live and upcoming soonest first, ended newest first. */
export function groupSeasons(challenges, today) {
  const out = { live: [], upcoming: [], ended: [] };
  for (const c of challenges) if (!c.hidden) out[seasonState(c, today)].push(c);
  const asc = (a, b) => (a.start_date < b.start_date ? -1 : 1);
  out.live.sort(asc);
  out.upcoming.sort(asc);
  out.ended.sort((a, b) => -asc(a, b));
  return out;
}

/** Short status line for a card. */
export function seasonNote(c, today) {
  const state = seasonState(c, today);
  if (state === 'upcoming') {
    const n = diffDays(today, c.start_date);
    return n === 1 ? '내일 시작해요' : `${n}일 뒤에 시작해요`;
  }
  if (state === 'live') {
    const n = diffDays(today, c.end_date);
    if (n > 0) return `${n}일 남았어요`;
    return n === 0 ? '오늘이 마지막 날이에요' : '보너스 데이예요';
  }
  return '종료';
}
