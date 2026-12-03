import type { ExercisePlan, TargetSegment } from './exercise.ts';

/**
 * Scores a sung exercise against its target line. Every number is computed
 * from frames the tracker marked `scorable` (clear enough, past the attack),
 * inside a window of each segment that leaves the singer a moment to arrive.
 * Work is done in cents, never in Hz.
 *
 * Definitions, so the numbers can be checked by hand:
 *  - error      = 100 * (sung MIDI - target MIDI at that moment), in cents.
 *  - Vibrato is measured first and then taken out: a note with vibrato is
 *    judged by where it is centred, since the vibrato is reported on its own.
 *  - pitch error = mean |error|;  bias = mean error (positive is sharp).
 *  - time in tune = share of scorable frames with |error| <= tolerance.
 *  - jitter     = std-dev of the error after a ~3 Hz high-pass and vibrato removal.
 *  - drift      = slope of a straight line through a held note, times its length.
 *  - long tone  = longest unbroken run inside the tolerance.
 */

export interface ScoreFrame {
  /** Seconds on the same clock as `startTime`. */
  time: number;
  /** Unsmoothed MIDI pitch of the frame (TrackedFrame.midi). NaN when there is none. */
  midi: number;
  /** TrackedFrame.scorable. */
  scorable: boolean;
}

export interface ScoreOptions {
  /** Half-width of "in tune", in cents (25, 15 or 10). */
  tolerance: number;
  /** Time on the frame clock at which the exercise starts (its first beat). */
  startTime: number;
  /** Seconds between frames. */
  hopSeconds: number;
}

export interface VibratoReading {
  /** Modulation rate in Hz. */
  rateHz: number;
  /** Half the peak-to-peak swing, in cents. */
  extentCents: number;
}

export interface NoteScore {
  /** Position of the segment in the plan. */
  index: number;
  /** Target note (MIDI); for a glide, the pitch it starts from. */
  midi: number;
  glide: boolean;
  /** Seconds of scorable frames counted. */
  seconds: number;
  meanAbsCents: number;
  biasCents: number;
  inTune: number;
  /** Null when no run was long enough to measure. */
  jitterCents: number | null;
  vibrato: VibratoReading | null;
  /** Null for a glide or a note held under 2 s. */
  driftCents: number | null;
  driftSeconds: number | null;
  longestInTuneSeconds: number;
}

export interface SessionScore {
  notes: NoteScore[];
  /** Share of the time the exercise asked for a note during which a clear frame was heard. */
  coverage: number;
  /** Scorable seconds counted. */
  seconds: number;
  meanAbsCents: number;
  biasCents: number;
  /** 0 to 1. */
  timeInTune: number;
  jitterCents: number | null;
  vibrato: VibratoReading | null;
  longestInTuneSeconds: number;
  /** Mean error of steady notes above and below the middle of the exercise; null with fewer than two notes. */
  register: { splitMidi: number; lowBiasCents: number; highBiasCents: number } | null;
  /** Mean |error| per target note, for the heat strip, lowest note first. */
  heat: { midi: number; meanAbsCents: number }[];
}

/** The singer gets this long (at most a quarter of a note) to arrive on a new note. */
const SETTLE_SECONDS = 0.5;
/** Frames closer to the end of a segment than this are the singer leaving it. */
const TAIL_SECONDS = 0.05;
/** A gap this many hops long ends a run. */
const GAP_HOPS = 2.5;
/** Runs shorter than this are scored but not analysed for jitter or vibrato. */
const MIN_ANALYSIS_SECONDS = 1;
const VIBRATO_MIN_HZ = 4.5;
const VIBRATO_MAX_HZ = 7.5;
const VIBRATO_MIN_CORRELATION = 0.5;
const VIBRATO_MIN_EXTENT = 12;
/** Cutoff of the high-pass behind the jitter figure, in Hz. */
const HIGH_PASS_HZ = 3;
const MIN_DRIFT_SECONDS = 2;

interface Run {
  /** Seconds, one per frame. */
  t: number[];
  /** Error in cents, one per frame. */
  e: number[];
}

