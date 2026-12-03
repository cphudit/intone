import { describe, expect, it } from 'vitest';
import { advise, announcement } from './advice.ts';

describe('advise', () => {
  it('says nothing is being sung when there is no pitch', () => {
    expect(advise(null, 10)).toEqual({ direction: 'none', text: 'Sing a note' });
  });

  it.each([
    [0, 'in-tune', 'In tune'],
    [-10, 'in-tune', 'In tune'],
    [10, 'in-tune', 'In tune'],
    [-11, 'flat', 'Slightly flat — lift the note'],
    [-25, 'flat', 'Slightly flat — lift the note'],
    [-26, 'flat', 'Flat — lift the note'],
    [12, 'sharp', 'Slightly sharp — ease the note down'],
    [40, 'sharp', 'Sharp — bring the note down'],
  ])('%i cents -> %s', (cents, direction, text) => {
    expect(advise(cents, 10)).toEqual({ direction, text });
  });

  it('follows the chosen tolerance', () => {
    expect(advise(-20, 25).direction).toBe('in-tune');
    expect(advise(-20, 10).direction).toBe('flat');
  });
});

describe('announcement', () => {
  it('reads note and direction', () => {
    expect(announcement('E4', -20, 10)).toBe('E4, 20 cents flat');
    expect(announcement('E4', 14.4, 10)).toBe('E4, 14 cents sharp');
    expect(announcement('E4', 3, 10)).toBe('E4, in tune');
  });

  it('calls a rounded zero in tune even with a zero tolerance', () => {
    expect(announcement('A4', 0.3, 0)).toBe('A4, in tune');
  });
});
