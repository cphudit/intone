import { describe, expect, it } from 'vitest';
import type { PitchEngine } from './engine.ts';
import { MpmEngine } from './mpm.ts';
import { centsBetween, harmonicFrame, sineFrame } from './test-signals.ts';
import { YinEngine } from './yin.ts';

const engines: [string, () => PitchEngine][] = [
  ['mpm', () => new MpmEngine()],
  ['yin', () => new YinEngine()],
];

describe.each(engines)('%s engine', (_name, make) => {
  it.each([44100, 48000])('reads pure sines C2-C6 within 1 cent at %i Hz', (sampleRate) => {
    const engine = make();
    for (let midi = 36; midi <= 84; midi++) {
      const f0 = 440 * 2 ** ((midi - 69) / 12);
      const estimate = engine.estimate(sineFrame(f0, sampleRate, engine.windowSize), sampleRate);
      expect(estimate.hz, `midi ${midi}`).not.toBeNull();
      expect(Math.abs(centsBetween(estimate.hz!, f0)), `midi ${midi}`).toBeLessThan(1);
      expect(estimate.clarity).toBeGreaterThan(0.95);
    }
  });

  it('stays on the fundamental when the 2nd harmonic is louder', () => {
    const engine = make();
    for (const f0 of [110, 196, 261.63, 440]) {
      const frame = harmonicFrame(f0, [0.25, 0.5, 0.15, 0.08], 48000, engine.windowSize);
      const estimate = engine.estimate(frame, 48000);
      expect(Math.abs(centsBetween(estimate.hz!, f0)), `f0 ${f0}`).toBeLessThan(3);
    }
  });

  it('reports no pitch and zero clarity for digital silence', () => {
    const engine = make();
    const estimate = engine.estimate(new Float32Array(engine.windowSize), 48000);
    expect(estimate.hz).toBeNull();
    expect(estimate.clarity).toBe(0);
    expect(estimate.rms).toBe(0);
  });

  it('reports rms of a 0.5-amplitude sine as 0.5/sqrt(2)', () => {
    const engine = make();
    const estimate = engine.estimate(sineFrame(234.375, 48000, engine.windowSize, 0.5), 48000);
    expect(estimate.rms).toBeCloseTo(0.5 / Math.SQRT2, 4);
  });

  it('gives low clarity for white-ish noise', () => {
    const engine = make();
    let seed = 12345;
    const noise = new Float32Array(engine.windowSize);
    for (let i = 0; i < noise.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      noise[i] = seed / 0xffffffff - 0.5;
    }
    expect(engine.estimate(noise, 48000).clarity).toBeLessThan(0.6);
  });

  it('returns the same result object on every call (allocation-free)', () => {
    const engine = make();
    const a = engine.estimate(sineFrame(220, 48000, engine.windowSize), 48000);
    const b = engine.estimate(sineFrame(330, 48000, engine.windowSize), 48000);
    expect(a).toBe(b);
  });

  it('rejects a frame shorter than the window', () => {
    expect(() => make().estimate(new Float32Array(100), 48000)).toThrow(RangeError);
  });

  it('never reports a pitch above its search range', () => {
    const narrow = _name === 'mpm' ? new MpmEngine({ maxHz: 500 }) : new YinEngine({ maxHz: 500 });
    const estimate = narrow.estimate(sineFrame(880, 48000, narrow.windowSize), 48000);
    expect(estimate.hz === null || estimate.hz <= 500 * 1.01).toBe(true);
  });
});

describe.each(engines)('%s engine: centre level', (_name, make) => {
  it('measures the middle of the window, not its edges', () => {
    const engine = make();
    const w = engine.windowSize;
    // Loud in the first quarter only: the whole-window level sees it, the centre does not.
    const frame = new Float32Array(w);
    frame.set(sineFrame(220, 48000, w / 4, 0.5));
    const estimate = engine.estimate(frame, 48000);
    expect(estimate.rms).toBeGreaterThan(0.1);
    expect(estimate.centreRms).toBe(0);
  });

  it('equals the whole-window level for a steady tone', () => {
    const engine = make();
    const estimate = engine.estimate(sineFrame(234.375, 48000, engine.windowSize, 0.5), 48000);
    expect(estimate.centreRms).toBeCloseTo(estimate.rms, 2);
  });
});
