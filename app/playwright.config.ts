import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// The fake microphone plays this file once (%noloop), so the tracker's first
// second of calibration hears room tone and not a note. Generate it with
// `pnpm --filter @intone/bench generate e2e`.
const fixture = fileURLToPath(new URL('../test-audio/generated/e2e-triad.wav', import.meta.url));

// The exercise test needs one long held note instead of the triad.
const holdFixture = fileURLToPath(new URL('../test-audio/generated/e2e-hold.wav', import.meta.url));

const chromiumArgs = (file: string) => [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${file}%noloop`,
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
  use: { ...(channel ? { channel } : {}), launchOptions: { args: chromiumArgs(fixture) } },
  projects: [
    // The production headers: cross-origin isolated, audio moves through SharedArrayBuffer.
    { name: 'isolated', testIgnore: /(exercise|pwa)\.spec/, use: { baseURL: 'http://localhost:4173' }, metadata: { transport: 'shared memory' } },
    // The same build served without COOP/COEP: the postMessage fallback.
    { name: 'fallback', testIgnore: /(exercise|pwa)\.spec/, use: { baseURL: 'http://localhost:4174' }, metadata: { transport: 'messages' } },
    // Exercises, history, recordings and offline use, with a long held note as the microphone.
    {
      name: 'exercise',
      testMatch: /(exercise|pwa)\.spec/,
      use: { baseURL: 'http://localhost:4173', launchOptions: { args: chromiumArgs(holdFixture) }, acceptDownloads: true },
      metadata: { transport: 'shared memory' },
    },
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
