import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs, sanitizePrefs } from './exercise-prefs.ts';

describe('exercise preferences', () => {
  it('keeps valid choices', () => {
    expect(sanitizePrefs({ kind: 'siren', rootMidi: 55, bpm: 90, semitones: 5 })).toEqual({ kind: 'siren', rootMidi: 55, bpm: 90, semitones: 5 });
  });

  it('clamps numbers and falls back field by field', () => {
    expect(sanitizePrefs({ kind: 'yodel', rootMidi: 300, bpm: 5, semitones: 6 })).toEqual({ ...DEFAULT_PREFS, rootMidi: 96, bpm: 40 });
    expect(sanitizePrefs({ rootMidi: 'high', bpm: NaN })).toEqual(DEFAULT_PREFS);
  });

  it('survives bad stored text', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{nope')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('x'.repeat(2000))).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS);
  });
});
