/**
 * Melody-extraction metrics with the definitions of mir_eval (Raffel et al.,
 * ISMIR 2014) / MIREX audio melody extraction, plus latency.
 *
 * Reference and estimate are compared on the reference's time grid. Each
 * reference time takes the estimate frame nearest to it. All errors are in
 * cents; a frame counts as "correct" when the estimate is within 50 cents.
 *
 * An estimate frame carries TWO things, as in mir_eval, where an unvoiced
 * frame keeps its pitch as a negative frequency:
 *  - `pitchHz`: the engine's pitch candidate, whether or not the frame was
 *    judged voiced. Raw pitch accuracy, octave errors and the raw median
 *    error use this, so they measure the pitch values alone.
 *  - `shownHz`: what the app would display (null when the tracker withholds
 *    the frame). Voicing recall and false alarm use this, and so does
 *    "shown accuracy": the share of sung frames on which the app shows the
 *    right pitch.
 */

export interface TruthPoint {
  time: number;
  /** 0 = unvoiced. */
  hz: number;
}

export interface EstimatePoint {
  /** Centre time of the analysis frame, in seconds. */
  time: number;
  /** Engine pitch candidate, regardless of voicing. null if the engine found none. */
  pitchHz: number | null;
  /** Pitch the app would show. null = withheld (unvoiced). */
  shownHz: number | null;
}

export interface Stats {
  truthVoiced: number;
  truthUnvoiced: number;
  /** mir_eval raw pitch accuracy numerator: truth voiced, engine candidate within 50 cents. */
  rawCorrect: number;
  /** Truth voiced, candidate wrong by more than 50 cents but right modulo whole octaves. */
  rawOctave: number;
  /** Truth voiced, candidate wrong by more than 50 cents (octave errors included). */
  rawGross: number;
  /** |error| in cents of the candidate on every truth-voiced frame that has one. */
  rawAbsErrors: number[];
  /** Truth voiced and the app shows a pitch. */
  bothVoiced: number;
  /** ...and it is within 50 cents (shown accuracy numerator). */
  correct: number;
  /** Shown, wrong by more than 50 cents. */
  gross: number;
  /** Shown, wrong by more than 50 cents, but right modulo whole octaves. */
  octave: number;
  /** Truth unvoiced, but the app shows a pitch. */
  falseAlarms: number;
  /** |error| in cents for every shown, truth-voiced frame. */
  absErrors: number[];
  /** Same, excluding the first `attackSeconds` of each truth segment. */
  steadyAbsErrors: number[];
  /** Latency of each truth onset, in seconds; NaN if never detected. */
  latencies: number[];
}

export function emptyStats(): Stats {
  return {
    truthVoiced: 0,
    truthUnvoiced: 0,
    rawCorrect: 0,
    rawOctave: 0,
    rawGross: 0,
    rawAbsErrors: [],
    bothVoiced: 0,
    correct: 0,
    gross: 0,
    octave: 0,
    falseAlarms: 0,
    absErrors: [],
    steadyAbsErrors: [],
    latencies: [],
  };
}

export function mergeStats(into: Stats, other: Stats): void {
  into.truthVoiced += other.truthVoiced;
  into.truthUnvoiced += other.truthUnvoiced;
  into.rawCorrect += other.rawCorrect;
  into.rawOctave += other.rawOctave;
  into.rawGross += other.rawGross;
  for (const e of other.rawAbsErrors) into.rawAbsErrors.push(e);
  into.bothVoiced += other.bothVoiced;
  into.correct += other.correct;
  into.gross += other.gross;
  into.octave += other.octave;
  into.falseAlarms += other.falseAlarms;
  for (const e of other.absErrors) into.absErrors.push(e);
  for (const e of other.steadyAbsErrors) into.steadyAbsErrors.push(e);
  for (const l of other.latencies) into.latencies.push(l);
}

export const cents = (hz: number, reference: number): number => 1200 * Math.log2(hz / reference);

/** Distance in cents from `error` to the nearest whole number of octaves. */
export function octaveResidual(errorCents: number): number {
  return Math.abs(errorCents - 1200 * Math.round(errorCents / 1200));
}

export interface EvaluateOptions {
  /** Seconds between estimate frames; frames further than this from a truth time are ignored. */
  hopSeconds: number;
  /** Seconds at the start of a truth segment excluded from the "steady" error list. Default 0.08. */
  attackSeconds?: number;
  /**
   * Seconds from the end of an analysis window back to its centre, plus any
   * filter delay: added to frame times to get latency. Default 0.
   */
  latencyOffsetSeconds?: number;
}

