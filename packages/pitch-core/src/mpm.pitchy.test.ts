import { PitchDetector } from 'pitchy';
import { describe, expect, it } from 'vitest';
import { MpmEngine } from './mpm.ts';
import { centsBetween, harmonicFrame } from './test-signals.ts';

/**
 * Cross-check of our MPM against pitchy (MIT), an independent implementation
 * of the same paper. Pitchy is a dev dependency used only here.
 */
describe('MPM versus pitchy', () => {
  const sampleRate = 48000;
  const size = 2048;
  const ours = new MpmEngine({ windowSize: size });
  const theirs = PitchDetector.forFloat32Array(size);

  const signals: [string, number, number[]][] = [
    ['sine A2', 110, [0.5]],
    ['sine A4', 440, [0.5]],
    ['sine C6', 1046.5, [0.5]],
    ['sawtooth-like E3', 164.81, [0.5, 0.25, 0.17, 0.125, 0.1]],
    ['loud 2nd harmonic G3', 196, [0.25, 0.5, 0.15, 0.08]],
    ['vowel-like C4', 261.63, [0.3, 0.45, 0.4, 0.1, 0.05]],
  ];

  it.each(signals)('agrees on %s', (_label, f0, amplitudes) => {
    const frame = harmonicFrame(f0, amplitudes, sampleRate, size);
    const mine = ours.estimate(frame, sampleRate);
    const [pitch, clarity] = theirs.findPitch(frame, sampleRate);
    expect(mine.hz).not.toBeNull();
    // Both must land on the true fundamental...
    expect(Math.abs(centsBetween(mine.hz!, f0))).toBeLessThan(2);
    // ...and agree with each other to a small fraction of a cent.
    expect(Math.abs(centsBetween(mine.hz!, pitch))).toBeLessThan(1);
    expect(Math.abs(mine.clarity - clarity)).toBeLessThan(0.02);
  });
});
