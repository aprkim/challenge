// /: the hub. Lists seasons from /challenges.json by state. Nothing here waits on Firebase:
// the participant count and the signup submit load it afterwards, on demand.
import { todayLocal } from './dates.js';
import { categoryLabel, groupSeasons, koMeta, seasonNote, seasonState } from './seasons.js';
import { mountNotifyForm, savedSignup, showInlineDone } from './notify-form.js';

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
  if (open) a.href = `/${c.category}/${c.slug}/`;
  const top = el('div', 'season-top');
  top.append(el('span', 'chip', categoryLabel(c.category)), el('span', 'season-note', seasonNote(c, today)));
  a.append(top, el('b', 'season-title', c.title), el('span', 'season-meta', koMeta(c)));
  if (live) {
    // The row's height is reserved, so filling in the count later moves nothing.
    const row = el('div', 'together');
    row.dataset.key = `${c.category}-${c.slug}`;
    const text = el('div', 'together-text');
    text.append(el('span', '', open ? '지금 진행 중이에요.' : '카톡방에서 진행 중이에요.'));
    row.append(el('div', 'avatars'), text);
    a.append(row);
  }
  if (open && cta) a.append(el('span', 'season-cta', cta));
  return a;
}

function fill(id, list, today, cta) {
  $(id).hidden = !list.length;
  $(`${id}-list`).replaceChildren(...list.map((c) => card(c, today, cta, id === 'live')));
}

/** After first paint: how many people are in each live season, with up to five initials. */
async function loadTogether() {
  const rows = [...document.querySelectorAll('.together[data-key]')];
  if (!rows.length) return;
  try {
    const { listParticipants } = await import('./api.js');
    await Promise.all(rows.map(async (row) => {
      const people = await listParticipants(row.dataset.key);
      if (!people.length || !row.isConnected) return;
      row.querySelector('.avatars').replaceChildren(...people.slice(0, 5).map((p) => {
        const a = el('span', 'avatar', [...p.name.trim()][0]?.toUpperCase() || '');
        a.setAttribute('aria-hidden', 'true');
        return a;
      }));
      row.querySelector('.together-text').prepend(el('b', '', `${people.length}명이 같이 하는 중`));
    }));
  } catch { /* the second line alone is fine */ }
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
    loadTogether();
  } catch {
    $('error').hidden = false;
  }
}

const form = $('hub-form');
const saved = savedSignup();
if (saved) showInlineDone(form, saved.categories);
else mountNotifyForm(form, { utm: { utm_source: 'hub' }, onDone: (categories) => showInlineDone(form, categories) });

$('retry').addEventListener('click', load);
// Re-check on return so a season flips state after midnight without a reload.
let day = todayLocal();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayLocal() !== day) { day = todayLocal(); load(); }
});
load();
