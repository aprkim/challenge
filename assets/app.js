import * as api from './api.js';
import { buildCalendar, countIn, pickCurrent, progress, todayLocal as realToday } from './dates.js';

// Preview: before a season starts, its own link with ?preview=1 shows it as it will be on its
// first day, on that device only. It does nothing once the season has started.
let previewDate = null;
const todayLocal = () => previewDate || realToday();
import { monthDay } from './dates.js';
import { categoryLabel, chatOpen, chatUrl, koDate, koRange, metaLine, seasonNote, seasonState, seasonWeeks } from './seasons.js';
import { STRINGS } from './strings.js';
import { DONE_TITLE, mountNotifyForm, savedSignup, doneText } from './notify-form.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

const state = {
  view: 'loading', // loading | error | notfound | code | pre | welcome | app | ended
  errorMsg: '',
  category: '',
  challenge: null,
  other: null, // another season in this category that is running or coming up, shown on the ended screen
  key: '', // Firestore key, e.g. 'exercise-3'
  participants: [], // [{ id, name, dates: Set }], live from Firestore
  meId: null,
  picked: null, // participant id selected on Welcome
  joining: false,
  joinError: '',
  lang: 'ko', // check-in screens: Korean unless the season says "lang": "en"
  notified: null, // categories just signed up for on the ended screen
};

// ---------- helpers ----------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const storageKey = () => `challenge:${state.key}:participant`;

function readIdentity() {
  try { return localStorage.getItem(storageKey()); } catch { return null; }
}
function saveIdentity(id) {
  try { localStorage.setItem(storageKey(), id); } catch { /* private mode: identity lasts for this visit */ }
}
function clearIdentity() {
  try { localStorage.removeItem(storageKey()); } catch { /* ignore */ }
}

const me = () => state.participants.find((p) => p.id === state.meId) || null;
const myDates = () => me()?.dates || new Set();
const datesFor = (p) => p.dates;

let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3500);
}

const tab = () => (location.hash === '#everyone' ? 'everyone' : 'checkins');

