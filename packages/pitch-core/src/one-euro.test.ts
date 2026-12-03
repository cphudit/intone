import { describe, expect, it } from 'vitest';
import { OneEuroFilter } from './one-euro.ts';

const dt = 512 / 48000;

describe('OneEuroFilter', () => {
  it('returns the first sample unchanged', () => {
    expect(new OneEuroFilter(1.5, 0.01).filter(123, dt)).toBe(123);
  });

  it('settles on a constant input', () => {
    const f = new OneEuroFilter(1.5, 0.01);
    let y = 0;
    for (let i = 0; i < 400; i++) y = f.filter(700, dt);
    expect(y).toBeCloseTo(700, 6);
  });

  it('reduces jitter on a steady note', () => {
    const f = new OneEuroFilter(1.5, 0.01);
    let seed = 7;
    const noise = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 0xffffffff - 0.5) * 20; // +-10 cents
    };
    let rawSq = 0;
    let outSq = 0;
    const n = 400;
    for (let i = 0; i < n; i++) {
      const raw = noise();
      const out = f.filter(raw, dt);
      if (i >= 100) {
        rawSq += raw * raw;
        outSq += out * out;
      }
    }
    expect(Math.sqrt(outSq)).toBeLessThan(0.5 * Math.sqrt(rawSq));
  });

  it('follows a fast glide with little lag', () => {
    const f = new OneEuroFilter(1.5, 0.01);
    // 1200 cents per second = a one-octave-per-second glide.
    let lag = 0;
    for (let i = 0; i < 200; i++) {
      const truth = 1200 * i * dt;
      lag = truth - f.filter(truth, dt);
    }
    expect(lag).toBeLessThan(40); // cents
  });

  it('forgets its state after reset()', () => {
    const f = new OneEuroFilter(1.5, 0.01);
    for (let i = 0; i < 50; i++) f.filter(0, dt);
    f.reset();
    expect(f.filter(500, dt)).toBe(500);
  });
});
