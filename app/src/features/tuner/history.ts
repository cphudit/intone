/**
 * The recent past of the pitch line, kept for the trace. Fixed arrays written
 * in a ring, so adding a point allocates nothing and the renderer can read
 * them by index. `index 0` is the oldest point still held.
 */
export class TraceHistory {
  readonly capacity: number;
  private readonly times: Float64Array;
  private readonly midis: Float32Array;
  private readonly notes: Float32Array;
  private readonly flags: Uint8Array;
  private head = 0;
  private size = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.times = new Float64Array(capacity);
    this.midis = new Float32Array(capacity);
    this.notes = new Float32Array(capacity);
    this.flags = new Uint8Array(capacity);
  }

  get length(): number {
    return this.size;
  }

  /** `midi` is the smoothed display pitch, NaN while nothing is shown. */
  push(time: number, midi: number, note: number, voiced: boolean, attack: boolean): void {
    this.times[this.head] = time;
    this.midis[this.head] = midi;
    this.notes[this.head] = note;
    this.flags[this.head] = (voiced ? 1 : 0) | (attack ? 2 : 0);
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  private slot(index: number): number {
    return (this.head - this.size + index + this.capacity) % this.capacity;
  }

  time(index: number): number {
    return this.times[this.slot(index)]!;
  }
  midi(index: number): number {
    return this.midis[this.slot(index)]!;
  }
  note(index: number): number {
    return this.notes[this.slot(index)]!;
  }
  voiced(index: number): boolean {
    return (this.flags[this.slot(index)]! & 1) !== 0;
  }
  attack(index: number): boolean {
    return (this.flags[this.slot(index)]! & 2) !== 0;
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
  }
}
