import { describe, expect, it } from 'vitest';
import { centsFromNearest, hzToMidi, midiToHz, nearestMidi, octaveOf, pitchClassOf } from './note.ts';

describe('hzToMidi / midiToHz', () => {
  it('maps A4 = 440 Hz to MIDI 69 and middle C to 60', () => {
    expect(hzToMidi(440)).toBe(69);
    expect(hzToMidi(261.6255653005986)).toBeCloseTo(60, 12);
  });

  it('round-trips across the singing range C2–C6', () => {
    for (let midi = 36; midi <= 84; midi += 0.25) {
      expect(hzToMidi(midiToHz(midi))).toBeCloseTo(midi, 10);
    }
  });

  it('follows the user A4 setting (baroque 415, high 466)', () => {
    expect(hzToMidi(415, 415)).toBe(69);
    expect(midiToHz(69, 466)).toBe(466);
    // 415 Hz is one semitone below modern A4.
    expect(hzToMidi(415, 440)).toBeCloseTo(68, 1);
  });

  it('puts one octave at exactly 12 semitones', () => {
    expect(hzToMidi(880) - hzToMidi(440)).toBe(12);
  });
});

describe('centsFromNearest', () => {
  it('reports sharp and flat with the correct sign', () => {
    expect(centsFromNearest(hzToMidi(midiToHz(69.15)))).toBeCloseTo(15, 9);
    expect(centsFromNearest(hzToMidi(midiToHz(68.7)))).toBeCloseTo(-30, 9);
  });

  it('rounds exactly half-way up, keeping cents in [−50, +50)', () => {
    expect(nearestMidi(60.5)).toBe(61);
    expect(centsFromNearest(60.5)).toBe(-50);
    expect(nearestMidi(60.49)).toBe(60);
    expect(centsFromNearest(60.49)).toBeCloseTo(49, 9);
  });
});

describe('pitchClassOf / octaveOf', () => {
  it('names the octave boundary at C, not A', () => {
    expect([pitchClassOf(60), octaveOf(60)]).toEqual([0, 4]); // C4
    expect([pitchClassOf(59), octaveOf(59)]).toEqual([11, 3]); // B3
    expect([pitchClassOf(69), octaveOf(69)]).toEqual([9, 4]); // A4
  });

  it('handles notes below MIDI 0', () => {
    expect([pitchClassOf(-1), octaveOf(-1)]).toEqual([11, -2]);
  });
});
