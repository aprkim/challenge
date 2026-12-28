// End-to-end check of join codes at 375px against the Firebase emulators: a protected season
// only lets in people who entered its code, and firestore.rules enforces it.
// Run: npm run e2e:code
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8108', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8108';
const DOCS = 'http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const SDK = 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

async function put(path, id, fields) {
  const res = await fetch(`${DOCS}/${path}?documentId=${id}`, { method: 'POST', headers: owner, body: JSON.stringify({ fields }) });
  assert.ok(res.ok, `seed ${path}/${id}: ${res.status}`);
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
async function phone() {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
  if (process.env.FIREBASE_SDK_DIR) {
    await ctx.route('https://www.gstatic.com/firebasejs/10.12.5/*', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
    });
  }
  return ctx.newPage();
}
/** Tries writes straight against Firestore from the page, as someone bypassing the screen would. */
const attempt = (page, what) => page.evaluate(async ({ SDK, what }) => {
  const { doc, setDoc, getDoc, getDocs, collection, updateDoc, arrayUnion, serverTimestamp } = await import(SDK);
  const { db, ready } = await import('/assets/firebase.js');
  const user = await ready();
  const base = ['challenges', 'test-t2'];
  const ops = {
    join: () => setDoc(doc(db, ...base, 'participants', 'hacker'), { name: 'hacker', createdAt: serverTimestamp(), dates: [] }),
    checkin: () => updateDoc(doc(db, ...base, 'participants', '기존'), { dates: arrayUnion('2026-12-27') }),
    listCodes: () => getDocs(collection(db, ...base, 'codes')),
    getCode: () => getDoc(doc(db, ...base, 'codes', 'thanks2027')),
    memberNoCode: () => setDoc(doc(db, ...base, 'members', user.uid), { joinedAt: serverTimestamp() }),
    memberWrongCode: () => setDoc(doc(db, ...base, 'members', user.uid), { code: 'wrong123', joinedAt: serverTimestamp() }),
    memberForOther: () => setDoc(doc(db, ...base, 'members', 'someone-else'), { code: 'thanks2027', joinedAt: serverTimestamp() }),
    makeCode: () => setDoc(doc(db, ...base, 'codes', 'mine1234'), {}),
    openGate: () => setDoc(doc(db, ...base, 'gate', 'on'), {}),
    readBoard: () => getDocs(collection(db, ...base, 'participants')),
  };
  return ops[what]().then(() => 'ALLOWED', (e) => e.code);
}, { SDK, what });
const step = (msg) => console.log('✓', msg);

try {
  // test/t2 is a live, hidden, protected season (see scripts/dev-server.mjs).
  await put('challenges/test-t2/gate', 'on', { on: { booleanValue: true } });
  await put('challenges/test-t2/codes', 'thanks2027', {});
  await put('challenges/test-t2/participants', encodeURIComponent('기존'), { name: { stringValue: '기존' }, createdAt: { timestampValue: '2026-12-20T00:00:00Z' }, dates: { arrayValue: {} } });

  const a = await phone();
  await a.goto(BASE + '/test/t2/');
  await a.getByText('Enter the join code').waitFor();
  assert.equal(await a.locator('.name-btn, #newname, .day').count(), 0);
  assert.equal(await a.textContent('h1'), '코드 테스트 챌린지');
  // Someone without the code is pointed to the group chat, where the link is shared.
  assert.equal(await a.getAttribute('.howto a', 'href'), 'https://open.kakao.com/o/test');
  assert.match(await a.locator('.howto').innerText(), /No code yet\?\s+Join the open chat to get the link\.\s+Join the open chat/);
  if (shots) await a.screenshot({ path: `${shots}/code-1-ask.png`, fullPage: true });
  step('a protected season asks for the join code before showing names or check-ins');

  for (const what of ['join', 'checkin', 'listCodes', 'getCode', 'memberNoCode', 'memberWrongCode', 'memberForOther', 'makeCode', 'openGate']) {
    assert.equal(await attempt(a, what), 'permission-denied', what);
  }
  assert.equal(await attempt(a, 'readBoard'), 'ALLOWED'); // the hub's count still works
  step('without the code the rules refuse joining, checking in, reading codes, and faking membership');

  await a.fill('#code', 'nope1234');
  await a.click('.cta');
  await a.getByText("That code doesn't match. Check the group chat again.").waitFor();
  await a.fill('#code', ' Thanks2027 '); // capitals and spaces are forgiven
  await a.press('#code', 'Enter');
  await a.getByText("Who's checking in?").waitFor();
  await a.fill('#newname', '새사람');
  await a.click('button.btn-ink');
  await a.click('text=Continue as 새사람');
  await a.locator('.day.today').click();
  await a.locator('.day.today.checked').waitFor();
  await a.waitForTimeout(500);
  assert.equal(await a.locator('.toast:visible').count(), 0);
  assert.equal(await attempt(a, 'listCodes'), 'permission-denied'); // members still cannot read codes
  step('wrong code shows a message; the right code lets them join and check in');

  await a.reload();
  await a.locator('.progress-card').waitFor();
  assert.equal(await a.locator('#code').count(), 0);
  step('the code is asked only once per device');

  const b = await phone();
  await b.goto(BASE + '/test/t2/?code=thanks2027');
  await b.getByText("Who's checking in?").waitFor();
  assert.equal(new URL(b.url()).search, ''); // the code does not stay in the address bar
  assert.deepEqual(await b.locator('.name-btn').allTextContents(), ['기존', '새사람']);
  const c = await phone();
  await c.goto(BASE + '/test/t2/?code=wrong999');
  await c.getByText("The code in that link doesn't match. Check the group chat again.").waitFor();
  step('a link from the group chat carrying the code lets people in without typing; a wrong one asks');

  // A season without a gate is exactly as before.
  const d = await phone();
  await d.goto(BASE + '/test/t1/');
  await d.getByText('Pick your name to start').waitFor();
  await d.fill('#newname', '자유');
  await d.click('button.btn-ink');
  await d.getByText('Continue as 자유').waitFor();
  step('a season without a join code works as before');

  for (const page of [a, c]) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const small = await page.evaluate(() => [...document.querySelectorAll('a, button, input')].map((e) => e.getBoundingClientRect()).filter((r) => r.height && r.height < 44).length);
    assert.equal(small, 0);
  }
  assert.equal(await c.locator('.btn:not(.btn-ghost):visible').count(), 1);
  step('375px: no horizontal scroll, tap targets ≥ 44px, one purple button');
  console.log('\nAll join-code e2e checks passed');
} finally {
  await browser.close();
  web.kill();
}
