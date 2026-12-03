/**
 * Deterministic signal synthesis for the accuracy benchmark. Everything is
 * seeded, so the same script always writes the same samples.
 */
import { Fft, nextPowerOfTwo } from '@intone/pitch-core';

/** Small, fast, seedable PRNG (mulberry32). Returns uniform values in [0, 1). */
export function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal samples from a uniform source (Box-Muller). */
export function makeGaussian(random: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    const u = Math.max(random(), 1e-12);
    const v = random();
    const radius = Math.sqrt(-2 * Math.log(u));
    spare = radius * Math.sin(2 * Math.PI * v);
    return radius * Math.cos(2 * Math.PI * v);
  };
}

/** Pink (1/f) noise by Paul Kellet's refined filter; about unit variance after scaling. */
export function pinkNoise(length: number, seed: number): Float64Array {
  const gaussian = makeGaussian(makeRandom(seed));
  const out = new Float64Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = gaussian();
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
  }
  return out;
}

export function rms(signal: ArrayLike<number>, from = 0, to = signal.length): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += signal[i]! * signal[i]!;
  return Math.sqrt(sum / Math.max(1, to - from));
}

/**
 * Mix pink noise into `signal` so that the signal-to-noise ratio is `snrDb`,
 * measured against the rms of the samples where `voiced` is true. The noise
 * runs for the whole file, including the leading background second.
 */
export function addPinkNoise(
  signal: Float64Array,
  voiced: Uint8Array,
  snrDb: number,
  seed: number,
): Float64Array {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < signal.length; i++) {
    if (voiced[i]) {
      sum += signal[i]! * signal[i]!;
      count++;
    }
  }
  const signalRms = Math.sqrt(sum / Math.max(1, count));
  const noise = pinkNoise(signal.length, seed);
  const gain = signalRms / 10 ** (snrDb / 20) / rms(noise);
  const out = new Float64Array(signal.length);
  for (let i = 0; i < signal.length; i++) out[i] = signal[i]! + gain * noise[i]!;
  return out;
}

/**
 * A small-room impulse response: the direct sound plus an exponentially
 * decaying noise tail. `rt60` is the time for the tail to fall 60 dB;
 * `wetGain` scales the tail against the direct sound.
 */
export function roomImpulseResponse(
  sampleRate: number,
  rt60: number,
  wetGain: number,
  seed: number,
): Float64Array {
  const length = Math.ceil(rt60 * sampleRate);
  const gaussian = makeGaussian(makeRandom(seed));
  const ir = new Float64Array(length);
  const predelay = Math.round(0.005 * sampleRate);
  const decay = Math.log(1000) / rt60; // 60 dB = factor 1000 in amplitude
  let tailEnergy = 0;
  for (let i = predelay; i < length; i++) {
    const t = (i - predelay) / sampleRate;
    ir[i] = gaussian() * Math.exp(-decay * t);
    tailEnergy += ir[i]! * ir[i]!;
  }
  const tailScale = tailEnergy > 0 ? wetGain / Math.sqrt(tailEnergy) : 0;
  for (let i = predelay; i < length; i++) ir[i] = ir[i]! * tailScale;
  ir[0] = 1;
  return ir;
}

/** Linear convolution by FFT, trimmed to the length of `signal`. */
export function convolve(signal: Float64Array, impulse: Float64Array): Float64Array {
  const size = nextPowerOfTwo(signal.length + impulse.length - 1);
  const fft = new Fft(size);
  const aRe = new Float64Array(size);
  const aIm = new Float64Array(size);
  const bRe = new Float64Array(size);
  const bIm = new Float64Array(size);
  aRe.set(signal);
  bRe.set(impulse);
  fft.forward(aRe, aIm);
  fft.forward(bRe, bIm);
  for (let i = 0; i < size; i++) {
    const re = aRe[i]! * bRe[i]! - aIm[i]! * bIm[i]!;
    aIm[i] = aRe[i]! * bIm[i]! + aIm[i]! * bRe[i]!;
    aRe[i] = re;
  }
  fft.inverse(aRe, aIm);
  return aRe.slice(0, signal.length);
}

export type Vowel = 'a' | 'e' | 'i' | 'o' | 'u';

/** First four formants (Hz) of an adult male voice, after Peterson and Barney (1952). */
const FORMANTS: Record<Vowel, readonly number[]> = {
  a: [730, 1090, 2440, 3400],
  e: [530, 1840, 2480, 3400],
  i: [270, 2290, 3010, 3400],
  o: [570, 840, 2410, 3400],
  u: [300, 870, 2240, 3400],
};
const BANDWIDTHS = [70, 90, 120, 150] as const;

/** Magnitude response of a cascade of 2-pole resonators, at `hz`. */
function vocalTractGain(vowel: Vowel, hz: number): number {
  let gain = 1;
  const formants = FORMANTS[vowel];
  for (let k = 0; k < formants.length; k++) {
    const f = formants[k]!;
    const q = f / BANDWIDTHS[k]!;
    const r = hz / f;
    gain *= 1 / Math.sqrt((1 - r * r) ** 2 + (r / q) ** 2);
  }
  return gain;
}

