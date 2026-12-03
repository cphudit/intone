import {
  CENTRE_FRACTION,
  DEFAULT_MAX_HZ,
  DEFAULT_MIN_HZ,
  DEFAULT_WINDOW_SIZE,
  centreLevel,
  parabolicShift,
} from './engine.ts';
import type { EngineOptions, PitchEngine, PitchEstimate } from './engine.ts';
import { Fft, nextPowerOfTwo } from './fft.ts';

export interface YinOptions extends EngineOptions {
  /**
   * Absolute threshold on the cumulative-mean-normalised difference. The
   * paper suggests 0.1; 0.15 is a little more forgiving for breathy singing.
   * Default 0.15.
   */
  threshold?: number;
}

/**
 * YIN (de Cheveigné and Kawahara, JASA 2002).
 *
 * 1. Difference function d(t) = sum_j (x[j] - x[j+t])^2 over a FIXED window
 *    of H = W - maxLag samples. A fixed window matters: letting the sum
 *    shrink as t grows (as MPM's does) makes large lags look artificially
 *    good and invites octave-down errors.
 * 2. Cumulative mean normalised difference d'(t) = d(t) * t / sum_{j<=t} d(j).
 *    It starts at 1, so the zero-lag dip cannot win, and it does not need a
 *    tuned lower bound on the period.
 * 3. Absolute threshold: take the first dip below the threshold and walk to
 *    its bottom, rather than the global minimum (which prefers sub-harmonics).
 * 4. Parabolic interpolation for sub-sample precision.
 *
 * d is evaluated through FFT cross-correlation:
 *   d(t) = E[0,H) + E[t, t+H) - 2 * sum_{j<H} x[j] x[j+t]
 * where E is a running sum of squares.
 */
export class YinEngine implements PitchEngine {
  readonly name = 'yin';
  readonly windowSize: number;
  private readonly minHz: number;
  private readonly maxHz: number;
  private readonly threshold: number;
  private readonly fft: Fft;
  private readonly aRe: Float64Array;
  private readonly aIm: Float64Array;
  private readonly bRe: Float64Array;
  private readonly bIm: Float64Array;
  private readonly cumulative: Float64Array;
  private readonly cmnd: Float64Array;
  private readonly result: PitchEstimate = { hz: null, clarity: 0, rms: 0, centreRms: 0 };

  constructor(options: YinOptions = {}) {
    this.windowSize = options.windowSize ?? DEFAULT_WINDOW_SIZE;
    this.minHz = options.minHz ?? DEFAULT_MIN_HZ;
    this.maxHz = options.maxHz ?? DEFAULT_MAX_HZ;
    this.threshold = options.threshold ?? 0.15;
    // Cross-correlating x[0,H) against x[0,W) up to lag W-H needs N >= W + H.
    const fftSize = nextPowerOfTwo(2 * this.windowSize);
    this.fft = new Fft(fftSize);
    this.aRe = new Float64Array(fftSize);
    this.aIm = new Float64Array(fftSize);
    this.bRe = new Float64Array(fftSize);
    this.bIm = new Float64Array(fftSize);
    this.cumulative = new Float64Array(this.windowSize + 1);
    this.cmnd = new Float64Array(this.windowSize);
  }

  estimate(frame: Float32Array, sampleRate: number): PitchEstimate {
    const w = this.windowSize;
    if (frame.length < w) {
      throw new RangeError(`frame has ${frame.length} samples, engine needs ${w}`);
    }
    const { aRe, aIm, bRe, bIm, cumulative, cmnd, result } = this;
    result.hz = null;
    result.clarity = 0;

    cumulative[0] = 0;
    for (let i = 0; i < w; i++) {
      const x = frame[i]!;
      cumulative[i + 1] = cumulative[i]! + x * x;
    }
    const sumSquares = cumulative[w]!;
    result.rms = Math.sqrt(sumSquares / w);
    result.centreRms = centreLevel(frame, w, w / CENTRE_FRACTION);
    if (sumSquares < 1e-12) return result;

    const minLag = Math.max(2, Math.floor(sampleRate / this.maxHz));
    const maxLag = Math.min(Math.ceil(sampleRate / this.minHz), w - 2);
    const h = w - maxLag - 1; // integration window; +1 for the parabola's right neighbour
    if (h < 64 || maxLag <= minLag + 1) return result;

    aRe.fill(0);
    aIm.fill(0);
    bRe.fill(0);
    bIm.fill(0);
    for (let i = 0; i < h; i++) aRe[i] = frame[i]!;
    for (let i = 0; i < w; i++) bRe[i] = frame[i]!;
    this.fft.forward(aRe, aIm);
    this.fft.forward(bRe, bIm);
    // conj(A) * B, so that IFFT gives r[t] = sum_j a[j] * b[j + t].
    for (let i = 0; i < aRe.length; i++) {
      const ar = aRe[i]!;
      const ai = aIm[i]!;
      const br = bRe[i]!;
      const bi = bIm[i]!;
      aRe[i] = ar * br + ai * bi;
      aIm[i] = ar * bi - ai * br;
    }
    this.fft.inverse(aRe, aIm);

    const headEnergy = cumulative[h]!;
    cmnd[0] = 1;
    let running = 0;
    for (let t = 1; t <= maxLag + 1; t++) {
      const d = headEnergy + (cumulative[t + h]! - cumulative[t]!) - 2 * aRe[t]!;
      running += d > 0 ? d : 0;
      cmnd[t] = running > 1e-12 ? (Math.max(d, 0) * t) / running : 1;
    }

    // First dip under the threshold, walked down to its local minimum.
    let best = -1;
    for (let t = minLag; t <= maxLag; t++) {
      if (cmnd[t]! < this.threshold) {
        while (t + 1 <= maxLag && cmnd[t + 1]! < cmnd[t]!) t++;
        best = t;
        break;
      }
    }
    // No dip under the threshold: fall back to the global minimum. The
    // clarity will be low, so the tracker will not display or score it.
    if (best < 0) {
      best = minLag;
      for (let t = minLag + 1; t <= maxLag; t++) {
        if (cmnd[t]! < cmnd[best]!) best = t;
      }
    }

    const left = cmnd[best - 1]!;
    const mid = cmnd[best]!;
    const right = cmnd[best + 1]!;
    const shift = parabolicShift(left, mid, right);
    const lag = best + shift;
    const dipDepth = mid - 0.25 * (left - right) * shift;
    result.hz = sampleRate / lag;
    result.clarity = dipDepth >= 1 ? 0 : dipDepth <= 0 ? 1 : 1 - dipDepth;
    return result;
  }
}
