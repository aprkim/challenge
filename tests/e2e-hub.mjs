// End-to-end check of the hub (/) at 375px. The hub needs no Firebase, so no emulators.
// Run: npm run e2e:hub   (or: node tests/e2e-hub.mjs [screenshotDir])
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8105', EMULATOR: '' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8105';
const browser = await chromium.launch();
const step = (msg) => console.log('✓', msg);

async function open(date, colorScheme = 'light') {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|www\.gstatic\.com/, (route) => route.abort());
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  const res = await page.goto(BASE + '/');
  await page.waitForFunction(() => !document.getElementById('live').hidden || !document.getElementById('empty').hidden || !document.getElementById('upcoming').hidden);
  return { page, res, requests };
}

try {
  let { page, res, requests } = await open('2026-12-27');
  assert.equal(res.status(), 200);
  assert.equal(new URL(page.url()).pathname, '/'); // no redirect into a season
  assert.equal(await page.getAttribute('html', 'lang'), 'ko');
  assert.equal(await page.textContent('h1'), '오늘도 했다.');
  assert.equal(await page.textContent('.hero .lead'), 'April과 같이 하는 챌린지예요. 지금은 운동과 영어.');
  assert.equal(await page.getAttribute('.wordmark', 'href'), 'https://aprkim.com');
  assert.ok(!requests.some((u) => /firebase|app\.js|api\.js/.test(u)), 'hub loads no Firebase or check-in code');
  const live = page.locator('#live .season');
  assert.equal(await live.count(), 1); // the hidden test season is not listed
  assert.match(await live.innerText(), /운동\s+4일 남았어요\s+연말 6주 챌린지\s+11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회\s+카톡방에서 진행 중이에요\./);
  assert.ok(await page.locator('#upcoming').isHidden());
  assert.ok(await page.locator('#ended').isHidden());
  assert.ok(await page.locator('#empty').isHidden());
  assert.equal(await page.getAttribute('.card .btn', 'href'), '/notify/?utm_source=hub');
  if (shots) await page.screenshot({ path: `${shots}/hub-1-live.png`, fullPage: true });
  step('/ stays on the hub (200, Korean, hero copy) and lists season 3 as in progress, not the hidden test');

  // No login on the check-in screen, so the hub must not lead strangers into it.
  assert.equal(await page.locator('main a[href*="/exercise"]').count(), 0);
  assert.equal(await live.evaluate((e) => e.tagName), 'DIV');
  assert.deepEqual(await page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), ['/notify/?utm_source=hub']);
  step('the season card is information only: the hub has no link into the check-in screen');

  ({ page } = await open('2026-11-19'));
  assert.match(await page.locator('#upcoming .season').innerText(), /내일 시작해요/);
  assert.ok(await page.locator('#live').isHidden());
  step('the day before the start it is listed under upcoming');

  ({ page } = await open('2027-01-01'));
  assert.match(await page.locator('#live .season').innerText(), /보너스 데이예요/);
  ({ page } = await open('2027-01-02', 'dark'));
  assert.ok(await page.locator('#live').isHidden());
  assert.ok(!(await page.locator('#empty').isHidden()));
  assert.match(await page.locator('#ended .season').innerText(), /끝난 챌린지예요\s+연말 6주 챌린지/);
  assert.equal(await page.getAttribute('#ended a.season', 'href'), '/exercise/3'); // results are read-only, so this one is a link
  assert.match(await page.locator('#ended .season').innerText(), /결과 보기/);
  if (shots) await page.screenshot({ path: `${shots}/hub-2-ended-dark.png`, fullPage: true });
  step('live through the Jan 1 bonus day; from Jan 2 it moves to past challenges and the empty note shows');

  const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(w[0] <= w[1], `horizontal scroll ${w}`);
  const small = await page.evaluate(() => [...document.querySelectorAll('a, button')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height).filter((h) => h < 44));
  assert.deepEqual(small, []);
  assert.ok(!(await page.content()).includes('—'));
  const nf = await page.goto(BASE + '/no/such/page');
  assert.equal(nf.status(), 404);
  step('375px: no horizontal scroll, tap targets ≥ 44px, no em-dashes; unknown paths still return 404');

  console.log('\nAll hub e2e checks passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  web.kill();
}
