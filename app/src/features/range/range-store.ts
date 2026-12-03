export interface SavedRange {
  /** MIDI numbers. */
  lowest: number;
  highest: number;
  /** ISO date the range was saved. */
  savedAt: string;
}

const KEY = 'intone.range';
const MAX_STORED_BYTES = 1000;

const isMidi = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 127;

/** Parse stored text; null if it is not a valid saved range. Never throws. */
export function parseSavedRange(text: string | null): SavedRange | null {
  if (!text || text.length > MAX_STORED_BYTES) return null;
  try {
    const raw = JSON.parse(text) as Record<string, unknown> | null;
    if (typeof raw !== 'object' || raw === null) return null;
    const { lowest, highest, savedAt } = raw;
    if (!isMidi(lowest) || !isMidi(highest) || lowest > highest) return null;
    if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) return null;
    return { lowest, highest, savedAt };
  } catch {
    return null;
  }
}

export function loadRange(): SavedRange | null {
  try {
    return parseSavedRange(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** Store a range, stamped with the current date. Returns what was stored. */
export function saveRange(lowest: number, highest: number): SavedRange {
  const range = { lowest, highest, savedAt: new Date().toISOString() };
  try {
    localStorage.setItem(KEY, JSON.stringify(range));
  } catch {
    // Storage can be blocked; the range is then shown but not kept.
  }
  return range;
}
