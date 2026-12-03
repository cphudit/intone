// Records the README demo: the app doing the five-note scale exercise against a
// fake microphone that sings it (a generated fixture, no real voice). It grabs
// screenshots as fast as the browser gives them, strings them into a GIF with
// ffmpeg and saves two stills. (Playwright's own video recorder needs a
// separate ffmpeg download, so this does not use it.)
//
//   pnpm build
//   pnpm --filter @intone/bench generate demo
//   PW_CHANNEL=msedge node scripts/make-demo.mjs        (needs ffmpeg on PATH)
//
// Output: docs/media/demo.gif, docs/media/exercise.png, docs/media/report.png
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';

const root = join(import.meta.dirname, '..');
const { chromium } = createRequire(join(root, 'app', 'package.json'))('@playwright/test');
const PORT = 4176;
const base = `http://localhost:${PORT}`;
const fixture = join(root, 'test-audio', 'generated', 'demo-scale.wav');
const media = join(root, 'docs', 'media');
const work = mkdtempSync(join(tmpdir(), 'intone-demo-'));

const preview = spawn(process.execPath, [join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], {
  cwd: join(root, 'app'),
  stdio: 'ignore',
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The preview server did not start on ${base}. Run "pnpm build" first.`);
}

let failed = false;
try {
  await waitForServer();
  const channel = process.env['PW_CHANNEL'];
  const browser = await chromium.launch({
    ...(channel ? { channel } : {}),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${fixture}%noloop`],
  });
  const size = { width: 960, height: 600 };
  const context = await browser.newContext({ viewport: size });
  await context.addInitScript(() => {
    localStorage.setItem('intone.exercise', JSON.stringify({ kind: 'scale', rootMidi: 60, bpm: 80, semitones: 7 }));
    localStorage.setItem('intone.settings', JSON.stringify({ tolerance: 15 }));
  });
  const page = await context.newPage();
  const frames = [];
  let capturing = true;
  const capture = (async () => {
    while (capturing) {
      const at = Date.now();
      frames.push({ at, image: await page.screenshot({ type: 'jpeg', quality: 80 }) });
    }
  })();
  await page.goto(base);
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Exercises' }).click();
  await page.waitForTimeout(1500);
  await page.getByTestId('exercise-start').click();
  await page.getByTestId('singing').waitFor({ timeout: 20_000 });
  await page.waitForTimeout(6500);
  await page.screenshot({ path: join(media, 'exercise.png') });
  await page.getByTestId('report').waitFor({ timeout: 40_000 });
  await page.waitForTimeout(4000);
  capturing = false;
  await capture;
  // A taller window for the still, so the whole report is in it; the GIF is already done.
  await page.setViewportSize({ width: 960, height: 880 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(media, 'report.png') });
  await context.close();
  await browser.close();

  // Each frame lasts until the next one was taken.
  const lines = [];
  frames.forEach((frame, i) => {
    const file = join(work, `f${String(i).padStart(5, '0')}.jpg`);
    writeFileSync(file, frame.image);
    const next = frames[i + 1];
    // ffmpeg's concat list wants forward slashes, even on Windows.
    lines.push(`file '${file.split(sep).join('/')}'`, `duration ${next ? ((next.at - frame.at) / 1000).toFixed(3) : '0.100'}`);
  });
  writeFileSync(join(work, 'frames.txt'), `${lines.join('\n')}\n`);
  const filter = 'fps=12,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5';
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'frames.txt'), '-vf', filter, join(media, 'demo.gif')], { stdio: 'inherit' });
  if (run.status !== 0) throw new Error('ffmpeg failed to make the GIF');
  console.log(`${frames.length} frames`);
  console.log('wrote docs/media/demo.gif, exercise.png, report.png');
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  preview.kill();
  rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
