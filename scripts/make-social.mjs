// Draws the GitHub social preview (1280x640) from the brand mark and the
// self-hosted Fraunces and IBM Plex Sans files:
//
//   PW_CHANNEL=msedge node scripts/make-social.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const { chromium } = createRequire(join(root, 'app', 'package.json'))('@playwright/test');
const fonts = join(root, 'app', 'src', 'assets', 'fonts');
const dataUrl = (file) => `data:font/woff2;base64,${readFileSync(join(fonts, file)).toString('base64')}`;

const html = `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Fraunces; font-weight: 100 900; src: url(${dataUrl('fraunces-latin-opsz-normal.woff2')}) format('woff2'); }
  @font-face { font-family: Plex; font-weight: 400; src: url(${dataUrl('ibm-plex-sans-latin-400-normal.woff2')}) format('woff2'); }
  body { margin: 0; width: 1280px; height: 640px; background: #f3efe6; color: #1b1a17; display: grid; align-content: center; padding: 0 96px; box-sizing: border-box; }
  .row { display: flex; align-items: center; gap: 36px; }
  h1 { margin: 0; font: 500 148px/1 Fraunces; letter-spacing: -0.02em; }
  p { margin: 28px 0 0; max-width: 900px; font: 400 40px/1.3 Plex; color: #5c5649; }
  .rule { margin-top: 44px; width: 120px; height: 6px; background: #d9500b; border-radius: 3px; }
</style>
<div class="row">
  <svg width="128" height="128" viewBox="0 0 24 24" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 2.5v8.5a4 4 0 0 0 8 0V2.5M9 15v6.5" stroke="#1B1A17"/>
    <path d="M15.5 8c1.25-2.5 2.5-2.5 3.75 0s2.5 2.5 3.75 0" stroke="#D9500B"/>
  </svg>
  <h1>Intone</h1>
</div>
<p>A private, in-browser pitch trainer for singers. No install, no account, your voice never leaves your device.</p>
<div class="rule"></div>`;

const channel = process.env['PW_CHANNEL'];
const browser = await chromium.launch(channel ? { channel } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(root, 'docs', 'media', 'social-preview.png') });
  console.log('wrote docs/media/social-preview.png');
} finally {
  await browser.close();
}
