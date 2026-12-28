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

const lines = (page, sel) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));

try {
  const names = ['April', '하늘이', 'Ella', '십파운드', '써니핏', 'BC', '노뚱'];
  for (const [i, n] of names.entries()) await seed('exercise-3', n, `2026-11-2${i}T00:00:00Z`);
  for (const [i, n] of ['April', '지은', '민지'].entries()) await seed('english-1', n, `2026-12-2${i}T00:00:00Z`);

  // Without Firebase the hub still paints everything, with space for the numbers already reserved.
  let { page, res } = await open('2026-12-27', { firebase: 'off' });
  assert.equal(res.status(), 200);
  assert.equal(new URL(page.url()).pathname, '/'); // no redirect into a season
  assert.equal(await page.getAttribute('html', 'lang'), 'ko');
  assert.equal(await page.textContent('h1'), '오늘도 했다.');
  assert.equal((await page.textContent('.hero .lead')).replace(/\u00a0/g, ' '), '매일 조금씩, 에이프릴과 함께 성장해요.');
  assert.equal(await page.locator('.hero-note').count(), 0);
  assert.equal(await page.getAttribute('.wordmark', 'href'), 'https://aprkim.com');
  assert.equal(await page.locator('.site-header .site-name').count(), 0); // the h1 already says it
  assert.equal(await page.getAttribute('.site-footer a >> nth=0', 'href'), '/unsubscribe/');
  assert.equal(await page.locator('.steps').count(), 0);
  // Order: hero, how it works, upcoming, live, email form.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main > :not([hidden]):not(noscript)')].map((e) => e.id || e.className)), ['hero', 'upcoming', 'live', 'notify']);

  const up = page.locator('#upcoming .season');
  assert.equal(await up.count(), 2); // English on Jan 1, exercise season 4 on Jan 11; hidden seasons are not listed
  assert.match(await up.first().innerText(), /영어\s+5일 뒤에 시작\s+영어로 쓰는 감사일기\s+하루 한 줄 영어 감사일기로 새해를\s시작해요\.\s+1월 1일 ~ 1월 14일 · 주중 매일 · 목표 10회\s+카톡방 들어가기$/);
  assert.match(await up.nth(1).innerText(), /운동\s+15일 뒤에 시작\s+새해 4주 챌린지\s+주 4회 운동으로 2027년을 건강하게\s시작해요\.\s+1월 11일 ~ 2월 7일 · 주 4회 · 목표 16회\s+카톡방은 1월 2일에 열려요$/);
  // People join in the open chat: the button goes there in a new tab, and the card itself is not a link.
  assert.equal(await page.locator('#upcoming a.season').count(), 0);
  assert.deepEqual(await page.locator('#upcoming .season a.btn').evaluateAll((els) => els.map((e) => [e.href, e.target])), [['https://open.kakao.com/o/g3wLO8wf', '_blank']]); // season 4 shares the room with season 3, so its button waits until Jan 2
  assert.equal(await page.locator('#upcoming .season').nth(1).locator('a').count(), 0);
  const purple = await page.locator('#upcoming .btn').first().evaluate((e) => getComputedStyle(e).backgroundColor);
  // A live card without a button has the neutral border.
  assert.equal(await page.locator('#live .season').evaluate((e) => getComputedStyle(e).borderColor), await page.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--line)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }));
  assert.equal(await up.nth(0).evaluate((e) => getComputedStyle(e).borderColor), purple); // only cards with the join button are purple
  assert.notEqual(await up.nth(1).evaluate((e) => getComputedStyle(e).borderColor), purple);
  assert.equal(await up.nth(0).locator('.btn').count(), 1);
  const [bw, cw] = await up.nth(0).evaluate((e) => [e.querySelector('.btn').getBoundingClientRect().width, e.clientWidth - parseFloat(getComputedStyle(e).paddingLeft) * 2]);
  assert.ok(Math.abs(bw - cw) < 1, 'join button is full width');
  const filled = (sel) => page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)');
  assert.ok(await filled('#upcoming .btn >> nth=0'));
  assert.ok(!(await filled('#notify .btn'))); // outlined while a join button is on the page
  assert.equal(await page.locator('#notify .btn').evaluate((e) => getComputedStyle(e).borderColor), purple);

  assert.equal(await page.locator('#live .season-desc').count(), 0); // a season without one has no extra line
  const live = page.locator('#live .season');
  assert.equal(await live.count(), 1);
  assert.match(await live.innerText(), /운동\s+4일 남았어요\s+연말 6주 챌린지\s+11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회\s+카톡방에서 진행 중$/);
  assert.equal(await page.locator('#live a').count(), 0); // no login there, so the hub does not link into it
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.together b, .avatar').count(), 0);
  assert.equal(await page.locator('.signed').count(), 0);
  // With no number the line takes no space: the button follows the meta line with one normal gap.
  assert.deepEqual(await page.locator('#upcoming .season').evaluateAll((els) => els.map((e) => Math.round((e.querySelector('.btn') || e.querySelector('.season-wait')).getBoundingClientRect().top - e.querySelector('.season-meta').getBoundingClientRect().bottom))), [10, 10]);
  const before = await page.locator('.season').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));

  assert.equal((await page.textContent('#notify-title')).replace(/\u00a0/g, ' '), '챌린지가 열리면 알려드릴게요.');
  assert.equal(await page.locator('#notify .card-note').count(), 0);
  assert.equal(await page.getAttribute('#hub-form input[name=email]', 'placeholder'), '이메일 주소');
  assert.equal(await page.locator('.consent-note').evaluate((e) => getComputedStyle(e).textAlign), 'left');
  assert.equal((await page.locator('.consent-note').innerText()).replace(/\u00a0/g, ' '), '알림 받기를 누르면 이메일 수신에 동의하게 됩니다.\n언제든 수신 거부할 수 있어요.');
  // One sentence per line where it fits; on a narrow card the first breaks after "누르면", never leaving a word alone.
  const widths = await page.locator('.consent-note').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const by = new Map(); for (const x of r.getClientRects()) by.set(Math.round(x.top), (by.get(Math.round(x.top)) || 0) + x.width); return [...by.values()]; });
  assert.ok(widths.length <= 3 && widths.every((w) => w > 90), `consent note lines: ${widths}`);
  // No line is left with a single orphaned word.
  // A description may take two lines on a card, but never leaves one word alone on the last.
  for (const d of await page.locator('.season-desc').all()) {
    const last = await d.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const rects = [...r.getClientRects()]; const bottom = Math.max(...rects.map((x) => x.bottom)); return rects.filter((x) => Math.abs(x.bottom - bottom) < 2).reduce((w, x) => w + x.width, 0); });
    assert.ok(last > 90, `description ends on a short line (${last}px)`);
  }
  for (const [sel, want] of [['.hero .lead', 1], ['.season-meta', 1], ['.together-text span', 1]]) {
    assert.equal(await lines(page, sel), want, `${sel} wraps`);
  }
  step('/ paints without Firebase: new hero, two upcoming cards with the open chat button, live card, email form last');

  ({ page, res } = await open('2026-12-27'));
  await page.locator('.together b').waitFor();
  assert.equal(await page.textContent('.together b'), '7명이 같이 하는 중');
  assert.deepEqual(await page.locator('.avatar').allTextContents(), ['A', '하', 'E', '십', '써']);
  // Upcoming cards show no count, even with people on the sheet, and no card changes height.
  assert.ok(!(await page.locator('#upcoming').innerText()).includes('준비됐어요'));
  assert.deepEqual(await page.locator('.season').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)), before);
  if (shots) await page.screenshot({ path: `${shots}/hub-1-live.png`, fullPage: true });
  step('counts load afterwards (live: people and initials; upcoming: sign-ups) and no card changes height');

  // Inline signup: both categories on, same validation as /notify, tagged utm_source=hub.
  assert.ok(await page.isChecked('#hub-form input[value=exercise]'));
  assert.ok(await page.isChecked('#hub-form input[value=english]'));
  await page.click('#hub-form .btn');
  assert.equal(await page.textContent('#hub-form [data-error]'), '이메일 주소를 확인해 주세요.');
  await page.locator('#hub-form input[value=exercise]').uncheck({ force: true });
  await page.fill('#hub-form input[name=email]', 'Hub@Example.com');
  await page.click('#hub-form .btn');
  await page.getByText('알림 신청 완료').waitFor();
  // The card now holds just the two lines: no question, no promise line, no form, no inner box.
  assert.match(await page.locator('#notify').innerText(), /^알림 신청 완료\s+영어 챌린지가 열리면 메일로 알려드릴게요\.$/);
  assert.deepEqual(await page.locator('#notify > *').evaluateAll((els) => els.map((e) => e.tagName)), ['H2', 'P']);
  if (shots) for (const m of ['light', 'dark']) { await page.emulateMedia({ colorScheme: m }); await page.locator('#notify').screenshot({ path: `${shots}/hub-card-done-${m}.png` }); }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await page.getByText('알림 신청 완료').waitFor(); // remembered on this device
  assert.deepEqual(await page.locator('#notify > *').evaluateAll((els) => els.map((e) => e.tagName)), ['H2', 'P']);
  const docs = await fetch('http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/subscribers', { headers: { Authorization: 'Bearer owner' } }).then((r) => r.json());
  const f = docs.documents.find((d) => d.fields.email.stringValue === 'hub@example.com').fields;
  assert.deepEqual(f.categories.arrayValue.values.map((v) => v.stringValue), ['english']);
  assert.equal(f.source.mapValue.fields.utm_source.stringValue, 'hub');
  assert.equal(f.source.mapValue.fields.page.stringValue, '/');
  if (shots) await page.screenshot({ path: `${shots}/hub-3-signed-up.png`, fullPage: true });
  step('inline signup on the hub stores the email with utm_source=hub and shows the confirmation');

  ({ page } = await open('2026-11-19'));
  assert.match(await page.locator('#upcoming .season').first().innerText(), /내일 시작/); // soonest first
  assert.equal(await page.locator('#upcoming .season').first().evaluate((e) => e.tagName), 'DIV'); // season 3 has no join code: information only
  assert.ok(await page.locator('#live').isHidden());
  step('the day before the start it is listed under upcoming');

  ({ page } = await open('2027-01-01'));
  assert.match(await page.locator('#live .season').first().innerText(), /보너스 데이예요/);
  assert.match(await page.locator('#live .season').nth(1).innerText(), /영어\s+13일 남았어요\s+영어로 쓰는 감사일기/); // both run on Jan 1
  ({ page } = await open('2027-01-02', { colorScheme: 'dark' }));
  // Season 3 is over, so season 4's card now sends people to the room.
  assert.deepEqual(await page.locator('#upcoming .season a.btn').evaluateAll((els) => els.map((e) => e.href)), ['https://open.kakao.com/o/gJPOtxxi']);
  assert.equal(await page.locator('.season-wait').count(), 0);
  assert.equal(await page.locator('#live .season').count(), 1); // only the English season is left
  assert.ok(await page.locator('#empty').isHidden());
  assert.match(await page.locator('#ended .season').innerText(), /운동\s+종료\s+연말 6주 챌린지/);
  assert.equal(await page.getAttribute('#ended a.season', 'href'), '/exercise/3/'); // results are read-only, so this one is a link
  assert.match(await page.locator('#ended .season').innerText(), /결과 보기/);
  assert.equal((await page.textContent('#ended .season-meta')).replace(/\u00a0/g, ' '), '2026년 11월 20일 ~ 12월 31일 · 주 4회 · 목표 24회'); // past seasons say which year
  assert.ok(!(await page.locator('#upcoming, #live').allInnerTexts()).join('').includes('년 1월')); // open seasons do not
  if (shots) await page.screenshot({ path: `${shots}/hub-2-ended-dark.png`, fullPage: true });
  step('live through the Jan 1 bonus day; from Jan 2 it moves to past challenges');

  // Long after everything has ended: the email form is the one action, right under the hero.
  ({ page } = await open('2027-06-01'));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main > :not([hidden]):not(noscript)')].map((e) => e.id || e.className)), ['hero', 'empty', 'notify', 'ended']);
  assert.equal((await page.textContent('#notify-title')).replace(/\u00a0/g, ' '), '챌린지가 열리면 알려드릴게요.');
  assert.ok(await page.locator('#notify .btn').evaluate((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)')); // filled when it is the only action
  step('with nothing open, the email form moves up under the hero and its button is filled');

  ({ page } = await open('2026-12-27'));
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(w[0] <= w[1], `horizontal scroll ${w}`);
  const small = await page.evaluate(() => [...document.querySelectorAll('a, button, .toggle span')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height).filter((h) => h < 44));
  assert.deepEqual(small, []);
  assert.ok(!(await page.locator('body').innerText()).includes('—'));
  assert.equal((await page.goto(BASE + '/nope/nothing')).status(), 404);
  step('375px: no horizontal scroll, tap targets ≥ 44px, no em-dashes; unknown paths still return 404');
  console.log('\nAll hub e2e checks passed');
} finally {
  await browser.close();
  web.kill();
}
