import { describe, expect, it } from 'vitest';
import { Fft, nextPowerOfTwo } from './fft.ts';

describe('Fft', () => {
  it('puts a pure bin-aligned cosine into exactly two bins', () => {
    const n = 64;
    const fft = new Fft(n);
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.cos((2 * Math.PI * 5 * i) / n);
    fft.forward(re, im);
    for (let k = 0; k < n; k++) {
      const magnitude = Math.hypot(re[k]!, im[k]!);
      expect(magnitude).toBeCloseTo(k === 5 || k === n - 5 ? n / 2 : 0, 9);
    }
  });

  it('inverse(forward(x)) returns x', () => {
    const n = 256;
    const fft = new Fft(n);
    const original = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) + (i % 7) * 0.1);
    const re = original.slice();
    const im = new Float64Array(n);
    fft.forward(re, im);
    fft.inverse(re, im);
    for (let i = 0; i < n; i++) {
      expect(re[i]).toBeCloseTo(original[i]!, 10);
      expect(im[i]).toBeCloseTo(0, 10);
    }
  });

  it('rejects sizes that are not a power of two', () => {
    expect(() => new Fft(100)).toThrow(RangeError);
    expect(() => new Fft(1)).toThrow(RangeError);
  });

  it('rounds up to the next power of two', () => {
    expect(nextPowerOfTwo(4096)).toBe(4096);
    expect(nextPowerOfTwo(4097)).toBe(8192);
    expect(nextPowerOfTwo(1)).toBe(1);
  });
});
