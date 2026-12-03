import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * The fake microphone holds one C4 from 1.2 s to 13.2 s (e2e-hold.wav). A
 * sustained-note exercise on C4 at 120 bpm is 4 s long and starts a couple of
 * seconds after the microphone opens, so it sits wholly inside that note.
 */
async function prefer(page: Page, prefs: object): Promise<void> {
  await page.addInitScript((value) => localStorage.setItem('intone.exercise', JSON.stringify(value)), prefs);
}

const number = async (page: Page, testId: string): Promise<number> => {
  const text = (await page.getByTestId(testId).textContent()) ?? '';
  return Number.parseFloat(text.replace('−', '-').match(/-?\d+(\.\d+)?/)?.[0] ?? 'NaN');
};

test('sings a sustained note against the target line, then reports it and keeps it in the history', async ({ page }) => {
  const foreign: string[] = [];
  const origin = new URL(page.url() === 'about:blank' ? 'http://localhost:4173' : page.url()).origin;
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) foreign.push(request.url());
  });
  await prefer(page, { kind: 'sustained', rootMidi: 60, bpm: 120, semitones: 7 });
  await page.goto('/');

  await page.getByRole('button', { name: 'Exercises' }).click();
  await page.getByTestId('exercise-start').click();
  await expect(page.getByTestId('count-in')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('singing')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('report')).toBeVisible({ timeout: 30_000 });

  // The note was held in tune the whole way: small error, nearly all of it in tune, nearly all of it heard.
  expect(await number(page, 'report-average')).toBeLessThanOrEqual(8);
  expect(await number(page, 'report-in-tune')).toBeGreaterThanOrEqual(80);
  expect(await number(page, 'report-coverage')).toBeGreaterThanOrEqual(80);
  expect(await number(page, 'report-long-tone')).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('report-vibrato')).toHaveText('none found');
  await expect(page.getByTestId('report-feedback')).toContainText('Average error');
  // The report does not need the microphone, so it is released.
  await expect(page.getByTestId('mic-chip')).toHaveText('mic off');
  await expect(page.getByText('Saved to your history on this device.')).toBeVisible();

  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('history-chart')).toBeVisible();
  await expect(page.getByTestId('history-list').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('history-list')).toContainText('Sustained note');

  expect(foreign).toEqual([]);
});

const imported = (savedAt: string, meanAbsCents: number) => ({
  savedAt, kind: 'scale', rootMidi: 60, bpm: 72, tolerance: 15, meanAbsCents, biasCents: -4, timeInTune: 0.7,
  jitterCents: 6, longestInTuneSeconds: 1.2, coverage: 0.9, vibrato: null, heat: [{ midi: 60, meanAbsCents }],
});

test('exports and imports the history, refuses a bad file, and deletes all data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('history-empty')).toBeVisible();

  const good = { format: 'intone-history', version: 1, sessions: [imported('2026-11-01T09:00:00.000Z', 22), imported('2026-11-08T09:00:00.000Z', 14)] };
  await page.getByTestId('history-import').setInputFiles({ name: 'history.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(good)) });
  await expect(page.getByTestId('history-message')).toHaveText('Imported 2 sessions.');
  await expect(page.getByTestId('history-list').getByRole('listitem')).toHaveCount(2);

  // A damaged file is refused and nothing is added.
  const bad = { ...good, sessions: [{ ...good.sessions[0], timeInTune: 9 }] };
  await page.getByTestId('history-import').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
  await expect(page.getByTestId('history-message')).toContainText('Nothing was imported');
  await expect(page.getByTestId('history-list').getByRole('listitem')).toHaveCount(2);
  await page.getByTestId('history-import').setInputFiles({ name: 'text.json', mimeType: 'application/json', buffer: Buffer.from('<script>alert(1)</script>') });
  await expect(page.getByTestId('history-message')).toContainText('Nothing was imported');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export as JSON' }).click();
  const file = await (await download).path();
  const exported = JSON.parse(readFileSync(file, 'utf8')) as { format: string; sessions: { meanAbsCents: number }[] };
  expect(exported.format).toBe('intone-history');
  expect(exported.sessions.map((s) => s.meanAbsCents)).toEqual([22, 14]);

  await page.getByRole('button', { name: 'Delete this session' }).first().click();
  await expect(page.getByTestId('history-list').getByRole('listitem')).toHaveCount(1);

  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-confirm').click();
  await page.waitForLoadState('load');
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('history-empty')).toBeVisible();
});

test('records a take, keeps it with its pitch line, and plays it back with a working scrubber', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('record')).toBeDisabled();
  await page.locator('footer .btn-primary').click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await expect(page.getByTestId('note')).toContainText('C4', { timeout: 15_000 });

  await page.getByTestId('record').click();
  await expect(page.getByTestId('mic-chip')).toHaveText('recording');
  await page.waitForTimeout(3000);
  await page.getByTestId('record').click();
  await expect(page.getByTestId('take-saved')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');

  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('takes-list').getByRole('listitem')).toHaveCount(1);
  // Reviewing stops the microphone: playback must not feed it.
  await page.getByTestId('take-review').click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic off');
  await expect(page.getByTestId('take-play')).toBeEnabled({ timeout: 10_000 });

  await page.getByTestId('take-play').click();
  await expect(page.getByTestId('take-position')).not.toContainText('0:00 of', { timeout: 5000 });
  await page.getByTestId('take-play').click();

  const scrub = page.getByTestId('take-scrub');
  await scrub.fill('1');
  await expect(page.getByTestId('take-position')).toContainText('0:01 of');

  await page.getByRole('button', { name: 'Back to the list' }).click();
  await page.getByRole('button', { name: 'Delete recording' }).click();
  await expect(page.getByTestId('takes-empty')).toBeVisible();
});
