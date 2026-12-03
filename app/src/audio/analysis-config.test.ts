import { describe, expect, it } from 'vitest';
import { LOW_SAMPLE_RATE, analysisConfigFor } from './analysis-config.ts';

describe('analysisConfigFor', () => {
  it('gives the spec defaults at 44.1 and 48 kHz', () => {
    for (const rate of [44100, 48000]) {
      const config = analysisConfigFor(rate);
      expect(config).toMatchObject({ windowSize: 2048, hopSize: 512, minHz: 60, maxHz: 1500, engine: 'mpm', a4: 440 });
    }
  });

  it('keeps the window near 40 ms and the hop a quarter of it at other rates', () => {
    expect(analysisConfigFor(16000)).toMatchObject({ windowSize: 1024, hopSize: 256 });
    expect(analysisConfigFor(96000)).toMatchObject({ windowSize: 4096, hopSize: 1024 });
    expect(analysisConfigFor(384000)).toMatchObject({ windowSize: 16384, hopSize: 4096 });
  });

  it('sizes the ring at 8 windows, never under 16384 samples', () => {
    expect(analysisConfigFor(48000).ringCapacity).toBe(16384);
    expect(analysisConfigFor(16000).ringCapacity).toBe(16384);
    expect(analysisConfigFor(384000).ringCapacity).toBe(131072);
  });

  it('narrows the search range when too few samples would fall in a period', () => {
    expect(analysisConfigFor(16000).maxHz).toBe(1000);
    expect(analysisConfigFor(8000).maxHz).toBe(500);
    expect(analysisConfigFor(48000, { maxHz: 900 }).maxHz).toBe(900);
  });

  it('treats rates under 32 kHz as a low-quality input', () => {
    expect(LOW_SAMPLE_RATE).toBe(32000);
  });
});
