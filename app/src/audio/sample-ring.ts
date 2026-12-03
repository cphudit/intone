/**
 * Single-producer, single-consumer ring of float samples.
 *
 * The AudioWorklet writes 128-sample render quanta; the detector worker reads
 * overlapping analysis windows. Over a SharedArrayBuffer the two share the
 * data and one write counter without any message carrying audio, and with a
 * plain ArrayBuffer the same class backs the postMessage fallback (the
 * worker writes the chunks it receives, then reads exactly as before).
 *
 * Only the producer writes `header[0]` (the running sample count, wrapping as
 * an int32) and only after the samples are in place; the consumer reads it
 * first, so Atomics' ordering guarantees it never sees samples that are not
 * written yet. Positions are int32 and compared with `| 0`, so the ring keeps
 * working past 2^31 samples (about 12 hours at 48 kHz).
 */
const HEADER_BYTES = 16;

export class SampleRing {
  readonly capacity: number;
  /** Times the consumer fell more than one ring behind and skipped ahead. */
  overruns = 0;
  /** Samples those skips jumped over, so a caller can keep its clock true. */
  skipped = 0;
  private readonly header: Int32Array;
  private readonly data: Float32Array;
  private readonly mask: number;
  private writePos = 0;
  private readPos = 0;

  /** Bytes a buffer needs for `capacity` samples. `capacity` must be a power of two. */
  static byteLength(capacity: number): number {
    return HEADER_BYTES + capacity * Float32Array.BYTES_PER_ELEMENT;
  }

  constructor(buffer: ArrayBufferLike, capacity: number) {
    if (capacity < 2 || (capacity & (capacity - 1)) !== 0) {
      throw new RangeError(`SampleRing capacity must be a power of two, got ${capacity}`);
    }
    if (buffer.byteLength < SampleRing.byteLength(capacity)) {
      throw new RangeError('SampleRing buffer is too small for its capacity');
    }
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.header = new Int32Array(buffer, 0, 4);
    this.data = new Float32Array(buffer, HEADER_BYTES, capacity);
  }

  /** Producer: append a block. Blocks longer than the ring keep only their tail. */
  write(block: Float32Array): void {
    let source = block;
    if (block.length > this.capacity) {
      // Only the newest `capacity` samples can be kept, and they must sit where
      // the end of the block lands, so move the write position past the rest.
      this.writePos = (this.writePos + block.length - this.capacity) | 0;
      source = block.subarray(block.length - this.capacity);
    }
    const start = this.writePos & this.mask;
    const firstPart = Math.min(source.length, this.capacity - start);
    this.data.set(source.subarray(0, firstPart), start);
    if (firstPart < source.length) this.data.set(source.subarray(firstPart), 0);
    this.writePos = (this.writePos + source.length) | 0;
    Atomics.store(this.header, 0, this.writePos);
  }

  /** Consumer: samples written and not yet consumed. */
  available(): number {
    return (Atomics.load(this.header, 0) - this.readPos) | 0;
  }

  /**
   * Consumer: copy the next `out.length` samples without consuming them.
   * Returns false until that many are available. If the producer has lapped
   * the consumer, the consumer first skips to the newest samples it can still
   * trust and counts an overrun.
   */
  peek(out: Float32Array): boolean {
    const written = Atomics.load(this.header, 0);
    let behind = (written - this.readPos) | 0;
    if (behind > this.capacity - 2 * 128) {
      // The oldest samples may be mid-overwrite. Keep one window's worth, which
      // is what the caller was about to read anyway, and carry on from there.
      const resumeAt = (written - out.length) | 0;
      this.skipped += (resumeAt - this.readPos) | 0;
      this.readPos = resumeAt;
      behind = out.length;
      this.overruns++;
    }
    if (behind < out.length) return false;
    const start = this.readPos & this.mask;
    const firstPart = Math.min(out.length, this.capacity - start);
    out.set(this.data.subarray(start, start + firstPart), 0);
    if (firstPart < out.length) out.set(this.data.subarray(0, out.length - firstPart), firstPart);
    return true;
  }

  /** Consumer: drop `count` samples (a hop) from the front. */
  advance(count: number): void {
    this.readPos = (this.readPos + count) | 0;
  }
}
