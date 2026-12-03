/**
 * What a pitch engine reports for one analysis frame.
 *
 * `hz` is null when the engine found no periodicity at all. A non-null `hz`
 * with low `clarity` is still possible; deciding whether to show or score it
 * is the tracker's job, not the engine's.
 */
export interface PitchEstimate {
  hz: number | null;
  /** 0 to 1. For MPM the height of the chosen NSDF peak; for YIN 1 - CMND. */
  clarity: number;
  /** Root-mean-square level of the frame, linear (full scale = 1). */
  rms: number;
}

export interface PitchEngine {
  readonly name: string;
  /** Frame length this engine was built for. */
  readonly windowSize: number;
  /**
   * Estimate the fundamental of one frame of mono samples.
   *
   * Allocation-free: the SAME result object is returned on every call and is
   * overwritten by the next one. Copy the fields out if you need to keep them.
   */
  estimate(frame: Float32Array, sampleRate: number): PitchEstimate;
}

export interface EngineOptions {
  /** Samples per analysis window. Default 2048. */
  windowSize?: number;
  /** Lowest f0 to search for, in Hz. Default 60. */
  minHz?: number;
  /** Highest f0 to search for, in Hz. Default 1500. */
  maxHz?: number;
}

export const DEFAULT_WINDOW_SIZE = 2048;
export const DEFAULT_MIN_HZ = 60;
export const DEFAULT_MAX_HZ = 1500;

/**
 * Sub-sample position of the extremum of the parabola through three equally
 * spaced samples, relative to the middle one (range -0.5..0.5 when the middle
 * is the extremum). Returns 0 for a flat triple.
 */
export function parabolicShift(left: number, mid: number, right: number): number {
  const denominator = left - 2 * mid + right;
  if (Math.abs(denominator) < 1e-12) return 0;
  return (0.5 * (left - right)) / denominator;
}
