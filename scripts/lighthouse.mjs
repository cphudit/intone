// Runs Lighthouse (mobile and desktop) against the production build served
// under the production security headers, and fails if Performance,
// Accessibility or Best Practices drop below the Phase 3 target of 95.
//
//   pnpm build && pnpm lighthouse
//
// Needs a Chromium-based browser. Set CHROME_PATH to use a specific one
// (for example Edge on Windows); otherwise Lighthouse looks for Chrome.
// This audits the first-run screen: the page a visitor lands on. It does not
// open the microphone, so the live tuner view is covered by the e2e suite.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TARGET = 95;
const PORT = 4175;
const URL = `http://localhost:${PORT}/`;
const CATEGORIES = ['performance', 'accessibility', 'best-practices'];
const root = join(import.meta.dirname, '..');
const lighthouseCli = join(root, 'node_modules', 'lighthouse', 'cli', 'index.js');

const viteCli = join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js');
const preview = spawn(
  process.execPath,
  [viteCli, 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'],
  { cwd: join(root, 'app'), stdio: 'ignore' },
);

function stopPreview() {
  if (preview.pid === undefined) return;
  preview.kill();
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(URL)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The preview server did not start on ${URL}. Run "pnpm build" first.`);
}

const work = mkdtempSync(join(tmpdir(), 'intone-lighthouse-'));
let failed = false;
try {
  await waitForServer();
  for (const preset of ['mobile', 'desktop']) {
    const out = join(work, `${preset}.json`);
    const args = [
      lighthouseCli,
      URL,
      `--only-categories=${CATEGORIES.join(',')}`,
      '--output=json',
      `--output-path=${out}`,
      '--chrome-flags=--headless=new --no-sandbox',
      '--quiet',
    ];
    if (preset === 'desktop') args.push('--preset=desktop');
    const run = spawnSync(process.execPath, args, { stdio: 'inherit' });
    if (run.status !== 0) throw new Error(`Lighthouse exited with status ${run.status} (${preset}).`);
    const report = JSON.parse(readFileSync(out, 'utf8'));
    const scores = CATEGORIES.map((id) => [id, Math.round((report.categories[id]?.score ?? 0) * 100)]);
    console.log(`${preset.padEnd(8)} ${scores.map(([id, score]) => `${id} ${score}`).join('   ')}`);
    if (scores.some(([, score]) => score < TARGET)) failed = true;
  }
} finally {
  stopPreview();
  rmSync(work, { recursive: true, force: true });
}

console.log(failed ? `Below the ${TARGET} target.` : `All scores at or above ${TARGET}.`);
process.exit(failed ? 1 : 0);
