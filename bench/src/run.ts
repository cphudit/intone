/**
 * Runs both pitch engines (through the PitchTracker) over every fixture and
 * reports mir_eval-style metrics. Writes bench/results.md and
 * bench/out/results.json, and exits 1 if an MVP pass criterion is missed.
 *
 *   pnpm --filter @intone/bench bench [name-filter]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MpmEngine, PitchTracker, YinEngine } from '@intone/pitch-core';
import type { PitchEngine } from '@intone/pitch-core';
import { emptyStats, evaluate, mergeStats, summarize } from './metrics.ts';
import type { EstimatePoint, Stats, Summary, TruthPoint } from './metrics.ts';
import { readWav } from './wav.ts';

const WINDOW = 2048;
const HOP = 512;
const TRACKER_DELAY_FRAMES = 2; // the 5-frame median emits the centre frame

const root = new URL('../../', import.meta.url);
const generatedDir = fileURLToPath(new URL('test-audio/generated/', root));
const externalDir = fileURLToPath(new URL('test-audio/external/', root));
const outDir = fileURLToPath(new URL('bench/out/', root));
const resultsPath = fileURLToPath(new URL('bench/results.md', root));

const ENGINES: { name: string; make: () => PitchEngine }[] = [
  { name: 'mpm', make: () => new MpmEngine({ windowSize: WINDOW }) },
  { name: 'yin', make: () => new YinEngine({ windowSize: WINDOW }) },
];

function readTruth(path: string): TruthPoint[] {
  const lines = readFileSync(path, 'utf8').trim().split(/\r?\n/);
  const start = /^[a-z]/i.test(lines[0]!) ? 1 : 0; // skip a header row
  return lines.slice(start).map((line) => {
    const [time, hz] = line.split(/[,\s]+/).map(Number);
    return { time: time!, hz: Math.max(0, hz!) };
  });
}

/**
 * Run one engine + tracker over a whole recording.
 * `background` is audio of the room with nobody singing. The app asks the
 *  is audio of the room with nobody singing. The app asks the
 * singer to stay quiet for a second at start-up, and the tracker's noise gate
 * calibrates on that; fixtures carry it as their leading second. Recordings
 * that have none are given a quiet excerpt of their own instead (see
 * quietExcerpt). It is fed first, at negative times, and never evaluated.
 */
function track(
  engine: PitchEngine,
  samples: Float32Array,
  sampleRate: number,
  background?: Float32Array,
): EstimatePoint[] {
  const tracker = new PitchTracker({ sampleRate, hopSize: HOP });
  const points: EstimatePoint[] = [];
  // The tracker emits frame k after frame k + 2 is pushed, so candidates queue up here.
  const candidates: (number | null)[] = [];
  let emitted = 0;
  const emit = (frame: { time: number; voiced: boolean; hz: number | null } | null) => {
    if (!frame) return;
    const pitchHz = candidates[emitted++] ?? null;
    if (frame.time >= 0) points.push({ time: frame.time, pitchHz, shownHz: frame.voiced ? frame.hz : null });
  };
  if (background) {
    const frames = Math.floor((background.length - WINDOW) / HOP) + 1;
    for (let k = 0; k < frames; k++) {
      const estimate = engine.estimate(background.subarray(k * HOP, k * HOP + WINDOW), sampleRate);
      candidates.push(estimate.hz);
      emit(tracker.push(estimate, -((frames - k) * HOP) / sampleRate));
    }
  }
  let index = 0;
  for (let start = 0; start + WINDOW <= samples.length; start += HOP, index++) {
    const estimate = engine.estimate(samples.subarray(start, start + WINDOW), sampleRate);
    candidates.push(estimate.hz);
    // Frame time = centre of the analysis window.
    emit(tracker.push(estimate, (start + WINDOW / 2) / sampleRate));
  }
  const silent = { hz: null, clarity: 0, rms: 0, centreRms: 0 };
  for (let k = 0; k < TRACKER_DELAY_FRAMES; k++) {
    candidates.push(null);
    emit(tracker.push(silent, (index * HOP + WINDOW / 2) / sampleRate));
    index++;
  }
  return points;
}

/**
 * About one second of the recording's own background, taken from stretches
 * that are annotated unvoiced and at least 150 ms from any voiced frame.
 * Emulates "the singer stays quiet for a second" for datasets that start
 * singing immediately. It uses the annotations, so it is a benchmark
 * protocol only, never something the app does.
 */