export function scoreExercise(frames: readonly ScoreFrame[], plan: ExercisePlan, options: ScoreOptions): SessionScore {
  const { tolerance, startTime, hopSeconds } = options;
  const notes: NoteScore[] = [];
  let expected = 0;
  let heard = 0;
  const pooled = { n: 0, abs: 0, sum: 0, inTune: 0, jitterVar: 0, jitterN: 0, vibN: 0, vibRate: 0, vibExtent: 0, longest: 0 };
  const heatSums = new Map<number, { abs: number; n: number }>();
  const steady: { midi: number; sum: number; n: number }[] = [];

  plan.segments.forEach((segment, index) => {
    const glide = segment.fromMidi !== segment.toMidi;
    const length = segment.end - segment.start;
    const settle = glide ? 0 : Math.min(SETTLE_SECONDS, 0.25 * length);
    const from = startTime + segment.start + settle;
    const until = startTime + segment.end - TAIL_SECONDS;
    expected += Math.max(0, until - from);

    const runs = collectRuns(frames, segment, startTime, from, until, hopSeconds);
    const note = scoreSegment(index, segment, glide, runs, tolerance, hopSeconds);
    notes.push(note);
    heard += note.seconds;
    if (note.seconds === 0) return;

    const n = note.seconds / hopSeconds;
    pooled.n += n;
    pooled.abs += note.meanAbsCents * n;
    pooled.sum += note.biasCents * n;
    pooled.inTune += note.inTune * n;
    if (note.jitterCents !== null) {
      pooled.jitterVar += note.jitterCents ** 2 * n;
      pooled.jitterN += n;
    }
    if (note.vibrato) {
      pooled.vibN += n;
      pooled.vibRate += note.vibrato.rateHz * n;
      pooled.vibExtent += note.vibrato.extentCents * n;
    }
    pooled.longest = Math.max(pooled.longest, note.longestInTuneSeconds);
    if (!glide) {
      const key = Math.round(segment.fromMidi);
      const heat = heatSums.get(key) ?? { abs: 0, n: 0 };
      heat.abs += note.meanAbsCents * n;
      heat.n += n;
      heatSums.set(key, heat);
      steady.push({ midi: segment.fromMidi, sum: note.biasCents * n, n });
    }
  });

  const heat = [...heatSums.entries()].sort((a, b) => a[0] - b[0]).map(([midi, h]) => ({ midi, meanAbsCents: h.abs / h.n }));
  return {
    notes,
    coverage: expected > 0 ? Math.min(1, heard / expected) : 0,
    seconds: heard,
    meanAbsCents: pooled.n ? pooled.abs / pooled.n : 0,
    biasCents: pooled.n ? pooled.sum / pooled.n : 0,
    timeInTune: pooled.n ? pooled.inTune / pooled.n : 0,
    jitterCents: pooled.jitterN ? Math.sqrt(pooled.jitterVar / pooled.jitterN) : null,
    // Vibrato counts as a feature of the session only if it was there for a good part of it.
    vibrato:
      pooled.vibN >= 0.25 * pooled.n && pooled.vibN > 0
        ? { rateHz: pooled.vibRate / pooled.vibN, extentCents: pooled.vibExtent / pooled.vibN }
        : null,
    longestInTuneSeconds: pooled.longest,
    register: registerBias(steady),
    heat,
  };
}

function collectRuns(
  frames: readonly ScoreFrame[],
  segment: TargetSegment,
  startTime: number,
  from: number,
  until: number,
  hop: number,
): Run[] {
  const runs: Run[] = [];
  let run: Run | null = null;
  let last = -Infinity;
  const length = segment.end - segment.start;
  for (const frame of frames) {
    if (frame.time < from || frame.time > until) continue;
    if (!frame.scorable || Number.isNaN(frame.midi)) continue;
    if (!run || frame.time - last > GAP_HOPS * hop) {
      run = { t: [], e: [] };
      runs.push(run);
    }
    const at = frame.time - startTime - segment.start;
    const target = segment.fromMidi + ((segment.toMidi - segment.fromMidi) * at) / length;
    run.t.push(frame.time);
    run.e.push(100 * (frame.midi - target));
    last = frame.time;
  }
  return runs;
}

