import { EXERCISE_KINDS } from '@intone/pitch-core';
import type { ExerciseKind, SessionScore } from '@intone/pitch-core';

/** What is kept of one finished exercise: the numbers, not the audio or the frames. */
export interface SessionRecord {
  /** ISO date and time. */
  savedAt: string;
  kind: ExerciseKind;
  rootMidi: number;
  bpm: number;
  /** In-tune half-width the session was scored with, in cents. */
  tolerance: number;
  meanAbsCents: number;
  biasCents: number;
  /** 0 to 1. */
  timeInTune: number;
  jitterCents: number | null;
  longestInTuneSeconds: number;
  /** 0 to 1. */
  coverage: number;
  vibrato: { rateHz: number; extentCents: number } | null;
  heat: { midi: number; meanAbsCents: number }[];
}

export interface StoredSession extends SessionRecord {
  id: number;
}

export function recordOf(score: SessionScore, context: { kind: ExerciseKind; rootMidi: number; bpm: number; tolerance: number }): SessionRecord {
  return {
    savedAt: new Date().toISOString(),
    kind: context.kind,
    rootMidi: context.rootMidi,
    bpm: context.bpm,
    tolerance: context.tolerance,
    meanAbsCents: score.meanAbsCents,
    biasCents: score.biasCents,
    timeInTune: score.timeInTune,
    jitterCents: score.jitterCents,
    longestInTuneSeconds: score.longestInTuneSeconds,
    coverage: score.coverage,
    vibrato: score.vibrato ? { rateHz: score.vibrato.rateHz, extentCents: score.vibrato.extentCents } : null,
    heat: score.heat.map((h) => ({ midi: h.midi, meanAbsCents: h.meanAbsCents })),
  };
}

// ---- Export and import ----------------------------------------------------

export const EXPORT_FORMAT = 'intone-history';
export const EXPORT_VERSION = 1;
/** An import larger than this is refused before it is parsed. */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_SESSIONS = 10_000;
const MAX_HEAT = 64;

export type ImportResult = { ok: true; sessions: SessionRecord[] } | { ok: false; reason: 'too-large' | 'invalid' };

export function serializeHistory(sessions: readonly SessionRecord[]): string {
  const clean = sessions.map(({ ...rest }) => {
    // Drop the database key: an exported session is the same on any device.
    delete (rest as Partial<StoredSession>).id;
    return rest;
  });
  return JSON.stringify({ format: EXPORT_FORMAT, version: EXPORT_VERSION, sessions: clean }, null, 2);
}

/** Check an exported file before anything is kept. Never throws; a bad file is a result, not an error. */
export function parseHistory(text: string): ImportResult {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, reason: 'too-large' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (!isObject(raw) || raw['format'] !== EXPORT_FORMAT || raw['version'] !== EXPORT_VERSION) return { ok: false, reason: 'invalid' };
  const list = raw['sessions'];
  if (!Array.isArray(list) || list.length > MAX_SESSIONS) return { ok: false, reason: 'invalid' };
  const sessions: SessionRecord[] = [];
  for (const item of list) {
    const session = checkSession(item);
    if (!session) return { ok: false, reason: 'invalid' };
    sessions.push(session);
  }
  return { ok: true, sessions };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const num = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** Copy only the known fields, so nothing extra rides along from an imported file. */
function checkSession(raw: unknown): SessionRecord | null {
  if (!isObject(raw)) return null;
  const { savedAt, kind, rootMidi, bpm, tolerance, meanAbsCents, biasCents, timeInTune, jitterCents, longestInTuneSeconds, coverage, vibrato, heat } = raw;
  if (typeof savedAt !== 'string' || savedAt.length > 40 || Number.isNaN(Date.parse(savedAt))) return null;
  if (typeof kind !== 'string' || !(EXERCISE_KINDS as readonly string[]).includes(kind)) return null;
  if (!num(rootMidi, 0, 127) || !num(bpm, 20, 300) || !num(tolerance, 1, 100)) return null;
  if (!num(meanAbsCents, 0, 10_000) || !num(biasCents, -10_000, 10_000) || !num(timeInTune, 0, 1) || !num(coverage, 0, 1)) return null;
  if (!num(longestInTuneSeconds, 0, 3600)) return null;
  if (jitterCents !== null && !num(jitterCents, 0, 10_000)) return null;
  let vibratoOut: SessionRecord['vibrato'] = null;
  if (vibrato !== null) {
    if (!isObject(vibrato) || !num(vibrato['rateHz'], 0, 50) || !num(vibrato['extentCents'], 0, 1000)) return null;
    vibratoOut = { rateHz: vibrato['rateHz'], extentCents: vibrato['extentCents'] };
  }
  if (!Array.isArray(heat) || heat.length > MAX_HEAT) return null;
  const heatOut: SessionRecord['heat'] = [];
  for (const cell of heat) {
    if (!isObject(cell) || !num(cell['midi'], 0, 127) || !num(cell['meanAbsCents'], 0, 10_000)) return null;
    heatOut.push({ midi: cell['midi'], meanAbsCents: cell['meanAbsCents'] });
  }
  return {
    savedAt, kind: kind as ExerciseKind, rootMidi, bpm, tolerance, meanAbsCents, biasCents, timeInTune,
    jitterCents: jitterCents ?? null, longestInTuneSeconds, coverage, vibrato: vibratoOut, heat: heatOut,
  };
}
