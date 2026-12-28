// End-to-end check of /notify and /unsubscribe at 375px against the Firebase emulators,
// using the real SDK and firestore.rules.
// Run: npm run e2e:notify   (or: node tests/e2e-notify.mjs [screenshotDir] inside `firebase emulators:exec`)
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8103', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8103';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

// Read straight from the Firestore emulator, bypassing rules (test only).
async function adminList() {
  const res = await fetch('http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/subscribers?pageSize=100',
    { headers: { Authorization: 'Bearer owner' } });
  assert.ok(res.ok, `emulator read failed: ${res.status}`);
  return ((await res.json()).documents || []).map((d) => ({ token: d.name.split('/').pop(), f: d.fields }));
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const newContext = async (opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...opts });
  if (process.env.FIREBASE_SDK_DIR) {
    const { readFile } = await import('node:fs/promises');
    await ctx.route('https://www.gstatic.com/firebasejs/10.12.5/*', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
  }
  return ctx;
};
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const step = (msg) => console.log('✓', msg);

try {
  const ctx = await newContext();
  const p = await ctx.newPage();
  const res = await p.goto(BASE + '/notify/?utm_source=kakao&utm_campaign=s3');
  assert.equal(res.status(), 200);
  assert.equal(await p.getAttribute('html', 'lang'), 'ko');
  assert.ok(await p.isChecked('input[value=exercise]'));
  assert.ok(await p.isChecked('input[value=english]'));
  assert.equal(await p.locator('#consent, .choice').count(), 0); // same form as the hub: no checkbox
  assert.equal((await p.textContent('.consent-note')).replace(/\u00a0/g, ' '), '알림 받기를 누르면 이메일 수신에 동의하게 됩니다.언제든 수신 거부할 수 있어요.');
  assert.equal(await p.textContent('.lead'), '받고 싶은 소식을 골라 주세요.');
  assert.equal((await p.textContent('.card-note')).replace(/\u00a0/g, ' '), '챌린지 소식만 보내요. 한 시즌에 많아야 세 번.');
  assert.equal(await p.locator('#form .card-note').evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))), 1);
  await shot(p, 'notify-1-form');
  step('/notify returns 200, Korean, both categories preselected, consent stated under the button');

  await p.click('#submit');
  assert.equal(await p.textContent('#error'), '이메일 주소를 확인해 주세요.');
  await p.fill('#email', '  Jieun@Example.com ');
  await p.locator('input[value=exercise]').uncheck({ force: true });
  await p.locator('input[value=english]').uncheck({ force: true });
  await p.click('#submit');
  assert.equal(await p.textContent('#error'), '운동, 영어 중 하나 이상 골라 주세요.');
  assert.equal((await adminList()).length, 0);
  step('validation: bad email, no category; nothing is stored');

  await p.locator('input[value=english]').check({ force: true });
  await p.click('#submit');
  await p.locator('#done:not([hidden])').waitFor();
  assert.equal(await p.textContent('#done-text'), '영어 챌린지가 열리면 메일로 알려드릴게요.');
  assert.match(await p.locator('#done').innerText(), /^알림 신청 완료\s+영어 챌린지가 열리면 메일로 알려드릴게요\.$/);
  assert.ok(await p.locator('#ask-title').isHidden() && await p.locator('#ask-lead').isHidden() && await p.locator('#form').isHidden());
  await shot(p, 'notify-2-done');
  let rows = await adminList();
  assert.equal(rows.length, 1);
  const { token, f } = rows[0];
  assert.match(token, /^[a-f0-9]{32}$/);
  assert.equal(f.email.stringValue, 'jieun@example.com');
  assert.deepEqual(f.categories.arrayValue.values.map((v) => v.stringValue), ['english']);
  assert.equal(f.unsubscribed.booleanValue, false);
  assert.ok(f.consentAt.timestampValue);
  const src = f.source.mapValue.fields;
  assert.equal(src.page.stringValue, '/notify/');
  assert.equal(src.utm_source.stringValue, 'kakao');
  assert.equal(src.utm_campaign.stringValue, 's3');
  step('signup stores lowercased email, categories, source page + utm, consent time, unsubscribed=false');

  await p.reload();
  await p.locator('#done:not([hidden])').waitFor();
  assert.ok(await p.locator('#form').isHidden());
  await p.click('#again');
  await p.locator('#form:not([hidden])').waitFor();
  step('return visit shows the confirmation; "다른 이메일로 신청하기" reopens the form');

  // ?c= preselects one category; both can be chosen.
  const p2 = await (await newContext({ colorScheme: 'dark' })).newPage();
  await p2.goto(BASE + '/notify/?c=exercise');
  assert.ok(await p2.isChecked('input[value=exercise]'));
  assert.ok(!(await p2.isChecked('input[value=english]')));
  await p2.locator('input[value=english]').check({ force: true });
  await p2.fill('#email', 'minji@example.com');
  await shot(p2, 'notify-3-dark');
  await p2.press('#email', 'Enter');
  await p2.locator('#done:not([hidden])').waitFor();
  assert.equal(await p2.textContent('#done-text'), '운동, 영어 챌린지가 열리면 메일로 알려드릴게요.');
  rows = await adminList();
  const both = rows.find((r) => r.f.email.stringValue === 'minji@example.com');
  assert.deepEqual(both.f.categories.arrayValue.values.map((v) => v.stringValue), ['exercise', 'english']);
  step('?c=exercise preselects one; choosing both stores both; Enter submits; dark mode renders');

  // Rules: the site can't read, list, edit or forge rows.
  const denied = await p.evaluate(async ({ SDK, token }) => {
    const { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, serverTimestamp } = await import(SDK);
    const { db, ready } = await import('/assets/firebase.js'); // the page loads Firebase only on submit
    await ready();
    const good = { email: 'x@example.com', categories: ['exercise'], source: { page: '/notify/' }, consentAt: serverTimestamp(), unsubscribed: false };
    const id = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const tries = {
      get: () => getDoc(doc(db, 'subscribers', token)),
      list: () => getDocs(collection(db, 'subscribers')),
      editEmail: () => updateDoc(doc(db, 'subscribers', token), { email: 'evil@example.com' }),
      resubscribe: () => updateDoc(doc(db, 'subscribers', token), { unsubscribed: false }),
      delete: () => deleteDoc(doc(db, 'subscribers', token)),
      badEmail: () => setDoc(doc(db, 'subscribers', id()), { ...good, email: 'not-an-email' }),
      upperEmail: () => setDoc(doc(db, 'subscribers', id()), { ...good, email: 'X@example.com' }),
      badCategory: () => setDoc(doc(db, 'subscribers', id()), { ...good, categories: ['spam'] }),
      noCategory: () => setDoc(doc(db, 'subscribers', id()), { ...good, categories: [] }),
      preUnsubscribed: () => setDoc(doc(db, 'subscribers', id()), { ...good, unsubscribed: true }),
      extraField: () => setDoc(doc(db, 'subscribers', id()), { ...good, admin: true }),
      longEmail: () => setDoc(doc(db, 'subscribers', id()), { ...good, email: 'a'.repeat(250) + '@b.co' }),
      emailNotString: () => setDoc(doc(db, 'subscribers', id()), { ...good, email: 5 }),
      threeCategories: () => setDoc(doc(db, 'subscribers', id()), { ...good, categories: ['exercise', 'english', 'exercise'] }),
      sourceNotMap: () => setDoc(doc(db, 'subscribers', id()), { ...good, source: '/notify/' }),
      longSource: () => setDoc(doc(db, 'subscribers', id()), { ...good, source: { page: 'x'.repeat(121) } }),
      sourceExtraKey: () => setDoc(doc(db, 'subscribers', id()), { ...good, source: { page: '/', other: 'x' } }),
      unsubscribedNotBool: () => setDoc(doc(db, 'subscribers', id()), { ...good, unsubscribed: 'false' }),
      badToken: () => setDoc(doc(db, 'subscribers', 'short'), good),
      fakeTime: () => setDoc(doc(db, 'subscribers', id()), { ...good, consentAt: new Date(0) }),
      overwrite: () => setDoc(doc(db, 'subscribers', token), good),
    };
    const out = {};
    for (const [k, fn] of Object.entries(tries)) out[k] = await fn().then(() => 'ALLOWED', (e) => e.code);
    out.okWithParticipant = await setDoc(doc(db, 'subscribers', id()), { ...good, participant: 'exercise-3/지은' }).then(() => 'ALLOWED', (e) => e.code);
    return out;
  }, { SDK, token });
  const { okWithParticipant, ...rest } = denied;
  for (const [k, v] of Object.entries(rest)) assert.equal(v, 'permission-denied', `${k}: ${v}`);
  assert.equal(okWithParticipant, 'ALLOWED');
  step(`rules deny ${Object.keys(rest).join(', ')}; a valid row with a participant link is accepted`);

  // Unsubscribe
  const u = await ctx.newPage();
  const ures = await u.goto(`${BASE}/unsubscribe/?t=${token}`);
  assert.equal(ures.status(), 200);
  await u.getByText('수신 거부 완료').waitFor();
  assert.equal(await u.textContent('#text'), '그동안 함께해 주셔서 감사합니다.');
  assert.ok(await u.locator('#home-btn').isHidden()); // the way home is a quiet link once it is done
  assert.equal(await u.getAttribute('#home-link', 'href'), '/');
  assert.ok(await u.locator('#home-link').evaluate((e) => e.getBoundingClientRect().left === document.querySelector('#text').getBoundingClientRect().left && e.getBoundingClientRect().height >= 44));
  if (shots) {
    await u.screenshot({ path: `${shots}/unsub-done-light.png`, fullPage: true });
    await u.emulateMedia({ colorScheme: 'dark' });
    await u.screenshot({ path: `${shots}/unsub-done-dark.png`, fullPage: true });
    await u.emulateMedia({ colorScheme: 'light' });
  }
  await shot(u, 'unsubscribe-1-done');
  rows = await adminList();
  const mine = rows.find((r) => r.token === token);
  assert.equal(mine.f.unsubscribed.booleanValue, true);
  assert.ok(mine.f.unsubscribedAt.timestampValue);
  assert.equal(mine.f.email.stringValue, 'jieun@example.com');
  assert.equal(rows.find((r) => r.f.email.stringValue === 'minji@example.com').f.unsubscribed.booleanValue, false);
  await u.goto(`${BASE}/unsubscribe/?t=${token}`); // clicking the link twice is fine
  await u.getByText('수신 거부 완료').waitFor();
  await p.goto(BASE + '/notify/');
  await p.locator('#form:not([hidden])').waitFor(); // this device's saved signup was cleared
  step('one-click unsubscribe flips only that row, is repeatable, and frees the form on this device');

  await u.goto(`${BASE}/unsubscribe/?t=${'0'.repeat(32)}`);
  await u.getByText('링크를 확인해 주세요.').waitFor();
  await u.goto(`${BASE}/unsubscribe/`);
  // Arriving from the footer link, with no token: enter the address instead.
  await u.getByText('챌린지 소식 메일을 그만 받으려면 이메일 주소를 입력해 주세요.').waitFor();
  assert.equal(await u.textContent('#title'), '메일 수신 거부');
  assert.equal(await u.textContent('#submit'), '수신 거부하기');
  const gap = () => u.evaluate(() => document.querySelector('#submit').getBoundingClientRect().top - document.querySelector('#email').getBoundingClientRect().bottom);
  const closed = await gap(); // no space is held for the error while it is hidden
  if (shots) for (const m of ['light', 'dark']) { await u.emulateMedia({ colorScheme: m }); await u.screenshot({ path: `${shots}/unsub-form-${m}.png`, fullPage: true }); }
  await u.emulateMedia({ colorScheme: 'light' });
  await u.click('#submit');
  assert.equal(await u.textContent('#error'), '이메일 주소를 다시 확인해 주세요.');
  // The error sits between the field and the button, lined up with the field's text.
  const pos = await u.evaluate(() => {
    const r = (id) => document.querySelector(id).getBoundingClientRect();
    const e = document.querySelector('#email'); const cs = getComputedStyle(e);
    const range = document.createRange(); range.selectNodeContents(document.querySelector('#error'));
    return { above: r('#error').top >= r('#email').bottom && r('#error').bottom <= r('#submit').top, dx: range.getBoundingClientRect().left - (r('#email').left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)) };
  });
  assert.ok(pos.above && Math.abs(pos.dx) < 1, JSON.stringify(pos));
  assert.ok((await gap()) > closed);
  if (shots) for (const m of ['light', 'dark']) { await u.emulateMedia({ colorScheme: m }); await u.screenshot({ path: `${shots}/unsub-error-${m}.png`, fullPage: true }); }
  await u.emulateMedia({ colorScheme: 'light' });
  await u.fill('#email', ' Minji@Example.com ');
  await u.click('#submit');
  await u.getByText('수신 거부 완료').waitFor();
  assert.ok(await u.locator('#form').isHidden());
  const after = (await adminList()).filter((r) => r.f.email.stringValue === 'minji@example.com');
  assert.equal(after.length, 2); // the signup, untouched, plus a row that says unsubscribed
  assert.deepEqual(after.map((r) => r.f.unsubscribed.booleanValue).sort(), [false, true]);

  step('unknown or missing token shows a clear message');

  for (const [page, path] of [[p, '/notify/'], [u, `/unsubscribe/?t=${token}`]]) {
    await page.goto(BASE + path);
    await page.waitForTimeout(400);
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(w[0] <= w[1], `horizontal scroll on ${path}: ${w}`);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, a, .toggle span, input[type=email]')]
        .map((el) => [el.outerHTML.slice(0, 60), el.getBoundingClientRect().height]).filter(([, h]) => h && h < 44));
    assert.deepEqual(small, [], `small tap targets on ${path}`);
    assert.ok(!(await page.content()).includes('—'), 'no em-dashes in copy');
  }
  step('375px: no horizontal scroll, every tap target ≥ 44px, no em-dashes');

  console.log('\nAll notify e2e checks passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  web.kill();
}
