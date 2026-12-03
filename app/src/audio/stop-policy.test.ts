import { describe, expect, it } from 'vitest';
import { StopPolicy } from './stop-policy.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

describe('StopPolicy', () => {
  it('does nothing while the singer keeps singing', () => {
    const policy = new StopPolicy();
    policy.start(0, false);
    for (let t = MINUTE; t <= 30 * MINUTE; t += MINUTE) {
      policy.voiced(t);
      expect(policy.due(t)).toBeNull();
    }
  });

  it('stops after 5 minutes without a voiced frame, counted from the last one', () => {
    const policy = new StopPolicy();
    policy.start(0, false);
    policy.voiced(2 * MINUTE);
    expect(policy.due(7 * MINUTE - 1)).toBeNull();
    expect(policy.due(7 * MINUTE)).toBe('idle');
  });

  it('stops 30 seconds after the tab is hidden', () => {
    const policy = new StopPolicy();
    policy.start(0, false);
    policy.visibilityChanged(10 * SECOND, true);
    expect(policy.due(40 * SECOND - 1)).toBeNull();
    expect(policy.due(40 * SECOND)).toBe('hidden');
  });

  it('forgets a short absence when the tab returns', () => {
    const policy = new StopPolicy();
    policy.start(0, false);
    policy.visibilityChanged(10 * SECOND, true);
    policy.visibilityChanged(25 * SECOND, false);
    expect(policy.due(60 * SECOND)).toBeNull();
  });

  it('counts a start made while the tab is already hidden', () => {
    const policy = new StopPolicy();
    policy.start(5 * SECOND, true);
    expect(policy.due(35 * SECOND)).toBe('hidden');
  });

  it('honours custom limits', () => {
    const policy = new StopPolicy({ idleMs: 1000, hiddenMs: 500 });
    policy.start(0, false);
    expect(policy.due(1000)).toBe('idle');
  });
});
