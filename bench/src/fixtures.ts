import { addPinkNoise, convolve, render, roomImpulseResponse } from './synth.ts';
import type { NoteSpec, Timbre, Vowel } from './synth.ts';

export const SAMPLE_RATE = 48000;
/** Every fixture starts with this much background so the noise gate can calibrate. */
export const LEAD_SECONDS = 1;
const TAIL_SECONDS = 0.6;
const TARGET_RMS = 0.1; // -20 dBFS for every note

export type Family = 'sine' | 'voice' | 'vibrato' | 'glide' | 'scoop' | 'staccato';
export type Variant = 'clean' | 'snr30' | 'snr20' | 'snr10' | 'reverb';

export const VARIANTS: readonly Variant[] = ['clean', 'snr30', 'snr20', 'snr10', 'reverb'];
export const VOWELS: readonly Vowel[] = ['a', 'e', 'i', 'o', 'u'];
export const SINE_OFFSETS_CENTS: readonly number[] = [-30, -15, -5, 0, 5, 15, 30];

/** A fixture before noise or reverb is applied. */
interface Base {
  id: string;
  family: Family;
  timbre: Timbre;
  notes: NoteSpec[];
  driftCents: number;
  seed: number;
}

export interface FixtureSpec extends Base {
  variant: Variant;
  /** Output name without extension. */
  name: string;
}

const constant = (midi: number) => () => midi;

/** Place notes one after another, each followed by a gap. */
function sequence(
  items: readonly { duration: number; midiAt: (t: number) => number }[],
  gap: number,
): NoteSpec[] {
  let start = LEAD_SECONDS;
  return items.map((item) => {
    const note = { start, duration: item.duration, midiAt: item.midiAt };
    start += item.duration + gap;
    return note;
  });
}

function sineBase(offsetCents: number): Base {
  const items = [];
  for (let midi = 36; midi <= 84; midi++) items.push({ duration: 0.4, midiAt: constant(midi + offsetCents / 100) });
  const sign = offsetCents < 0 ? 'm' : offsetCents > 0 ? 'p' : '';
  return {
    id: `sine-${sign}${Math.abs(offsetCents)}c`,
    family: 'sine',
    timbre: 'sine',
    notes: sequence(items, 0.15),
    driftCents: 0,
    seed: 1000 + offsetCents,
  };
}

function voiceBase(vowel: Vowel, index: number): Base {
  const items = [];
  for (let midi = 40; midi <= 84; midi += 2) items.push({ duration: 0.45, midiAt: constant(midi) });
  return {
    id: `voice-${vowel}`,
    family: 'voice',
    timbre: vowel,
    notes: sequence(items, 0.15),
    driftCents: 4,
    seed: 2000 + index,
  };
}

function vibratoBase(): Base {
  // [base MIDI, rate Hz, extent cents]: 5-7 Hz and 30-100 cents, as in the spec.
  const plan: [number, number, number][] = [
    [45, 5, 30],
    [52, 6, 50],
    [57, 7, 100],
    [64, 5, 100],
    [69, 6, 30],
    [76, 7, 60],
  ];
  const items = plan.map(([base, rate, extent]) => ({
    duration: 1.2,
    // Vibrato depth grows over the first quarter second, as a singer's does.
    midiAt: (t: number) => base + ((extent / 100) * Math.min(1, t / 0.25)) * Math.sin(2 * Math.PI * rate * t),
  }));
  return { id: 'vibrato', family: 'vibrato', timbre: 'a', notes: sequence(items, 0.3), driftCents: 3, seed: 3000 };
}

function glideBase(): Base {
  const smooth = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
  const plan: [number, number][] = [
    [48, 60],
    [60, 48],
    [55, 67],
    [67, 55],
    [62, 64],
  ];
  // 0.2 s hold, 0.6 s portamento, 0.2 s hold.
  const items = plan.map(([from, to]) => ({
    duration: 1,
    midiAt: (t: number) => from + (to - from) * smooth((t - 0.2) / 0.6),
  }));
  return { id: 'glide', family: 'glide', timbre: 'a', notes: sequence(items, 0.3), driftCents: 3, seed: 4000 };
}

function scoopBase(): Base {
  const targets = [52, 57, 60, 64, 67, 69, 72, 76];
  const depths = [100, 150, 200, 100, 150, 200, 100, 150]; // cents below the target at the start
  const items = targets.map((target, i) => ({
    duration: 0.7,
    // Rise to the target over 120 ms.
    midiAt: (t: number) => target - (depths[i]! / 100) * Math.max(0, 1 - t / 0.12) ** 2,
  }));
  return { id: 'scoop', family: 'scoop', timbre: 'a', notes: sequence(items, 0.3), driftCents: 3, seed: 5000 };
}

function staccatoBase(): Base {
  const midis = [55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74];
  const items = midis.map((midi) => ({ duration: 0.09, midiAt: constant(midi) }));
  return { id: 'staccato', family: 'staccato', timbre: 'a', notes: sequence(items, 0.11), driftCents: 2, seed: 6000 };
}

