import { describe, expect, it } from 'vitest';
import { buildExercise, exerciseSpan, suggestRoot, targetAt } from './exercise.ts';

describe('buildExercise', () => {
  it('lays a 5-note scale out in time: 2 beats per note at 60 bpm is 2 s', () => {
    const plan = buildExercise('scale', { rootMidi: 60, bpm: 60 });
    expect(plan.segments.map((s) => s.fromMidi)).toEqual([60, 62, 64, 65, 67, 65, 64, 62, 60]);
    expect(plan.segments[1]).toMatchObject({ start: 2, end: 4 });
    expect(plan.duration).toBe(18);
    expect(plan.lowest).toBe(60);
    expect(plan.highest).toBe(67);
  });

  it('plays the arpeggio up to the octave and back, and the interval exercise alternates', () => {
    expect(buildExercise('arpeggio', { rootMidi: 57, bpm: 120 }).segments.map((s) => s.fromMidi)).toEqual([57, 61, 64, 69, 64, 61, 57]);
    expect(buildExercise('interval', { rootMidi: 60, bpm: 60, semitones: 5 }).segments.map((s) => s.fromMidi)).toEqual([60, 65, 60, 65]);
  });

  it('holds one note for 8 beats in the sustained exercise', () => {
    const plan = buildExercise('sustained', { rootMidi: 62, bpm: 60 });
    expect(plan.segments).toEqual([{ start: 0, end: 8, fromMidi: 62, toMidi: 62 }]);
  });

  it('glides an octave up then down in the siren', () => {
    const plan = buildExercise('siren', { rootMidi: 55, bpm: 60 });
    expect(plan.segments).toEqual([
      { start: 0, end: 8, fromMidi: 55, toMidi: 67 },
      { start: 8, end: 16, fromMidi: 67, toMidi: 55 },
    ]);
  });

  it('clamps tempo and root to sane values', () => {
    expect(buildExercise('sustained', { rootMidi: 5, bpm: 10 }).segments[0]).toMatchObject({ fromMidi: 24, end: 12 });
    expect(buildExercise('sustained', { rootMidi: 200, bpm: 500 }).segments[0]).toMatchObject({ fromMidi: 96 });
  });
});

describe('targetAt', () => {
  const siren = buildExercise('siren', { rootMidi: 60, bpm: 60 });
  it('is on the line during a glide', () => {
    expect(targetAt(siren, 0)).toBe(60);
    expect(targetAt(siren, 4)).toBe(66);
    expect(targetAt(siren, 12)).toBe(66);
    expect(targetAt(siren, 16)).toBe(60);
  });
  it('is NaN outside the exercise', () => {
    expect(targetAt(siren, -1)).toBeNaN();
    expect(targetAt(siren, 17)).toBeNaN();
  });
});

describe('suggestRoot', () => {
  it('starts on middle C without a range', () => {
    expect(suggestRoot('scale', null)).toBe(60);
  });
  it('centres the exercise in the range', () => {
    // Scale spans 7 semitones; range C3 to C5 is 24 wide, so there are 17 spare: start 8 up.
    expect(suggestRoot('scale', { lowest: 48, highest: 72 })).toBe(56);
    expect(exerciseSpan('scale')).toBe(7);
  });
  it('starts on the lowest note when the range is narrower than the exercise', () => {
    expect(suggestRoot('arpeggio', { lowest: 60, highest: 65 })).toBe(60);
  });
});
