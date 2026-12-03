import type { TrackedFrame } from '@intone/pitch-core';
import { describe, expect, it } from 'vitest';
import { analysisConfigFor } from './analysis-config.ts';
import { DetectorLoop } from './detector-loop.ts';
import { SampleRing } from './sample-ring.ts';

const RATE = 48000;
const QUANTUM = 128;

/** Room tone for `quiet` seconds, then a pure tone of `hz`, as the worklet would deliver it. */
function* quanta(seconds: number, quiet: number, hz: number): Generator<Float32Array> {
  let seed = 12345;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 2 ** 32 - 0.5) * 0.002;
  };
  const total = Math.round(seconds * RATE);
  const block = new Float32Array(QUANTUM);
  for (let n = 0; n < total; n += QUANTUM) {
    for (let i = 0; i < QUANTUM; i++) {
      const t = (n + i) / RATE;
      block[i] = t < quiet ? noise() : 0.2 * Math.sin(2 * Math.PI * hz * t) + noise();
    }
    yield block;
  }
}

function run(hz: number, options: { mute?: (time: number) => boolean } = {}): TrackedFrame[] {
  const config = analysisConfigFor(RATE);
  const buffer = new ArrayBuffer(SampleRing.byteLength(16384));
  const producer = new SampleRing(buffer, 16384);
  const out: TrackedFrame[] = [];
  const loop = new DetectorLoop(config, new SampleRing(buffer, 16384), (frame) => out.push({ ...frame }));
  let written = 0;
  for (const block of quanta(3, 1.5, hz)) {
    loop.setMuted(options.mute?.(written / RATE) ?? false);
    producer.write(block);
    written += block.length;
    loop.drain();
  }
  return out;
}

describe('DetectorLoop', () => {
  it('names the note and stamps frames with the sample clock', () => {
    const frames = run(440);
    const voiced = frames.filter((f) => f.voiced);
    expect(voiced.length).toBeGreaterThan(50);
    // 1.5 s of room tone, then A4. No frame before the tone starts.
    expect(voiced[0]!.time).toBeGreaterThan(1.5);
    expect(voiced[0]!.time).toBeLessThan(1.75);
    for (const frame of voiced.slice(10)) {
      expect(frame.note).toBe(69);
      expect(Math.abs(frame.cents!)).toBeLessThan(2);
    }
    // Frame times advance by one hop (512 samples).
    expect(frames[1]!.time - frames[0]!.time).toBeCloseTo(512 / RATE, 9);
  });

  it('hears silence, not the tone, while detection is held, and keeps its calibration', () => {
    const frames = run(440, { mute: (time) => time > 2.0 && time < 2.5 });
    const held = frames.filter((f) => f.time > 2.1 && f.time < 2.4);
    expect(held.length).toBeGreaterThan(10);
    expect(held.every((f) => !f.voiced)).toBe(true);
    // The tone is picked up again straight away after the hold, with no new 1 s calibration.
    const after = frames.filter((f) => f.time > 2.6 && f.voiced);
    expect(after.length).toBeGreaterThan(20);
  });

  it('keeps its time stamps true to the sample clock after the ring skips ahead', () => {
    const config = analysisConfigFor(RATE);
    const buffer = new ArrayBuffer(SampleRing.byteLength(config.ringCapacity));
    const producer = new SampleRing(buffer, config.ringCapacity);
    const frames: TrackedFrame[] = [];
    const ring = new SampleRing(buffer, config.ringCapacity);
    const loop = new DetectorLoop(config, ring, (frame) => frames.push({ ...frame }));
    // Two seconds arrive while the detector is stalled: far more than the ring holds.
    let written = 0;
    for (const block of quanta(2, 0.5, 330)) {
      producer.write(block);
      written += block.length;
    }
    loop.drain();
    expect(ring.overruns).toBe(1);
    expect(ring.skipped).toBeGreaterThan(0);
    // Audio keeps arriving and the detector keeps up again.
    for (const block of quanta(0.3, 0, 330)) {
      producer.write(block);
      written += block.length;
      loop.drain();
    }
    // Without the correction the last frame would be stamped a few hops after
    // time 0; it must land within a window of the newest sample.
    const last = frames[frames.length - 1]!;
    expect(last.time).toBeGreaterThan((written - 2 * config.windowSize) / RATE);
    expect(last.time).toBeLessThan(written / RATE);
  });

  it('reports the cost per window', () => {
    const config = analysisConfigFor(RATE);
    const buffer = new ArrayBuffer(SampleRing.byteLength(16384));
    const producer = new SampleRing(buffer, 16384);
    let clock = 0;
    const loop = new DetectorLoop(config, new SampleRing(buffer, 16384), () => undefined, () => (clock += 2));
    let windows = 0;
    for (const block of quanta(0.5, 0.25, 220)) {
      producer.write(block);
      windows += loop.drain();
    }
    expect(windows).toBeGreaterThan(10);
    const stats = loop.stats();
    expect(stats.meanMs).toBe(2);
    expect(stats.maxMs).toBe(2);
  });
});
