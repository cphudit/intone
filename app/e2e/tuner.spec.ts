import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface Sample {
  t: number;
  note: string;
  cents: string;
}

/** Records every change of the note and cents readout in the page. Test-only instrumentation. */
async function recordReadout(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: Sample[] = [];
    (window as unknown as { __readout: Sample[] }).__readout = log;
    const note = document.querySelector('[data-testid=note]')!;
    const cents = document.querySelector('[data-testid=cents]')!;
    const record = () => log.push({ t: performance.now(), note: note.textContent ?? '', cents: cents.textContent ?? '' });
    const observer = new MutationObserver(record);
    for (const element of [note, cents]) observer.observe(element, { childList: true, characterData: true, subtree: true });
  });
}

async function readout(page: Page): Promise<Sample[]> {
  return page.evaluate(() => (window as unknown as { __readout: Sample[] }).__readout);
}

/** Remember every microphone track the page opens, so a test can check they end. */
async function trackMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks = tracks;
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
}

/** The Start / Pause button in the bottom bar (the first-run screen has a Start button too). */
const micButton = (page: Page) => page.locator('footer .btn-primary');

/** Open the settings panel, which holds the audio details the tests read. */
async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('sample-rate')).toBeAttached();
}

/**
 * Cents the readout showed for `note`, one value per 50 ms of the time it was live.
 * The readout only changes when its value does, so changes alone would over-weight transients.
 */
function liveCents(samples: Sample[], note: string): { cents: number[]; heldMs: number } {
  const live = samples.filter((s) => s.note === note && s.cents !== '—');
  if (live.length === 0) return { cents: [], heldMs: 0 };
  const from = live[0]!.t;
  const lastLive = samples.indexOf(live[live.length - 1]!);
  const until = (samples[lastLive + 1] ?? samples[lastLive]!).t;
  const cents: number[] = [];
  for (let t = from; t < until; t += 50) {
    const shown = [...samples].reverse().find((s) => s.t <= t)!;
    const value = Number.parseInt(shown.cents.replace('−', '-'), 10);
    if (!Number.isNaN(value)) cents.push(value);
  }
  return { cents, heldMs: until - from };
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;

/** Ask for a sample rate, as a browser on another device might report one. Test-only. */
async function useSampleRate(page: Page, rate: number | null): Promise<void> {
  if (rate === null) return;
  await page.addInitScript((requested) => {
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options: AudioContextOptions = {}) {
        super({ ...options, sampleRate: requested });
      }
    };
  }, rate);
}

// null = whatever the machine's audio device runs at. 16 kHz is what a Bluetooth headset in call mode reports.
const RATES = [null, 48000, 44100, 16000];

for (const rate of RATES) {
  test(`reads the notes of a sung C-E-G triad at ${rate ?? 'the default'} Hz, with no CSP or Trusted Types violation`, async ({ page }, testInfo) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await trackMicrophone(page);
  await useSampleRate(page, rate);

  await page.goto('/');
  await recordReadout(page);
  // A real click: the AudioContext has to be created inside a user gesture.
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await openSettings(page);
  await expect(page.getByTestId('transport')).toHaveText(testInfo.project.metadata['transport'] as string);
  if (rate !== null) await expect(page.getByTestId('sample-rate')).toHaveText(`${rate} Hz`);
  const warning = page.getByText('Use wired headphones or the built-in mic');
  if (rate === 16000) await expect(warning).toBeVisible();
  else await expect(warning).toHaveCount(0);

  // 3 s of room tone, then three notes 1.6 s apart, then the file ends.
  await expect.poll(async () => (await readout(page)).some((s) => s.note === 'G4'), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);

  const samples = await readout(page);
  const heard = samples.filter((s) => s.note !== '—');
  const sequence = heard.map((s) => s.note).filter((note, i, all) => note !== all[i - 1]);
  expect(sequence).toEqual(['C4', 'E4', 'G4']);

  // The fixture is equal-tempered, so every held note should read close to 0 cents.
  // The readout only changes when the value does, so look at how long each note
  // stayed up and take the cents it showed, sampled every 50 ms, over that span.
  for (const note of ['C4', 'E4', 'G4']) {
    const { cents, heldMs } = liveCents(samples, note);
    expect(heldMs, `${note} held for`).toBeGreaterThan(1000);
    expect(Math.abs(median(cents)), `${note} median cents`).toBeLessThanOrEqual(5);
  }

  // Nothing sounds before the first note, so nothing may be shown there.
  const firstNoteAt = heard[0]!.t;
  expect(samples.filter((s) => s.t < firstNoteAt && s.note !== '—')).toHaveLength(0);

  expect(problems).toEqual([]);

  // The reader must never have been lapped: a lap means the ring was too small or the worker stalled.
  await expect(page.getByTestId('overruns')).toHaveText('0');

  // The detector's cost per hop is part of the Phase 2 report.
  const cost = (await page.getByTestId('detector-cost').textContent())?.trim() ?? '';
  testInfo.annotations.push({ type: 'detector cost', description: cost });
  console.log(`[${testInfo.project.name}, ${rate ?? 'default'} Hz] detector cost: ${cost}; sample rate ${(await page.getByTestId('sample-rate').textContent())?.trim()}`);

  await micButton(page).click();
  await expect(page.getByTestId('stop-message')).toContainText('Paused');
  const states = await page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.map((t) => t.readyState));
  expect(states.length).toBeGreaterThan(0);
  expect(states.every((state) => state === 'ended')).toBe(true);
  });
}

const REJECTIONS = [
  { name: 'NotAllowedError', message: 'Permission denied', shows: /blocked/ },
  { name: 'NotFoundError', message: 'Requested device not found', shows: /No microphone was found/ },
  { name: 'NotReadableError', message: 'Could not start audio source', shows: /in use by another app/ },
];

