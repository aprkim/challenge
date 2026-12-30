// /admin/: the owner's view of the email list. Signs in with Google in a separate Firebase
// app instance, so it never replaces the anonymous session the public pages use.
// firestore.rules only lets the owner's user id read `subscribers`.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, arrayUnion, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { FIREBASE_CONFIG, EMULATOR } from '/config.js';

const app = initializeApp(FIREBASE_CONFIG, 'admin');
const auth = getAuth(app);
const db = getFirestore(app);
if (EMULATOR) {
  connectAuthEmulator(auth, `http://${location.hostname}:${EMULATOR.auth}`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, EMULATOR.firestore);
}

const $ = (id) => document.getElementById(id);
const LABELS = { exercise: '운동', english: '영어' };
$('year').textContent = new Date().getFullYear();
let people = [];

const show = (id, on) => { $(id).hidden = !on; };
const pad = (n) => String(n).padStart(2, '0');
const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/**
 * One entry per address. An address is unsubscribed when its newest row is an unsubscribed
 * one, so signing up again after unsubscribing counts.
 */
export function dedupe(rows) {
  const by = new Map();
  for (const r of [...rows].sort((a, b) => a.at - b.at)) {
    const p = by.get(r.email) || { email: r.email, all: new Set(), live: new Set(), at: r.at, off: false, source: r.source };
    for (const c of r.categories) { p.all.add(c); if (!r.unsubscribed) p.live.add(c); }
    if (r.unsubscribed) p.offAt = Math.max(p.offAt || 0, r.offAt || r.at); else p.onAt = Math.max(p.onAt || 0, r.at);
    p.off = p.offAt !== undefined && p.offAt >= (p.onAt || 0);
    by.set(r.email, p);
  }
  // Someone still receiving gets the categories of their live rows only; an unsubscribed row adds none.
  return [...by.values()].map(({ all, live, ...p }) => ({ ...p, categories: [...(p.off ? all : live)] })).sort((a, b) => b.at - a.at);
}

function render() {
  const on = people.filter((p) => !p.off);
  const stats = [
    ['받는 사람', on.length],
    ['운동', on.filter((p) => p.categories.includes('exercise')).length],
    ['영어', on.filter((p) => p.categories.includes('english')).length],
    ['수신 거부', people.length - on.length],
  ];
  $('stats').replaceChildren(...stats.map(([label, n]) => {
    const box = el('div', 'stat');
    box.append(el('b', '', n), el('span', '', label));
    return box;
  }));
  $('rows').replaceChildren(...people.map((p) => {
    const li = el('li', p.off ? 'off' : '');
    const cats = p.categories.map((c) => LABELS[c] || c).join(', ');
    const from = [p.source?.utm_source, p.source?.utm_campaign].filter(Boolean).join(' / ') || p.source?.page || '';
    li.append(el('div', 'email', p.email), el('div', 'meta', [cats, day(p.at), from, p.off ? '수신 거부' : ''].filter(Boolean).join(' · ')));
    return li;
  }));
  $('status').textContent = people.length ? '최근 신청 순이에요.' : '아직 신청한 사람이 없어요.';
}

async function load(user) {
  show('signin', false);
  show('signout', true);
  $('status').textContent = '명단을 불러오는 중이에요.';
  try {
    const snap = await getDocs(collection(db, 'subscribers'));
    people = dedupe(snap.docs.map((d) => {
      const x = d.data();
      return { email: x.email, categories: x.categories || [], unsubscribed: !!x.unsubscribed, offAt: x.unsubscribedAt?.toMillis?.() ?? 0, at: x.consentAt?.toMillis?.() ?? 0, source: x.source };
    }));
    show('denied', false);
    show('list', true);
    render();
    loadSeasons();
  } catch (e) {
    show('list', false);
    show('codes', false);
    show('reset', false);
    if (e?.code === 'permission-denied') {
      $('uid').textContent = user.uid;
      show('denied', true);
      $('status').textContent = `${user.email || '이 계정'}으로 로그인했어요.`;
    } else {
      $('status').textContent = '불러오지 못했어요. 연결을 확인하고 새로고침해 주세요.';
    }
  }
}

