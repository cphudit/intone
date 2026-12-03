import { describe, expect, it } from 'vitest';
import { buildExercise, targetAt } from './exercise.ts';
import { scoreExercise } from './scoring.ts';
import type { ScoreFrame } from './scoring.ts';

const HOP = 0.01;
const START = 10;

/**
 * Frames every 10 ms along `plan`, from the first beat to the last. `error`
 * gives the cents the singer is off the target at `t` seconds from the start.
 */
function sing(plan: ReturnType<typeof buildExercise>, error: (t: number, i: number) => number, scorable = (_i: number) => true): ScoreFrame[] {
  const frames: ScoreFrame[] = [];
  const count = Math.round(plan.duration / HOP);
  for (let i = 0; i <= count; i++) {
    const t = i * HOP;
    const target = targetAt(plan, Math.min(t, plan.duration));
    frames.push({ time: START + t, midi: target + error(t, i) / 100, scorable: scorable(i) });
  }
  return frames;
}

const options = { tolerance: 15, startTime: START, hopSeconds: HOP };
const longNote = buildExercise('sustained', { rootMidi: 60, bpm: 120 }); // 8 beats at 120 bpm = 4 s

describe('scoreExercise', () => {
  it('reads a steady note 20 cents sharp as 20 cents of error, all of it bias', () => {
    const score = scoreExercise(sing(longNote, () => 20), longNote, options);
    expect(score.meanAbsCents).toBeCloseTo(20, 6);
    expect(score.biasCents).toBeCloseTo(20, 6);
    expect(score.timeInTune).toBe(0);
    expect(scoreExercise(sing(longNote, () => 20), longNote, { ...options, tolerance: 25 }).timeInTune).toBe(1);
    expect(score.jitterCents).toBeCloseTo(0, 6);
    expect(score.vibrato).toBeNull();
    expect(score.coverage).toBe(1);
    // Window is 0.5 s after the start to 0.05 s before the end: 3.45 s, 346 frames.
    expect(score.seconds).toBeCloseTo(3.46, 6);
    expect(score.longestInTuneSeconds).toBe(0);
  });

  it('finds a 6 Hz, 30 cent vibrato and judges the note by where it is centred', () => {
    const score = scoreExercise(sing(longNote, (t) => 30 * Math.sin(2 * Math.PI * 6 * t)), longNote, options);
    expect(score.vibrato).not.toBeNull();
    expect(score.vibrato!.rateHz).toBeGreaterThan(5.9);
    expect(score.vibrato!.rateHz).toBeLessThan(6.1);
    expect(score.vibrato!.extentCents).toBeGreaterThan(28);
    expect(score.vibrato!.extentCents).toBeLessThan(32);
    expect(score.meanAbsCents).toBeLessThan(2);
    expect(score.jitterCents!).toBeLessThan(2);
    expect(score.timeInTune).toBeGreaterThan(0.99);
  });

  it('does not call a wobble outside 4.5 to 7.5 Hz vibrato', () => {
    const score = scoreExercise(sing(longNote, (t) => 30 * Math.sin(2 * Math.PI * 2 * t)), longNote, options);
    expect(score.vibrato).toBeNull();
  });

  it('measures drift as the slope of a straight line through the note times its length', () => {
    // 18 cents flat over 4 s is -4.5 cents per second; the counted frames span 0.5 s to 3.95 s, which is 3.45 s.
    const score = scoreExercise(sing(longNote, (t) => (-18 * t) / 4), longNote, options);
    const note = score.notes[0]!;
    expect(note.driftSeconds).toBeCloseTo(3.45, 6);
    expect(note.driftCents).toBeCloseTo(-4.5 * 3.45, 4);
  });

  it('counts the share of frames inside the tolerance', () => {
    // Errors cycle 0, +10, -10, +40: mean |e| = 15, bias = +10, three of four within 15 cents.
    const cycle = [0, 10, -10, 40];
    const score = scoreExercise(sing(longNote, (_t, i) => cycle[i % 4]!), longNote, options);
    expect(score.meanAbsCents).toBeCloseTo(15, 0);
    expect(score.biasCents).toBeCloseTo(10, 0);
    expect(score.timeInTune).toBeCloseTo(0.75, 1);
    expect(score.longestInTuneSeconds).toBeCloseTo(0.03, 6);
  });

  it('finds the longest unbroken run inside the tolerance', () => {
    // In tune except for one wild frame at 2.0 s. The frames after it, 2.01 s to 3.95 s, are 195 long: 1.95 s.
    const score = scoreExercise(sing(longNote, (t) => (Math.abs(t - 2) < 0.005 ? 60 : 0)), longNote, options);
    expect(score.longestInTuneSeconds).toBeCloseTo(1.95, 6);
  });

  it('ignores frames the tracker did not call scorable, and reports how much it heard', () => {
    const score = scoreExercise(sing(longNote, (_t, i) => (i % 2 === 0 ? 0 : 500), (i) => i % 2 === 0), longNote, options);
    expect(score.meanAbsCents).toBeCloseTo(0, 6);
    expect(score.coverage).toBeCloseTo(0.5, 1);
  });

  it('reports no score at all for silence', () => {
    const score = scoreExercise([], longNote, options);
    expect(score.coverage).toBe(0);
    expect(score.seconds).toBe(0);
    expect(score.meanAbsCents).toBe(0);
    expect(score.heat).toEqual([]);
  });

  it('scores a glide against the line, not against a note', () => {
    const siren = buildExercise('siren', { rootMidi: 55, bpm: 120 });
    const score = scoreExercise(sing(siren, () => 10), siren, options);
    expect(score.meanAbsCents).toBeCloseTo(10, 6);
    expect(score.notes.every((n) => n.glide && n.driftCents === null)).toBe(true);
    expect(score.heat).toEqual([]);
  });

  it('keeps each target note apart for the heat strip and the register', () => {
    const plan = buildExercise('interval', { rootMidi: 60, bpm: 120, semitones: 7 });
    // Settles 0.25 s into each 1 s note. Notes 0 and 2 are C4 (+10), notes 1 and 3 are G4 (-30).
    const score = scoreExercise(sing(plan, (t) => (Math.floor(t) % 2 === 0 ? 10 : -30)), plan, options);
    expect(score.heat).toEqual([
      { midi: 60, meanAbsCents: expect.closeTo(10, 6) },
      { midi: 67, meanAbsCents: expect.closeTo(30, 6) },
    ]);
    expect(score.register!.lowBiasCents).toBeCloseTo(10, 6);
    expect(score.register!.highBiasCents).toBeCloseTo(-30, 6);
    expect(score.register!.splitMidi).toBe(67);
  });

  it('measures jitter on the wobble left after drift is removed', () => {
    // Alternating +-5 cents every frame (25 Hz, well above the 3 Hz high-pass): std-dev 5.
    const score = scoreExercise(sing(longNote, (_t, i) => (i % 2 === 0 ? 5 : -5)), longNote, options);
    expect(score.jitterCents).toBeGreaterThan(4.5);
    expect(score.jitterCents).toBeLessThan(5.5);
  });
});
