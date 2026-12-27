// /: the hub. Lists seasons from /challenges.json by state. No Firebase here, so it loads fast.
import { todayLocal } from './dates.js';
import { categoryLabel, groupSeasons, koRange, seasonNote, seasonState } from './seasons.js';

const $ = (id) => document.getElementById(id);
$('year').textContent = new Date().getFullYear();

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// A season's check-in screen has no login, so the hub only links to seasons marked
// `protected` (ones that need a join code) and to ended ones, whose page is read-only results.
// Others are shown as information only; their participants use the link shared in the group chat.
function card(c, today, cta, live) {
  const open = c.protected === true || seasonState(c, today) === 'ended';
  const a = el(open ? 'a' : 'div', live ? 'season is-live' : 'season');
  if (open) a.href = `/${c.category}/${c.slug}`;
  const top = el('div', 'season-top');
  top.append(el('span', 'chip', categoryLabel(c.category)), el('span', 'season-note', seasonNote(c, today)));
  a.append(top, el('b', 'season-title', c.title),
    el('span', 'season-meta', `${koRange(c)} · 주 ${c.weekly_target}회 · 목표 ${c.goal}회`));
  if (open && cta) a.append(el('span', 'btn season-cta', cta));
  else if (!open && live) a.append(el('span', 'season-where', '카톡방에서 진행 중이에요.'));
  return a;
}

function fill(id, list, today, cta) {
  $(id).hidden = !list.length;
  $(`${id}-list`).replaceChildren(...list.map((c) => card(c, today, cta, id === 'live')));
}

async function load() {
  const today = todayLocal();
  try {
    const res = await fetch('/challenges.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const g = groupSeasons(await res.json(), today);
    fill('live', g.live, today, '체크인하러 가기');
    fill('upcoming', g.upcoming, today, '자세히 보기');
    fill('ended', g.ended, today, '결과 보기');
    $('empty').hidden = g.live.length + g.upcoming.length > 0;
    $('error').hidden = true;
  } catch {
    $('error').hidden = false;
  }
}

$('retry').addEventListener('click', load);
// Re-check on return so a season flips state after midnight without a reload.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
load();
