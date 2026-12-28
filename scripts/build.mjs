// Builds the static pages. Run after changing any page, asset or challenges.json:
//   npm run build
// What it does:
//   1. Fills every page's <head>: title, description, Open Graph tags, and asset URLs with a
//      version (?v=...) so a deploy is picked up at once despite long asset caching. An import
//      map gives the same version to modules imported from other modules.
//   2. Writes a real file for each category and season (/exercise/, /exercise/3/ ...), copied
//      from the app shell (404.html) with that season's own title and preview text. Real files
//      are what make those URLs answer 200 on GitHub Pages; anything else still gets 404.html.
// The site's address comes from one place: the SITE_URL env var, or else the CNAME file.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE_NAME = '오늘도 했다';
const LABELS = { exercise: '운동', english: '영어' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
import { koMeta } from '../assets/seasons.js';

async function siteUrl(root) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  return `https://${(await readFile(join(root, 'CNAME'), 'utf8')).trim()}`;
}

/** One version for all assets: changes whenever any of them does. */
async function assetVersion(root) {
  const h = createHash('sha256');
  const names = (await readdir(join(root, 'assets'))).sort();
  for (const n of names) h.update(n).update(await readFile(join(root, 'assets', n)));
  h.update(await readFile(join(root, 'config.js')));
  return { v: h.digest('hex').slice(0, 10), modules: names.filter((n) => n.endsWith('.js')) };
}

function head({ title, description, path, script, css = ['site'], noindex, site, v, modules }) {
  const withV = (u) => `${u}?v=${v}`;
  const imports = Object.fromEntries([...modules.map((m) => `/assets/${m}`), '/config.js'].map((u) => [u, withV(u)]));
  const lines = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="format-detection" content="telephone=no">',
    '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">',
    '<meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    noindex ? '<meta name="robots" content="noindex">' : '',
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    path ? `<meta property="og:url" content="${site}${path}">` : '',
    `<meta property="og:image" content="${site}${withV('/assets/og.png')}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    path && !noindex ? `<link rel="canonical" href="${site}${path}">` : '',
    '<link rel="icon" href="/favicon.ico" sizes="32x32">',
    `<link rel="icon" href="${withV('/assets/icon.svg')}" type="image/svg+xml">`,
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">',
    '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">',
    ...css.map((c) => `<link rel="stylesheet" href="${withV(`/assets/${c}.css`)}">`),
    `<script type="importmap">${JSON.stringify({ imports })}</script>`,
    `<script type="module" src="${withV(`/assets/${script}.js`)}"></script>`,
  ];
  return `<head>\n${lines.filter(Boolean).join('\n')}\n</head>`;
}

const withHead = (html, h) => html.replace(/<head>[\s\S]*?<\/head>/, () => h);

/** Returns Map(relative path -> file content) for every page the build owns. */
export async function build(root = ROOT) {
  const site = await siteUrl(root);
  const ver = await assetVersion(root);
  const challenges = JSON.parse(await readFile(join(root, 'challenges.json'), 'utf8'));
  const src = async (p) => readFile(join(root, p), 'utf8');
  const out = new Map();
  const H = (o) => head({ ...o, site, ...ver });

  const hubDesc = '매일 조금씩, 에이프릴과 함께 성장해요.';
  out.set('index.html', withHead(await src('index.html'), H({ title: SITE_NAME, description: hubDesc, path: '/', script: 'hub' })));
  out.set('notify/index.html', withHead(await src('notify/index.html'), H({
    title: `챌린지 알림 받기 · ${SITE_NAME}`, description: '운동, 영어 챌린지가 열릴 때 메일로 알려드려요.', path: '/notify/', script: 'notify' })));
  out.set('unsubscribe/index.html', withHead(await src('unsubscribe/index.html'), H({
    title: `수신 거부 · ${SITE_NAME}`, description: `${SITE_NAME} 챌린지 소식 이메일 수신 거부`, path: '/unsubscribe/', script: 'unsubscribe', noindex: true })));
  out.set('admin/index.html', withHead(await src('admin/index.html'), H({
    title: `구독자 · ${SITE_NAME}`, description: SITE_NAME, path: '/admin/', script: 'admin', noindex: true })));

  // The app shell: served as-is for unknown paths, and copied for each category and season.
  const shell = await src('404.html');
  const app = { script: 'app', css: ['site', 'app'] };
  out.set('404.html', withHead(shell, H({ ...app, title: SITE_NAME, description: hubDesc, noindex: true })));
  for (const category of new Set(challenges.map((c) => c.category))) {
    const label = LABELS[category] || category;
    out.set(`${category}/index.html`, withHead(shell, H({ ...app, path: `/${category}/`,
      title: `${label} 챌린지 · ${SITE_NAME}`, description: `April과 함께하는 ${label} 챌린지예요.` })));
  }
  for (const c of challenges) {
    const label = LABELS[c.category] || c.category;
    out.set(`${c.category}/${c.slug}/index.html`, withHead(shell, H({ ...app, path: `/${c.category}/${c.slug}/`, noindex: !!c.hidden,
      title: `${c.title} · ${SITE_NAME}`,
      description: `${koMeta(c)}. April과 함께하는 ${label} 챌린지예요.` })));
  }

  // sitemap.xml: the hub, each category, and every season open to the public. Not /unsubscribe/,
  // /notify/ or /admin/, and no hidden or join-code seasons.
  const open = challenges.filter((c) => !c.hidden && !c.protected);
  const paths = ['/', ...new Set(open.map((c) => `/${c.category}/`)), ...open.map((c) => `/${c.category}/${c.slug}/`)];
  out.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    paths.map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pages = await build();
  for (const [p, content] of pages) {
    await mkdir(dirname(join(ROOT, p)), { recursive: true });
    await writeFile(join(ROOT, p), content);
  }
  console.log(`built ${pages.size} pages for ${await siteUrl(ROOT)}`);
}