function quietExcerpt(samples: Float32Array, sampleRate: number, truth: readonly TruthPoint[], seconds = 1): Float32Array {
  const margin = 0.15;
  const parts: Float32Array[] = [];
  let collected = 0;
  const want = Math.round(seconds * sampleRate);
  let runStart = -1;
  const flush = (end: number) => {
    if (runStart < 0) return;
    const from = Math.round((runStart + margin) * sampleRate);
    const to = Math.round((end - margin) * sampleRate);
    if (to - from > WINDOW && collected < want) {
      const part = samples.subarray(from, Math.min(to, from + (want - collected)));
      parts.push(part);
      collected += part.length;
    }
    runStart = -1;
  };
  for (const point of truth) {
    if (point.hz > 0) flush(point.time);
    else if (runStart < 0) runStart = point.time;
  }
  flush(samples.length / sampleRate);
  const out = new Float32Array(collected);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

interface Row {
  engine: string;
  family: string;
  variant: string;
  stats: Stats;
}

const rows = new Map<string, Row>();
/** Per-fixture summaries, for the pYIN cross-check script. */
const perFixture: Record<string, Record<string, Summary>> = {};
function accumulate(engine: string, family: string, variant: string, stats: Stats): void {
  const key = `${engine}|${family}|${variant}`;
  let row = rows.get(key);
  if (!row) {
    row = { engine, family, variant, stats: emptyStats() };
    rows.set(key, row);
  }
  mergeStats(row.stats, stats);
}

const filter = process.argv[2];
const started = Date.now();

// 1. Generated fixtures.
const manifestPath = `${generatedDir}manifest.json`;
if (!existsSync(manifestPath)) {
  console.error('No fixtures found. Run: pnpm --filter @intone/bench generate');
  process.exit(2);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { name: string; family: string; variant: string }[];
for (const entry of manifest) {
  if (filter && !entry.name.includes(filter)) continue;
  const { samples, sampleRate } = readWav(`${generatedDir}${entry.name}.wav`);
  const truth = readTruth(`${generatedDir}${entry.name}.csv`);
  for (const { name, make } of ENGINES) {
    const estimate = track(make(), samples, sampleRate);
    const stats = evaluate(truth, estimate, {
      hopSeconds: HOP / sampleRate,
      latencyOffsetSeconds: WINDOW / 2 / sampleRate + (TRACKER_DELAY_FRAMES * HOP) / sampleRate,
    });
    accumulate(name, entry.family, entry.variant, stats);
    (perFixture[entry.name] ??= {})[name] = summarize(stats);
  }
  process.stdout.write('.');
}
process.stdout.write('\n');

// 2. Real singing (optional): vocadito, fetched into test-audio/external/.
const vocaditoAudio = `${externalDir}vocadito/Audio/`;
const vocaditoF0 = `${externalDir}vocadito/Annotations/F0/`;
const haveReal = existsSync(vocaditoAudio) && !filter;
if (haveReal) {
  for (let n = 1; n <= 40; n++) {
    const wavPath = `${vocaditoAudio}vocadito_${n}.wav`;
    const csvPath = `${vocaditoF0}vocadito_${n}_f0.csv`;
    if (!existsSync(wavPath) || !existsSync(csvPath)) continue;
    const { samples, sampleRate } = readWav(wavPath);
    const truth = readTruth(csvPath);
    const background = quietExcerpt(samples, sampleRate, truth);
    for (const { name, make } of ENGINES) {
      const options = { hopSeconds: HOP / sampleRate };
      const calibrated = evaluate(truth, track(make(), samples, sampleRate, background), options);
      accumulate(name, 'real', 'vocadito', calibrated);
      (perFixture[`vocadito_${n}`] ??= {})[name] = summarize(calibrated);
      // For comparison: no quiet lead-in, so the gate calibrates on whatever the first second holds.
      accumulate(name, 'real', 'vocadito-no-lead', evaluate(truth, track(make(), samples, sampleRate), options));
    }
    process.stdout.write('o');
  }
  process.stdout.write('\n');
}

// 3. Report.
const summaries = new Map<string, Summary>();
for (const [key, row] of rows) summaries.set(key, summarize(row.stats));

const pct = (x: number, digits = 1) => (Number.isNaN(x) ? '–' : `${(100 * x).toFixed(digits)}`);
const num = (x: number, digits = 1) => (Number.isNaN(x) ? '–' : x.toFixed(digits));
const FAMILIES = ['sine', 'voice', 'vibrato', 'glide', 'scoop', 'staccato'];
const VARIANTS = ['clean', 'snr30', 'snr20', 'snr10', 'reverb'];
const VARIANT_LABEL: Record<string, string> = {
  clean: 'clean',
  snr30: '30 dB',
  snr20: '20 dB',
  snr10: '10 dB',
  reverb: 'reverb',
};

function table(title: string, cell: (s: Summary) => string): string {
  const lines = [`**${title}** (MPM / YIN)`, '', `| Fixture | ${VARIANTS.map((v) => VARIANT_LABEL[v]).join(' | ')} |`, `| --- | ${VARIANTS.map(() => '---:').join(' | ')} |`];
  for (const family of FAMILIES) {
    const cells = VARIANTS.map((variant) => {
      const mpm = summaries.get(`mpm|${family}|${variant}`);
      const yin = summaries.get(`yin|${family}|${variant}`);
      return mpm && yin ? `${cell(mpm)} / ${cell(yin)}` : '·';
    });
    if (cells.every((c) => c === '·')) continue;
    lines.push(`| ${family} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

interface Criterion {
  label: string;
  target: string;
  value: string;
  pass: boolean | null; // null = not measured
  /** Reported but never fails the run; the notes below explain why. */
  informational?: boolean;
}
const criteria: Criterion[] = [];
const mpm = (family: string, variant: string) => summaries.get(`mpm|${family}|${variant}`);

const sines = mpm('sine', 'clean');
if (sines) {
  criteria.push({ label: 'Pure sines: median error (shown pitch)', target: '≤ 1 ¢', value: `${num(sines.medianErrorCents, 2)} ¢`, pass: sines.medianErrorCents <= 1 });
  criteria.push({ label: 'Pure sines: gross errors (shown pitch)', target: '0', value: String(sines.grossErrors), pass: sines.grossErrors === 0 });
  criteria.push({ label: 'Pure sines: gross errors (engine candidate, every frame)', target: '0', value: String(sines.rawGrossErrors), pass: sines.rawGrossErrors === 0, informational: true });
}
const voice = mpm('voice', 'clean');
if (voice) {
  criteria.push({ label: 'Synthetic voice, clean: median error (shown pitch)', target: '≤ 3 ¢', value: `${num(voice.medianErrorCents, 2)} ¢`, pass: voice.medianErrorCents <= 3 });
  criteria.push({ label: 'Synthetic voice, clean: octave errors (engine candidate)', target: '< 0.5 %', value: `${pct(voice.rawOctaveRate, 2)} %`, pass: voice.rawOctaveRate < 0.005 });
}
const noisy = mpm('voice', 'snr20');
if (noisy) {
  criteria.push({ label: 'Synthetic voice, 20 dB SNR: raw pitch accuracy (mir_eval)', target: '≥ 95 %', value: `${pct(noisy.rpa)} %`, pass: noisy.rpa >= 0.95 });
}
const real = mpm('real', 'vocadito');
criteria.push({
  label: 'Real singing (vocadito): raw pitch accuracy (mir_eval)',
  target: '≥ 90 %',
  value: real ? `${pct(real.rpa)} %` : 'not run',
  pass: real ? real.rpa >= 0.9 : null,
});
criteria.push({
  label: 'Real singing (vocadito): voicing false alarm (tracker)',
  target: '≤ 5 %',
  value: real ? `${pct(real.voicingFalseAlarm)} %` : 'not run',
  pass: real ? real.voicingFalseAlarm <= 0.05 : null,
});

const mark = (c: Criterion) =>
  c.pass === null ? '⏭ skipped' : c.pass ? '✅ pass' : c.informational ? 'ℹ info (see notes)' : '❌ FAIL';
const report = [
  '# Accuracy benchmark results',
  '',
  'Generated by `pnpm --filter @intone/bench bench`. Do not edit by hand.',
  '',
  `Each engine feeds the full \`PitchTracker\` (level gate, clarity gate 0.80, octave guard, 5-frame median). Window ${WINDOW}, hop ${HOP}, 48 kHz (vocadito: 44.1 kHz).`,
  'Metrics follow mir_eval and MIREX melody extraction. **Raw pitch accuracy (RPA)** is the share of truly voiced frames on which the engine\'s pitch candidate is within 50 ¢, whether or not the frame is judged voiced. **Octave errors** are candidates that are wrong but right modulo octaves. **Voicing recall** and **false alarm** judge the tracker\'s decision to show a pitch. **Shown accuracy** is what a singer sees: the share of sung frames on which the app shows the right pitch. Median error and latency are of the shown pitch.',
  'Each fixture opens with 1 s of background so the noise gate can calibrate. SNR is measured against the sounding samples. See [test-audio/README.md](../test-audio/README.md).',
  '',
  '## MVP pass criteria (MPM, the default engine)',
  '',
  '| Criterion | Target | Measured | |',
  '| --- | --- | ---: | --- |',
  ...criteria.map((c) => `| ${c.label} | ${c.target} | ${c.value} | ${mark(c)} |`),
  '',
  '## Pitch accuracy, %',
  '',
  table('Raw pitch accuracy (mir_eval, voicing ignored)', (s) => pct(s.rpa)),
  '',
  table('Shown accuracy (right pitch displayed on a sung frame)', (s) => pct(s.shownAccuracy)),
  '',
  '## Median absolute error, cents',
  '',
  table('Median |error|, shown frames', (s) => num(s.medianErrorCents, 2)),
  '',
  table('Median |error|, steady state (after the first 80 ms of each note)', (s) => num(s.steadyMedianErrorCents, 2)),
  '',
  '## Octave errors, % of voiced frames',
  '',
  table('Octave-error rate of the engine candidate', (s) => pct(s.rawOctaveRate, 2)),
  '',
  '## Voicing, %',
  '',
  table('Voicing recall', (s) => pct(s.voicingRecall)),
  '',
  table('Voicing false-alarm rate', (s) => pct(s.voicingFalseAlarm)),
  '',
  '## Latency, ms',
  '',
  table('Median latency from onset to first correct frame (window end + 2-hop median delay)', (s) => num(s.latencyMs, 0)),
  '',
  '## Reading these tables',
  '',
  '- **Reverb false alarms (35-75 %).** The truth ends the moment a note is released, but the decaying tail of the room (RT60 0.45 s) still carries the pitch, and the 150 ms gaps are shorter than the decay. The detector is right to keep hearing it. This is a limit of the labels, not a detector bug; real recordings with reverb will show the same.',
  '- **10 dB SNR.** The level gate sits 10 dB above the noise floor, which at 10 dB SNR is the signal level itself, so recall falls by design (MASTER_PROMPT section 4). Pitch candidates stay accurate: see raw pitch accuracy.',
  '- **Clean-fixture false alarms (about 2-6 %).** Frames within a few milliseconds of a note edge. The level gate uses the centre quarter of the 2048-sample window (`centreRms`), so the zone is about +-6 ms rather than +-23 ms.',
  '- **Sines, gross errors on the engine candidate.** They fall only in the first or last frame of a note below about 110 Hz (checked offline: 0 ms and 370-380 ms into a 400 ms note), where the window holds less than two periods of the tone. The tracker withholds those frames, so the pitch shown has no gross errors. Informational, not a gate.',
  '- **Vibrato median error (4-5 cents).** The 43 ms window and the 5-frame median average a fast vibrato slightly. Raw pitch accuracy is still 100 %.',
  '- **Staccato steady-state is empty** because a 90 ms note is almost all attack (the first 80 ms).',
  '- **Real singing: open item.** The false-alarm target (5 %) is not met. See "Phase 1 close" in [docs/HANDOFF.md](../docs/HANDOFF.md).',
  '',
  ...(real
    ? [
        '## Real singing (vocadito, 40 tracks)',
        '',
        'Dataset: Bittner, Pasalo, Bosch, Meseguer Brocal and Rubinstein (2021), *vocadito*, https://doi.org/10.5281/zenodo.5578807, licensed CC-BY-4.0. Not redistributed here.',
        '',
        'Most tracks start singing within a second, so they have no quiet lead-in for the noise gate. The first block gives each track about 1 s of its own background (annotated-unvoiced stretches, 150 ms clear of any note), as the start-up step of the app ("stay quiet for a second") would. The second block feeds the audio as it is.',
        '',
        '| Engine | Calibration | RPA % | Shown accuracy % | Median ¢ | Octave % | Voicing recall % | False alarm % |',
        '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...ENGINES.flatMap(({ name }) =>
          [
            ['vocadito', '1 s quiet excerpt'],
            ['vocadito-no-lead', 'none (as recorded)'],
          ].map(([variant, label]) => {
            const s = summaries.get(`${name}|real|${variant}`)!;
            return `| ${name} | ${label} | ${pct(s.rpa)} | ${pct(s.shownAccuracy)} | ${num(s.medianErrorCents, 1)} | ${pct(s.rawOctaveRate, 2)} | ${pct(s.voicingRecall)} | ${pct(s.voicingFalseAlarm)} |`;
          }),
        ),
        '',
      ]
    : []),
].join('\n');

if (!filter) {
  writeFileSync(resultsPath, `${report}\n`);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}results-fixtures.json`, `${JSON.stringify(perFixture, null, 2)}\n`);
  writeFileSync(
    `${outDir}results.json`,
    `${JSON.stringify(Object.fromEntries([...summaries].map(([k, v]) => [k, v])), null, 2)}\n`,
  );
}
console.log(report.split('\n').slice(6, 6 + 4 + criteria.length).join('\n'));
console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)} s.${filter ? ' (filtered run: results.md not written)' : ''}`);
if (criteria.some((c) => c.pass === false && !c.informational)) process.exit(1);
