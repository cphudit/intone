import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// The fake microphone plays this file once (%noloop), so the tracker's first
// second of calibration hears room tone and not a note. Generate it with
// `pnpm --filter @intone/bench generate e2e`.
const fixture = fileURLToPath(new URL('../test-audio/generated/e2e-triad.wav', import.meta.url));

const chromiumArgs = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${fixture}%noloop`,
];

// Only Chromium can feed a file in as the microphone, so this suite is Chromium-only.
// PW_CHANNEL=msedge runs it in an installed Edge when no Playwright Chromium is downloaded.
const channel = process.env['PW_CHANNEL'];

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  use: { ...(channel ? { channel } : {}), launchOptions: { args: chromiumArgs } },
  projects: [
    // The production headers: cross-origin isolated, audio moves through SharedArrayBuffer.
    { name: 'isolated', use: { baseURL: 'http://localhost:4173' }, metadata: { transport: 'shared memory' } },
    // The same build served without COOP/COEP: the postMessage fallback.
    { name: 'fallback', use: { baseURL: 'http://localhost:4174' }, metadata: { transport: 'messages' } },
  ],
  webServer: [
    { command: 'pnpm exec vite preview --port 4173 --strictPort --bypass-lock', url: 'http://localhost:4173', reuseExistingServer: !process.env['CI'] },
    {
      command: 'pnpm exec vite preview --port 4174 --strictPort --bypass-lock',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env['CI'],
      env: { INTONE_PREVIEW_ISOLATION: 'off' },
    },
  ],
});
