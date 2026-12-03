import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fft } from '@intone/pitch-core';
import { describe, expect, it } from 'vitest';
import { allFixtures } from './fixtures.ts';
import { addPinkNoise, makeRandom, pinkNoise, render, rms, roomImpulseResponse } from './synth.ts';
import type { NoteSpec } from './synth.ts';
import { readWav, writeWav } from './wav.ts';

const sampleRate = 48000;
const note = (midiHz: number, duration = 1): NoteSpec => ({
  start: 0,
  duration,
  midiAt: () => 69 + 12 * Math.log2(midiHz / 440),
});

/** Magnitude spectrum of a 16384-sample slice from the middle of `signal`. */
function magnitudeAt(signal: Float64Array, hz: number): number {
  const size = 16384;
  const fft = new Fft(size);
  const re = signal.slice(8000, 8000 + size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = re[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)); // Hann
  fft.forward(re, im);
  const bin = Math.round((hz * size) / sampleRate);
  let peak = 0;
  for (let k = bin - 3; k <= bin + 3; k++) peak = Math.max(peak, Math.hypot(re[k]!, im[k]!));
  return peak;
}

describe('render', () => {
  it('is deterministic for a given seed and different for another', () => {
    const a = render([note(220)], 'a', sampleRate, 1, 7).samples;
    const b = render([note(220)], 'a', sampleRate, 1, 7).samples;
    const c = render([note(220)], 'a', sampleRate, 1, 8).samples;
    expect(Array.from(a.slice(1000, 1010))).toEqual(Array.from(b.slice(1000, 1010)));
    expect(Array.from(a.slice(1000, 1010))).not.toEqual(Array.from(c.slice(1000, 1010)));
  });

  it('puts the sine at the requested frequency and nothing else', () => {
    const { samples } = render([note(440)], 'sine', sampleRate, 1, 1);
    expect(magnitudeAt(samples, 440)).toBeGreaterThan(100 * magnitudeAt(samples, 880));
  });

  it('makes the 2nd harmonic louder than the fundamental when it sits on F1 of /a/', () => {
    // F1 of /a/ is 730 Hz, so f0 = 365 Hz puts the 2nd harmonic right on it.
    const { samples } = render([note(365)], 'a', sampleRate, 1, 1);
    expect(magnitudeAt(samples, 730)).toBeGreaterThan(2 * magnitudeAt(samples, 365));
  });

  it('gives every note the requested loudness', () => {
    const notes: NoteSpec[] = [
      { ...note(110), start: 0, duration: 0.5 },
      { ...note(784), start: 0.7, duration: 0.5 },
    ];
    const { samples } = render(notes, 'u', sampleRate, 1.4, 3, { noteRms: 0.1 });
    expect(rms(samples, 0, 24000)).toBeCloseTo(0.1, 3);
    expect(rms(samples, 33600, 33600 + 24000)).toBeCloseTo(0.1, 3);
  });

  it('reports the true f0 only while a note is clearly sounding', () => {
    const { f0, voiced } = render([{ ...note(220), start: 0.2, duration: 0.3 }], 'sine', sampleRate, 1, 1);
    expect(voiced[0]).toBe(0);
    expect(f0[Math.round(0.35 * sampleRate)]).toBeCloseTo(220, 3);
    expect(voiced[Math.round(0.8 * sampleRate)]).toBe(0);
  });
});

describe('pinkNoise', () => {
  /** Welch estimate: mean power per Hz between lo and hi, averaged over many segments. */
  function powerDensity(signal: Float64Array, lo: number, hi: number): number {
    const size = 4096;
    const fft = new Fft(size);
    let total = 0;
    let segments = 0;
    for (let start = 0; start + size <= signal.length; start += size) {
      const re = signal.slice(start, start + size);
      const im = new Float64Array(size);
      for (let i = 0; i < size; i++) re[i] = re[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
      fft.forward(re, im);
      for (let k = Math.ceil((lo * size) / sampleRate); k <= Math.floor((hi * size) / sampleRate); k++) {
        total += re[k]! ** 2 + im[k]! ** 2;
      }
      segments++;
    }
    return total / segments / (hi - lo);
  }

  it('falls about 3 dB per octave', () => {
    const noise = pinkNoise(1 << 20, 5);
    // 150-300 Hz against 2400-4800 Hz: exactly four octaves apart.
    const dropPerOctave = (10 * Math.log10(powerDensity(noise, 150, 300) / powerDensity(noise, 2400, 4800))) / 4;
    expect(dropPerOctave).toBeGreaterThan(2.7);
    expect(dropPerOctave).toBeLessThan(3.3);
  });
});

describe('addPinkNoise', () => {
  it('hits the requested SNR against the sounding samples', () => {
    const { samples, voiced } = render([{ ...note(220), start: 1, duration: 2 }], 'a', sampleRate, 4, 2, { noteRms: 0.1 });
    const noisy = addPinkNoise(samples, voiced, 20, 9);
    const noise = noisy.map((x, i) => x - samples[i]!);
    const from = Math.round(1.1 * sampleRate);
    const to = Math.round(2.9 * sampleRate);
    const snr = 20 * Math.log10(rms(samples, from, to) / rms(noise, from, to));
    expect(snr).toBeGreaterThan(19);
    expect(snr).toBeLessThan(21);
  });
});

describe('roomImpulseResponse', () => {
  it('has a unit direct path and a tail that decays by about 60 dB at rt60', () => {
    const rt60 = 0.5;
    const ir = roomImpulseResponse(sampleRate, rt60, 0.35, 4);
    expect(ir[0]).toBe(1);
    const early = rms(ir, 300, 2300);
    const late = rms(ir, ir.length - 2000, ir.length);
    expect(20 * Math.log10(early / late)).toBeGreaterThan(40);
  });
});

describe('wav', () => {
  it('round-trips 16-bit samples within quantisation error', () => {
    const dir = mkdtempSync(join(tmpdir(), 'intone-wav-'));
    try {
      const path = join(dir, 'x.wav');
      const input = Float64Array.from({ length: 1000 }, (_, i) => 0.8 * Math.sin(i * 0.05));
      writeWav(path, input, 44100);
      const { samples, sampleRate: rate } = readWav(path);
      expect(rate).toBe(44100);
      expect(samples.length).toBe(1000);
      for (let i = 0; i < 1000; i++) expect(samples[i]).toBeCloseTo(input[i]!, 4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('fixture list', () => {
  const specs = allFixtures();

  it('covers every spec family and variant with unique names', () => {
    expect(new Set(specs.map((s) => s.name)).size).toBe(specs.length);
    for (const family of ['sine', 'voice', 'vibrato', 'glide', 'scoop', 'staccato']) {
      expect(specs.some((s) => s.family === family), family).toBe(true);
    }
    for (const variant of ['clean', 'snr30', 'snr20', 'snr10', 'reverb']) {
      expect(specs.some((s) => s.variant === variant), variant).toBe(true);
    }
  });

  it('has sines at every semitone C2 to C6 with the +-5/15/30 cent offsets', () => {
    const sines = specs.filter((s) => s.family === 'sine' && s.variant === 'clean');
    expect(sines.length).toBe(7);
    for (const spec of sines) expect(spec.notes.length).toBe(49);
  });

  it('starts every fixture with a full second of background', () => {
    for (const spec of specs) expect(spec.notes[0]!.start).toBeGreaterThanOrEqual(1);
  });

  it('uses a seeded generator', () => {
    const r1 = makeRandom(42);
    const r2 = makeRandom(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);
  });
});