for (const rejection of REJECTIONS) {
  test(`explains ${rejection.name} in plain words and offers a retry`, async ({ page }) => {
    await page.addInitScript((r) => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException(r.message, r.name));
    }, rejection);
    await page.goto('/');
    await micButton(page).click();
    await expect(page.getByRole('alert')).toHaveText(rejection.shows);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
}

test('rebuilds the detector when the context reports a new sample rate, and keeps running', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options: AudioContextOptions = {}) {
        super({ ...options, sampleRate: 48000 });
        (window as unknown as { __context: AudioContext }).__context = this;
      }
    };
  });
  await page.goto('/');
  await micButton(page).click();
  await openSettings(page);
  await expect(page.getByTestId('sample-rate')).toHaveText('48000 Hz');

  // iOS can change the rate after headphones connect. Report 44.1 kHz and fire the event it would.
  await page.evaluate(() => {
    const context = (window as unknown as { __context: AudioContext }).__context;
    Object.defineProperty(context, 'sampleRate', { value: 44100 });
    context.dispatchEvent(new Event('statechange'));
  });
  await expect(page.getByTestId('sample-rate')).toHaveText('44100 Hz');
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await expect(page.getByTestId('detector-cost')).toContainText('ms mean');
  expect(problems).toEqual([]);
});

/** Keep a handle on the AudioContext the page creates. Test-only. */
async function captureContext(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options: AudioContextOptions = {}) {
        super(options);
        (window as unknown as { __context: AudioContext }).__context = this;
      }
    };
  });
}

const contextState = (page: Page) =>
  page.evaluate(() => (window as unknown as { __context: AudioContext }).__context.state as string);

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('stops the audio thread while the tab is hidden and restarts it on return', async ({ page }) => {
  await captureContext(page);
  await page.goto('/');
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await expect.poll(() => contextState(page)).toBe('running');

  await setHidden(page, true);
  await expect.poll(() => contextState(page)).toBe('suspended');
  // The suspension must stick: nothing resumes the context while the tab is hidden.
  await page.waitForTimeout(500);
  expect(await contextState(page)).toBe('suspended');

  await setHidden(page, false);
  await expect.poll(() => contextState(page)).toBe('running');
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
});

test('releases the microphone after 30 seconds in a hidden tab', async ({ page }) => {
  await trackMicrophone(page);
  await page.clock.install();
  await page.goto('/');
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(29_000);
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await page.clock.fastForward(3_000);
  await expect(page.getByTestId('stop-message')).toContainText('background');
  const states = await page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.map((t) => t.readyState));
  expect(states.every((state) => state === 'ended')).toBe(true);
});

test('finds the lowest and highest held notes in the range test and keeps them', async ({ page }) => {
  await page.goto('/');
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await page.getByRole('button', { name: 'Range' }).click();
  await page.getByRole('button', { name: 'Start test' }).click();

  await expect.poll(async () => page.getByTestId('range-highest').textContent(), { timeout: 20_000 }).toBe('G4');
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByTestId('range-lowest')).toHaveText('C4');
  await expect(page.getByTestId('range-highest')).toHaveText('G4');

  await page.getByRole('button', { name: 'Save range' }).click();
  await expect(page.getByTestId('range-saved')).toContainText('C4–G4');
  await expect(page.getByTestId('range-saved')).toContainText('7 semitones');

  // The range is kept on this device across a reload.
  await page.reload();
  await page.getByRole('button', { name: 'Range' }).click();
  await expect(page.getByTestId('range-saved')).toContainText('C4–G4');
});

test('follows the settings: solfège names and an A4 of 432 Hz', async ({ page }) => {
  await page.goto('/');
  await recordReadout(page);
  // Set the options first: the fixture starts playing the moment the microphone
  // opens, and changing A4 while listening rebuilds the detector, which has to
  // calibrate on a second of quiet. On a slow runner that second can land on the
  // first note, so a live change would make this measurement depend on timing.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Note names').selectOption('solfege');
  await page.getByLabel('A4 reference pitch (Hz)').fill('432');
  await page.getByLabel('A4 reference pitch (Hz)').press('Tab');
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');

  // The fixture is tuned to A4 = 440, so against 432 its C4 is about 32 cents sharp.
  await expect.poll(async () => (await readout(page)).filter((s) => s.note === 'Do4' && s.cents !== '—').length, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  const { cents } = liveCents(await readout(page), 'Do4');
  expect(median(cents)).toBeGreaterThan(26);
  expect(median(cents)).toBeLessThan(38);
});

test('asks for headphones before the reference tone, and pauses listening while it plays', async ({ page }) => {
  await page.goto('/');
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');

  await page.getByRole('button', { name: 'Drone' }).click();
  const reminder = page.getByRole('alertdialog');
  await expect(reminder).toContainText('Put on headphones');
  await reminder.getByRole('button', { name: 'Play tone' }).click();
  await expect(page.getByText('A tone is playing, so listening is paused')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Drone' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Drone' }).click();
  await expect(page.getByText('A tone is playing')).toHaveCount(0);
});

test('makes no network request while the microphone is running, and none to another origin ever', async ({ page }, testInfo) => {
  const origin = new URL(testInfo.project.use.baseURL as string).origin;
  const foreign: string[] = [];
  const whileRunning: string[] = [];
  let watching = false;
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) foreign.push(request.url());
    else if (watching) whileRunning.push(request.url());
  });

  await page.goto('/');
  await micButton(page).click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  // The worklet and worker are fetched when Start is pressed; after that nothing may be.
  await page.waitForTimeout(1500);
  watching = true;
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Range' }).click();
  await page.waitForTimeout(4000);

  expect(foreign).toEqual([]);
  expect(whileRunning).toEqual([]);
});