function scoreSegment(index: number, segment: TargetSegment, glide: boolean, runs: Run[], tolerance: number, hop: number): NoteScore {
  let n = 0;
  let abs = 0;
  let sum = 0;
  let inTune = 0;
  let longest = 0;
  let jitterVar = 0;
  let jitterN = 0;
  let vibN = 0;
  let vibRate = 0;
  let vibExtent = 0;

  for (const run of runs) {
    const analysed = run.e.length * hop >= MIN_ANALYSIS_SECONDS;
    const vibrato = analysed ? findVibrato(run, hop) : null;
    const centre = vibrato ? run.e.map((e, i) => e - vibrato.wave(run.t[i]! - run.t[0]!)) : run.e;
    if (analysed) {
      const spread = highPassStd(centre, hop);
      if (spread !== null) {
        jitterVar += spread ** 2 * run.e.length;
        jitterN += run.e.length;
      }
    }
    if (vibrato) {
      vibN += run.e.length;
      vibRate += vibrato.rateHz * run.e.length;
      vibExtent += vibrato.extentCents * run.e.length;
    }

    let streak = 0;
    for (const e of centre) {
      n++;
      abs += Math.abs(e);
      sum += e;
      if (Math.abs(e) <= tolerance) {
        inTune++;
        streak++;
        longest = Math.max(longest, streak * hop);
      } else streak = 0;
    }
  }

  const drift = !glide ? driftOf(runs, hop) : null;
  return {
    index,
    midi: segment.fromMidi,
    glide,
    seconds: n * hop,
    meanAbsCents: n ? abs / n : 0,
    biasCents: n ? sum / n : 0,
    inTune: n ? inTune / n : 0,
    jitterCents: jitterN ? Math.sqrt(jitterVar / jitterN) : null,
    vibrato: vibN ? { rateHz: vibRate / vibN, extentCents: vibExtent / vibN } : null,
    driftCents: drift ? drift.cents : null,
    driftSeconds: drift ? drift.seconds : null,
    longestInTuneSeconds: longest,
  };
}

/** Slope of a straight line through the longest run of a held note, times its length. */
function driftOf(runs: Run[], hop: number): { cents: number; seconds: number } | null {
  let best: Run | null = null;
  for (const run of runs) if (!best || run.e.length > best.e.length) best = run;
  if (!best || best.e.length * hop < MIN_DRIFT_SECONDS) return null;
  const n = best.e.length;
  const t0 = best.t[0]!;
  let st = 0;
  let se = 0;
  let stt = 0;
  let ste = 0;
  for (let i = 0; i < n; i++) {
    const x = best.t[i]! - t0;
    const y = best.e[i]!;
    st += x;
    se += y;
    stt += x * x;
    ste += x * y;
  }
  const slope = (n * ste - st * se) / (n * stt - st * st);
  const seconds = best.t[n - 1]! - t0;
  return { cents: slope * seconds, seconds };
}

interface Vibrato extends VibratoReading {
  /** The fitted vibrato at `t` seconds from the start of the run (cents, zero mean). */
  wave: (t: number) => number;
}

/**
 * Looks for a 4.5 to 7.5 Hz modulation. The autocorrelation of the high-passed
 * error picks the rate; a least-squares fit of mean + slope + one sinusoid at
 * that rate gives its size without the bias a filter would add.
 */
