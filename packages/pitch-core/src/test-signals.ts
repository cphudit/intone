/** Deterministic signals for unit tests. Not part of the published package. */

/** One frame of a sum of harmonics: amplitudes[i] is harmonic i+1. */
export function harmonicFrame(
  f0: number,
  amplitudes: readonly number[],
  sampleRate: number,
  length: number,
  startSample = 0,
): Float32Array {
  const out = new Float32Array(length);
  for (let n = 0; n < length; n++) {
    const t = (startSample + n) / sampleRate;
    let sum = 0;
    for (let h = 0; h < amplitudes.length; h++) {
      sum += amplitudes[h]! * Math.sin(2 * Math.PI * f0 * (h + 1) * t);
    }
    out[n] = sum;
  }
  return out;
}

export function sineFrame(f0: number, sampleRate: number, length: number, amplitude = 0.5): Float32Array {
  return harmonicFrame(f0, [amplitude], sampleRate, length);
}

export function centsBetween(hz: number, reference: number): number {
  return 1200 * Math.log2(hz / reference);
}
