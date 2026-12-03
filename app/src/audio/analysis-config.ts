import { DEFAULT_MAX_HZ, DEFAULT_MIN_HZ, nextPowerOfTwo } from '@intone/pitch-core';

export interface AnalysisConfig {
  sampleRate: number;
  /** Samples per analysis window. */
  windowSize: number;
  /** Samples between windows. */
  hopSize: number;
  minHz: number;
  maxHz: number;
  engine: 'mpm' | 'yin';
  /** Reference pitch of A4. */
  a4: number;
}

/** Below this the input is almost certainly a Bluetooth headset in its call profile. */
export const LOW_SAMPLE_RATE = 32000;

/** The window lasts about this long, whatever the sample rate (2048 samples at 44.1 and 48 kHz). */
const WINDOW_SECONDS = 0.04;
/** A pitch needs this many samples per period for the parabolic interpolation to stay under a cent. */
const MIN_SAMPLES_PER_PERIOD = 16;

/**
 * The detector's settings for the rate the AudioContext actually runs at.
 * The spec's 2048/512 at 44.1 and 48 kHz falls out of the same rule that keeps
 * a lower-rate input (16 kHz Bluetooth) at a similar window duration, and the
 * search range is narrowed so the top note still has enough samples per period.
 */
export function analysisConfigFor(
  sampleRate: number,
  options: { minHz?: number; maxHz?: number; engine?: 'mpm' | 'yin'; a4?: number } = {},
): AnalysisConfig {
  const windowSize = nextPowerOfTwo(Math.ceil(sampleRate * WINDOW_SECONDS));
  return {
    sampleRate,
    windowSize,
    hopSize: windowSize / 4,
    minHz: options.minHz ?? DEFAULT_MIN_HZ,
    maxHz: Math.min(options.maxHz ?? DEFAULT_MAX_HZ, sampleRate / MIN_SAMPLES_PER_PERIOD),
    engine: options.engine ?? 'mpm',
    a4: options.a4 ?? 440,
  };
}
