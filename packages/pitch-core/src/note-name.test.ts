import { describe, expect, it } from 'vitest';
import { isBlackKey, noteName } from './note-name.ts';
import { hzToMidi } from './note.ts';

describe('noteName', () => {
  it('names the anchors in scientific pitch notation', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(69)).toBe('A4');
    expect(noteName(59)).toBe('B3');
    expect(noteName(36)).toBe('C2');
    expect(noteName(84)).toBe('C6');
    expect(noteName(21)).toBe('A0');
  });

  it('spells black keys as sharps or flats on request', () => {
    expect(noteName(61)).toBe('C♯4');
    expect(noteName(61, { accidental: 'flat' })).toBe('D♭4');
    expect(noteName(70, { accidental: 'sharp' })).toBe('A♯4');
    expect(noteName(70, { accidental: 'flat' })).toBe('B♭4');
  });

  it('keeps the octave number with the pitch class, not the letter (B♯/C♭ never appear)', () => {
    expect(noteName(71)).toBe('B4');
    expect(noteName(72)).toBe('C5');
    expect(noteName(72, { accidental: 'flat' })).toBe('C5');
  });

  it('names notes in fixed-do solfege', () => {
    const names = [60, 62, 64, 65, 67, 69, 71].map((m) => noteName(m, { naming: 'solfege', octave: false }));
    expect(names).toEqual(['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si']);
    expect(noteName(66, { naming: 'solfege', accidental: 'flat' })).toBe('Sol♭4');
    expect(noteName(66, { naming: 'solfege' })).toBe('Fa♯4');
  });

  it('uses German names: H for B natural, B for B-flat, -is for sharps', () => {
    expect(noteName(71, { naming: 'german', octave: false })).toBe('H');
    expect(noteName(70, { naming: 'german', accidental: 'flat', octave: false })).toBe('B');
    expect(noteName(70, { naming: 'german', accidental: 'sharp', octave: false })).toBe('Ais');
    expect(noteName(61, { naming: 'german', octave: false })).toBe('Cis');
    expect(noteName(63, { naming: 'german', accidental: 'flat', octave: false })).toBe('Es');
    expect(noteName(68, { naming: 'german', accidental: 'flat', octave: false })).toBe('As');
  });

  it('gives the two spellings of every black key the same pitch class', () => {
    for (let midi = 24; midi < 96; midi++) {
      const sharp = noteName(midi, { accidental: 'sharp', octave: false });
      const flat = noteName(midi, { accidental: 'flat', octave: false });
      expect(isBlackKey(midi) ? sharp !== flat : sharp === flat, `midi ${midi}`).toBe(true);
    }
  });

  it('rounds a fractional MIDI number to the nearest note, at half a semitone', () => {
    expect(noteName(60.49)).toBe('C4');
    expect(noteName(60.51)).toBe('C♯4');
    expect(noteName(59.6)).toBe('C4');
  });

  it('names a pitch from Hz using the chosen A4', () => {
    expect(noteName(hzToMidi(261.63))).toBe('C4');
    expect(noteName(hzToMidi(415, 415))).toBe('A4');
    expect(noteName(hzToMidi(415, 440), { accidental: 'flat' })).toBe('A♭4');
  });

  it('can omit the octave', () => {
    expect(noteName(60, { octave: false })).toBe('C');
  });
});
