import { describe, expect, it } from 'vitest';
import { parseSavedRange } from './range-store.ts';

const good = { lowest: 48, highest: 69, savedAt: '2026-12-03T10:00:00.000Z' };

describe('parseSavedRange', () => {
  it('accepts a valid range', () => {
    expect(parseSavedRange(JSON.stringify(good))).toEqual(good);
  });

  it.each([
    ['null input', null],
    ['not json', 'nope'],
    ['not an object', '5'],
    ['inverted', JSON.stringify({ ...good, lowest: 70 })],
    ['not a MIDI number', JSON.stringify({ ...good, highest: 300 })],
    ['fractional', JSON.stringify({ ...good, lowest: 48.5 })],
    ['bad date', JSON.stringify({ ...good, savedAt: 'yesterday' })],
    ['too big', JSON.stringify({ ...good, pad: 'x'.repeat(2000) })],
  ])('rejects %s', (_name, text) => {
    expect(parseSavedRange(text)).toBeNull();
  });
});
