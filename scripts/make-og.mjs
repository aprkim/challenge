// Draws assets/og.png (1200x630), the link-preview image for KakaoTalk and others.
// Run once, or after changing the design: node scripts/make-og.mjs   (needs Playwright)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('../assets/og.png', import.meta.url));
const html = `<!doctype html><html lang="ko"><body style="margin:0;width:1200px;height:630px;background:#6b5a90;color:#fff;
  font-family:Inter,'Pretendard Variable',Pretendard,'Apple SD Gothic Neo','Noto Sans CJK KR','Noto Sans KR',system-ui,sans-serif;
  display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;padding:76px 88px">
  <div style="font-size:34px;font-weight:600;letter-spacing:-.01em;opacity:.9">April Kim</div>
  <div><div style="font-size:148px;font-weight:700;letter-spacing:-.04em;line-height:1.1">오늘도 했다.</div>
  <div style="font-size:44px;font-weight:500;margin-top:22px;opacity:.9">April과 같이 하는 챌린지</div></div></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: out });
await browser.close();
console.log('wrote', out);
