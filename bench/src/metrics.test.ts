import { describe, expect, it } from 'vitest';
import { evaluate, median, octaveResidual, summarize } from './metrics.ts';
import type { EstimatePoint, TruthPoint } from './metrics.ts';

const hop = 0.01;
const grid = (hzs: number[]): TruthPoint[] => hzs.map((hz, i) => ({ time: i * hop, hz }));
/** Frames the app shows: the candidate and the shown pitch are the same. */
const est = (hzs: (number | null)[]): EstimatePoint[] => hzs.map((hz, i) => ({ time: i * hop, pitchHz: hz, shownHz: hz }));
const cents = (c: number) => 440 * 2 ** (c / 1200);

describe('evaluate', () => {
  it('scores a perfect estimate', () => {
    const truth = grid([0, 440, 440, 440, 0]);
    const s = summarize(evaluate(truth, est([null, 440, 440, 440, null]), { hopSeconds: hop }));
    expect(s.rpa).toBe(1);
    expect(s.shownAccuracy).toBe(1);
    expect(s.medianErrorCents).toBe(0);
    expect(s.voicingRecall).toBe(1);
    expect(s.voicingFalseAlarm).toBe(0);
    expect(s.octaveRate).toBe(0);
  });

  it('counts the 50-cent boundary as correct and beyond it as a gross error', () => {
    const truth = grid([440, 440, 440]);
    const stats = evaluate(truth, est([cents(49), cents(51), cents(-60)]), { hopSeconds: hop });
    expect(stats.correct).toBe(1);
    expect(stats.gross).toBe(2);
  });

  it('separates octave errors from other gross errors', () => {
    const truth = grid([440, 440, 440, 440]);
    const stats = evaluate(truth, est([880, 220, cents(1200 + 20), cents(300)]), { hopSeconds: hop });
    expect(stats.gross).toBe(4);
    expect(stats.octave).toBe(3);
  });

  it('counts voicing misses against recall, and false alarms against unvoiced frames only', () => {
    const truth = grid([440, 440, 0, 0, 0]);
    const s = summarize(evaluate(truth, est([440, null, 440, null, null]), { hopSeconds: hop }));
    expect(s.voicingRecall).toBe(0.5);
    expect(s.shownAccuracy).toBe(0.5);
    expect(s.voicingFalseAlarm).toBeCloseTo(1 / 3, 12);
  });

  it('excludes the first 80 ms of a segment from the steady error list', () => {
    const truth = grid(Array(20).fill(440));
    const frames = Array.from({ length: 20 }, (_, i) => (i < 8 ? cents(40) : cents(2)));
    const stats = evaluate(truth, est(frames), { hopSeconds: hop });
    expect(median(stats.steadyAbsErrors)).toBeCloseTo(2, 6);
    expect(median(stats.absErrors)).toBeGreaterThan(2);
  });

  it('measures onset latency from the first correct frame', () => {
    const truth = grid([0, 0, 440, 440, 440, 440, 0]);
    const frames = est([null, null, null, null, 440, 440, null]);
    const stats = evaluate(truth, frames, { hopSeconds: hop, latencyOffsetSeconds: 0.02 });
    // onset at 0.02 s, first correct frame at 0.04 s, plus a 0.02 s offset: 0.04 + 0.02 - 0.02
    expect(stats.latencies[0]).toBeCloseTo(0.04, 9);
  });

  it('records an onset that is never detected as NaN latency', () => {
    const stats = evaluate(grid([0, 440, 440, 0]), est([null, null, null, null]), { hopSeconds: hop });
    expect(summarize(stats).missedOnsets).toBe(1);
  });

  it('ignores estimate frames that are further than one hop from the truth time', () => {
    const truth = grid([440, 440, 440]);
    const frames: EstimatePoint[] = [{ time: 5, pitchHz: 440, shownHz: 440 }];
    expect(evaluate(truth, frames, { hopSeconds: hop }).bothVoiced).toBe(0);
  });
});

describe('raw pitch accuracy ignores the voicing decision (mir_eval)', () => {
  it('counts a correct candidate even when the app withholds the frame', () => {
    const truth = grid([440, 440, 440, 440]);
    const frames: EstimatePoint[] = [
      { time: 0, pitchHz: 440, shownHz: 440 },
      { time: hop, pitchHz: 440, shownHz: null }, // right pitch, gated out
      { time: 2 * hop, pitchHz: 880, shownHz: null }, // octave error, gated out
      { time: 3 * hop, pitchHz: null, shownHz: null }, // engine found nothing
    ];
    const stats = evaluate(truth, frames, { hopSeconds: hop });
    const s = summarize(stats);
    expect(s.rpa).toBe(0.5);
    expect(stats.rawOctave).toBe(1);
    expect(s.shownAccuracy).toBe(0.25);
    expect(s.voicingRecall).toBe(0.25);
  });

  it('does not count candidates on unvoiced truth frames as errors, only the shown ones as false alarms', () => {
    const truth = grid([0, 0]);
    const frames: EstimatePoint[] = [
      { time: 0, pitchHz: 440, shownHz: null },
      { time: hop, pitchHz: 440, shownHz: 440 },
    ];
    expect(summarize(evaluate(truth, frames, { hopSeconds: hop })).voicingFalseAlarm).toBe(0.5);
  });
});

describe('octaveResidual', () => {
  it('is distance to the nearest whole number of octaves', () => {
    expect(octaveResidual(1200)).toBe(0);
    expect(octaveResidual(-1180)).toBeCloseTo(20, 9);
    expect(octaveResidual(300)).toBe(300);
    expect(octaveResidual(2410)).toBeCloseTo(10, 9);
  });
});

describe('median', () => {
  it('handles odd, even and empty inputs', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});
