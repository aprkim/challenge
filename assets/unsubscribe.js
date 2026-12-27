// /unsubscribe?t=<token>: one-click unsubscribe from the link in every email.
import { unsubscribeToken } from './subscribers.js';

const $ = (id) => document.getElementById(id);
$('year').textContent = new Date().getFullYear();
const token = new URLSearchParams(location.search).get('t') || '';

function show(title, text, retry = false) {
  $('title').textContent = title;
  $('text').textContent = text;
  $('retry').hidden = !retry;
  $('actions').hidden = false;
}

async function run() {
  // Someone who came from the footer link, not from an email.
  if (!token) return show('메일에서 수신거부할 수 있어요.', '받은 메일 맨 아래의 수신거부 링크를 누르면 바로 처리돼요.');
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
    show('수신 거부됐어요.', '이제 챌린지 소식 메일을 보내지 않을게요. 그동안 함께해 주셔서 고마워요.');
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
