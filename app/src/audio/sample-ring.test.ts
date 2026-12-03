import { describe, expect, it } from 'vitest';
import { SampleRing } from './sample-ring.ts';

const ramp = (from: number, length: number): Float32Array => Float32Array.from({ length }, (_, i) => from + i);

function makeRing(capacity: number, shared = false): { producer: SampleRing; consumer: SampleRing } {
  const buffer = shared ? new SharedArrayBuffer(SampleRing.byteLength(capacity)) : new ArrayBuffer(SampleRing.byteLength(capacity));
  return { producer: new SampleRing(buffer, capacity), consumer: new SampleRing(buffer, capacity) };
}

describe('SampleRing', () => {
  it('rejects a capacity that is not a power of two', () => {
    expect(() => new SampleRing(new ArrayBuffer(1024), 100)).toThrow(RangeError);
  });

  it('rejects a buffer that is too small', () => {
    expect(() => new SampleRing(new ArrayBuffer(8), 64)).toThrow(RangeError);
  });

  it('hands out overlapping windows in order, across the wrap point', () => {
    const { producer, consumer } = makeRing(1024, true);
    const window = new Float32Array(64);
    let next = 0;
    let produced = 0;
    let expectedStart = 0;
    // A 128-sample quantum per step, a 64-sample window every 32: wraps many times.
    for (let step = 0; step < 200; step++) {
      producer.write(ramp(produced, 128));
      produced += 128;
      while (consumer.peek(window)) {
        expect(Array.from(window.subarray(0, 3))).toEqual([expectedStart, expectedStart + 1, expectedStart + 2]);
        expect(window[63]).toBe(expectedStart + 63);
        consumer.advance(32);
        expectedStart += 32;
        next++;
      }
    }
    expect(next).toBeGreaterThan(500);
    expect(consumer.overruns).toBe(0);
  });

  it('does not deliver a window until it is complete, and peek does not consume', () => {
    const { producer, consumer } = makeRing(1024);
    const window = new Float32Array(100);
    producer.write(ramp(0, 99));
    expect(consumer.peek(window)).toBe(false);
    producer.write(ramp(99, 1));
    expect(consumer.peek(window)).toBe(true);
    expect(consumer.peek(window)).toBe(true);
    expect(consumer.available()).toBe(100);
  });

  it('skips ahead and counts an overrun when the consumer is lapped', () => {
    const { producer, consumer } = makeRing(1024);
    const window = new Float32Array(64);
    for (let k = 0; k < 16; k++) producer.write(ramp(k * 128, 128)); // 2048 written, 1024 fit
    expect(consumer.peek(window)).toBe(true);
    expect(consumer.overruns).toBe(1);
    // It resumed on the newest 64 samples.
    expect(window[0]).toBe(2048 - 64);
    expect(window[63]).toBe(2047);
  });

  it('keeps only the tail of a block longer than the ring', () => {
    const { producer, consumer } = makeRing(1024);
    producer.write(ramp(0, 3000));
    const window = new Float32Array(8);
    expect(consumer.peek(window)).toBe(true);
    expect(window[7]).toBe(2999);
  });
});
