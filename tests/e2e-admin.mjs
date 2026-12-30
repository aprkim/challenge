// End-to-end check of /admin/ (the owner's subscriber list) at 375px against the Firebase
// emulators and firestore.rules. Google sign-in is replaced by emulator test accounts.
// Run: npm run e2e:admin
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const web = spawn('node', ['scripts/dev-server.mjs'], { env: { ...process.env, PORT: '8104', EMULATOR: '1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = 'http://localhost:8104';
const FS = 'http://localhost:8085';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.5';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

async function seed(id, email, categories, { unsubscribed = false, at, source = { page: '/notify/' } } = {}) {
  const str = (v) => ({ stringValue: v });
  const res = await fetch(`${FS}/v1/projects/demo-challenge/databases/(default)/documents/subscribers?documentId=${id}`, {
    method: 'POST', headers: owner,
    body: JSON.stringify({ fields: {
      email: str(email), categories: { arrayValue: { values: categories.map(str) } }, unsubscribed: { booleanValue: unsubscribed },
      consentAt: { timestampValue: at }, source: { mapValue: { fields: Object.fromEntries(Object.entries(source).map(([k, v]) => [k, str(v)])) } },
    } }),
  });
  assert.ok(res.ok, `seed failed: ${res.status} ${await res.text()}`);
}
async function account(email) {
  const res = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password1', returnSecureToken: true }) });
  assert.ok(res.ok, `account failed: ${res.status}`);
  return (await res.json()).localId;
}
async function setRules(content) {
  const res = await fetch(`${FS}/emulator/v1/projects/demo-challenge:securityRules`, {
    method: 'PUT', headers: owner, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
  assert.ok(res.ok, `rules failed: ${res.status} ${await res.text()}`);
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
if (process.env.FIREBASE_SDK_DIR) {
  const { readFile } = await import('node:fs/promises');
  await ctx.route(`${SDK}/*`, async (route) => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    route.fulfill({ contentType: 'text/javascript', body: await readFile(`${process.env.FIREBASE_SDK_DIR}/${file}`) });
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/, (route) => route.abort());
}
const step = (msg) => console.log('✓', msg);
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

try {
  assert.ok(rules.includes("'owner-uid-not-set'") || /request\.auth\.uid in \['[A-Za-z0-9]{20,}'\]/.test(rules), 'rules pin one owner id');
  const ownerUid = await account('april@example.com');
  await account('stranger@example.com');
  await setRules(rules.replace(/request\.auth\.uid in \['[^']+'\]/, `request.auth.uid in ['${ownerUid}']`));
  await seed('a'.repeat(32), 'jieun@example.com', ['exercise'], { at: '2026-12-27T01:00:00Z' });
  await seed('b'.repeat(32), 'jieun@example.com', ['english'], { at: '2026-12-27T02:00:00Z' }); // same person twice
  await seed('c'.repeat(32), 'gone@example.com', ['english'], { at: '2026-12-27T03:00:00Z', unsubscribed: true });
  await seed('d'.repeat(32), 'minji@example.com', ['exercise', 'english'], { at: '2026-12-27T04:00:00Z', source: { page: '/notify/', utm_source: 'kakao', utm_campaign: 's3' } });

  const p = await ctx.newPage();
  const res = await p.goto(BASE + '/admin/');
  assert.equal(res.status(), 200);
  assert.match(await p.content(), /name="robots" content="noindex"/);
  await p.locator('#signin:not([hidden])').waitFor();
  assert.ok(await p.locator('#list').isHidden());
  assert.equal(await p.textContent('#status'), 'April만 볼 수 있는 페이지예요.');
  if (shots) await p.screenshot({ path: `${shots}/admin-1-signin.png`, fullPage: true });
  step('/admin/ is noindex and shows only a Google sign-in button when signed out');

  const signIn = (email) => p.evaluate(async ({ SDK, email }) => {
    const { getApp } = await import(`${SDK}/firebase-app.js`);
    const { getAuth, signInWithEmailAndPassword } = await import(`${SDK}/firebase-auth.js`);
    await signInWithEmailAndPassword(getAuth(getApp('admin')), email, 'password1');
  }, { SDK, email });

  await signIn('stranger@example.com');
  await p.locator('#denied:not([hidden])').waitFor();
  assert.ok(await p.locator('#list').isHidden());
  assert.equal((await p.locator('#rows li').count()), 0);
  assert.match(await p.textContent('#uid'), /^[A-Za-z0-9]{20,}$/);
  assert.ok(!(await p.content()).includes('jieun@example.com'));
  step('another signed-in account is refused by the rules and sees no addresses');

  await p.click('#signout');
  await p.locator('#signin:not([hidden])').waitFor();
  await signIn('april@example.com');
  await p.locator('#list:not([hidden])').waitFor();
  assert.deepEqual(await p.locator('.stat').allInnerTexts().then((x) => x.map((t) => t.replace(/\s+/g, ' '))),
    ['2 받는 사람', '2 운동', '2 영어', '1 수신 거부']);
  const rows = await p.locator('#rows li').allInnerTexts();
  assert.equal(rows.length, 3);
  assert.match(rows[0], /minji@example\.com\s+운동, 영어 · 2026-12-27 · kakao \/ s3/);
  assert.match(rows[1], /gone@example\.com[\s\S]*수신 거부/);
  assert.match(rows[2], /jieun@example\.com\s+운동, 영어/); // two signups merged into one person
  if (shots) await p.screenshot({ path: `${shots}/admin-2-list.png`, fullPage: true });
  step('owner sees counts and the list: newest first, duplicates merged, unsubscribed marked');

  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]);
  const csv = readFileSync(await dl.path(), 'utf8');
  assert.equal(csv.trim().split('\n').length, 4);
  assert.match(csv, /"gone@example.com","english","2026-12-27","unsubscribed"/);
  step('CSV download has one line per person with status');

  // Join codes: the owner sets one for a protected season; that closes it to everyone else.
  await p.locator('#codes').waitFor();
  assert.match(await p.textContent('#code-season'), /코드 테스트 챌린지/);
  await p.selectOption('#code-season', 'test-t2');
  await p.getByText('코드 없이 열려 있어요. 링크만 있으면 누구나 체크인할 수 있어요.').waitFor();
  await p.fill('#code-value', 'Hi!');
  await p.click('#code-form button');
  assert.equal(await p.textContent('#code-status'), '영문 소문자와 숫자로 4~20자여야 해요.');
  await p.fill('#code-value', 'Thanks2027');
  await p.click('#code-form button');
  await p.getByText('지금 코드: thanks2027').waitFor();
  assert.match(await p.textContent('#code-link'), /\/test\/t2\/\?code=thanks2027$/);
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('#code-copy');
  await p.getByText('복사됐어요').waitFor();
  assert.match(await p.evaluate(() => navigator.clipboard.readText()), /\/test\/t2\/\?code=thanks2027$/);
  const DOCS = 'http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/test-t2';
  assert.equal((await fetch(`${DOCS}/gate/on`, { headers: owner })).status, 200);
  assert.equal((await fetch(`${DOCS}/codes/thanks2027`, { headers: owner })).status, 200);
  step('owner saves a join code for a protected season and gets the link to share');

  // A season that no longer asks for a code but still has one saved: it can only be turned off.
  const gateOf = (key) => fetch(`http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/gate`, { headers: owner }).then((r) => r.json()).then((j) => (j.documents || []).length);
  for (const [name, id] of [['gate', 'on'], ['codes', 'old2027']]) assert.ok((await fetch(`http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/test-t1/${name}?documentId=${id}`, { method: 'POST', headers: owner, body: JSON.stringify({ fields: {} }) })).ok);
  await p.selectOption('#code-season', 'test-t1');
  await p.getByText('코드가 남아 있어요: old2027. 꺼야 링크만으로 체크인할 수 있어요.').waitFor();
  assert.ok(await p.locator('#code-value').isHidden() && await p.locator('#code-save').isHidden());
  p.once('dialog', (d) => d.accept());
  await p.click('#code-off');
  await p.getByText('코드 없이 열려 있어요. 링크만 있으면 누구나 체크인할 수 있어요.').waitFor();
  assert.equal(await gateOf('test-t1'), 0);
  assert.ok(await p.locator('#code-off').isHidden());
  assert.equal(await gateOf('test-t2'), 1); // the other season's code is untouched
  step('a leftover code on a season that no longer asks for one can be turned off, which opens it');

  // Clearing the sheet of a season that has not started: started seasons are not offered.
  const sheet = (key) => fetch(`http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/participants`, { headers: owner }).then((r) => r.json()).then((j) => (j.documents || []).length);
  const person = async (key, name) => assert.ok((await fetch(`http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/participants?documentId=${encodeURIComponent(name)}`, { method: 'POST', headers: owner, body: JSON.stringify({ fields: { name: { stringValue: name }, createdAt: { timestampValue: '2026-12-20T00:00:00Z' }, dates: { arrayValue: { values: [] } } } }) })).ok);
  for (const n of ['test1', '테스트']) await person('test-t3', n);
  await person('test-t1', 'real');
  await p.reload();
  await p.locator('#reset').waitFor();
  const options = await p.locator('#reset-season option').evaluateAll((els) => els.map((e) => e.value));
  assert.ok(options.includes('test-t3'));
  assert.ok(!options.includes('test-t1') && !options.includes('test-t0') && !options.includes('exercise-3')); // nothing that has started
  await p.selectOption('#reset-season', 'test-t3');
  await p.getByText('2명: test1, 테스트').waitFor();
  assert.equal(await p.textContent('#reset-go'), '2명 지우기');
  p.once('dialog', (d) => d.dismiss());
  await p.click('#reset-go');
  assert.equal(await sheet('test-t3'), 2); // cancelling the confirmation deletes nothing
  p.once('dialog', (d) => { assert.match(d.message(), /닉네임 2개를 지워요\. 되돌릴 수 없어요\./); d.accept(); });
  await p.click('#reset-go');
  await p.getByText('다 지웠어요. 출석부가 비어 있어요.').waitFor();
  assert.equal(await sheet('test-t3'), 0);
  assert.equal(await sheet('test-t1'), 1); // other seasons are untouched
  assert.ok(await p.locator('#reset-go').isDisabled());
  // The sheet counts: one line per season that has not ended.
  await p.reload();
  await p.locator('#sheet-rows li').first().waitFor();
  const lines = await p.locator('#sheet-rows li').allInnerTexts();
  assert.ok(lines.some((t) => /^test · 테스트 챌린지: 1명\s+real$/.test(t)), lines.join(' | '));
  step('owner sees how many nicknames are on each open season');

  // Rename: check-ins move to the new nickname and the old one is gone.
  const sheetOf = (key) => fetch(`http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/${key}/participants`, { headers: owner }).then((r) => r.json())
    .then((j) => Object.fromEntries((j.documents || []).map((d) => [d.name.split('/').pop(), [d.fields.name.stringValue, (d.fields.dates.arrayValue.values || []).map((v) => v.stringValue).sort().join(',')]])));
  const DATES = ['2026-12-20', '2026-12-22', '2026-12-25'];
  assert.ok((await fetch('http://localhost:8085/v1/projects/demo-challenge/databases/(default)/documents/challenges/test-t1/participants?documentId=oldname', { method: 'POST', headers: owner, body: JSON.stringify({ fields: { name: { stringValue: 'OldName' }, createdAt: { timestampValue: '2026-12-01T00:00:00Z' }, dates: { arrayValue: { values: DATES.map((stringValue) => ({ stringValue })) } } } }) })).ok);
  await p.reload();
  await p.locator('#rename').waitFor();
  await p.selectOption('#rename-season', 'test-t1');
  await p.locator('#rename-from option[value="oldname"]').waitFor({ state: 'attached' });
  assert.equal(await p.textContent('#rename-from option[value="oldname"]'), 'OldName (3번)');
  await p.selectOption('#rename-from', 'oldname');
  await p.fill('#rename-to', 'oldname');
  await p.click('#rename-go');
  await p.getByText('지금 닉네임과 같아요. 대소문자만 바꾸는 건 안 돼요.').waitFor();
  await p.fill('#rename-to', ' 새이름 ');
  // The question comes after a read, so wait for it rather than registering a handler up front.
  const asked = async () => { const d = p.waitForEvent('dialog'); await p.click('#rename-go'); return d; };
  await (await asked()).dismiss();
  await p.locator('#rename-go:not(:disabled)').waitFor();
  assert.ok('oldname' in await sheetOf('test-t1')); // cancelled: nothing changed
  let q = await asked();
  assert.match(q.message(), /"OldName" → "새이름"\n체크 3번/);
  await q.accept();
  await p.getByText('바꿨어요: OldName → 새이름').waitFor();
  let roster = await sheetOf('test-t1');
  assert.ok(!('oldname' in roster));
  assert.deepEqual(roster['새이름'], ['새이름', DATES.join(',')]);
  assert.ok('real' in roster); // others untouched
  // Renaming onto a nickname that exists merges the check-ins after asking.
  await p.selectOption('#rename-from', '새이름');
  await p.fill('#rename-to', 'Real');
  q = await asked();
  assert.match(q.message(), /이미 있는 닉네임이에요/);
  await q.accept();
  await p.getByText('바꿨어요: 새이름 → real').waitFor();
  roster = await sheetOf('test-t1');
  assert.ok(!('새이름' in roster));
  assert.equal(roster.real[1], DATES.join(','));
  step('owner renames a participant: check-ins move, the old nickname goes, an existing one is merged into');

  // Nobody but the owner can delete, whatever the screen offers.
  const anon = await ctx.newPage();
  await anon.goto(BASE + '/notify/');
  assert.equal(await anon.evaluate(async (SDK) => {
    const { deleteDoc, doc } = await import(`${SDK}/firebase-firestore.js`);
    const { db, ready } = await import('/assets/firebase.js');
    await ready();
    return deleteDoc(doc(db, 'challenges', 'test-t1', 'participants', 'real')).then(() => 'ALLOWED', (e) => e.code);
  }, SDK), 'permission-denied');
  await anon.close();
  step('owner clears the sheet of a season that has not started; started seasons are not offered; others cannot delete');

  // The public pages still use their own anonymous session and still cannot read the list.
  const pub = await ctx.newPage();
  await pub.goto(BASE + '/notify/');
  const code = await pub.evaluate(async (SDK) => {
    const { getDocs, collection } = await import(`${SDK}/firebase-firestore.js`);
    const { db, ready } = await import('/assets/firebase.js');
    await ready();
    return getDocs(collection(db, 'subscribers')).then(() => 'ALLOWED', (e) => e.code);
  }, SDK);
  assert.equal(code, 'permission-denied');
  step('with the owner signed in on /admin/, the public pages in the same browser still cannot read');

  const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(w[0] <= w[1], `horizontal scroll ${w}`);
  const small = await p.evaluate(() => [...document.querySelectorAll('button, a')].map((e) => e.getBoundingClientRect().height).filter((h) => h && h < 44));
  assert.deepEqual(small, []);
  step('375px: no horizontal scroll, tap targets ≥ 44px');

  console.log('\nAll admin e2e checks passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await setRules(rules).catch(() => {});
  await browser.close();
  web.kill();
}
