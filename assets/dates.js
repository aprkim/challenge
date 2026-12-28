// Calendar math on 'YYYY-MM-DD' strings. Arithmetic runs in UTC so DST never shifts a day;
// "today" comes from the viewer's local clock, because participants span time zones.

const DAY = 86400000;
const WEEKDAYS = { ko: ['일', '월', '화', '수', '목', '금', '토'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');

export function todayLocal(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function toUTC(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(s, n) {
  return new Date(toUTC(s) + n * DAY).toISOString().slice(0, 10);
}

export function diffDays(from, to) {
  return Math.round((toUTC(to) - toUTC(from)) / DAY);
}

/** '11/20', or 'Nov 20' in English: short enough for a calendar cell. */
export function monthDay(s, lang = 'ko') {
  const d = new Date(toUTC(s));
  return lang === 'en' ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` : `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** '11월 20일' */
export function koDate(s) {
  const d = new Date(toUTC(s));
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

export function weekday(s, lang = 'ko') {
  return WEEKDAYS[lang][new Date(toUTC(s)).getUTCDay()];
}

/** Every date that counts toward the goal: start..end plus the bonus day. */
export function challengeDates(c) {
  const out = [];
  for (let s = c.start_date; s <= c.end_date; s = addDays(s, 1)) out.push(s);
  if (c.bonus_date) out.push(c.bonus_date);
  return out;
}

export function countIn(c, checked) {
  const valid = new Set(challengeDates(c));
  let n = 0;
  for (const d of checked) if (valid.has(d)) n++;
  return n;
}

/** The Monday on or before a date. */
export function mondayOf(s) {
  return addDays(s, -((new Date(toUTC(s)).getUTCDay() + 6) % 7));
}

/**
 * View model for the My check-ins screen.
 * Weeks run Monday to Sunday: the grid starts on the Monday on or before the start date, and
 * days outside the season are empty cells (null). "This week" is the viewer's current Monday
 * to Sunday. A season with week_start "start" keeps the older layout instead, where rows and
 * "this week" are counted in sevens from the start date.
 */
export function buildCalendar(c, checked, today, lang = 'ko') {
  const fromStart = c.week_start === 'start';
  const first = fromStart ? c.start_date : mondayOf(c.start_date);
  const numWeeks = Math.ceil((diffDays(first, c.end_date) + 1) / 7);

  const cell = (date) => {
    const isChecked = checked.has(date);
    const isToday = date === today;
    const future = date > today;
    const label = date === c.start_date || date.endsWith('-01') ? monthDay(date, lang) : String(Number(date.slice(8)));
    // `days: "weekdays"`: Saturday and Sunday are rest days. They can still be checked, and count like any other day.
    const rest = c.days === 'weekdays' && diffDays(mondayOf(date), date) >= 5;
    const aria = (lang === 'en' ? monthDay(date, 'en') + (isToday ? ', today' : '') : koDate(date) + (isToday ? ', 오늘' : ''))
      + (rest ? (lang === 'en' ? ', rest day' : ', 쉬는 날') : '');
    return { date, label, checked: isChecked, today: isToday, future, rest, aria };
  };

  const weeks = [];
  for (let w = 0; w < numWeeks; w++) {
    const row = [];
    for (let j = 0; j < 7; j++) {
      const date = addDays(first, w * 7 + j);
      row.push(date >= c.start_date && date <= c.end_date ? cell(date) : null);
    }
    weeks.push(row);
  }

  const weekdays = [];
  for (let j = 0; j < 7; j++) weekdays.push(weekday(addDays(first, j), lang));

  // The season's dates in the viewer's current week.
  let thisWeek;
  if (fromStart) {
    const wk = Math.min(Math.max(Math.floor(diffDays(c.start_date, today) / 7), 0), numWeeks - 1);
    thisWeek = weeks[wk].filter(Boolean).map((d) => d.date);
  } else {
    const valid = new Set(challengeDates(c));
    const monday = mondayOf(today);
    thisWeek = [0, 1, 2, 3, 4, 5, 6].map((j) => addDays(monday, j)).filter((d) => valid.has(d));
  }
  let weekCount = thisWeek.filter((d) => checked.has(d)).length;
  // "This week n/target". A weekdays-only season asks for every weekday of that week that falls
  // inside the season (a short first or last week has fewer), and a weekend check-in never shows
  // more than that. Other seasons keep their fixed weekly target and the raw count.
  let weekTarget = c.weekly_target;
  if (c.days === 'weekdays') {
    weekTarget = thisWeek.filter((d) => diffDays(mondayOf(d), d) < 5).length;
    weekCount = Math.min(weekCount, weekTarget);
  }

  const count = countIn(c, checked);
  return {
    weekdays,
    weeks,
    bonus: c.bonus_date ? { ...cell(c.bonus_date), label: monthDay(c.bonus_date, lang) } : null,
    count,
    weekCount,
    weekTarget,
    ...progress(count, c.goal, lang),
  };
}

export function progress(count, goal, lang = 'ko') {
  const achieved = count >= goal;
  const extra = Math.max(0, count - goal);
  return {
    achieved,
    shown: Math.min(count, goal),
    status: lang === 'en'
      ? (achieved ? (extra > 0 ? `${goal} + ${extra} bonus` : 'You did it!') : `${goal - count} to go`)
      : (achieved ? (extra > 0 ? `${goal}번 + 보너스 ${extra}번` : '목표를 해냈어요!') : `${goal - count}번 남았어요`),
    boardText: achieved ? (extra > 0 ? `${goal} +${extra}` : `${goal} ✓`) : `${count}/${goal}`,
  };
}

/**
 * Pick the challenge /exercise should open: the latest one that has started, else the next to start.
 * Challenges marked `hidden` (e.g. a test run) are reachable by URL but never picked.
 */
export function pickCurrent(challenges, today) {
  const sorted = challenges.filter((c) => !c.hidden).sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  return sorted.find((c) => c.start_date <= today) || sorted[sorted.length - 1] || null;
}
