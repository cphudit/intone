/**
 * Built-in singing exercises as target lines. An exercise is a list of
 * segments, each a note held for some beats or a glide between two notes, laid
 * out in seconds from the first beat. Nothing here knows about audio or the
 * screen: the app draws the segments and the scorer compares frames to them.
 */

export type ExerciseKind = 'sustained' | 'scale' | 'arpeggio' | 'siren' | 'interval';

export interface ExerciseOptions {
  /** The first note, as an integer MIDI number (60 = C4). */
  rootMidi: number;
  /** Beats per minute, 40 to 140. */
  bpm: number;
  /** Size of the interval in semitones (interval exercise only). Default 7. */
  semitones?: number;
}

export interface TargetSegment {
  /** Seconds from the first beat. */
  start: number;
  end: number;
  /** Target pitch (MIDI) at `start` and at `end`. Equal for a steady note. */
  fromMidi: number;
  toMidi: number;
}

export interface ExercisePlan {
  kind: ExerciseKind;
  segments: TargetSegment[];
  /** Seconds from the first beat to the end of the last segment. */
  duration: number;
  /** Lowest and highest target in MIDI numbers. */
  lowest: number;
  highest: number;
}

export const EXERCISE_KINDS: readonly ExerciseKind[] = ['sustained', 'scale', 'arpeggio', 'siren', 'interval'];
/** Interval sizes the interval exercise offers, in semitones. */
export const INTERVAL_SIZES: readonly number[] = [3, 4, 5, 7, 12];

export const MIN_BPM = 40;
export const MAX_BPM = 140;
export const DEFAULT_BPM = 72;
export const MIN_ROOT = 24;
export const MAX_ROOT = 96;

interface Pattern {
  /** Semitones above the root, one per note. */
  offsets: number[];
  beatsPerNote: number;
}

const PATTERNS: Record<Exclude<ExerciseKind, 'siren'>, (semitones: number) => Pattern> = {
  // One long note: the long-tone score is made for this.
  sustained: () => ({ offsets: [0], beatsPerNote: 8 }),
  // Up a major fifth and back, one scale step at a time (do re mi fa sol fa mi re do).
  scale: () => ({ offsets: [0, 2, 4, 5, 7, 5, 4, 2, 0], beatsPerNote: 2 }),
  // Up a major arpeggio to the octave and back.
  arpeggio: () => ({ offsets: [0, 4, 7, 12, 7, 4, 0], beatsPerNote: 2 }),
  interval: (semitones) => ({ offsets: [0, semitones, 0, semitones], beatsPerNote: 2 }),
};

/** The siren glides up an octave over this many beats, then back down in the same time. */
const SIREN_BEATS = 8;
const SIREN_SPAN = 12;

/** Highest offset above the root, so a caller can fit an exercise to a range. */
export function exerciseSpan(kind: ExerciseKind, semitones = 7): number {
  return kind === 'siren' ? SIREN_SPAN : Math.max(...PATTERNS[kind](semitones).offsets);
}

export function buildExercise(kind: ExerciseKind, options: ExerciseOptions): ExercisePlan {
  const root = clamp(Math.round(options.rootMidi), MIN_ROOT, MAX_ROOT);
  const bpm = clamp(options.bpm, MIN_BPM, MAX_BPM);
  const beat = 60 / bpm;
  const segments: TargetSegment[] = [];

  if (kind === 'siren') {
    const half = SIREN_BEATS * beat;
    segments.push({ start: 0, end: half, fromMidi: root, toMidi: root + SIREN_SPAN });
    segments.push({ start: half, end: 2 * half, fromMidi: root + SIREN_SPAN, toMidi: root });
  } else {
    const { offsets, beatsPerNote } = PATTERNS[kind](options.semitones ?? 7);
    offsets.forEach((offset, i) => {
      segments.push({ start: i * beatsPerNote * beat, end: (i + 1) * beatsPerNote * beat, fromMidi: root + offset, toMidi: root + offset });
    });
  }

  const midis = segments.flatMap((s) => [s.fromMidi, s.toMidi]);
  return {
    kind,
    segments,
    duration: segments[segments.length - 1]!.end,
    lowest: Math.min(...midis),
    highest: Math.max(...midis),
  };
}

/** The pitch the line asks for at `time` (seconds from the first beat), or NaN between segments. */
export function targetAt(plan: ExercisePlan, time: number): number {
  for (const s of plan.segments) {
    if (time >= s.start && time <= s.end) {
      return s.fromMidi + ((s.toMidi - s.fromMidi) * (time - s.start)) / (s.end - s.start);
    }
  }
  return NaN;
}

/**
 * A root that puts the whole exercise inside the singer's range, centred in it.
 * With no range yet it starts on middle C; with a range too narrow for the
 * exercise it starts on the lowest note and lets the singer judge.
 */
export function suggestRoot(kind: ExerciseKind, range: { lowest: number; highest: number } | null, semitones = 7): number {
  if (!range) return 60;
  const room = range.highest - range.lowest - exerciseSpan(kind, semitones);
  return clamp(range.lowest + Math.max(0, Math.floor(room / 2)), MIN_ROOT, MAX_ROOT);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
