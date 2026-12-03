import { describe, expect, it } from 'vitest';
import { TraceHistory } from './history.ts';

describe('TraceHistory', () => {
  it('returns points oldest first', () => {
    const history = new TraceHistory(4);
    history.push(1, 60, 60, true, false);
    history.push(2, 61, 61, true, true);
    expect(history.length).toBe(2);
    expect([history.time(0), history.time(1)]).toEqual([1, 2]);
    expect(history.voiced(1)).toBe(true);
    expect(history.attack(0)).toBe(false);
    expect(history.attack(1)).toBe(true);
  });

  it('drops the oldest points once full', () => {
    const history = new TraceHistory(3);
    for (let i = 1; i <= 7; i++) history.push(i, 60 + i, 60, true, false);
    expect(history.length).toBe(3);
    expect([history.time(0), history.time(1), history.time(2)]).toEqual([5, 6, 7]);
    expect(history.midi(2)).toBe(67);
  });

  it('keeps NaN for a gap and can be cleared', () => {
    const history = new TraceHistory(3);
    history.push(1, Number.NaN, Number.NaN, false, false);
    expect(Number.isNaN(history.midi(0))).toBe(true);
    expect(history.voiced(0)).toBe(false);
    history.clear();
    expect(history.length).toBe(0);
  });
});
