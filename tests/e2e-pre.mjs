// End-to-end check of a season page before its start date, at 375px against the Firebase
// emulators: it is an attendance sheet being filled in, not the check-in screens.
// Run: npm run e2e:pre
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8121', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8121';
const DOCS = 'http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
async function put(path, id, fields) {
  const res = await fetch(`${DOCS}/${path}?documentId=${encodeURIComponent(id)}`, { method: 'POST', headers: owner, body: JSON.stringify({ fields }) });
  assert.ok(res.ok, `seed ${path}/${id}: ${res.status}`);
}
const person = (key, name, at) => put(`challenges/${key}/participants`, name.toLowerCase(), { name: { stringValue: name }, createdAt: { timestampValue: at }, dates: { arrayValue: { values: [] } } });

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
async function phone(date, colorScheme = 'light') {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
  if (process.env.FIREBASE_SDK_DIR) {
    await ctx.route('https://www.gstatic.com/firebasejs/10.12.5/*', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
    });
  }
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
  return page;
}
const sheet = () => fetch(`${DOCS}/challenges/exercise-4/participants`, { headers: owner }).then((r) => r.json()).then((j) => (j.documents || []).length);
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const step = (s) => console.log('✓ ' + s);
const URL4 = BASE + '/exercise/4/';

try {

  // Nobody on the sheet yet: one card, one purple button, nothing disabled, no footnote.
  const a = await phone('2026-12-28');
  await a.goto(URL4 + '?code=move2027'); // an old link with a code still opens, and the code is dropped from the address
  await a.getByText('출석부에 닉네임을 올려 주세요').waitFor();
  assert.equal(new URL(a.url()).search, '');
  assert.equal(await a.locator('#code').count(), 0); // no join code is asked for
  await a.getByText('출석부에 닉네임을 올려 주세요').waitFor();
  assert.match(await a.locator('.intro').innerText(), /운동\s+14일 뒤에 시작\s+새해 4주 챌린지\s+주 4회 운동으로 2027년을 건강하게\s시작해요\.\s+1월 11일 ~ 2월 7일 · 주 4회 · 목표 16회/);
  assert.equal(await a.getAttribute('#newname', 'placeholder'), '카톡방에서 쓰는 닉네임');
  assert.equal((await a.textContent('.join-note')).replace(/\u00a0/g, ' '), '실명이 아니어도 돼요. 카톡방 닉네임과 같게 해 주세요.');
  assert.deepEqual(await a.locator('main button').allTextContents(), ['등록하기']);
  const [bw, fw] = await a.locator('.join').evaluate((f) => [f.querySelector('.btn').getBoundingClientRect().width, f.clientWidth - parseFloat(getComputedStyle(f).paddingLeft) * 2]);
  assert.ok(Math.abs(bw - fw) < 1, 'button is full width');
  assert.equal(await a.locator('.pills, .names, .name-btn, .footnote, button:disabled, .nav, .calendar').count(), 0);
  await shot(a, 'pre-1-none-light');
  // ?preview=1 before the start shows the first day's check-in screens on this device only.
  const pv = await phone('2026-12-28');
  await pv.goto(URL4 + '?preview=1');
  await pv.getByText('미리 보기 · 1월 11일로 보는 중이에요').waitFor();
  await pv.getByText('처음이라면 닉네임을 등록해 주세요').waitFor();
  assert.equal(await pv.getByText('출석부에 닉네임을 올려 주세요').count(), 0);
  await pv.context().close();
  step('pre-start with nobody registered: header, one card, one full-width 등록하기');

  for (const [i, n] of ['하늘이', 'Ella', '십파운드'].entries()) await person('exercise-4', n, `2026-12-2${i}T00:00:00Z`);
  await a.reload();
  await a.getByText('출석부에 닉네임을 올려 주세요').waitFor();
  // Others being on the sheet changes nothing here: no count and no list of nicknames.
  const body = await a.locator('main').innerText();
  assert.ok(!/준비됐어요|하늘이|Ella|십파운드/.test(body));
  assert.equal(await a.locator('.pills, .names, .name-btn').count(), 0);
  await shot(a, 'pre-2-three-light');
  step('with three registered the page looks the same: no count, no nicknames');

  await a.click('text=등록하기'); // empty: nothing happens
  assert.equal(await a.locator('.pre-done').count(), 0);
  await a.fill('#newname', 'a/b');
  await a.click('text=등록하기');
  await a.getByText('쓸 수 없는 닉네임이에요. 다른 닉네임으로 해 주세요.').waitFor();
  await a.fill('#newname', '  민지 ');
  await a.click('text=등록하기');
  await a.locator('.pre-done').waitFor();
  assert.match(await a.locator('.pre-done').innerText(), /^등록됐어요, 민지 님\.\s+1월 11일부터 여기서 체크인해요\.\s+다른 닉네임으로$/);
  assert.equal(await sheet(), 4);
  assert.equal(await a.locator('form.join, .howto, a[href*="open.kakao"], .nav, .calendar').count(), 0); // no form, no open-chat button, no check-in screen
  await shot(a, 'pre-3-done-light');
  step('registering shows the done state: nickname, start date, a link to change it');

  await a.reload();
  await a.locator('.pre-done').waitFor(); // a returning visitor lands on it
  assert.match(await a.locator('.pre-done').innerText(), /등록됐어요, 민지 님/);
  await shot(a, 'pre-4-returning-light');
  await a.click('text=다른 닉네임으로');
  await a.getByText('출석부에 닉네임을 올려 주세요').waitFor();
  await a.fill('#newname', 'ella'); // an existing nickname selects that person
  await a.click('text=등록하기');
  await a.getByText('등록됐어요, Ella 님.').waitFor();
  assert.equal(await sheet(), 4); // nobody was added
  step('returning visitor lands on the done state; 다른 닉네임으로 goes back; an existing nickname selects that person');

  const w = await a.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(w[0] <= w[1]);
  const small = await a.evaluate(() => [...document.querySelectorAll('main a, main button, main input')].map((e) => e.getBoundingClientRect().height).filter((h) => h < 44));
  assert.deepEqual(small, []);

  // On the start date the same device goes straight to the check-in screens.
  await a.clock.setFixedTime(new Date('2027-01-11T12:00:00'));
  await a.reload();
  await a.locator('.calendar').waitFor();
  assert.equal(await a.textContent('.who-name'), 'Ella');
  assert.equal(await a.textContent('.who-sub'), '다른 닉네임으로');
  assert.equal(await a.locator('.season-desc').count(), 0); // not in the in-app views
  const fresh = await phone('2027-01-11');
  await fresh.goto(URL4);
  await fresh.getByText('내 닉네임을 눌러 주세요').waitFor();
  step('from the start date it is the check-in screens again');

  // The live nickname screen: before a pick, after a pick, adding a new nickname.
  await fresh.getByText('처음이라면 닉네임을 등록해 주세요').waitFor();
  assert.equal(await fresh.locator('.cta').count(), 0); // no continue button until a nickname is picked
  assert.equal(await fresh.locator('.footnote').count(), 0); // the nickname screen says nothing about checking in
  assert.equal(await fresh.textContent('.join .btn'), '등록하기');
  // No filled purple button yet: 등록하기 is outlined, on the same tint as the hub's notify card.
  const look = () => fresh.locator('.join').evaluate((f) => { const b = getComputedStyle(f.querySelector('.btn')); return { bg: b.backgroundColor, line: b.borderTopColor, card: getComputedStyle(f).backgroundColor, opacity: getComputedStyle(f).opacity }; });
  assert.deepEqual(await look(), { bg: 'rgba(0, 0, 0, 0)', line: 'rgb(107, 90, 144)', card: 'rgb(246, 244, 250)', opacity: '1' });
  // The placeholder fits its field at 375px.
  const ph = await fresh.locator('#newname').evaluate((e) => {
    const c = document.createElement('canvas').getContext('2d');
    const st = getComputedStyle(e, '::placeholder');
    c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const need = c.measureText(e.placeholder).width + (parseFloat(st.letterSpacing) || 0) * e.placeholder.length;
    return { need, have: e.clientWidth - parseFloat(getComputedStyle(e).paddingLeft) * 2, size: st.fontSize };
  });
  assert.ok(ph.need <= ph.have, `placeholder is cut off: ${JSON.stringify(ph)}`);
  await shot(fresh, 'live-1-before-pick-light');
  await fresh.getByRole('button', { name: '하늘이', exact: true }).click();
  assert.equal(await fresh.textContent('.cta'), '하늘이 님으로 계속하기');
  // Order: names, continue, then the card, which steps back while a nickname is picked.
  const tops = await fresh.evaluate(() => ['.names', '.cta', '.join'].map((q) => document.querySelector(q).getBoundingClientRect().top));
  assert.deepEqual(tops, [...tops].sort((x, y) => x - y));
  assert.equal(await fresh.locator('.welcome .btn:not(.btn-outline)').count(), 1); // one filled button
  await fresh.waitForTimeout(250);
  assert.equal((await look()).opacity, '0.5');
  // Tapping the field drops the pick and brings the card back.
  await fresh.locator('#newname').focus();
  await fresh.waitForTimeout(250);
  assert.equal(await fresh.locator('.cta').count(), 0);
  assert.equal(await fresh.locator('.name-btn[aria-pressed="true"]').count(), 0);
  assert.equal((await look()).opacity, '1');
  assert.ok(await fresh.locator('#newname').evaluate((e) => e === document.activeElement));
  await shot(fresh, 'live-2-after-pick-light');
  await fresh.fill('#newname', '새사람');
  await fresh.click('.join .btn');
  await fresh.getByText('새사람 님으로 계속하기').waitFor();
  await shot(fresh, 'live-3-added-light');
  step('live season: 계속하기 appears under the list after a pick; the card dims, and tapping its field unpicks');

  if (shots) {
    const d = await phone('2026-12-28', 'dark');
    await d.goto(URL4);
    await d.getByText('출석부에 닉네임을 올려 주세요').waitFor();
    await shot(d, 'pre-2-form-dark');
    await d.fill('#newname', '민지');
    await d.click('text=등록하기');
    await d.locator('.pre-done').waitFor();
    await shot(d, 'pre-3-done-dark');
    const dl = await phone('2027-01-11', 'dark');
    await dl.goto(URL4);
    await dl.getByRole('button', { name: '하늘이', exact: true }).click();
    await shot(dl, 'live-2-after-pick-dark');
    for (const mode of ['light', 'dark']) {
      const h = await phone('2026-12-28', mode);
      await h.goto(BASE + '/');
      await h.locator('#upcoming .season').first().waitFor();
      await h.waitForTimeout(800);
      await shot(h, `hub-${mode}`);
    }
  }
  console.log('\nAll pre-start e2e checks passed');
} finally {
  await browser.close();
  web.kill();
}
