import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, clampA4, parseSettings, sanitizeSettings } from './settings-schema.ts';

describe('settings validation', () => {
  it('falls back to defaults for missing, malformed or oversized storage', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1,2]')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(`{"a4":432,"pad":"${'x'.repeat(20_000)}"}`)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values', () => {
    const stored = { a4: 432, naming: 'german', accidental: 'flat', tolerance: 25, theme: 'dark', headphones: true };
    expect(parseSettings(JSON.stringify(stored))).toEqual(stored);
  });

  it('replaces each invalid field on its own', () => {
    expect(sanitizeSettings({ a4: 432, naming: 'klingon', tolerance: 7, theme: 3, headphones: 'yes' })).toEqual({
      ...DEFAULT_SETTINGS,
      a4: 432,
    });
  });

  it('clamps A4 to 415..466 and rounds it', () => {
    expect(clampA4(300)).toBe(415);
    expect(clampA4(900)).toBe(466);
    expect(clampA4(439.6)).toBe(440);
    expect(clampA4('432')).toBe(432);
    expect(clampA4(Number.NaN)).toBe(440);
    expect(clampA4(undefined)).toBe(440);
  });
});
