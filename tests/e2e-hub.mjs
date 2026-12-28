// End-to-end check of the hub (/) at 375px against the Firebase emulators.
// Run: npm run e2e:hub
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8105', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8105';
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const step = (msg) => console.log('✓', msg);

async function seed(key, name, at) {
  const url = `http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/participants?documentId=${encodeURIComponent(name.toLowerCase())}`;
  const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { name: { stringValue: name }, createdAt: { timestampValue: at }, dates: { arrayValue: { values: [] } } } }) });
  assert.ok(res.ok, `seed failed: ${res.status}`);
}

/** firebase: 'on' serves the SDK, 'off' blocks it, to prove the hub paints without it. */
async function open(date, { colorScheme = 'light', firebase = 'on' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
  const { readFile } = await import('node:fs/promises');
  await ctx.route('https://www.gstatic.com/firebasejs/10.12.5/*', async (route) => {
    if (firebase === 'off' || !process.env.FIREBASE_SDK_DIR) return firebase === 'off' ? route.abort() : route.continue();
    const file = new URL(route.request().url()).pathname.split('/').pop();
    route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
  const res = await page.goto(BASE + '/');
  await page.waitForFunction(() => !document.getElementById('live').hidden || !document.getElementById('empty').hidden || !document.getElementById('upcoming').hidden);
  return { page, res };
}

try {
  const names = ['April', '하늘이', 'Ella', '십파운드', '써니핏', 'BC', '노뚱'];
  for (const [i, n] of names.entries()) await seed('exercise-3', n, `2026-11-2${i}T00:00:00Z`);

  // Without Firebase the hub still paints everything, with the row's space already reserved.
  let { page, res } = await open('2026-12-27', { firebase: 'off' });
  assert.equal(res.status(), 200);
  assert.equal(new URL(page.url()).pathname, '/'); // no redirect into a season
  assert.equal(await page.getAttribute('html', 'lang'), 'ko');
  assert.equal(await page.textContent('h1'), '오늘도 했다.');
  assert.equal(await page.textContent('.hero .lead'), 'April과 함께하는 영어와 운동 챌린지!');
  assert.equal(await page.getAttribute('.wordmark', 'href'), 'https://aprkim.com');
  assert.equal(await page.textContent('.card h2'), '다음 챌린지,열리면 알려드릴게요.'); // broken after the comma on purpose
  assert.equal((await page.textContent('.card .card-note')).replace(/\u00a0/g, ' '), '챌린지 소식만 보내요. 한 시즌에 많아야 세 번.');
  // The page exists to collect emails: the form comes first, then what is opening, then what is running.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main > section:not([hidden])')].map((e) => e.id || e.className)), ['hero', 'card', 'upcoming', 'live']);
  assert.equal(await page.locator('.site-header .site-name').count(), 0); // the h1 already says it
  assert.equal(await page.getAttribute('.site-footer a >> nth=0', 'href'), '/unsubscribe/');
  // Nothing on the hub wraps: each of these sits on one line at 375px.
  for (const [sel, want] of [['.hero .lead', 1], ['.season-meta', 1], ['.together-text span', 1], ['.card h2', 2], ['.card .card-note', 1], ['.consent-note', 2]]) {
    const lines = await page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
    assert.equal(lines, want, `${sel} wraps`);
  }
  let live = page.locator('#live .season');
  assert.equal(await live.count(), 1); // hidden seasons are not listed
  assert.match(await live.innerText(), /운동\s+4일 남았어요\s+연말 6주 챌린지\s+11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회\s+카톡방에서 진행 중$/);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.together b').count(), 0);
  assert.equal(await page.locator('.avatar').count(), 0);
  const heightWithout = await live.evaluate((e) => e.getBoundingClientRect().height);
  assert.match(await page.locator('#upcoming .season').innerText(), /영어\s+5일 뒤에 시작해요\s+영어로 쓰는 감사일기\s+1월 1일 ~ 1월 14일 · 매일 · 목표 14회\s+참여하기$/);
  assert.equal(await page.getAttribute('#upcoming a.season', 'href'), '/english/1/'); // protected by a join code, so it can be linked
  assert.ok(await page.locator('#ended').isHidden());
  step('/ paints without Firebase: hero, season 3 in progress, only the "카톡방" line in the row');

  ({ page, res } = await open('2026-12-27'));
  live = page.locator('#live .season');
  await page.locator('.together b').waitFor();
  assert.equal(await page.textContent('.together b'), '7명이 같이 하는 중');
  assert.deepEqual(await page.locator('.avatar').allTextContents(), ['A', '하', 'E', '십', '써']);
  assert.equal(await live.evaluate((e) => e.getBoundingClientRect().height), heightWithout);
  if (shots) await page.screenshot({ path: `${shots}/hub-1-live.png`, fullPage: true });
  step('the count and up to five initials load afterwards, and the card does not change height');

  // No login on the check-in screen, so the hub must not lead strangers into it.
  assert.equal(await page.locator('#live a').count(), 0);
  assert.equal(await live.evaluate((e) => e.tagName), 'DIV');
  step('the season card is information only: the hub has no link into the check-in screen');

  // Inline signup: both categories on, same validation as /notify, tagged utm_source=hub.
  assert.ok(await page.isChecked('#hub-form input[value=exercise]'));
  assert.ok(await page.isChecked('#hub-form input[value=english]'));
  await page.click('#hub-form .btn');
  assert.equal(await page.textContent('#hub-form [data-error]'), '이메일 주소를 확인해 주세요.');
  await page.locator('#hub-form input[value=exercise]').uncheck({ force: true });
  await page.fill('#hub-form input[name=email]', 'Hub@Example.com');
  await page.click('#hub-form .btn');
  await page.locator('.card .form-done').waitFor();
  assert.match(await page.locator('.card .form-done').innerText(), /신청됐어요\.\s+영어 챌린지가 열리면 메일로 알려드릴게요\./);
  const docs = await fetch('http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/subscribers', { headers: { Authorization: 'Bearer owner' } }).then((r) => r.json());
  const f = docs.documents.find((d) => d.fields.email.stringValue === 'hub@example.com').fields;
  assert.deepEqual(f.categories.arrayValue.values.map((v) => v.stringValue), ['english']);
  assert.equal(f.source.mapValue.fields.utm_source.stringValue, 'hub');
  assert.equal(f.source.mapValue.fields.page.stringValue, '/');
  assert.equal(await page.locator('.btn:visible').count(), 0); // the one purple button is gone once used
  if (shots) await page.screenshot({ path: `${shots}/hub-3-signed-up.png`, fullPage: true });
  step('inline signup on the hub stores the email with utm_source=hub and shows the confirmation');

  ({ page } = await open('2026-11-19'));
  assert.match(await page.locator('#upcoming .season').first().innerText(), /내일 시작해요/); // soonest first
  assert.ok(await page.locator('#live').isHidden());
  step('the day before the start it is listed under upcoming');

  ({ page } = await open('2027-01-01'));
  assert.match(await page.locator('#live .season').first().innerText(), /보너스 데이예요/);
  assert.match(await page.locator('#live .season').nth(1).innerText(), /영어\s+13일 남았어요\s+영어로 쓰는 감사일기/); // both run on Jan 1
  ({ page } = await open('2027-01-02', { colorScheme: 'dark' }));
  assert.equal(await page.locator('#live .season').count(), 1); // only the English season is left
  assert.ok(await page.locator('#empty').isHidden());
  assert.match(await page.locator('#ended .season').innerText(), /운동\s+종료\s+연말 6주 챌린지/);
  assert.equal(await page.getAttribute('#ended a.season', 'href'), '/exercise/3/'); // results are read-only, so this one is a link
  assert.match(await page.locator('#ended .season').innerText(), /결과 보기/);
  if (shots) await page.screenshot({ path: `${shots}/hub-2-ended-dark.png`, fullPage: true });
  step('live through the Jan 1 bonus day; from Jan 2 it moves to past challenges');

  const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(w[0] <= w[1], `horizontal scroll ${w}`);
  assert.equal(await page.locator('.btn:visible').count(), 1); // exactly one filled purple button
  const small = await page.evaluate(() => [...document.querySelectorAll('a, button, .toggle span')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height).filter((h) => h < 44));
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
