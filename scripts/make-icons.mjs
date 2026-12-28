// Draws /favicon.ico (16, 32 and 48px) and /apple-touch-icon.png (180x180, no transparency) from
// assets/icon.svg. Run after changing the icon: node scripts/make-icons.mjs   (needs Playwright)
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const svg = await readFile(root('assets/icon.svg'), 'utf8');
const fill = svg.match(/<rect[^>]*fill="(#[0-9a-fA-F]{3,8})"/)[1];
const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

const browser = await chromium.launch();
async function png(size, background) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:${background || 'transparent'}"><img src="${uri}" width="${size}" height="${size}" style="display:block">`);
  const buf = await page.screenshot({ omitBackground: !background });
  await page.close();
  return buf;
}
// iOS rounds the corners itself, so the square is filled edge to edge with the icon's own colour.
await writeFile(root('apple-touch-icon.png'), await png(180, fill));

// An .ico file is a small directory followed by the images; PNG entries are allowed.
const sizes = [16, 32, 48];
const images = [];
for (const s of sizes) images.push(await png(s));
await browser.close();
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(s, at); head.writeUInt8(s, at + 1); head.writeUInt8(0, at + 2); head.writeUInt8(0, at + 3);
  head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8); head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
await writeFile(root('favicon.ico'), Buffer.concat([head, ...images]));
console.log('wrote favicon.ico and apple-touch-icon.png');
