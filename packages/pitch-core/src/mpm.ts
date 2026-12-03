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

export interface MpmOptions extends EngineOptions {
  /**
   * Key-maximum threshold: pick the first NSDF peak that reaches this
   * fraction of the highest peak. McLeod and Wyvill's paper uses 0.8-1.0;
   * 0.9 favours the true period over the sub-harmonic peaks without
   * letting a louder 2nd harmonic win. Default 0.9.
   */
  k?: number;
}

/**
 * McLeod Pitch Method (McLeod and Wyvill, ICMC 2005).
 *
 * 1. Normalised square difference function (NSDF):
 *      n(t) = 2 r(t) / m(t)
 *    where r is the autocorrelation and m(t) the summed energy of the two
 *    overlapping segments. Dividing by m keeps n in [-1, 1] whatever the
 *    level, which is what makes the peak height usable as a clarity value.
 * 2. Peak picking between zero crossings: each positive lobe contributes its
 *    maximum as a "key maximum".
 * 3. The chosen peak is the FIRST key maximum >= k * the highest one. The
 *    highest key maximum alone can sit at 2T (an octave too low) because a
 *    periodic signal correlates with itself at every multiple of its period.
 * 4. Parabolic interpolation of the peak gives the lag to a fraction of a
 *    sample. A whole-sample lag is ~15 cents off at A4 (48 kHz).
 */
export class MpmEngine implements PitchEngine {
  readonly name = 'mpm';
  readonly windowSize: number;
  private readonly minHz: number;
  private readonly maxHz: number;
  private readonly k: number;
  private readonly fft: Fft;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly nsdf: Float64Array;
  /** Lag of each key maximum found in the current frame. */
  private readonly keys: Int32Array;
  private readonly result: PitchEstimate = { hz: null, clarity: 0, rms: 0, centreRms: 0 };

  constructor(options: MpmOptions = {}) {
    this.windowSize = options.windowSize ?? DEFAULT_WINDOW_SIZE;
    this.minHz = options.minHz ?? DEFAULT_MIN_HZ;
    this.maxHz = options.maxHz ?? DEFAULT_MAX_HZ;
    this.k = options.k ?? 0.9;
    // Linear (not circular) autocorrelation up to lag W-1 needs N >= 2W-1.
    const fftSize = nextPowerOfTwo(2 * this.windowSize);
    this.fft = new Fft(fftSize);
    this.re = new Float64Array(fftSize);
    this.im = new Float64Array(fftSize);
    this.nsdf = new Float64Array(this.windowSize);
    this.keys = new Int32Array(this.windowSize);
  }

  estimate(frame: Float32Array, sampleRate: number): PitchEstimate {
    const w = this.windowSize;
    if (frame.length < w) {
      throw new RangeError(`frame has ${frame.length} samples, engine needs ${w}`);
    }
    const { re, im, nsdf, keys, result } = this;
    result.hz = null;
    result.clarity = 0;

    let sumSquares = 0;
    for (let i = 0; i < w; i++) {
      const x = frame[i]!;
      re[i] = x;
      sumSquares += x * x;
    }
    result.rms = Math.sqrt(sumSquares / w);
    result.centreRms = centreLevel(frame, w, w / CENTRE_FRACTION);
    // Digital silence: the NSDF would be 0/0.
    if (sumSquares < 1e-12) return result;

    re.fill(0, w);
    im.fill(0);
    // Autocorrelation by the Wiener-Khinchin theorem: IFFT(|FFT(x)|^2).
    this.fft.forward(re, im);
    for (let i = 0; i < re.length; i++) {
      re[i] = re[i]! * re[i]! + im[i]! * im[i]!;
      im[i] = 0;
    }
    this.fft.inverse(re, im);

    const minLag = Math.max(2, Math.floor(sampleRate / this.maxHz));
    // One past the largest lag we may choose, so the last candidate still has
    // a right-hand neighbour for the parabola. Also capped by the window.
    const lastLag = Math.min(Math.ceil(sampleRate / this.minHz) + 1, w - 2);
    if (lastLag <= minLag + 1) return result;

    // m(0) = 2 * energy; m(t+1) = m(t) - x[t]^2 - x[W-1-t]^2.
    let m = 2 * sumSquares;
    for (let t = 0; t <= lastLag; t++) {
      nsdf[t] = m > 1e-12 ? (2 * re[t]!) / m : 0;
      const head = frame[t]!;
      const tail = frame[w - 1 - t]!;
      m -= head * head + tail * tail;
    }

    // Skip the lobe around t = 0 (n(0) = 1): start after the first negative
    // value, then take the maximum of each positive lobe.
    let t = 1;
    while (t <= lastLag && nsdf[t]! > 0) t++;

    let highest = 0;
    let keyCount = 0;

    while (t <= lastLag) {
      // Find the start of the next positive lobe.
      while (t <= lastLag && nsdf[t]! <= 0) t++;
      if (t > lastLag) break;
      let peak = t;
      while (t <= lastLag && nsdf[t]! > 0) {
        if (nsdf[t]! > nsdf[peak]!) peak = t;
        t++;
      }
      // A lobe still open at the end of the search has no confirmed maximum.
      if (t > lastLag && peak === lastLag) break;
      if (peak >= minLag && peak < lastLag) {
        keys[keyCount++] = peak;
        if (nsdf[peak]! > highest) highest = nsdf[peak]!;
      }
    }
    if (keyCount === 0) return result;

    // The highest key maximum always passes, so a candidate is guaranteed.
    const threshold = this.k * highest;
    let firstKey = keys[keyCount - 1]!;
    for (let i = 0; i < keyCount; i++) {
      if (nsdf[keys[i]!]! >= threshold) {
        firstKey = keys[i]!;
        break;
      }
    }

    const left = nsdf[firstKey - 1]!;
    const mid = nsdf[firstKey]!;
    const right = nsdf[firstKey + 1]!;
    const shift = parabolicShift(left, mid, right);
    const lag = firstKey + shift;
    // Peak height of the fitted parabola.
    const peakHeight = mid - 0.25 * (left - right) * shift;
    result.hz = sampleRate / lag;
    result.clarity = peakHeight > 1 ? 1 : peakHeight;
    return result;
  }
}
