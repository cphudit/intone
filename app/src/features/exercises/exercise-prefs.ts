import { DEFAULT_BPM, EXERCISE_KINDS, INTERVAL_SIZES, MAX_BPM, MAX_ROOT, MIN_BPM, MIN_ROOT } from '@intone/pitch-core';
import type { ExerciseKind } from '@intone/pitch-core';

/** What the singer last chose on the exercises screen. */
export interface ExercisePrefs {
  kind: ExerciseKind;
  rootMidi: number;
  bpm: number;
  /** Interval size in semitones, for the interval exercise. */
  semitones: number;
}

export const DEFAULT_PREFS: ExercisePrefs = { kind: 'scale', rootMidi: 60, bpm: DEFAULT_BPM, semitones: 7 };

const MAX_STORED_BYTES = 1000;

function integerIn(value: unknown, low: number, high: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : fallback;
}

export function sanitizePrefs(raw: unknown): ExercisePrefs {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const kind = (EXERCISE_KINDS as readonly unknown[]).includes(source['kind']) ? (source['kind'] as ExerciseKind) : DEFAULT_PREFS.kind;
  const semitones = (INTERVAL_SIZES as readonly unknown[]).includes(source['semitones']) ? (source['semitones'] as number) : DEFAULT_PREFS.semitones;
  return {
    kind,
    rootMidi: integerIn(source['rootMidi'], MIN_ROOT, MAX_ROOT, DEFAULT_PREFS.rootMidi),
    bpm: integerIn(source['bpm'], MIN_BPM, MAX_BPM, DEFAULT_PREFS.bpm),
    semitones,
  };
}

/** Parse the stored JSON text; never throws. */
export function parsePrefs(text: string | null): ExercisePrefs {
  if (!text || text.length > MAX_STORED_BYTES) return { ...DEFAULT_PREFS };
  try {
    return sanitizePrefs(JSON.parse(text));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}
