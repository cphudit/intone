/**
 * Single-producer, single-consumer ring of analysed frames, one fixed-size
 * record of float64 fields each. The detector worker writes at hop rate; the
 * renderer drains on requestAnimationFrame without allocating. Like
 * SampleRing it works over a SharedArrayBuffer (no message per frame) or a
 * plain ArrayBuffer (the postMessage fallback pushes records it receives).
 */
import type { TrackedFrame } from '@intone/pitch-core';

/** Field offsets inside one record. */
export const Field = {
  Time: 0,
  Flags: 1,
  Hz: 2,
  Midi: 3,
  Note: 4,
  Cents: 5,
  DisplayMidi: 6,
  Clarity: 7,
  Rms: 8,
} as const;
export const FRAME_STRIDE = 9;

export const Flag = { Voiced: 1, Scorable: 2, Attack: 4 } as const;

/** Write `frame` as one record at `offset`. Missing values are stored as NaN. */
export function encodeFrame(frame: TrackedFrame, out: Float64Array, offset: number): void {
  out[offset + Field.Time] = frame.time;
  out[offset + Field.Flags] =
    (frame.voiced ? Flag.Voiced : 0) | (frame.scorable ? Flag.Scorable : 0) | (frame.attack ? Flag.Attack : 0);
  out[offset + Field.Hz] = frame.hz ?? NaN;
  out[offset + Field.Midi] = frame.midi ?? NaN;
  out[offset + Field.Note] = frame.note ?? NaN;
  out[offset + Field.Cents] = frame.cents ?? NaN;
  out[offset + Field.DisplayMidi] = frame.displayMidi ?? NaN;
  out[offset + Field.Clarity] = frame.clarity;
  out[offset + Field.Rms] = frame.rms;
}

const HEADER_BYTES = 16;

export class FrameRing {
  readonly capacity: number;
  /** Frames the consumer missed because it fell a whole ring behind. */
  dropped = 0;
  private readonly header: Int32Array;
  private readonly data: Float64Array;
  private writeCount = 0;
  private readCount = 0;

  static byteLength(capacity: number): number {
    return HEADER_BYTES + capacity * FRAME_STRIDE * Float64Array.BYTES_PER_ELEMENT;
  }

  constructor(buffer: ArrayBufferLike, capacity: number) {
    if (capacity < 2) throw new RangeError('FrameRing capacity must be at least 2');
    if (buffer.byteLength < FrameRing.byteLength(capacity)) {
      throw new RangeError('FrameRing buffer is too small for its capacity');
    }
    this.capacity = capacity;
    this.header = new Int32Array(buffer, 0, 4);
    this.data = new Float64Array(buffer, HEADER_BYTES, capacity * FRAME_STRIDE);
  }

  /** Producer: store one tracked frame. */
  push(frame: TrackedFrame): void {
    encodeFrame(frame, this.data, this.slot(this.writeCount));
    if (frame.voiced) Atomics.add(this.header, 1, 1);
    this.publish();
  }

  /** Producer: store a record received as a message (the fallback transport). */
  pushRecord(record: Float64Array): void {
    this.data.set(record.subarray(0, FRAME_STRIDE), this.slot(this.writeCount));
    if ((record[Field.Flags]! & Flag.Voiced) !== 0) Atomics.add(this.header, 1, 1);
    this.publish();
  }

  /**
   * Consumer: copy the oldest unread record into `out` (FRAME_STRIDE long).
   * Returns false when nothing is waiting.
   */
  pop(out: Float64Array): boolean {
    const written = Atomics.load(this.header, 0);
    const behind = (written - this.readCount) | 0;
    if (behind <= 0) return false;
    if (behind > this.capacity - 1) {
      // Lapped: the oldest records are being overwritten. Jump to the oldest safe one.
      const skip = behind - (this.capacity - 1);
      this.readCount = (this.readCount + skip) | 0;
      this.dropped += skip;
    }
    const base = this.slot(this.readCount);
    out.set(this.data.subarray(base, base + FRAME_STRIDE));
    this.readCount = (this.readCount + 1) | 0;
    return true;
  }

  /** Offset of the record for a running count (int32, so reinterpret as unsigned first). */
  private slot(count: number): number {
    return ((count >>> 0) % this.capacity) * FRAME_STRIDE;
  }

  /** Voiced frames the producer has written so far. Lets a caller notice singing without draining. */
  voicedCount(): number {
    return Atomics.load(this.header, 1);
  }

  private publish(): void {
    this.writeCount = (this.writeCount + 1) | 0;
    Atomics.store(this.header, 0, this.writeCount);
  }
}
