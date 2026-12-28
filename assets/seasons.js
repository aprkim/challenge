// Season helpers shared by the community pages. A season's state always comes from its
// dates and the viewer's local day; it is never stored.
import { diffDays, koDate, monthDay } from './dates.js';

export { koDate };

export const CATEGORY_LABELS = { exercise: '운동', english: '영어' };
const CATEGORY_LABELS_EN = { exercise: 'Exercise', english: 'English' };
export const categoryLabel = (c, lang = 'ko') => (lang === 'en' ? CATEGORY_LABELS_EN[c] : CATEGORY_LABELS[c]) || c;

/** The last day that counts: the bonus day if there is one, else the end date. */
export const lastDay = (c) => (c.bonus_date && c.bonus_date > c.end_date ? c.bonus_date : c.end_date);

/** 'upcoming' before the start date, 'ended' after the last day, otherwise 'live'. */
export function seasonState(c, today) {
  if (today < c.start_date) return 'upcoming';
  if (today > lastDay(c)) return 'ended';
  return 'live';
}

/** '11월 20일 ~ 12월 31일'. With `year` (used once a season has ended): '2026년 11월 20일 ~ 12월 31일',
 *  and the year on both sides when the season crosses into a new one. */
export const koRange = (c, year = false) => {
  if (!year) return `${koDate(c.start_date)} ~ ${koDate(c.end_date)}`;
  const [y1, y2] = [c.start_date.slice(0, 4), c.end_date.slice(0, 4)];
  return `${y1}년 ${koDate(c.start_date)} ~ ${y1 === y2 ? '' : `${y2}년 `}${koDate(c.end_date)}`;
};
/** '주 4회'; '매일' for a season with a check-in every day; '주중 매일' for one with `days: "weekdays"` (Monday to Friday). */
export const koPace = (c) => (c.days === 'weekdays' ? '주중 매일' : c.weekly_target >= 7 ? '매일' : `주 ${c.weekly_target}회`);
/** '11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회' */
// With the year the line no longer fits a phone, so its second half is kept together: it wraps
// after the dates ("… 12월 31일 · / 주 4회 · 목표 24회"), never in the middle of the goal.
export const koMeta = (c, year = false) => (year
  ? `${koRange(c, true)} · ${`${koPace(c)} · 목표 ${c.goal}회`.replace(/ /g, '\u00a0')}`
  : `${koRange(c)} · ${koPace(c)} · 목표 ${c.goal}회`);
/** The same line in the season's language: 'Nov 20 to Dec 31 · 4 times a week · Goal 24' */
export const metaLine = (c, lang = 'ko', year = false) => (lang === 'en'
  ? `${monthDay(c.start_date, 'en')}${year && c.start_date.slice(0, 4) !== c.end_date.slice(0, 4) ? `, ${c.start_date.slice(0, 4)}` : ''} to ${monthDay(c.end_date, 'en')}${year ? `, ${c.end_date.slice(0, 4)}` : ''} · ${c.days === 'weekdays' ? 'Weekdays' : c.weekly_target >= 7 ? 'Every day' : `${c.weekly_target} times a week`} · Goal ${c.goal}`
  : koMeta(c, year));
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
export function seasonNote(c, today, lang = 'ko') {
  const state = seasonState(c, today);
  if (lang === 'en') {
    if (state === 'upcoming') {
      const n = diffDays(today, c.start_date);
      return n === 1 ? 'Starts tomorrow' : `Starts in ${n} days`;
    }
    if (state === 'ended') return 'Ended';
    const n = diffDays(today, c.end_date);
    if (n > 0) return n === 1 ? '1 day left' : `${n} days left`;
    return n === 0 ? 'Last day' : 'Bonus day';
  }
  if (state === 'upcoming') {
    const n = diffDays(today, c.start_date);
    return n === 1 ? '내일 시작' : `${n}일 뒤에 시작`;
  }
  if (state === 'live') {
    const n = diffDays(today, c.end_date);
    if (n > 0) return `${n}일 남았어요`;
    return n === 0 ? '오늘이 마지막 날이에요' : '보너스 데이예요';
  }
  return '종료';
}

/** The season's group chat link (open_chat_url), if it is an https link. */
export const chatUrl = (c) => (/^https:\/\//.test(c.open_chat_url || '') ? c.open_chat_url : '');
/**
 * Whether newcomers can be sent to the chat yet. A season can share its room with the one
 * before it; "chat_opens" (a date) holds its button back until that earlier season is over.
 */
export const chatOpen = (c, today) => Boolean(chatUrl(c)) && (!c.chat_opens || today >= c.chat_opens);
