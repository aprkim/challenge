// /unsubscribe?t=<token>: one-click unsubscribe from the link in every email.
// Without a token (the footer link) it asks for the address instead.
import { addSubscriber, unsubscribeToken } from './subscribers.js';

const $ = (id) => document.getElementById(id);
$('year').textContent = new Date().getFullYear();
const token = new URLSearchParams(location.search).get('t') || '';

function show(title, text, retry = false, done = false) {
  $('title').textContent = title;
  $('text').textContent = text;
  $('retry').hidden = !retry;
  // Once it is done there is nothing left to do here, so the way home is a quiet link.
  $('home-btn').hidden = done;
  $('home-link').hidden = !done;
  $('form').hidden = true;
  $('actions').hidden = false;
}

const DONE = ['수신 거부 완료', '그동안 함께해 주셔서 감사합니다.', false, true];

/**
 * Nobody can look a subscriber up by address through the site, so this stores a new row for
 * the address that is already unsubscribed. The list counts an address as unsubscribed when
 * its newest row says so. It also unsubscribes the signup remembered on this device.
 */
let sending = false;
$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  const email = $('email').value.trim().toLowerCase();
  const fail = (msg) => { $('error').textContent = msg; $('error').hidden = false; };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 254) { $('email').focus(); return fail('이메일 주소를 다시 확인해 주세요.'); }
  sending = true;
  $('error').hidden = true;
  $('submit').disabled = true;
  $('submit').textContent = '처리하는 중…';
  try {
    const row = await addSubscriber({ email, categories: ['exercise', 'english'], source: { page: location.pathname, utm_source: 'unsubscribe' } });
    await unsubscribeToken(row);
    try {
      const saved = JSON.parse(localStorage.getItem('challenge:subscriber') || 'null');
      if (saved?.token) await unsubscribeToken(saved.token).catch(() => {});
      localStorage.removeItem('challenge:subscriber');
    } catch { /* ignore */ }
    show(...DONE);
  } catch {
    fail('수신 거부하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
  } finally {
    sending = false;
    $('submit').disabled = false;
    $('submit').textContent = '수신 거부하기';
  }
});

async function run() {
  // Someone who came from the footer link, not from an email.
  if (!token) {
    $('title').textContent = '메일 수신 거부';
    $('text').textContent = '챌린지 소식 메일을 그만 받으려면 이메일 주소를 입력해 주세요.';
    $('form').hidden = false;
    return;
  }
  if (!/^[a-f0-9]{32}$/.test(token)) {
    return show('링크를 확인해 주세요.', '수신 거부 링크가 올바르지 않아요. 메일에 있는 링크를 다시 눌러 주세요.');
  }
  $('actions').hidden = true;
  try {
    await unsubscribeToken(token);
    try {
      const saved = JSON.parse(localStorage.getItem('challenge:subscriber') || 'null');
      if (saved?.token === token) localStorage.removeItem('challenge:subscriber');
    } catch { /* ignore */ }
    show(...DONE);
  } catch (e) {
    // A token that doesn't exist is rejected by the rules, the same as a bad link.
    if (e?.code === 'permission-denied' || e?.code === 'not-found') {
      show('링크를 확인해 주세요.', '수신 거부 링크가 올바르지 않아요. 메일에 있는 링크를 다시 눌러 주세요.');
    } else {
      show('수신 거부하지 못했어요.', '연결을 확인하고 다시 시도해 주세요.', true);
    }
  }
}

$('retry').addEventListener('click', run);
run();