const CHECK_SVG = (size, width) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>`;

// ---------- views ----------

// The results screen is Korean like the hub; the check-in screens follow the season's language.
const lang = () => (state.view === 'ended' ? 'ko' : state.lang);
const T = () => STRINGS[lang()];

/** Category chip, a status on the same row, the title, and the Korean date and target line. */
function seasonHead(c, title = c.title) {
  const today = todayLocal();
  const ended = seasonState(c, today) === 'ended';
  return `
    <div class="intro">
      <div class="chips ${ended ? '' : 'spread'}">
        <span class="chip">${esc(categoryLabel(c.category, lang()))}</span>
        ${ended ? '<span class="chip chip-grey">종료</span>' : `<span class="season-note">${esc(seasonNote(c, today, lang()))}</span>`}
      </div>
      <h1>${esc(title)}</h1>
      ${c.description ? `<p class="season-desc">${esc(c.description.replace(/ (\S+)$/, '\u00a0$1'))}</p>` : ''}
      <div class="meta">${esc(metaLine(c, lang()))}</div>
    </div>`;
}

function viewState() {
  if (state.view === 'loading') return `<main class="state"><div class="spinner" role="status" aria-label="${T().loading}"></div></main>`;
  if (state.view === 'notfound') {
    return `<main class="state"><p>${T().notFound}</p><a class="btn btn-ghost" href="/">${T().home}</a></main>`;
  }
  return `<main class="state"><p>${esc(state.errorMsg || T().loadFail)}</p><button class="btn btn-ghost" data-action="retry">${T().retry}</button></main>`;
}

/** A protected season asks once per device for the code shared in the group chat. */
function viewCode() {
  return `
  <main class="page welcome">
    ${seasonHead(state.challenge)}
    <form class="join" data-action="code" novalidate>
      <label for="code">${T().codeLabel}</label>
      <p class="join-note">${T().codeNote}</p>
      <input id="code" name="code" type="text" placeholder="${T().codePh}" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" data-keep="code" data-focus="code">
      ${state.joinError ? `<div class="field-error" role="alert">${esc(state.joinError)}</div>` : ''}
      <button type="submit" class="btn cta" ${state.joining ? 'disabled' : ''}>${state.joining ? T().codeChecking : T().codeEnter}</button>
    </form>
    ${chatUrl(state.challenge) ? `
    <div class="howto">
      <b>${T().noCode}</b>
      ${chatOpen(state.challenge, todayLocal()) ? `<p>${T().noCodeText}</p>
      <a class="btn btn-ghost" href="${esc(chatUrl(state.challenge))}" target="_blank" rel="noopener noreferrer">${T().openChat}</a>` : `<p>${esc(T().chatLater(lang() === 'en' ? monthDay(state.challenge.chat_opens, 'en') : koDate(state.challenge.chat_opens)))}</p>`}
    </div>` : ''}
    <a class="text-link" href="/">${T().others}</a>
  </main>`;
}

function viewWelcome() {
  const c = state.challenge;
  const picked = state.participants.find((p) => p.id === state.picked);
  const names = state.participants
    .map((p) => `<button type="button" class="name-btn" data-action="pick" data-id="${esc(p.id)}" aria-pressed="${p.id === state.picked}" data-focus="pick-${esc(p.id)}">${esc(p.name)}</button>`)
    .join('');
  const any = state.participants.length > 0;
  const footnote = `<div class="footnote">${T().footnote}</div>`;
  // Order: pick a nickname, confirm it right under the list, and only then the card for newcomers.
  // The one filled purple button is "continue as …"; with nobody on the sheet yet it is the card's.
  return `
  <main class="page welcome">
    ${seasonHead(c)}
    ${any ? `
    <div class="section">
      <div class="section-title">${T().who}</div>
      <div class="names">${names}</div>
      ${picked ? `<button type="button" class="btn cta" data-action="continue" data-focus="continue">${esc(T().continueAs(picked.name))}</button>` : ''}
      ${footnote}
    </div>` : ''}
    <form class="join${picked ? ' dim' : ''}" data-action="join" novalidate>
      <label for="newname">${T().newHere}</label>
      <div class="join-row">
        <input id="newname" name="name" type="text" placeholder="${T().namePh}" maxlength="20" autocomplete="off" enterkeyhint="done" spellcheck="false">
        <button type="submit" class="btn ${any ? 'btn-outline' : ''}" ${state.joining ? 'disabled' : ''}>${state.joining ? T().joining : T().join}</button>
      </div>
      ${state.joinError ? `<div class="field-error" role="alert">${esc(state.joinError)}</div>` : ''}
    </form>
    ${any ? '' : footnote}
  </main>`;
}

/**
 * Before the start date the page is the attendance sheet being filled in: register the
 * nickname you will check in under. No list of who else registered, and no check-ins yet.
 */
function viewPre() {
  const c = state.challenge;
  const p = me();
  const start = lang() === 'en' ? monthDay(c.start_date, 'en') : koDate(c.start_date);
  return `
  <main class="page welcome">
    ${seasonHead(c)}
    ${p ? `
    <div class="pre-done" role="status">
      <b>${esc(T().preDone(p.name))}</b>
      <span>${esc(T().preFrom(start))}</span>
      <button type="button" class="text-link" data-action="logout" data-focus="logout">${T().notYou}</button>
    </div>` : `
    <form class="join" data-action="join" novalidate>
      <label for="newname">${T().preTitle}</label>
      <input id="newname" name="name" type="text" placeholder="${T().namePh}" maxlength="20" autocomplete="off" enterkeyhint="done" spellcheck="false">
      <p class="join-note">${T().preNote}</p>
      ${state.joinError ? `<div class="field-error" role="alert">${esc(state.joinError)}</div>` : ''}
      <button type="submit" class="btn cta" ${state.joining ? 'disabled' : ''}>${state.joining ? T().joining : T().join}</button>
    </form>`}
  </main>`;
}

/**
 * Results screen. Shown from the day after the season's last day, worked out from the dates
 * every time; nothing is stored. Read-only: no name picking, no check-in buttons.
 */
function viewEnded() {
  const c = state.challenge;
  const people = state.participants.map((p) => ({ p, n: countIn(c, datesFor(p)) }));
  const total = people.reduce((sum, x) => sum + x.n, 0);
  const finishers = people.filter((x) => x.n >= c.goal);
  const mine = people.find((x) => x.p.id === readIdentity());
  const o = state.other;
  const upcoming = o && o.start_date > todayLocal();
  const signedUp = state.notified || (savedSignup()?.categories.includes(c.category) ? savedSignup().categories : null);
  return `
  <main class="page ended">
    ${seasonHead(c)}
    <div class="result">
      <div class="result-label">다 같이 해냈어요</div>
      <div class="result-total"><b>${total}번</b><span>함께 한 체크인</span></div>
      <div class="tiles">
        <div class="tile"><b>${people.length}명</b><span>참여</span></div>
        <div class="tile"><b>${finishers.length}명</b><span>목표 달성</span></div>
        <div class="tile"><b>${seasonWeeks(c)}주</b><span>같이 한 기간</span></div>
      </div>
    </div>
    ${mine ? `<div class="mine"><b>${esc(mine.p.name)}</b>님은 ${mine.n}번 했어요.${mine.n >= c.goal ? ' 목표 달성!' : ''}</div>` : ''}
    ${finishers.length ? `
    <div class="section">
      <div class="section-title">목표 ${c.goal}번을 달성한 사람들</div>
      <ul class="finishers">${finishers.map((x) => `<li>${esc(x.p.name)}</li>`).join('')}</ul>
    </div>` : ''}
    ${signedUp ? `
    <div class="next-card" role="status">
      <h2>${DONE_TITLE}</h2>
      <p class="next-note">${esc(doneText(signedUp))}</p>
    </div>` : `
    <div class="next-card">
      ${o ? `<div class="next-label">${upcoming ? '다음 시즌' : '지금 진행 중인 시즌'}</div>` : ''}
      <h2>${o ? esc(o.title) : '다음 챌린지, 열리면 알려드릴게요.'}</h2>
      ${o ? `<div class="next-date">${upcoming ? `${koDate(o.start_date)}에 시작해요` : esc(koRange(o))}</div>` : ''}
      <p class="next-note">챌린지&nbsp;소식만&nbsp;보내요. 한&nbsp;시즌에&nbsp;많아야&nbsp;세&nbsp;번.</p>
      <form class="nform" data-notify novalidate>
        <input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="이메일 주소" aria-label="이메일" enterkeyhint="done" data-keep="ended-email" data-focus="ended-email">
        <button type="submit" class="btn">알림 받기</button>
        <p class="consent-note">알림 받기를 누르면 이메일&nbsp;수신에&nbsp;동의하게&nbsp;됩니다.<br>언제든 수신 거부할 수 있어요.</p>
        <p class="error" data-error role="alert" hidden></p>
      </form>
    </div>`}
    <a class="text-link" href="/">다른 챌린지 보기</a>
  </main>`;
}

function dayButton(cell, extraClass = '') {
  const cls = ['day', extraClass, cell.label.length > 5 ? 'long' : '', cell.checked ? 'checked' : '', cell.today ? 'today' : '', cell.future ? 'future' : '', cell.rest ? 'rest' : '']
    .filter(Boolean).join(' ');
  return `<button type="button" class="${cls}" data-action="toggle" data-date="${cell.date}" data-focus="d-${cell.date}"
    aria-label="${esc(cell.aria)}" aria-pressed="${cell.checked}" ${cell.future ? 'disabled' : ''}>
    <span class="num">${esc(cell.label)}</span>${cell.checked ? CHECK_SVG(15, 3) : ''}</button>`;
}

function viewCheckins() {
  const c = state.challenge;
  const cal = buildCalendar(c, myDates(), todayLocal(), lang());
  const C = 2 * Math.PI * 40;
  const filled = (cal.shown / c.goal) * C;
  const weeks = cal.weeks
    .map((row) => `<div class="cal-row">${row.map((cell) => (cell ? dayButton(cell) : '<div aria-hidden="true"></div>')).join('')}</div>`)
    .join('');
  return `
    <div class="progress-card ${cal.achieved ? 'done' : ''}">
      <div class="ring">
        <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label="${T().ringAria(c.goal, cal.count)}">
          <circle class="ring-track" cx="48" cy="48" r="40" fill="none" stroke-width="9"></circle>
          <circle class="bar" cx="48" cy="48" r="40" fill="none" stroke-width="9"
            stroke-linecap="round" stroke-dasharray="${filled.toFixed(1)} ${C.toFixed(1)}" stroke-opacity="${cal.count ? 1 : 0}" transform="rotate(-90 48 48)"></circle>
        </svg>
        <div class="center"><div class="big">${cal.shown}</div><div class="of">${T().of(c.goal)}</div></div>
      </div>
      <div class="progress-info">
        ${cal.achieved ? `<div class="pill">${CHECK_SVG(13, 2.5)}${T().goalReached}</div>` : ''}
        <div class="status">${esc(cal.status)}</div>
        <div class="week">${T().thisWeek(cal.weekCount, cal.weekTarget)}</div>
      </div>
    </div>
    <div class="calendar">
      <div class="cal-row" aria-hidden="true">${cal.weekdays.map((d) => `<div class="wd">${d}</div>`).join('')}</div>
      ${weeks}
      ${cal.bonus ? `
      <div class="bonus-row">
        ${dayButton(cal.bonus)}
        <div class="bonus-note">${T().bonusNote}</div>
      </div>` : ''}
    </div>`;
}

function viewEveryone() {
  const c = state.challenge;
  const people = state.participants.map((p, i) => ({ p, i, n: countIn(c, datesFor(p)) }));
  people.sort((a, b) => b.n - a.n || a.i - b.i);
  let total = 0;
  let done = 0;
  let rank = 0;
  const rows = people.map((x, idx) => {
    total += x.n;
    if (idx === 0 || x.n !== people[idx - 1].n) rank = idx + 1; // ties share a rank
    const pr = progress(x.n, c.goal, lang());
    if (pr.achieved) done++;
    const isMe = x.p.id === state.meId;
    const pct = (pr.shown / c.goal) * 100;
    return `
      <div class="row ${isMe ? 'me' : ''}">
        <div class="row-top">
          <div class="rank">${rank}</div>
          <div class="row-name"><div class="n">${esc(x.p.name)}</div>${isMe ? `<div class="badge">${T().me}</div>` : ''}</div>
          <div class="count ${pr.achieved ? 'done' : ''}">${esc(pr.boardText)}</div>
        </div>
        <div class="track"><div class="fill" style="width:${pct.toFixed(1)}%"></div></div>
      </div>`;
  });
  return `
    <div class="result compact">
      <div class="result-label">${T().togetherLabel}</div>
      <div class="result-total"><b>${T().total(total)[0]}</b><span>${T().total(total)[1]}</span></div>
      <div class="result-sub">${T().sub(people.length, done)}</div>
    </div>
    <div class="rows">${rows.join('') || `<div class="empty">${T().empty}</div>`}</div>`;
}

function viewApp() {
  const c = state.challenge;
  const t = tab();
  const p = me();
  const header = `
    <div class="bar">
      <a class="bar-home" href="/">오늘도 했다</a>
      <button type="button" class="who" data-action="logout"><span class="who-name">${esc(p.name)}</span><span class="who-sub">${T().notYou}</span></button>
    </div>
    <h1 class="tab-title">${t === 'checkins' ? esc(c.title) : T().everyoneTitle}</h1>`;
  return `
  <main class="page tab">
    ${header}
    ${t === 'checkins' ? viewCheckins() : viewEveryone()}
  </main>
  <nav class="nav" aria-label="${T().navAria}"><div class="nav-inner">
    <a class="nav-item" href="#checkins" ${t === 'checkins' ? 'aria-current="page"' : ''}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="3"></rect><path d="M16 2v4M8 2v4M3 10h18M9 15l2 2 4-4"></path></svg>
      ${T().navMine}
    </a>
    <a class="nav-item" href="#everyone" ${t === 'everyone' ? 'aria-current="page"' : ''}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"></circle><path d="M2.5 20c.8-3.4 3.4-5.5 6.5-5.5s5.7 2.1 6.5 5.5"></path><circle cx="17" cy="9" r="2.5"></circle><path d="M17 14.5c2.3.2 4 1.8 4.5 4.5"></path></svg>
      ${T().navAll}
    </a>
  </div></nav>`;
}

function render() {
  const focusKey = document.activeElement?.dataset?.focus;
  // Text someone is typing survives a re-render (the list is live, so renders can happen any time).
  const drafts = new Map([...app.querySelectorAll('#newname, [data-keep]')].map((el) => [el.id || el.dataset.keep, el.value]));
  // A season that ends while the page is open (or was left open overnight) flips to results.
  // Likewise one that starts: the registration screen becomes the check-in screens.
  if (state.challenge && ['welcome', 'app', 'pre'].includes(state.view)) {
    const now = seasonState(state.challenge, todayLocal());
    if (now === 'ended') {
      state.view = 'ended';
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    } else if (now === 'upcoming') {
      state.view = 'pre';
    } else if (state.view === 'pre') {
      state.view = me() ? 'app' : 'welcome';
    }
  }
  if (state.view === 'welcome') app.innerHTML = viewWelcome();
  else if (state.view === 'pre') app.innerHTML = viewPre();
  else if (state.view === 'ended') app.innerHTML = viewEnded();
  else if (state.view === 'code') app.innerHTML = viewCode();
  else if (state.view === 'app') app.innerHTML = viewApp();
  else app.innerHTML = viewState();
  document.body.classList.toggle('has-nav', state.view === 'app');
  for (const el of app.querySelectorAll('#newname, [data-keep]')) {
    const v = drafts.get(el.id || el.dataset.keep);
    if (v) el.value = v;
  }
  const form = app.querySelector('form[data-notify]');
  if (form) {
    const c = state.challenge;
    mountNotifyForm(form, {
      categories: [c.category],
      utm: { utm_source: 'season-end', utm_campaign: state.key },
      onDone: (categories) => { state.notified = categories; render(); },
    });
  }
  if (focusKey) app.querySelector(`[data-focus="${focusKey}"]`)?.focus({ preventScroll: true });
}

// ---------- actions ----------

function showWelcome() {
  state.view = 'welcome';
  state.picked = null;
  state.joinError = '';
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  render();
  window.scrollTo(0, 0);
}

function enterApp(id) {
  state.meId = id;
  saveIdentity(id);
  state.view = 'app';
  if (location.hash && location.hash !== '#checkins') history.replaceState(null, '', location.pathname);
  render();
  window.scrollTo(0, 0);
}

async function join(form) {
  const input = form.elements.name;
  const name = input.value.replace(/\s+/g, ' ').trim();
  if (!name) { input.focus(); return; }
  if (api.invalidName(name)) {
    state.joinError = T().badName;
    render();
    return;
  }
  // Before the start there is nothing to continue to: registering (or naming someone already
  // on the sheet) makes that nickname this device's.
  const settle = (id) => {
    state.picked = id;
    if (state.view === 'pre') { state.meId = id; saveIdentity(id); }
  };
  const existing = state.participants.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    settle(existing.id);
    input.value = '';
    state.joinError = '';
    render();
    return;
  }
  state.joining = true;
  state.joinError = '';
  render();
  try {
    const p = await api.join(state.key, name); // returns the existing person if the name was just taken
    settle(p.id);
    const field = document.getElementById('newname');
    if (field) field.value = '';
  } catch {
    state.joinError = T().joinFail;
  } finally {
    state.joining = false;
    render();
  }
}

/**
 * Optimistic by way of Firestore: the local write shows in the live snapshot right away,
 * and if the server rejects it the SDK reverts it and the promise rejects.
 */
function toggle(date) {
  const want = !myDates().has(date);
  api.setCheckin(state.key, state.meId, date, want).catch(() => {
    toast(T().saveFail);
  });
}

function onParticipants(list) {
  state.participants = list;
  if (state.view === 'loading' && seasonState(state.challenge, todayLocal()) === 'ended') {
    state.view = 'ended';
  } else if (state.view === 'loading') {
    const saved = readIdentity();
    if (saved && list.some((p) => p.id === saved)) {
      state.meId = saved;
      state.view = 'app';
    } else {
      if (saved) clearIdentity();
      showWelcome();
      return;
    }
  }
  render();
}

// ---------- boot ----------

function parsePath() {
  const m = location.pathname.match(/^\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?\/?$/);
  return m ? { category: m[1].toLowerCase(), slug: m[2] || '' } : { category: 'exercise', slug: '' };
}

let unsubscribe = null;

async function listen() {
  unsubscribe = await api.subscribe(state.key, onParticipants, () => {
    state.view = 'error';
    state.errorMsg = T().loadFailNet;
    render();
  });
}

async function submitCode(form) {
  state.joining = true;
  state.joinError = '';
  render();
  try {
    const ok = await api.enterCode(state.key, form.code.value);
    state.joining = false;
    if (!ok) { state.joinError = T().codeWrong; render(); return; }
    state.view = 'loading';
    render();
    await listen();
  } catch {
    state.joining = false;
    state.joinError = T().codeFail;
    render();
  }
}

async function boot() {
  state.view = 'loading';
  render();
  unsubscribe?.();
  const { category, slug } = parsePath();
  state.category = category;
  try {
    const all = (await api.listChallenges()).filter((c) => c.category === category);
    if (!slug) {
      const current = pickCurrent(all, todayLocal());
      if (!current) { state.view = 'notfound'; render(); return; }
      location.replace(`/${category}/${current.slug}/`);
      return;
    }
    // Numbers are canonical without leading zeros: /exercise/03 and /exercise/003 → /exercise/3
    if (/^0+\d+$/.test(slug)) {
      location.replace(`/${category}/${Number(slug)}/${location.hash}`);
      return;
    }
    const challenge = all.find((c) => c.slug === slug);
    if (!challenge) { state.view = 'notfound'; render(); return; }
    state.challenge = challenge;
    state.lang = challenge.lang === 'en' ? 'en' : 'ko';
    if (new URLSearchParams(location.search).get('preview') === '1' && realToday() < challenge.start_date) {
      previewDate = challenge.start_date;
      const note = document.createElement('div');
      note.className = 'preview-note';
      note.textContent = `미리 보기 · ${koDate(previewDate)}로 보는 중이에요`;
      document.body.prepend(note);
    }
    const today = todayLocal();
    // What the results screen points to next: the same category's next season if there is one,
    // otherwise whatever is open or opens soonest.
    const others = all.filter((c) => c !== challenge && !c.hidden && seasonState(c, today) !== 'ended')
      .sort((a, b) => (a.start_date < b.start_date ? -1 : 1));
    state.other = others.find((c) => c.category === challenge.category) || others[0] || null;
    state.key = api.challengeKey(challenge);
    document.title = `${challenge.title} · 오늘도 했다`;
    // A protected season needs its join code once per device. A link from the group chat can
    // carry it (?code=...), so most people never type it. Results are open to everyone.
    if (challenge.protected && seasonState(challenge, today) !== 'ended' && !(await api.isMember(state.key))) {
      const url = new URL(location.href);
      const fromLink = url.searchParams.get('code');
      if (fromLink) {
        url.searchParams.delete('code');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
      if (!fromLink || !(await api.enterCode(state.key, fromLink))) {
        state.joinError = fromLink ? T().linkWrong : '';
        state.view = 'code';
        render();
        return;
      }
    }
    // A season that no longer asks for a code may still have one saved, and links carrying it
    // are still around: use the code from such a link quietly, so those people are let in.
    if (!challenge.protected) {
      const url = new URL(location.href);
      const old = url.searchParams.get('code');
      if (old) {
        url.searchParams.delete('code');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
        await api.enterCode(state.key, old).catch(() => {});
      }
    }
    await listen();
  } catch {
    state.view = 'error';
    state.errorMsg = T().loadFailNet;
    render();
  }
}

// Tapping the new-nickname field means "I am not one of these": the pick is dropped and the card is
// clear again. Done in place, without a re-render, so the keyboard and the caret stay put.
app.addEventListener('focusin', (e) => {
  if (e.target.id !== 'newname' || state.view !== 'welcome' || !state.picked) return;
  state.picked = null;
  app.querySelector('.welcome .cta')?.remove();
  for (const b of app.querySelectorAll('.name-btn[aria-pressed="true"]')) b.setAttribute('aria-pressed', 'false');
  e.target.closest('.join')?.classList.remove('dim');
});

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const action = el.dataset.action;
  if (state.view === 'ended') { if (action === 'retry') boot(); return; }
  if (action === 'pick') { state.picked = el.dataset.id; state.joinError = ''; render(); }
  else if (action === 'continue' && state.picked) enterApp(state.picked);
  else if (action === 'toggle') toggle(el.dataset.date);
  else if (action === 'logout') { clearIdentity(); state.meId = null; showWelcome(); }
  else if (action === 'retry') boot();
});

app.addEventListener('submit', (e) => {
  const action = e.target.dataset.action;
  if (action !== 'join' && action !== 'code') return;
  e.preventDefault();
  if (state.joining) return;
  if (action === 'code') submitCode(e.target);
  else join(e.target);
});

window.addEventListener('hashchange', () => {
  if (state.view !== 'app') return;
  render();
  window.scrollTo(0, 0);
});

// Data is live; re-render on return so "today" moves forward after midnight.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (state.view === 'app' || state.view === 'welcome')) render();
});

boot();
