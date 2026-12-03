// Draws the install icons (PNG) from the brand mark, with Playwright's browser:
//
//   PW_CHANNEL=msedge node scripts/make-icons.mjs     (Edge, if no Playwright Chromium is installed)
//
// The PNGs are committed (app/public/icon-*.png); run this only when the mark changes.
// Maskable icons keep the mark inside the central 60%, the safe zone launchers crop to.
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const { chromium } = createRequire(join(root, 'app', 'package.json'))('@playwright/test');

const PAPER = '#F3EFE6';
// The same paths as app/public/favicon.svg, in the light-theme colours.
const MARK = `
  <path d="M5 2.5v8.5a4 4 0 0 0 8 0V2.5M9 15v6.5" stroke="#1B1A17"/>
  <path d="M15.5 8c1.25-2.5 2.5-2.5 3.75 0s2.5 2.5 3.75 0" stroke="#D9500B"/>`;

const icons = [
  { file: 'icon-192.png', size: 192, markShare: 0.7 },
  { file: 'icon-512.png', size: 512, markShare: 0.7 },
  { file: 'icon-maskable-512.png', size: 512, markShare: 0.55 },
  { file: 'apple-touch-icon.png', size: 180, markShare: 0.7 },
];

const channel = process.env['PW_CHANNEL'];
const browser = await chromium.launch(channel ? { channel } : {});
try {
  for (const { file, size, markShare } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    // The mark's own box is 24 units; scale it to `markShare` of the icon and centre it.
    const markSize = Math.round(size * markShare);
    const offset = Math.round((size - markSize) / 2);
    await page.setContent(`<!doctype html><body style="margin:0;background:${PAPER}">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
        <svg x="${offset}" y="${offset}" width="${markSize}" height="${markSize}" viewBox="0 0 24 24" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${MARK}</svg>
      </svg></body>`);
    await page.screenshot({ path: join(root, 'app', 'public', file), clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
    console.log(`wrote app/public/${file}`);
  }
} finally {
  await browser.close();
}
