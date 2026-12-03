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

/** Run one engine + tracker over a whole recording. */
function track(engine: PitchEngine, samples: Float32Array, sampleRate: number): EstimatePoint[] {
  const tracker = new PitchTracker({ sampleRate, hopSize: HOP });
  const points: EstimatePoint[] = [];
  const emit = (frame: { time: number; voiced: boolean; hz: number | null } | null) => {
    if (frame) points.push({ time: frame.time, hz: frame.voiced ? frame.hz : null });
  };
  let index = 0;
  for (let start = 0; start + WINDOW <= samples.length; start += HOP, index++) {
    const estimate = engine.estimate(samples.subarray(start, start + WINDOW), sampleRate);
    // Frame time = centre of the analysis window.
    emit(tracker.push(estimate, (start + WINDOW / 2) / sampleRate));
  }
  const silent = { hz: null, clarity: 0, rms: 0 };
  for (let k = 0; k < TRACKER_DELAY_FRAMES; k++) {
    emit(tracker.push(silent, (index * HOP + WINDOW / 2) / sampleRate));
    index++;
  }
  return points;
}

interface Row {
  engine: string;
  family: string;
  variant: string;
  stats: Stats;
}

const rows = new Map<string, Row>();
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
    for (const { name, make } of ENGINES) {
      const estimate = track(make(), samples, sampleRate);
      accumulate(
        name,
        'real',
        'vocadito',
        evaluate(truth, estimate, { hopSeconds: HOP / sampleRate }),
      );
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
}
const criteria: Criterion[] = [];
const mpm = (family: string, variant: string) => summaries.get(`mpm|${family}|${variant}`);

const sines = mpm('sine', 'clean');
if (sines) {
  criteria.push({ label: 'Pure sines: median error', target: '≤ 1 ¢', value: `${num(sines.medianErrorCents, 2)} ¢`, pass: sines.medianErrorCents <= 1 });
  criteria.push({ label: 'Pure sines: gross errors', target: '0', value: String(sines.grossErrors), pass: sines.grossErrors === 0 });
}
const voice = mpm('voice', 'clean');
if (voice) {
  criteria.push({ label: 'Synthetic voice, clean: median error', target: '≤ 3 ¢', value: `${num(voice.medianErrorCents, 2)} ¢`, pass: voice.medianErrorCents <= 3 });
  criteria.push({ label: 'Synthetic voice, clean: octave errors', target: '< 0.5 %', value: `${pct(voice.octaveRate, 2)} %`, pass: voice.octaveRate < 0.005 });
}
const noisy = mpm('voice', 'snr20');
if (noisy) {
  criteria.push({ label: 'Synthetic voice, 20 dB SNR: raw pitch accuracy', target: '≥ 95 %', value: `${pct(noisy.rpa)} %`, pass: noisy.rpa >= 0.95 });
}
const real = mpm('real', 'vocadito');
criteria.push({
  label: 'Real singing (vocadito): raw pitch accuracy',
  target: '≥ 90 %',
  value: real ? `${pct(real.rpa)} %` : 'not run',
  pass: real ? real.rpa >= 0.9 : null,
});
criteria.push({
  label: 'Real singing (vocadito): voicing false alarm',
  target: '≤ 5 %',
  value: real ? `${pct(real.voicingFalseAlarm)} %` : 'not run',
  pass: real ? real.voicingFalseAlarm <= 0.05 : null,
});

const mark = (c: Criterion) => (c.pass === null ? '⏭ skipped' : c.pass ? '✅ pass' : '❌ FAIL');
const report = [
  '# Accuracy benchmark results',
  '',
  'Generated by `pnpm --filter @intone/bench bench`. Do not edit by hand.',
  '',
  `Engines run through the full \`PitchTracker\` (level gate, clarity gate 0.80, octave guard, 5-frame median). Window ${WINDOW}, hop ${HOP}, 48 kHz.`,
  'Metrics follow mir_eval: raw pitch accuracy (RPA) = share of truly voiced frames estimated within 50 ¢; octave errors are wrong frames that are right modulo octaves; voicing recall and false alarm as in MIREX melody extraction.',
  'Each fixture opens with 1 s of background so the noise gate can calibrate. SNR is measured against the sounding samples. See [test-audio/README.md](../test-audio/README.md).',
  '',
  '## MVP pass criteria (MPM, the default engine)',
  '',
  '| Criterion | Target | Measured | |',
  '| --- | --- | ---: | --- |',
  ...criteria.map((c) => `| ${c.label} | ${c.target} | ${c.value} | ${mark(c)} |`),
  '',
  '## Raw pitch accuracy, %',
  '',
  table('RPA', (s) => pct(s.rpa)),
  '',
  '## Median absolute error, cents',
  '',
  table('Median |error|, all voiced frames', (s) => num(s.medianErrorCents, 2)),
  '',
  table('Median |error|, steady state (after the first 80 ms of each note)', (s) => num(s.steadyMedianErrorCents, 2)),
  '',
  '## Octave errors, % of voiced frames',
  '',
  table('Octave-error rate', (s) => pct(s.octaveRate, 2)),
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
  ...(real
    ? [
        '## Real singing (vocadito)',
        '',
        '| Engine | RPA % | Median ¢ | Octave % | Recall % | False alarm % |',
        '| --- | ---: | ---: | ---: | ---: | ---: |',
        ...ENGINES.map(({ name }) => {
          const s = summaries.get(`${name}|real|vocadito`)!;
          return `| ${name} | ${pct(s.rpa)} | ${num(s.medianErrorCents, 1)} | ${pct(s.octaveRate, 2)} | ${pct(s.voicingRecall)} | ${pct(s.voicingFalseAlarm)} |`;
        }),
        '',
      ]
    : []),
].join('\n');

if (!filter) {
  writeFileSync(resultsPath, `${report}\n`);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    `${outDir}results.json`,
    `${JSON.stringify(Object.fromEntries([...summaries].map(([k, v]) => [k, v])), null, 2)}\n`,
  );
}
console.log(report.split('\n').slice(6, 6 + 4 + criteria.length).join('\n'));
console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)} s.${filter ? ' (filtered run: results.md not written)' : ''}`);
if (criteria.some((c) => c.pass === false)) process.exit(1);
