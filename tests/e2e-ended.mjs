// End-to-end check of the season-ended (results) screen at 375px against the Firebase emulators.
// Run: npm run e2e:ended
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { todayLocal, addDays } from '../assets/dates.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const today = todayLocal();
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8106', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8106';

async function seed(key, name, at, dates) {
  const url = `http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/participants?documentId=${encodeURIComponent(name.toLowerCase())}`;
  const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { name: { stringValue: name }, createdAt: { timestampValue: at },
      dates: { arrayValue: { values: dates.map((d) => ({ stringValue: d })) } } } }) });
  assert.ok(res.ok, `seed failed: ${res.status} ${await res.text()}`);
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
async function context() {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  if (process.env.FIREBASE_SDK_DIR) {
    const { readFile } = await import('node:fs/promises');
    await ctx.route('https://www.gstatic.com/firebasejs/10.12.5/*', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
  }
  return ctx;
}
const step = (msg) => console.log('✓', msg);
const d = (n) => addDays(today, n);

try {
  // test/t0 ended ten days ago with goal 3 (see scripts/dev-server.mjs).
  await seed('test-t0', '지은', '2026-01-01T00:00:00Z', [d(-30), d(-29), d(-28), d(-27)]);
  await seed('test-t0', '민지', '2026-01-02T00:00:00Z', [d(-20)]);
  await seed('test-t0', 'April', '2026-01-03T00:00:00Z', [d(-15), d(-14), d(-13), d(-5), d(-1)]); // last two are after the end
  await seed('exercise-3', '지은', '2026-11-20T00:00:00Z', ['2026-11-20', '2026-12-31', '2027-01-01']);

  const ctx = await context();
  const p = await ctx.newPage();
  await p.goto(BASE + '/test/t0');
  await p.locator('.ended').waitFor();
  assert.equal(await p.textContent('h1'), '지난 테스트 챌린지');
  assert.match(await p.textContent('.meta'), /끝난 챌린지예요$/);
  assert.equal(await p.textContent('.summary .total'), '8번'); // 4 + 1 + 3; dates outside the season don't count
  assert.equal(await p.textContent('.summary .sub'), '3명 참여 · 2명 목표 달성');
  assert.deepEqual(await p.locator('.finishers li').allTextContents(), ['지은', 'April']);
  assert.equal(await p.locator('.mine').count(), 0);
  assert.equal(await p.getAttribute('.notify .cta', 'href'), '/notify/?c=test&utm_source=season-end&utm_campaign=test-t0');
  assert.match(await p.locator('.next').innerText(), /테스트 챌린지/);
  step('ended season shows totals, participants, goal count and finisher names, plus the notify button');

  assert.equal(await p.locator('.day, #newname, .name-btn, .nav, .who, button').count(), 0);
  assert.equal(await p.locator('.rank, .row').count(), 0);
  step('results are read-only: no name picker, no check-in buttons, no ranking');

  await p.evaluate(() => localStorage.setItem('challenge:test-t0:participant', '민지'));
  await p.reload();
  await p.locator('.mine').waitFor();
  assert.equal(await p.textContent('.mine'), '민지님은 1번 했어요.');
  await p.evaluate(() => localStorage.setItem('challenge:test-t0:participant', 'april'));
  await p.reload();
  assert.equal(await p.locator('.mine').textContent(), 'April님은 3번 했어요. 목표 달성!');
  if (shots) await p.screenshot({ path: `${shots}/ended-1-results.png`, fullPage: true });
  step('a returning participant sees their own count');

  await p.click('.notify .cta');
  await p.waitForURL('**/notify/?c=test**');
  step('the notify button opens the signup page');

  // Season 3 flips on its own: live through the Jan 1 bonus day, results from Jan 2.
  const at = async (date) => {
    const page = await (await context()).newPage();
    await page.clock.setFixedTime(new Date(`${date}T09:00:00`));
    await page.goto(BASE + '/exercise/3');
    await page.locator('main.page').waitFor();
    return page;
  };
  const jan1 = await at('2027-01-01');
  assert.equal(await jan1.locator('.ended').count(), 0);
  await jan1.getByRole('button', { name: '지은', exact: true }).waitFor();
  const jan2 = await at('2027-01-02');
  await jan2.locator('.ended').waitFor();
  assert.equal(await jan2.textContent('h1'), '연말 6주 챌린지');
  assert.equal(await jan2.textContent('.meta'), '11월 20일 ~ 12월 31일 · 끝난 챌린지예요');
  assert.equal(await jan2.textContent('.summary .total'), '3번'); // the Jan 1 bonus day counts
  assert.equal(await jan2.getAttribute('.notify .cta', 'href'), '/notify/?c=exercise&utm_source=season-end&utm_campaign=exercise-3');
  if (shots) await jan2.screenshot({ path: `${shots}/ended-2-season3-jan2.png`, fullPage: true });
  step('season 3: check-in screen on Jan 1, results on Jan 2, with nothing stored');

  // Left open overnight: returning to the tab flips it without a reload.
  await jan1.clock.setFixedTime(new Date('2027-01-02T08:00:00'));
  await jan1.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await jan1.locator('.ended').waitFor();
  step('a tab left open past the last day switches to results when reopened');

  for (const page of [p, jan2]) {
    if (page === p) await page.goto(BASE + '/test/t0');
    await page.locator('.ended').waitFor();
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(w[0] <= w[1], `horizontal scroll ${w}`);
    const small = await page.evaluate(() => [...document.querySelectorAll('button, a')].map((e) => e.getBoundingClientRect().height).filter((h) => h && h < 44));
    assert.deepEqual(small, []);
    assert.ok(!(await page.locator('main').innerText()).includes('—'));
  }
  step('375px: no horizontal scroll, tap targets ≥ 44px, no em-dashes');

  console.log('\nAll ended e2e checks passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  web.kill();
}
