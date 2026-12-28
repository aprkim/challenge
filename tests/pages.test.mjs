import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { build } from '../scripts/build.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const pages = await build();

// The build writes every page's <head> and a real file per category and season.
test('built pages are up to date (run `npm run build`)', () => {
  for (const [p, content] of pages) assert.equal(read(p), content, `${p} is stale`);
});

// GitHub Pages serves 404.html for unknown paths, so it must be the app shell (it also
// handles /exercise/03 → /exercise/3). Real season URLs have their own copy, which is 200.
test('404.html is the check-in app shell; the hub does not load the check-in app', () => {
  assert.match(read('404.html'), /src="\/assets\/app\.js\?v=/);
  assert.match(read('404.html'), /id="app"/);
  assert.match(read('index.html'), /src="\/assets\/hub\.js\?v=/);
  assert.doesNotMatch(read('index.html'), /src="\/assets\/app\.js/);
});

test('every season and category has its own page with its own preview tags', () => {
  const list = JSON.parse(read('challenges.json'));
  for (const c of list) {
    const html = read(`${c.category}/${c.slug}/index.html`);
    assert.ok(html.includes(`<meta property="og:title" content="${c.title} · 오늘도 했다">`), c.slug);
    assert.match(html, new RegExp(`property="og:url" content="https://[^"/]+/${c.category}/${c.slug}/"`));
    assert.match(html, /property="og:image" content="https:\/\/[^"]+\/assets\/og\.png\?v=/);
    assert.match(html, /id="app"/);
    assert.ok(pages.has(`${c.category}/index.html`));
  }
});

test('pages are Korean, share one asset version, and never hardcode the domain outside the head', () => {
  const versions = new Set();
  for (const [p, content] of pages) {
    if (!p.endsWith('.html')) continue; // sitemap.xml carries the site address by design
    assert.match(content, /<html lang="ko">/, p);
    for (const m of content.matchAll(/\?v=([0-9a-f]+)/g)) versions.add(m[1]);
    const body = content.slice(content.indexOf('</head>'));
    assert.doesNotMatch(body, /challenge\.(lihallc|aprkim)\.com/, p);
  }
  assert.equal(versions.size, 1);
  for (const f of ['app.js', 'hub.js', 'api.js', 'notify-form.js', 'seasons.js', 'subscribers.js', 'firebase.js']) {
    assert.doesNotMatch(read(`assets/${f}`), /challenge\.(lihallc|aprkim)\.com/, f);
  }
});

test('challenges.json entries are complete', () => {
  const list = JSON.parse(readFileSync(new URL('../challenges.json', import.meta.url), 'utf8'));
  const keys = ['category', 'slug', 'community_label', 'title', 'start_date', 'end_date', 'goal', 'weekly_target'];
  for (const c of list) {
    for (const k of keys) assert.ok(c[k] !== undefined && c[k] !== '', `${c.slug}: missing ${k}`);
    assert.match(`${c.category}-${c.slug}`, /^[a-z0-9]+-[a-z0-9]+$/);
    assert.ok(c.end_date >= c.start_date);
    assert.ok(!/^0\d/.test(c.slug), `${c.slug}: numeric slugs have no leading zeros (the app redirects 03 → 3)`);
  }
});

test('sitemap lists the hub, categories and public seasons only; every page links the icons', () => {
  const locs = [...pages.get('sitemap.xml').matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
  const list = JSON.parse(read('challenges.json'));
  const open = list.filter((c) => !c.hidden && !c.protected);
  assert.deepEqual(locs, ['/', ...new Set(open.map((c) => `/${c.category}/`)), ...open.map((c) => `/${c.category}/${c.slug}/`)]);
  assert.ok(locs.includes('/english/1/') && !locs.some((p) => /unsubscribe|notify|admin/.test(p)));
  for (const [p, html] of pages) {
    if (!p.endsWith('.html')) continue;
    assert.match(html, /<link rel="icon" href="\/favicon\.ico" sizes="32x32">/, p);
    assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/, p);
  }
  assert.equal(readFileSync(new URL('../favicon.ico', import.meta.url)).readUInt16LE(2), 1); // an .ico file
});
