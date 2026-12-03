import { describe, expect, it } from 'vitest';
import { Spring } from './spring.ts';

describe('Spring', () => {
  it('settles on the target within about 250 ms at omega 18, without overshooting', () => {
    const spring = new Spring(18);
    spring.snap(0);
    let peak = 0;
    for (let t = 0; t < 0.25; t += 1 / 60) peak = Math.max(peak, spring.step(30, 1 / 60));
    expect(peak).toBeLessThanOrEqual(30);
    // e^(-4.5) of the distance is left after 250 ms; the exact shape is (1 + w t) e^(-w t).
    expect(spring.value).toBeGreaterThan(30 * 0.93);
    for (let t = 0; t < 0.5; t += 1 / 60) spring.step(30, 1 / 60);
    expect(spring.value).toBeCloseTo(30, 1);
  });

  it('gives the same result whatever the step size', () => {
    const coarse = new Spring(18);
    const fine = new Spring(18);
    coarse.step(40, 0.2);
    for (let i = 0; i < 200; i++) fine.step(40, 0.001);
    expect(coarse.value).toBeCloseTo(fine.value, 6);
  });

  it('stays stable after a very long frame', () => {
    const spring = new Spring(18);
    expect(spring.step(-25, 30)).toBeCloseTo(-25, 9);
  });

  it('can be snapped', () => {
    const spring = new Spring();
    spring.step(50, 0.05);
    spring.snap(7);
    expect(spring.value).toBe(7);
    expect(spring.step(7, 0.1)).toBeCloseTo(7, 9);
  });
});