/**
 * The fixture for the fake-microphone browser test (app/e2e). Not part of the
 * benchmark. It opens with 3 s of room tone, so the tracker's 1 s noise
 * calibration cannot land on a note, then holds C4, E4 and G4 for 1.4 s each.
 */
export function e2eTriadFixture(): FixtureSpec {
  const notes: NoteSpec[] = [60, 64, 67].map((midi, i) => ({
    start: 3 + i * 1.6,
    duration: 1.4,
    midiAt: constant(midi),
  }));
  return { id: 'e2e-triad', family: 'voice', timbre: 'a', notes, driftCents: 0, seed: 7000, variant: 'clean', name: 'e2e-triad' };
}

/**
 * One long C4 for the exercise browser test. It opens with 1.2 s of room tone
 * (the noise calibration needs a quiet second), then holds the note for 12 s,
 * so a sustained-note exercise that starts a second or two after the
 * microphone opens sits wholly inside it, whatever the machine's speed.
 */
export function e2eHoldFixture(): FixtureSpec {
  const notes: NoteSpec[] = [{ start: 1.2, duration: 12, midiAt: constant(60) }];
  return { id: 'e2e-hold', family: 'voice', timbre: 'a', notes, driftCents: 0, seed: 7001, variant: 'clean', name: 'e2e-hold' };
}

/**
 * A singer doing the five-note scale at 80 bpm, for the demo recording
 * (scripts/make-demo.mjs). The exercise starts about 3.3 s after the
 * microphone opens (a short wait, then a 3 s count-in), and each note lasts
 * 1.5 s. The notes are a little off, scooped into, and carry a light vibrato,
 * so the report has something to say. Not part of the benchmark.
 */
export function demoFixture(): FixtureSpec {
  const scale = [60, 62, 64, 65, 67, 65, 64, 62, 60];
  const offsetCents = [0, 8, -18, 5, 12, 0, -10, 6, 2];
  const notes: NoteSpec[] = scale.map((midi, i) => ({
    start: 3.3 + i * 1.5,
    duration: 1.42,
    midiAt: (t: number) =>
      midi +
      offsetCents[i]! / 100 -
      0.4 * Math.max(0, 1 - t / 0.1) ** 2 +
      0.15 * Math.min(1, t / 0.4) * Math.sin(2 * Math.PI * 5.5 * t),
  }));
  return { id: 'demo-scale', family: 'voice', timbre: 'a', notes, driftCents: 2, seed: 7100, variant: 'clean', name: 'demo-scale' };
}

/** Every fixture of the benchmark. */
export function allFixtures(): FixtureSpec[] {
  const specs: FixtureSpec[] = [];
  const add = (base: Base, variants: readonly Variant[]) => {
    for (const variant of variants) {
      specs.push({ ...base, variant, name: `${base.id}-${variant}` });
    }
  };
  for (const offset of SINE_OFFSETS_CENTS) add(sineBase(offset), offset === 0 ? VARIANTS : ['clean']);
  VOWELS.forEach((vowel, i) => add(voiceBase(vowel, i), VARIANTS));
  add(vibratoBase(), VARIANTS);
  add(glideBase(), VARIANTS);
  add(scoopBase(), VARIANTS);
  add(staccatoBase(), VARIANTS);
  return specs;
}

export interface RenderedFixture {
  samples: Float64Array;
  /** Ground truth at 10 ms steps: [time in s, f0 in Hz or 0]. */
  truth: { time: number; hz: number }[];
}

const SNR_DB: Partial<Record<Variant, number>> = { snr30: 30, snr20: 20, snr10: 10 };

export function renderFixture(spec: FixtureSpec): RenderedFixture {
  const last = spec.notes[spec.notes.length - 1]!;
  const total = last.start + last.duration + TAIL_SECONDS;
  const rendered = render(spec.notes, spec.timbre, SAMPLE_RATE, total, spec.seed, {
    driftCents: spec.driftCents,
    noteRms: TARGET_RMS,
  });

  let samples = rendered.samples;
  const snr = SNR_DB[spec.variant];
  if (snr !== undefined) {
    samples = addPinkNoise(samples, rendered.voiced, snr, spec.seed + 77);
  } else {
    // Clean and reverb fixtures still carry a faint -70 dBFS room tone, like a real quiet room.
    samples = addPinkNoise(samples, rendered.voiced, 50, spec.seed + 77);
  }
  if (spec.variant === 'reverb') {
    samples = convolve(samples, roomImpulseResponse(SAMPLE_RATE, 0.45, 0.35, spec.seed + 99));
  }

  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!));
  if (peak > 0.95) {
    const scale = 0.95 / peak;
    samples = samples.map((x) => x * scale);
  }

  const truth: { time: number; hz: number }[] = [];
  const steps = Math.floor(total / 0.01);
  for (let k = 0; k <= steps; k++) {
    const time = k * 0.01;
    const n = Math.min(rendered.f0.length - 1, Math.round(time * SAMPLE_RATE));
    truth.push({ time, hz: rendered.f0[n]! });
  }
  return { samples, truth };
}
