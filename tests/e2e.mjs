// End-to-end check on two emulated phones (iPhone- and Android-sized) against the
// Firebase emulators, using the real Firebase SDK and firestore.rules.
// Run: npm run e2e   (or: node tests/e2e.mjs [screenshotDir] inside `firebase emulators:exec`)
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { todayLocal, addDays, pickCurrent } from '../assets/dates.js';

// Uses the machine's Playwright (global install, resolved through NODE_PATH).
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const today = todayLocal();

const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8102', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8102';

// Write straight to the Firestore emulator, bypassing rules (test setup only).
async function adminSetDates(key, pid, dates) {
  const url = `http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/participants/${encodeURIComponent(pid)}?updateMask.fieldPaths=dates`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { dates: { arrayValue: { values: dates.map((d) => ({ stringValue: d })) } } } }),
  });
  assert.ok(res.ok, `emulator write failed: ${res.status}`);
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const iphone = await browser.newContext({ ...devices['iPhone 13'] });
const android = await browser.newContext({ ...devices['Pixel 5'] });

// If gstatic.com is unreachable (sandboxed CI), serve the identical CDN builds that ship
// in the firebase@10.12.5 npm package: set FIREBASE_SDK_DIR to node_modules/firebase.
if (process.env.FIREBASE_SDK_DIR) {
  const { readFile } = await import('node:fs/promises');
  for (const ctx of [iphone, android]) {
    await ctx.route('https://www.gstatic.com/firebasejs/10.12.5/*', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
  }
}
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const step = (msg) => console.log('✓', msg);

try {
  // --- /exercise redirects to the current challenge; Welcome copy (/ is the hub: tests/e2e-hub.mjs) ---
  const a = await iphone.newPage();
  const real = JSON.parse(readFileSync(new URL('../challenges.json', import.meta.url), 'utf8'));
  const current = pickCurrent(real.filter((c) => c.category === 'exercise'), today);
  await a.goto(BASE + '/exercise');
  await a.waitForURL(`**/exercise/${current.slug}/`);
  await a.getByText(current.title).waitFor();
  await a.goto(BASE + '/exercise/003');
  await a.waitForURL('**/exercise/3/');
  await a.getByText('연말 6주 챌린지').waitFor();
  assert.equal(await a.locator('.meta').textContent(), '11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회');
  assert.equal(await a.locator('.intro .chip').textContent(), '운동');
  assert.equal(await a.getAttribute('html', 'lang'), 'ko');
  assert.equal(await a.getAttribute('.site-header .wordmark', 'href'), 'https://aprkim.com');
  assert.equal(await a.getAttribute('.site-header .site-name', 'href'), '/');
  assert.equal(await a.locator('.site-footer').count(), 1);
  assert.equal(await a.locator('.cta').count(), 0); // nobody has joined, so there is no name to pick yet
  assert.equal(await a.locator('#newname').count(), 1);
  assert.equal(await a.locator('.names').count(), 0);
  step(`/exercise → /exercise/${current.slug} (current), /exercise/003 → /exercise/3, Welcome copy, no pick-a-name button while empty`);

  await a.fill('#newname', 'April');
  await a.press('#newname', 'Enter');
  await a.getByRole('button', { name: 'April 님으로 계속하기' }).waitFor();
  assert.equal(await a.getAttribute('.name-btn', 'aria-pressed'), 'true');
  await shot(a, '1-welcome');
  await a.getByRole('button', { name: 'April 님으로 계속하기' }).click();
  await a.locator('.progress-card').waitFor();
  assert.equal(await a.locator('.cal-row').count(), 7); // weekday header + 6 weeks
  // Days up to today can be tapped; later ones are disabled (all of them before Nov 20).
  const s3 = real.find((c) => c.category === 'exercise' && c.slug === '3');
  const open = [...Array(43).keys()].map((i) => addDays(s3.start_date, i)).filter((d) => d <= today).length;
  assert.equal(await a.locator('.day:not([disabled])').count(), open);
  assert.equal(await a.locator('.wd').allTextContents().then((x) => x.join(' ')), '금 토 일 월 화 수 목');
  assert.equal(await a.locator('.bonus-row .num').textContent(), '1/1');
  await shot(a, '2-main-before-start');
  step('join via Enter, Continue, calendar Fri–Thu × 6 + Jan 1, only future days disabled');

  // --- running challenge: check, uncheck, persist ---
  await a.goto(BASE + '/test/t1');
  await a.fill('#newname', 'April');
  await a.click('text=등록하기');
  await a.click('text=April 님으로 계속하기');
  const day = (d) => a.locator(`[data-date="${d}"]`);
  assert.match(await day(today).getAttribute('class'), /today/);
  assert.ok(await day(addDays(today, 1)).isDisabled());
  assert.match(await day(addDays(today, 1)).getAttribute('class'), /future/);
  for (const d of [today, addDays(today, -1), addDays(today, -7)]) await day(d).click();
  await day(addDays(today, -7)).click(); // tap again removes
  await a.waitForTimeout(300);
  assert.equal(await a.locator('.ring .big').textContent(), '2');
  assert.equal(await a.locator('.status').textContent(), '22번 남았어요');
  assert.equal(await a.locator('.week').textContent().then((t) => /^이번 주 \d\/4$/.test(t)), true);
  await a.reload();
  await a.locator('.progress-card').waitFor();
  assert.equal(await a.locator('.ring .big').textContent(), '2');
  assert.equal(await day(today).getAttribute('aria-pressed'), 'true');
  assert.equal(await day(addDays(today, -7)).getAttribute('aria-pressed'), 'false');
  step('toggle on/off, today outlined, future disabled, persists after reload (skips Welcome)');

  // --- second device ---
  const b = await android.newPage();
  await b.goto(BASE + '/test/t1');
  await b.getByRole('button', { name: 'April', exact: true }).waitFor();
  await b.fill('#newname', '민지');
  await b.click('text=등록하기');
  await b.click('text=민지 님으로 계속하기');
  await b.locator(`[data-date="${addDays(today, -2)}"]`).click();
  await b.waitForTimeout(300);
  await b.click('.nav >> text=모두');
  await b.locator('.result').waitFor();
  assert.equal(await b.locator('.result-total b').textContent(), '3번');
  assert.equal(await b.locator('.result-sub').textContent(), '2명 참여 · 0명 목표 달성');
  const rowsB = await b.locator('.row').allInnerTexts();
  assert.match(rowsB[0], /1\s+April\s+2\/24/);
  assert.match(rowsB[1], /2\s+민지\s+나\s+1\/24/);
  await shot(b, '3-everyone-android');
  step('second device sees April, joins, Everyone shows shared totals and Me badge');

  await a.click('.nav >> text=모두');
  await a.waitForTimeout(300);
  assert.equal(await a.locator('.result-total b').textContent(), '3번');
  await b.click('text=내 체크인');
  await b.locator(`[data-date="${addDays(today, -5)}"]`).click();
  await a.waitForFunction(() => document.querySelector('.result-total b')?.textContent === '4번', null, { timeout: 5000 });
  step('first device Everyone matches, and updates live when the other phone checks in');

  // --- goal reached + bonus ---
  await a.click('text=내 체크인');
  for (let i = 0; i < 25; i++) {
    const d = addDays(today, -i);
    if ((await day(d).getAttribute('aria-pressed')) === 'false') await day(d).click();
  }
  await a.waitForTimeout(500);
  assert.equal(await a.locator('.ring .big').textContent(), '24');
  assert.equal(await a.locator('.status').textContent(), '24번 + 보너스 1번');
  await a.locator('.pill', { hasText: '목표 달성' }).waitFor();
  await shot(a, '4-main-goal-reached');
  await a.click('.nav >> text=모두');
  await a.waitForTimeout(300);
  assert.match((await a.locator('.row').allInnerTexts())[0], /April\s+나\s+24 \+1/);
  assert.equal(await a.locator('.result-sub').textContent(), '2명 참여 · 1명 목표 달성');
  assert.equal(await a.locator('.result-total b').textContent(), '27번');
  await shot(a, '5-everyone-iphone');
  step('25 check-ins → "24 + 1 bonus", Goal reached pill, board "24 +1"');

  // --- rollback when the server rejects a write (rules cap a list at 100 dates) ---
  await b.click('text=내 체크인');
  const bday = (d) => b.locator(`[data-date="${d}"]`);
  const filler = Array.from({ length: 100 }, (_, i) => addDays('2020-01-01', i));
  await adminSetDates('test-t1', '민지', filler);
  await bday(addDays(today, -4)).waitFor();
  await b.waitForTimeout(300);
  await bday(addDays(today, -4)).click();
  await b.locator('#toast:not([hidden])').waitFor();
  await b.waitForTimeout(200);
  assert.equal(await bday(addDays(today, -4)).getAttribute('aria-pressed'), 'false');
  assert.equal(await b.locator('.ring .big').textContent(), '0'); // out-of-range dates never count
  step('server-rejected check-in rolls back with a toast; junk dates are not counted');

  // --- Not you? ---
  await a.click('text=내 체크인');
  await a.click('text=다른 닉네임으로');
  await a.getByText('내 닉네임을 눌러 주세요').waitFor();
  assert.equal(await a.locator('.cta').count(), 0); // nothing picked, so no continue button
  await a.reload();
  await a.getByText('내 닉네임을 눌러 주세요').waitFor();
  step('"Not you?" clears identity and returns to Welcome');

  // --- layout sanity: no horizontal scroll, tap targets ---
  for (const p of [a, b]) {
    await p.goto(BASE + '/test/t1');
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(w[0] <= w[1], `horizontal scroll ${w}`);
  }
  const small = await b.evaluate(() =>
    [...document.querySelectorAll('button, a')].map((el) => el.getBoundingClientRect()).filter((r) => r.height && r.height < 44).length);
  assert.equal(small, 0);
  // a is signed out (welcome screen); b is still 민지 (my check-ins, then everyone).
  for (const [pg, hash] of [[a, ''], [b, ''], [b, '#everyone']]) {
    await pg.goto(BASE + '/test/t1' + hash);
    await pg.locator('main.page').waitFor();
    await pg.waitForTimeout(300);
    const text = await pg.locator('body').innerText();
    assert.doesNotMatch(text.replace(/April Kim|Liha LLC|April|test/g, ''), /[A-Za-z]{3,}/, `English left on screen: ${hash}`);
    assert.ok(!text.includes('—'));
    const small = await pg.evaluate(() =>
      [...document.querySelectorAll('button, a')].map((el) => el.getBoundingClientRect()).filter((r) => r.height && r.height < 44).length);
    assert.equal(small, 0, `small tap targets ${hash}`);
  }
  step('no horizontal scroll; every button/link ≥ 44px tall; no English labels or em-dashes left');

  console.log('\nAll e2e checks passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  web.kill();
}
