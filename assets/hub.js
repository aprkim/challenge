// /: the hub. Lists seasons from /challenges.json by state. Nothing here waits on Firebase:
// the participant count and the signup submit load it afterwards, on demand.
import { todayLocal } from './dates.js';
import { categoryLabel, chatOpen, chatUrl, groupSeasons, koDate, koMeta, seasonNote, seasonState } from './seasons.js';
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
function card(c, today, kind) {
  // People join in the open chat, so an upcoming season's button goes there, not to its page.
  const hasChat = kind === 'upcoming' && Boolean(chatUrl(c));
  const chat = hasChat && chatOpen(c, today) ? chatUrl(c) : '';
  const open = !hasChat && (c.protected === true || kind === 'ended');
  const a = el(open ? 'a' : 'div', chat ? 'season is-live has-join' : kind === 'live' ? 'season is-live' : 'season');
  if (open) a.href = `/${c.category}/${c.slug}/`;
  const top = el('div', 'season-top');
  top.append(el('span', 'chip', categoryLabel(c.category)), el('span', 'season-note', seasonNote(c, today)));
  a.append(top, el('b', 'season-title', c.title));
  if (c.description) a.append(el('span', 'season-desc', c.description.replace(/ (\S+)$/, '\u00a0$1'))); // optional one-liner; no gap without it
  a.append(el('span', 'season-meta', koMeta(c)));
  const key = `${c.category}-${c.slug}`;
  if (kind === 'live') {
    // The row's height is reserved, so filling in the count later moves nothing.
    const row = el('div', 'together');
    row.dataset.key = key;
    const text = el('div', 'together-text');
    text.append(el('span', '', open ? '지금 진행 중' : '카톡방에서 진행 중'));
    row.append(el('div', 'avatars'), text);
    a.append(row);
  }
  // No count while the room is not open yet: nobody new can have got in.
  if (kind === 'upcoming' && !(hasChat && !chat)) {
    const n = el('span', 'signed'); // "{N}명이 준비됐어요", filled in after first paint; the line takes no space while empty
    n.dataset.key = key;
    a.append(n);
  }
  if (chat) {
    const b = el('a', 'btn', '카톡방 들어가기'); // the page's main action
    b.href = chat;
    b.target = '_blank';
    b.rel = 'noopener noreferrer';
    a.append(b);
  } else if (hasChat) {
    a.append(el('span', 'season-wait', `카톡방은 ${koDate(c.chat_opens)}에 열려요`)); // the room is still the previous season's
  } else if (open) {
    a.append(el('span', 'season-cta', kind === 'ended' ? '결과 보기' : kind === 'live' ? '체크인하러 가기' : '자세히 보기'));
  }
  return a;
}

function fill(id, list, today) {
  $(id).hidden = !list.length;
  $(`${id}-list`).replaceChildren(...list.map((c) => card(c, today, id)));
}

/** After first paint: who is in each live season (count and up to five initials), and how many are on the sheet of each upcoming one. */
async function loadCounts() {
  const rows = [...document.querySelectorAll('.together[data-key], .signed[data-key]')];
  if (!rows.length) return;
  try {
    const { listParticipants } = await import('./api.js');
    await Promise.all(rows.map(async (row) => {
      const people = await listParticipants(row.dataset.key);
      if (!people.length || !row.isConnected) return;
      if (row.classList.contains('signed')) { row.textContent = `${people.length}명이 준비됐어요`; return; }
      row.querySelector('.avatars').replaceChildren(...people.slice(0, 5).map((p) => {
        const a = el('span', 'avatar', [...p.name.trim()][0]?.toUpperCase() || '');
        a.setAttribute('aria-hidden', 'true');
        return a;
      }));
      row.querySelector('.together-text').prepend(el('b', '', `${people.length}명이 같이 하는 중`));
    }));
  } catch { /* the cards read fine without the numbers */ }
}

async function load() {
  const today = todayLocal();
  try {
    const res = await fetch('/challenges.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const g = groupSeasons(await res.json(), today);
    fill('upcoming', g.upcoming, today);
    fill('live', g.live, today);
    fill('ended', g.ended, today);
    const any = g.live.length + g.upcoming.length > 0;
    const joinable = document.querySelector('#upcoming .btn') !== null;
    $('empty').hidden = any;
    // With nothing open, the email form is the page's one action and sits right under the hero.
    const notify = $('notify');
    if (any) $('ended').before(notify); else $('upcoming').before(notify);
    $('notify-title')?.replaceChildren(...(any
      ? ['이번엔 어려워요?', document.createElement('br'), '다음 챌린지를 알려드릴게요.']
      : ['다음 챌린지,', document.createElement('br'), '열리면 알려드릴게요.']));
    // One filled purple button per card: when a join button is on the page, the email button is outlined.
    notify.querySelector('.btn')?.classList.toggle('btn-outline', joinable);
    $('error').hidden = true;
    loadCounts();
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
