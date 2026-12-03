export interface RangeFinderOptions {
  /** A note counts once it has been held this long. Default 0.5 s. */
  minHoldSeconds?: number;
  /** A gap longer than this between good frames ends a hold. Default 0.1 s. */
  maxGapSeconds?: number;
}

export interface VocalRange {
  /** MIDI number of the lowest note held, or null if none was. */
  lowest: number | null;
  /** MIDI number of the highest note held, or null if none was. */
  highest: number | null;
}

/**
 * Finds the lowest and highest note a singer held for a moment.
 *
 * Feed it the tracker's frames: a frame counts only when it is scorable (clear
 * enough and past the attack) and carries the note label the tracker is
 * holding. That label already has hysteresis, so a hold survives wobble
 * of up to 60 cents; a slide never holds anything because the label keeps
 * changing. This is why "held" here needs no pitch maths of its own.
 */
export class RangeFinder {
  private readonly minHold: number;
  private readonly maxGap: number;
  private runNote = NaN;
  private runStart = 0;
  private runLast = 0;
  private lowest = NaN;
  private highest = NaN;

  constructor(options: RangeFinderOptions = {}) {
    this.minHold = options.minHoldSeconds ?? 0.5;
    this.maxGap = options.maxGapSeconds ?? 0.1;
  }

  /** @param time frame centre time in seconds, @param note MIDI note label or null */
  push(time: number, scorable: boolean, note: number | null): void {
    if (!scorable || note === null) return;
    if (note !== this.runNote || time - this.runLast > this.maxGap) {
      this.runNote = note;
      this.runStart = time;
    }
    this.runLast = time;
    if (time - this.runStart < this.minHold) return;
    if (Number.isNaN(this.lowest) || note < this.lowest) this.lowest = note;
    if (Number.isNaN(this.highest) || note > this.highest) this.highest = note;
  }

  get range(): VocalRange {
    return {
      lowest: Number.isNaN(this.lowest) ? null : this.lowest,
      highest: Number.isNaN(this.highest) ? null : this.highest,
    };
  }

  reset(): void {
    this.runNote = NaN;
    this.lowest = NaN;
    this.highest = NaN;
  }
}
