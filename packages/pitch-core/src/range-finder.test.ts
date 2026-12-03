import { describe, expect, it } from 'vitest';
import { RangeFinder } from './range-finder.ts';

const HOP = 512 / 48000;

/** Feed `note` as scorable frames from `from` for `seconds`; returns the next free time. */
function hold(finder: RangeFinder, note: number, from: number, seconds: number, scorable = true): number {
  let t = from;
  for (; t < from + seconds; t += HOP) finder.push(t, scorable, note);
  return t;
}

describe('RangeFinder', () => {
  it('reports nothing before anything is held', () => {
    expect(new RangeFinder().range).toEqual({ lowest: null, highest: null });
  });

  it('takes the lowest and highest notes held for half a second', () => {
    const finder = new RangeFinder();
    let t = hold(finder, 52, 0, 0.7);
    t = hold(finder, 60, t + 0.2, 0.7);
    hold(finder, 71, t + 0.2, 0.7);
    expect(finder.range).toEqual({ lowest: 52, highest: 71 });
  });

  it('ignores a note held for less than half a second', () => {
    const finder = new RangeFinder();
    const t = hold(finder, 60, 0, 0.7);
    hold(finder, 80, t + 0.1, 0.3);
    expect(finder.range).toEqual({ lowest: 60, highest: 60 });
  });

  it('ignores a slide: the label keeps changing, so nothing is held', () => {
    const finder = new RangeFinder();
    let t = 0;
    for (let note = 48; note <= 72; note++) t = hold(finder, note, t, 0.1);
    expect(finder.range).toEqual({ lowest: null, highest: null });
  });

  it('does not count frames that are not scorable (unclear or attack)', () => {
    const finder = new RangeFinder();
    hold(finder, 40, 0, 2, false);
    expect(finder.range).toEqual({ lowest: null, highest: null });
  });

  it('does not join two short holds of the same note separated by a gap', () => {
    const finder = new RangeFinder();
    const t = hold(finder, 64, 0, 0.3);
    hold(finder, 64, t + 0.5, 0.3);
    expect(finder.range).toEqual({ lowest: null, highest: null });
  });

  it('can be reset', () => {
    const finder = new RangeFinder();
    hold(finder, 60, 0, 1);
    finder.reset();
    expect(finder.range).toEqual({ lowest: null, highest: null });
  });
});
