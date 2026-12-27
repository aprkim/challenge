// /notify: sign up for emails about upcoming challenges, per category.
//   ?c=exercise or ?c=english preselects one category; utm_* params are stored with the signup.
import { addSubscriber } from './subscribers.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
const done = $('done');
const errorEl = $('error');
const submit = $('submit');
const LABELS = { exercise: '운동', english: '영어' };
const STORE = 'challenge:subscriber';

const params = new URLSearchParams(location.search);
$('year').textContent = new Date().getFullYear();

const boxes = [...form.querySelectorAll('input[name=category]')];
const only = params.get('c');
if (LABELS[only]) for (const b of boxes) b.checked = b.value === only;

function source() {
  const s = { page: location.pathname.slice(0, 120) };
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const v = params.get(k);
    if (v) s[k] = v.slice(0, 120);
  }
  return s;
}

function showDone(categories) {
  const names = categories.map((c) => LABELS[c]).filter(Boolean).join(', ');
  $('done-text').textContent = names
    ? `${names} 챌린지가 열리면 메일로 알려드릴게요.`
    : '챌린지가 열리면 메일로 알려드릴게요.';
  form.hidden = true;
  done.hidden = false;
}

function fail(msg, focusEl) {
  errorEl.textContent = msg;
  errorEl.hidden = false;
  focusEl?.focus();
}

// A return visit on the same device shows the confirmation instead of the form.
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved?.token && Array.isArray(saved.categories)) showDone(saved.categories);
} catch { /* private mode or bad data: just show the form */ }

$('again').addEventListener('click', () => {
  done.hidden = true;
  form.hidden = false;
  $('email').focus();
});

form.addEventListener('input', () => { errorEl.hidden = true; });

let sending = false;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  const emailEl = $('email');
  const email = emailEl.value.trim().toLowerCase();
  const categories = boxes.filter((b) => b.checked).map((b) => b.value);
  if (!categories.length) return fail('운동, 영어 중 하나 이상 골라 주세요.', boxes[0]);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 254) return fail('이메일 주소를 확인해 주세요.', emailEl);
  if (!$('consent').checked) return fail('이메일 수신 동의에 체크해 주세요.', $('consent'));

  sending = true;
  submit.disabled = true;
  submit.textContent = '신청하는 중…';
  errorEl.hidden = true;
  try {
    const token = await addSubscriber({ email, categories, source: source() });
    try { localStorage.setItem(STORE, JSON.stringify({ token, categories })); } catch { /* ignore */ }
    form.reset();
    showDone(categories);
    done.focus();
  } catch {
    fail('신청하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
  } finally {
    sending = false;
    submit.disabled = false;
    submit.textContent = '알림 받기';
  }
});