onAuthStateChanged(auth, (user) => {
  if (user) return load(user);
  people = [];
  for (const id of ['list', 'denied', 'signout', 'codes', 'reset', 'rename', 'sheets']) show(id, false);
  show('signin', true);
  $('status').textContent = 'April만 볼 수 있는 페이지예요.';
});

$('signin').addEventListener('click', () => {
  signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => {
    if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return;
    $('status').textContent = '로그인하지 못했어요. 카카오톡 안에서는 안 될 수 있으니 Safari나 Chrome에서 열어 주세요.';
  });
});
$('signout').addEventListener('click', () => signOut(auth));

const active = () => people.filter((p) => !p.off);
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(active().map((p) => p.email).join('\n'));
    $('copy').textContent = `${active().length}명 복사됐어요`;
  } catch { $('copy').textContent = '복사하지 못했어요'; }
  setTimeout(() => { $('copy').textContent = '이메일 복사'; }, 2500);
});
$('csv').addEventListener('click', () => {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [['email', 'categories', 'signed_up', 'status', 'page', 'utm_source', 'utm_campaign'].join(',')];
  for (const p of people) {
    lines.push([p.email, p.categories.join(' '), day(p.at), p.off ? 'unsubscribed' : 'subscribed', p.source?.page, p.source?.utm_source, p.source?.utm_campaign].map(q).join(','));
  }
  const a = el('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' }));
  a.download = `subscribers-${day(Date.now())}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// Join codes for seasons marked `protected` in challenges.json. Saving one closes that season
// to anyone who has not entered a code (firestore.rules does the enforcing).
let seasons = [];
async function showCodes() {
  const key = $('code-season').value;
  if (!key) return;
  const [category, slug] = key.split(/-(.*)/);
  // A code can only be asked for on a season marked `protected`; any season can have one turned off.
  const canSave = seasons.find((c) => `${c.category}-${c.slug}` === key)?.protected === true;
  $('code-value').hidden = !canSave;
  $('code-save').hidden = !canSave;
  try {
    const codes = (await getDocs(collection(db, 'challenges', key, 'codes'))).docs.map((d) => d.id);
    const gate = (await getDocs(collection(db, 'challenges', key, 'gate'))).docs.length > 0;
    const locked = gate || codes.length > 0;
    $('code-status').textContent = !locked ? '코드 없이 열려 있어요. 링크만 있으면 누구나 체크인할 수 있어요.'
      : canSave ? `지금 코드: ${codes.join(', ')}`
        : `코드가 남아 있어요${codes.length ? `: ${codes.join(', ')}` : ''}. 꺼야 링크만으로 체크인할 수 있어요.`;
    $('code-off').hidden = !locked;
    $('code-link-row').hidden = !(canSave && codes.length);
    if (codes.length) $('code-link').textContent = `${location.origin}/${category}/${slug}/?code=${codes[codes.length - 1]}`;
  } catch { $('code-status').textContent = '코드를 불러오지 못했어요.'; }
}

async function loadSeasons() {
  try {
    const all = await (await fetch('/challenges.json', { cache: 'no-store' })).json();
    loadReset(all);
    loadRename(all);
    loadSheets(all);
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const list = all.filter((c) => (c.bonus_date || c.end_date) >= today); // not ended
    seasons = list;
    show('codes', list.length > 0);
    $('code-season').replaceChildren(...list.map((c) => {
      const o = el('option', '', `${LABELS[c.category] || c.category} · ${c.title}`);
      o.value = `${c.category}-${c.slug}`;
      return o;
    }));
    showCodes();
  } catch { show('codes', false); }
}
// Clearing a season's attendance sheet. Only seasons that have not started are offered, so a
// running season's check-ins can never be picked here.
let resetPeople = [];
async function showReset() {
  const key = $('reset-season').value;
  $('reset-go').disabled = true;
  if (!key) return;
  try {
    resetPeople = (await getDocs(collection(db, 'challenges', key, 'participants'))).docs;
    const names = resetPeople.map((d) => d.data().name);
    $('reset-status').textContent = names.length ? `${names.length}명: ${names.join(', ')}` : '출석부가 비어 있어요.';
    $('reset-go').textContent = names.length ? `${names.length}명 지우기` : '지우기';
    $('reset-go').disabled = !names.length;
  } catch { $('reset-status').textContent = '출석부를 불러오지 못했어요.'; }
}
// Rename a participant. Their row's id is the lowercased nickname and the rules let nobody rename,
// so the owner makes the new row, moves the check-ins over one by one (the rules allow one added
// date per write), and deletes the old row only after the new one holds every date.
// How many nicknames are on each season's sheet (seasons that have not ended), newest sign-up last.
async function loadSheets(all) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const list = all.filter((c) => (c.bonus_date || c.end_date) >= today);
  show('sheets', list.length > 0);
  const rows = await Promise.all(list.map(async (c) => {
    const li = el('li');
    const title = `${LABELS[c.category] || c.category} · ${c.title}`;
    try {
      const docs = (await getDocs(collection(db, 'challenges', `${c.category}-${c.slug}`, 'participants'))).docs
        .sort((a, b) => (a.data().createdAt?.toMillis?.() || 0) - (b.data().createdAt?.toMillis?.() || 0));
      li.append(el('div', 'email', `${title}: ${docs.length}명`), el('div', 'meta', docs.map((x) => x.data().name).join(', ') || '아직 없어요'));
    } catch { li.append(el('div', 'email', title), el('div', 'meta', '불러오지 못했어요.')); }
    return li;
  }));
  $('sheet-rows').replaceChildren(...rows);
}

let renamePeople = [];
async function showRename(message) {
  const key = $('rename-season').value;
  $('rename-go').disabled = true;
  if (!key) return;
  try {
    renamePeople = (await getDocs(collection(db, 'challenges', key, 'participants'))).docs
      .sort((a, b) => a.data().name.localeCompare(b.data().name, 'ko'));
    $('rename-from').replaceChildren(...renamePeople.map((d) => {
      const o = el('option', '', `${d.data().name} (${(d.data().dates || []).length}번)`);
      o.value = d.id;
      return o;
    }));
    $('rename-status').textContent = message || (renamePeople.length ? '' : '출석부가 비어 있어요.');
    $('rename-go').disabled = !renamePeople.length;
  } catch { $('rename-status').textContent = '출석부를 불러오지 못했어요.'; }
}
function loadRename(all) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const list = all.filter((c) => (c.bonus_date || c.end_date) >= today); // not ended
  show('rename', list.length > 0);
  $('rename-season').replaceChildren(...list.map((c) => {
    const o = el('option', '', `${LABELS[c.category] || c.category} · ${c.title}`);
    o.value = `${c.category}-${c.slug}`;
    return o;
  }));
  showRename();
}
$('rename-season').addEventListener('change', () => showRename());
$('rename-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('rename-season').value;
  const from = renamePeople.find((d) => d.id === $('rename-from').value);
  const name = $('rename-to').value.trim();
  const status = (t) => { $('rename-status').textContent = t; };
  if (!from) return;
  if (!name || name.includes('/') || name === '.' || name === '..') { status('쓸 수 없는 닉네임이에요.'); return; }
  const id = name.toLowerCase();
  if (id === from.id) { status('지금 닉네임과 같아요. 대소문자만 바꾸는 건 안 돼요.'); return; }
  const old = from.data();
  const target = doc(db, 'challenges', key, 'participants', id);
  $('rename-go').disabled = true;
  try {
    const existing = await getDoc(target);
    const ask = existing.exists()
      ? `"${existing.data().name}"은 이미 있는 닉네임이에요.\n"${old.name}"의 체크 ${(old.dates || []).length}번을 거기에 합치고 "${old.name}"을 지울까요?`
      : `"${old.name}" → "${name}"\n체크 ${(old.dates || []).length}번을 옮기고 옛 닉네임을 지워요.`;
    if (!confirm(ask)) { $('rename-go').disabled = false; return; }
    if (!existing.exists()) await setDoc(target, { name, createdAt: serverTimestamp(), dates: [] });
    for (const date of old.dates || []) await updateDoc(target, { dates: arrayUnion(date) });
    const moved = new Set((await getDoc(target)).data().dates || []);
    if (!(old.dates || []).every((x) => moved.has(x))) throw new Error('not all dates moved');
    await deleteDoc(from.ref);
    $('rename-to').value = '';
    await showRename(`바꿨어요: ${old.name} → ${existing.exists() ? existing.data().name : name}`);
  } catch {
    // Nothing is lost: the old row is only deleted after every date is on the new one.
    await showRename('끝까지 바꾸지 못했어요. 옛 닉네임은 그대로 있어요. 같은 내용으로 다시 눌러 주세요.');
  }
});

function loadReset(all) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const list = all.filter((c) => c.start_date > today);
  show('reset', list.length > 0);
  $('reset-season').replaceChildren(...list.map((c) => {
    const o = el('option', '', `${LABELS[c.category] || c.category} · ${c.title}`);
    o.value = `${c.category}-${c.slug}`;
    return o;
  }));
  showReset();
}
$('reset-season').addEventListener('change', showReset);
$('reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('reset-season').value;
  const title = $('reset-season').selectedOptions[0]?.textContent || key;
  if (!resetPeople.length || !confirm(`${title}\n닉네임 ${resetPeople.length}개를 지워요. 되돌릴 수 없어요.`)) return;
  $('reset-go').disabled = true;
  try {
    const batch = writeBatch(db);
    for (const d of resetPeople) batch.delete(d.ref);
    await batch.commit();
    await showReset();
    $('reset-status').textContent = '다 지웠어요. 출석부가 비어 있어요.';
  } catch {
    $('reset-status').textContent = '지우지 못했어요. Firebase 규칙을 새로 게시했는지 확인해 주세요.';
    $('reset-go').disabled = false;
  }
});

$('code-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('code-link').textContent);
    $('code-copy-text').textContent = '복사됐어요';
  } catch { $('code-copy-text').textContent = '복사하지 못했어요'; }
  setTimeout(() => { $('code-copy-text').textContent = '복사'; }, 2500);
});
$('code-season').addEventListener('change', showCodes);
// Turning a code off removes the gate and every saved code, so the season is open to anyone with its link.
$('code-off').addEventListener('click', async () => {
  const key = $('code-season').value;
  const title = $('code-season').selectedOptions[0]?.textContent || key;
  if (!confirm(`${title}\n코드를 끄면 링크만 있으면 누구나 체크인할 수 있어요.`)) return;
  try {
    const batch = writeBatch(db);
    for (const name of ['gate', 'codes']) for (const x of (await getDocs(collection(db, 'challenges', key, name))).docs) batch.delete(x.ref);
    await batch.commit();
    await showCodes();
  } catch { $('code-status').textContent = '끄지 못했어요. 로그인한 계정을 확인해 주세요.'; }
});
$('code-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('code-season').value;
  const code = $('code-value').value.trim().toLowerCase();
  if (!/^[a-z0-9]{4,20}$/.test(code)) { $('code-status').textContent = '영문 소문자와 숫자로 4~20자여야 해요.'; return; }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'challenges', key, 'gate', 'on'), { on: true, updatedAt: serverTimestamp() });
    batch.set(doc(db, 'challenges', key, 'codes', code), { createdAt: serverTimestamp() });
    await batch.commit();
    $('code-value').value = '';
    await showCodes();
  } catch { $('code-status').textContent = '저장하지 못했어요. 로그인한 계정을 확인해 주세요.'; }
});