function findVibrato(run: Run, hop: number): Vibrato | null {
  const n = run.e.length;
  const filtered = highPass(run.e, hop);
  const minLag = Math.ceil(1 / (VIBRATO_MAX_HZ * hop));
  const maxLag = Math.floor(1 / (VIBRATO_MIN_HZ * hop));
  if (maxLag + 2 >= n) return null;
  let energy = 0;
  for (const x of filtered) energy += x * x;
  if (energy === 0) return null;
  const corr = (lag: number): number => {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += filtered[i]! * filtered[i + lag]!;
    return s / energy;
  };
  let bestLag = -1;
  let best = VIBRATO_MIN_CORRELATION;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const c = corr(lag);
    if (c > best && c >= corr(lag - 1) && c >= corr(lag + 1)) {
      best = c;
      bestLag = lag;
    }
  }
  if (bestLag < 0) return null;
  // Parabolic interpolation of the peak, for a rate finer than one lag step.
  const a = corr(bestLag - 1);
  const b = corr(bestLag);
  const c = corr(bestLag + 1);
  const denominator = a - 2 * b + c;
  const refined = bestLag + (denominator === 0 ? 0 : (0.5 * (a - c)) / denominator);
  const rateHz = 1 / (refined * hop);

  const fit = fitSinusoid(run, 2 * Math.PI * rateHz);
  if (!fit) return null;
  const extentCents = Math.hypot(fit.cos, fit.sin);
  if (extentCents < VIBRATO_MIN_EXTENT) return null;
  const omega = 2 * Math.PI * rateHz;
  return { rateHz, extentCents, wave: (t) => fit.cos * Math.cos(omega * t) + fit.sin * Math.sin(omega * t) };
}

/** Least squares for e = m + s*t + c*cos(wt) + d*sin(wt). */
function fitSinusoid(run: Run, omega: number): { cos: number; sin: number } | null {
  const n = run.e.length;
  const t0 = run.t[0]!;
  // Normal equations for four unknowns, solved by Gauss-Jordan elimination.
  const m: number[][] = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
  for (let i = 0; i < n; i++) {
    const t = run.t[i]! - t0;
    const row = [1, t, Math.cos(omega * t), Math.sin(omega * t)];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) m[r]![c]! += row[r]! * row[c]!;
      m[r]![4]! += row[r]! * run.e[i]!;
    }
  }
  for (let col = 0; col < 4; col++) {
    let pivot = col;
    for (let r = col + 1; r < 4; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-9) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const factor = m[r]![col]! / m[col]![col]!;
      for (let c = col; c < 5; c++) m[r]![c]! -= factor * m[col]![c]!;
    }
  }
  return { cos: m[2]![4]! / m[2]![2]!, sin: m[3]![4]! / m[3]![3]! };
}

/** Subtract a moving average about 1/3 s wide: removes everything slower than ~3 Hz. */
function highPass(values: number[], hop: number): number[] {
  const n = values.length;
  const half = Math.max(1, Math.round(1 / (2 * HIGH_PASS_HZ * hop)));
  const prefix = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i]! + values[i]!;
  return values.map((v, i) => {
    const lo = Math.max(0, i - half);
    const hi = Math.min(n, i + half + 1);
    return v - (prefix[hi]! - prefix[lo]!) / (hi - lo);
  });
}

/** Std-dev of the high-passed series, ignoring the edges where the average is lopsided. */
function highPassStd(values: number[], hop: number): number | null {
  const half = Math.max(1, Math.round(1 / (2 * HIGH_PASS_HZ * hop)));
  const filtered = highPass(values, hop).slice(half, values.length - half);
  if (filtered.length < 3) return null;
  let sum = 0;
  for (const x of filtered) sum += x;
  const mean = sum / filtered.length;
  let variance = 0;
  for (const x of filtered) variance += (x - mean) ** 2;
  return Math.sqrt(variance / filtered.length);
}

function registerBias(steady: { midi: number; sum: number; n: number }[]): SessionScore['register'] {
  if (steady.length < 2) return null;
  const midis = steady.map((s) => s.midi).sort((a, b) => a - b);
  const split = midis[Math.floor(midis.length / 2)]!;
  let lowSum = 0;
  let lowN = 0;
  let highSum = 0;
  let highN = 0;
  for (const s of steady) {
    if (s.midi < split) {
      lowSum += s.sum;
      lowN += s.n;
    } else {
      highSum += s.sum;
      highN += s.n;
    }
  }
  if (lowN === 0 || highN === 0) return null;
  return { splitMidi: split, lowBiasCents: lowSum / lowN, highBiasCents: highSum / highN };
}
