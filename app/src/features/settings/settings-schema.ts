import type { Accidental, NoteNaming } from '@intone/pitch-core';

export type Theme = 'auto' | 'light' | 'dark';
export type Tolerance = 10 | 15 | 25;

export interface Settings {
  /** Reference pitch of A4 in Hz, 415 to 466. */
  a4: number;
  naming: NoteNaming;
  accidental: Accidental;
  /** Half-width of the in-tune band, in cents. */
  tolerance: Tolerance;
  theme: Theme;
  /** The singer says headphones are on, so a reference tone does not pause listening. */
  headphones: boolean;
}

export const A4_MIN = 415;
export const A4_MAX = 466;

export const DEFAULT_SETTINGS: Settings = {
  a4: 440,
  naming: 'letter',
  accidental: 'sharp',
  tolerance: 10,
  theme: 'auto',
  headphones: false,
};

export const TOLERANCES: readonly Tolerance[] = [10, 15, 25];
export const NAMINGS: readonly NoteNaming[] = ['letter', 'solfege', 'german'];
export const ACCIDENTALS: readonly Accidental[] = ['sharp', 'flat'];
export const THEMES: readonly Theme[] = ['auto', 'light', 'dark'];

/** Stored settings are tiny; anything larger is not ours. */
const MAX_STORED_BYTES = 10_000;

const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/** Clamp an A4 to the supported range, whatever was typed. */
export function clampA4(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return DEFAULT_SETTINGS.a4;
  return Math.min(A4_MAX, Math.max(A4_MIN, Math.round(number)));
}

/** Validate settings from anywhere (storage, a patch): every field is checked, bad ones fall back. */
export function sanitizeSettings(raw: unknown): Settings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    a4: clampA4(source['a4'] ?? DEFAULT_SETTINGS.a4),
    naming: pick(source['naming'], NAMINGS, DEFAULT_SETTINGS.naming),
    accidental: pick(source['accidental'], ACCIDENTALS, DEFAULT_SETTINGS.accidental),
    tolerance: pick(source['tolerance'], TOLERANCES, DEFAULT_SETTINGS.tolerance),
    theme: pick(source['theme'], THEMES, DEFAULT_SETTINGS.theme),
    headphones: source['headphones'] === true,
  };
}

/** Parse the stored JSON text; never throws. */
export function parseSettings(text: string | null): Settings {
  if (!text || text.length > MAX_STORED_BYTES) return { ...DEFAULT_SETTINGS };
  try {
    return sanitizeSettings(JSON.parse(text));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