/** A source: how to turn a fundamental-frequency trajectory into audio. */
export type Timbre = 'sine' | Vowel;

export interface NoteSpec {
  /** Seconds from the start of the file. */
  start: number;
  duration: number;
  /** Fractional MIDI note number at `t` seconds after the start of this note. */
  midiAt: (t: number) => number;
}

export interface Rendered {
  samples: Float64Array;
  /** 1 where a note is sounding. */
  voiced: Uint8Array;
  /** True fundamental per sample in Hz; 0 where nothing sounds. */
  f0: Float64Array;
}

const ATTACK_SECONDS = 0.015;
const RELEASE_SECONDS = 0.04;
const CONTROL_BLOCK = 48; // amplitudes are refreshed every ~1 ms

/** Raised-cosine amplitude envelope. */
function envelope(t: number, duration: number): number {
  if (t < 0 || t > duration) return 0;
  if (t < ATTACK_SECONDS) return 0.5 - 0.5 * Math.cos((Math.PI * t) / ATTACK_SECONDS);
  const toEnd = duration - t;
  if (toEnd < RELEASE_SECONDS) return 0.5 - 0.5 * Math.cos((Math.PI * toEnd) / RELEASE_SECONDS);
  return 1;
}

/**
 * Render notes into one mono buffer.
 *
 * "voice" is additive: harmonics of the moving f0, each weighted by a glottal
 * tilt (-9 dB/octave) and by the vocal-tract formant gain at its own
 * frequency. Evaluating the formants at the harmonic frequencies, rather than
 * filtering a pulse train, keeps the spectrum exactly harmonic (no aliasing)
 * even during glides. A note whose 2nd harmonic sits on the first formant has
 * a 2nd harmonic louder than its fundamental, as in real singing.
 */
export function render(
  notes: readonly NoteSpec[],
  timbre: Timbre,
  sampleRate: number,
  totalSeconds: number,
  seed: number,
  options: { driftCents?: number; noteRms?: number } = {},
): Rendered {
  const length = Math.round(totalSeconds * sampleRate);
  const samples = new Float64Array(length);
  const voiced = new Uint8Array(length);
  const f0 = new Float64Array(length);
  const random = makeRandom(seed);
  const driftCents = options.driftCents ?? 0;
  const phases = Array.from({ length: 200 }, () => random() * 2 * Math.PI);
  const amplitudes = new Float64Array(200);

  for (const note of notes) {
    const first = Math.max(0, Math.round(note.start * sampleRate));
    const last = Math.min(length, Math.round((note.start + note.duration) * sampleRate));
    // Slow random drift (about 1.5 Hz, smoothed) so the voice is not a perfect machine.
    const driftRandom = makeRandom(seed ^ (first * 2654435761));
    let driftTarget = (driftRandom() - 0.5) * 2 * driftCents;
    let drift = driftTarget;
    let phase = 0;
    let harmonics = 1;
    for (let n = first; n < last; n++) {
      const t = (n - first) / sampleRate;
      if ((n - first) % CONTROL_BLOCK === 0) {
        if ((n - first) % (CONTROL_BLOCK * 32) === 0) driftTarget = (driftRandom() - 0.5) * 2 * driftCents;
        drift += (driftTarget - drift) * 0.08;
      }
      const midi = note.midiAt(t) + drift / 100;
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const env = envelope(t, note.duration);
      // Ground truth counts a sample as sounding once the envelope is clearly
      // audible (-20 dB), roughly where a human annotator would mark the onset.
      if (env > 0.1) {
        f0[n] = hz;
        voiced[n] = 1;
      }
      phase += (2 * Math.PI * hz) / sampleRate;
      if (phase > 2 * Math.PI) phase -= 2 * Math.PI;

      if (timbre === 'sine') {
        samples[n] = env * Math.sin(phase);
        continue;
      }
      if ((n - first) % CONTROL_BLOCK === 0) {
        harmonics = Math.max(1, Math.min(199, Math.floor((0.45 * sampleRate) / hz)));
        for (let h = 1; h <= harmonics; h++) {
          amplitudes[h - 1] = vocalTractGain(timbre, h * hz) / h ** 1.5;
        }
      }
      let sum = 0;
      for (let h = 1; h <= harmonics; h++) sum += amplitudes[h - 1]! * Math.sin(h * phase + phases[h - 1]!);
      samples[n] = env * sum;
    }
    // Every note gets the same loudness. Without this, a vowel's formants make
    // low notes 20 dB quieter than high ones, so a file-level SNR would mean
    // very different things for different notes. Singers keep a fairly even
    // level across a phrase; the benchmark should too.
    if (options.noteRms !== undefined && last > first) {
      const gain = options.noteRms / rms(samples, first, last);
      for (let n = first; n < last; n++) samples[n] = samples[n]! * gain;
    }
  }
  return { samples, voiced, f0 };
}
