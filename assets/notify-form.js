// Shared logic for every email signup form (the /notify page, the hub card, the ended screen).
// The form needs: input[name=email], a submit button, and an element with [data-error].
// Optional: input[name=category] checkboxes and input[name=consent].
// Firebase is loaded only when someone submits, so pages paint without it.
export const LABELS = { exercise: '운동', english: '영어' };
const STORE = 'challenge:subscriber';
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

export function savedSignup() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    return saved?.token && Array.isArray(saved.categories) ? saved : null;
  } catch { return null; }
}

export function doneText(categories) {
  const names = categories.map((c) => LABELS[c]).filter(Boolean).join(', ');
  return names ? `${names} 챌린지가 열리면 메일로 알려드릴게요.` : '챌린지가 열리면 메일로 알려드릴게요.';
}

/** Where a signup came from: the page, plus utm tags from the URL or the form's own defaults. */
function sourceFor(defaults) {
  const params = new URLSearchParams(location.search);
  const s = { page: location.pathname.slice(0, 120) };
  for (const k of UTM) {
    const v = params.get(k) || defaults?.[k];
    if (v) s[k] = String(v).slice(0, 120);
  }
  return s;
}

/**
 * @param form       the <form>
 * @param categories fixed list of categories, when the form has no checkboxes
 * @param utm        default utm tags for this form (URL params win)
 * @param onDone     called with the chosen categories after a successful signup
 */
export function mountNotifyForm(form, { categories: fixed, utm, onDone } = {}) {
  const emailEl = form.elements.email;
  const submit = form.querySelector('[type=submit]');
  const errorEl = form.querySelector('[data-error]');
  const consent = form.elements.consent;
  const boxes = [...form.querySelectorAll('input[name=category]')];
  const label = submit.textContent;
  let sending = false;

  const fail = (msg, focusEl) => {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    focusEl?.focus();
  };
  form.addEventListener('input', () => { errorEl.hidden = true; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const email = emailEl.value.trim().toLowerCase();
    const categories = boxes.length ? boxes.filter((b) => b.checked).map((b) => b.value) : [...(fixed || [])];
    if (!categories.length) return fail('운동, 영어 중 하나 이상 골라 주세요.', boxes[0]);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 254) return fail('이메일 주소를 확인해 주세요.', emailEl);
    if (consent && !consent.checked) return fail('이메일 수신 동의에 체크해 주세요.', consent);

    sending = true;
    submit.disabled = true;
    submit.textContent = '신청하는 중…';
    errorEl.hidden = true;
    try {
      const { addSubscriber } = await import('./subscribers.js');
      const token = await addSubscriber({ email, categories, source: sourceFor(utm) });
      try { localStorage.setItem(STORE, JSON.stringify({ token, categories })); } catch { /* ignore */ }
      form.reset();
      onDone?.(categories);
    } catch {
      fail('신청하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      sending = false;
      submit.disabled = false;
      submit.textContent = label;
    }
  });
}

export const DONE_TITLE = '알림 신청 완료';

/** After a signup the card says only that, in two lines: its question, note and form go. */
export function showInlineDone(form, categories) {
  const card = form.closest('.card') || form;
  const h = document.createElement('h2');
  h.textContent = DONE_TITLE;
  const p = document.createElement('p');
  p.className = 'card-note';
  p.textContent = doneText(categories);
  card.setAttribute('role', 'status');
  if (card === form) form.replaceWith(h, p); else card.replaceChildren(h, p);
}
