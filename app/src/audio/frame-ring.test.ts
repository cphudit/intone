import type { TrackedFrame } from '@intone/pitch-core';
import { describe, expect, it } from 'vitest';
import { FRAME_STRIDE, Field, Flag, FrameRing } from './frame-ring.ts';

function frame(overrides: Partial<TrackedFrame> = {}): TrackedFrame {
  return {
    time: 1.5,
    voiced: true,
    scorable: true,
    attack: false,
    hz: 440,
    midi: 69,
    note: 69,
    cents: -3,
    displayMidi: 69.02,
    clarity: 0.97,
    rms: 0.1,
    ...overrides,
  };
}

const make = (capacity: number, shared = false) => {
  const buffer = shared ? new SharedArrayBuffer(FrameRing.byteLength(capacity)) : new ArrayBuffer(FrameRing.byteLength(capacity));
  return { producer: new FrameRing(buffer, capacity), consumer: new FrameRing(buffer, capacity) };
};

describe('FrameRing', () => {
  it('round-trips a frame, flags included', () => {
    const { producer, consumer } = make(8, true);
    const out = new Float64Array(FRAME_STRIDE);
    expect(consumer.pop(out)).toBe(false);
    producer.push(frame({ attack: true, scorable: false }));
    expect(consumer.pop(out)).toBe(true);
    expect(out[Field.Time]).toBe(1.5);
    expect(out[Field.Flags]).toBe(Flag.Voiced | Flag.Attack);
    expect(out[Field.Note]).toBe(69);
    expect(out[Field.Cents]).toBe(-3);
    expect(out[Field.Clarity]).toBe(0.97);
    expect(consumer.pop(out)).toBe(false);
  });

  it('stores a missing pitch as NaN', () => {
    const { producer, consumer } = make(8);
    const out = new Float64Array(FRAME_STRIDE);
    producer.push(frame({ voiced: false, scorable: false, hz: null, midi: null, note: null, cents: null, displayMidi: null }));
    consumer.pop(out);
    expect(out[Field.Flags]).toBe(0);
    expect(Number.isNaN(out[Field.Hz])).toBe(true);
    expect(Number.isNaN(out[Field.Note])).toBe(true);
  });

  it('delivers frames in order and counts the ones a lapped reader missed', () => {
    const { producer, consumer } = make(4);
    const out = new Float64Array(FRAME_STRIDE);
    for (let i = 0; i < 10; i++) producer.push(frame({ time: i }));
    const seen: number[] = [];
    while (consumer.pop(out)) seen.push(out[Field.Time]!);
    expect(seen).toEqual([7, 8, 9]);
    expect(consumer.dropped).toBe(7);
  });

  it('counts voiced frames, for the idle timer, without draining', () => {
    const { producer, consumer } = make(8, true);
    producer.push(frame());
    producer.push(frame({ voiced: false }));
    producer.push(frame());
    expect(consumer.voicedCount()).toBe(2);
  });

  it('accepts a record posted from the worker (fallback transport)', () => {
    const { producer, consumer } = make(8);
    const record = new Float64Array(FRAME_STRIDE);
    record[Field.Flags] = Flag.Voiced;
    record[Field.Note] = 60;
    producer.pushRecord(record);
    const out = new Float64Array(FRAME_STRIDE);
    expect(consumer.pop(out)).toBe(true);
    expect(out[Field.Note]).toBe(60);
    expect(consumer.voicedCount()).toBe(1);
  });
});