export function evaluate(truth: readonly TruthPoint[], estimate: readonly EstimatePoint[], options: EvaluateOptions): Stats {
  const attackSeconds = options.attackSeconds ?? 0.08;
  const stats = emptyStats();
  if (estimate.length === 0) return stats;
  const hop = options.hopSeconds;
  const first = estimate[0]!.time;
  let segmentStart = NaN;
  let latencyOpen = false;

  for (const point of truth) {
    const index = Math.round((point.time - first) / hop);
    const frame = index >= 0 && index < estimate.length ? estimate[index]! : null;
    const near = frame !== null && Math.abs(frame.time - point.time) <= hop ? frame : null;
    const estimated = near?.shownHz ?? null;

    if (point.hz > 0) {
      if (Number.isNaN(segmentStart)) {
        segmentStart = point.time;
        latencyOpen = true;
      }
      stats.truthVoiced++;
      if (near?.pitchHz != null) {
        const rawError = cents(near.pitchHz, point.hz);
        stats.rawAbsErrors.push(Math.abs(rawError));
        if (Math.abs(rawError) <= 50) stats.rawCorrect++;
        else {
          stats.rawGross++;
          if (octaveResidual(rawError) <= 50) stats.rawOctave++;
        }
      }
      if (estimated === null) {
        continue;
      }
      stats.bothVoiced++;
      const error = cents(estimated, point.hz);
      const abs = Math.abs(error);
      stats.absErrors.push(abs);
      if (point.time - segmentStart >= attackSeconds - 1e-9) stats.steadyAbsErrors.push(abs);
      if (abs <= 50) {
        stats.correct++;
        if (latencyOpen && frame !== null) {
          stats.latencies.push(frame.time + (options.latencyOffsetSeconds ?? 0) - segmentStart);
          latencyOpen = false;
        }
      } else {
        stats.gross++;
        if (octaveResidual(error) <= 50) stats.octave++;
      }
    } else {
      if (!Number.isNaN(segmentStart) && latencyOpen) stats.latencies.push(NaN); // onset never detected
      segmentStart = NaN;
      latencyOpen = false;
      stats.truthUnvoiced++;
      if (estimated !== null) stats.falseAlarms++;
    }
  }
  if (!Number.isNaN(segmentStart) && latencyOpen) stats.latencies.push(NaN);
  return stats;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}

const ratio = (numerator: number, denominator: number): number => (denominator === 0 ? NaN : numerator / denominator);

export interface Summary {
  /** mir_eval raw pitch accuracy: engine candidate within 50 cents / truth-voiced, voicing ignored. */
  rpa: number;
  /** Median |error| of the engine candidate over truth-voiced frames. */
  rawMedianErrorCents: number;
  /** Octave errors of the engine candidate / truth-voiced. */
  rawOctaveRate: number;
  /** Frames where the engine candidate is off by more than 50 cents. */
  rawGrossErrors: number;
  /** Share of truth-voiced frames on which the app shows the right pitch. */
  shownAccuracy: number;
  /** Median |error| of the shown pitch. */
  medianErrorCents: number;
  steadyMedianErrorCents: number;
  /** Octave errors among shown pitches / truth-voiced. */
  octaveRate: number;
  voicingRecall: number;
  voicingFalseAlarm: number;
  grossErrors: number;
  /** Median latency of detected onsets, in ms. */
  latencyMs: number;
  /** Share of onsets never detected. */
  missedOnsets: number;
  frames: number;
}

export function summarize(stats: Stats): Summary {
  const detected = stats.latencies.filter((l) => !Number.isNaN(l));
  return {
    rpa: ratio(stats.rawCorrect, stats.truthVoiced),
    rawMedianErrorCents: median(stats.rawAbsErrors),
    rawOctaveRate: ratio(stats.rawOctave, stats.truthVoiced),
    rawGrossErrors: stats.rawGross,
    shownAccuracy: ratio(stats.correct, stats.truthVoiced),
    medianErrorCents: median(stats.absErrors),
    steadyMedianErrorCents: median(stats.steadyAbsErrors),
    octaveRate: ratio(stats.octave, stats.truthVoiced),
    voicingRecall: ratio(stats.bothVoiced, stats.truthVoiced),
    voicingFalseAlarm: ratio(stats.falseAlarms, stats.truthUnvoiced),
    grossErrors: stats.gross,
    latencyMs: median(detected) * 1000,
    missedOnsets: ratio(stats.latencies.length - detected.length, stats.latencies.length),
    frames: stats.truthVoiced + stats.truthUnvoiced,
  };
}
