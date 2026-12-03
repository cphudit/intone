import { MpmEngine, PitchTracker, YinEngine } from '@intone/pitch-core';
import type { PitchEngine, PitchEstimate, TrackedFrame } from '@intone/pitch-core';
import type { AnalysisConfig } from './analysis-config.ts';
import type { SampleRing } from './sample-ring.ts';

export interface DetectorStats {
  /** Analysis windows processed. */
  windows: number;
  /** Mean and worst time per window (engine + tracker), in milliseconds. */
  meanMs: number;
  maxMs: number;
}

const SILENT: PitchEstimate = { hz: null, clarity: 0, rms: 0, centreRms: 0 };

/**
 * Reads analysis windows from a SampleRing and turns them into tracked frames.
 * It has no idea whether it runs in a worker or in a Node test: the worker
 * supplies the ring and a callback. Everything in `drain` reuses buffers, so
 * a steady stream of audio allocates nothing.
 */
export class DetectorLoop {
  private readonly engine: PitchEngine;
  private readonly tracker: PitchTracker;
  private readonly window: Float32Array;
  private readonly now: () => number;
  private windowStart = 0;
  private muted = false;
  private windows = 0;
  private totalMs = 0;
  private maxMs = 0;

  constructor(
    private readonly config: AnalysisConfig,
    private readonly ring: SampleRing,
    private readonly onFrame: (frame: TrackedFrame) => void,
    now: () => number = () => performance.now(),
  ) {
    const { windowSize, minHz, maxHz, sampleRate, hopSize, a4 } = config;
    this.engine =
      config.engine === 'yin'
        ? new YinEngine({ windowSize, minHz, maxHz })
        : new MpmEngine({ windowSize, minHz, maxHz });
    this.tracker = new PitchTracker({ sampleRate, hopSize, a4 });
    this.window = new Float32Array(windowSize);
    this.now = now;
  }

  /**
   * While muted the tracker still hears time pass (as silence), so the noise
   * calibration it has already made is kept. Used while a reference tone plays
   * through the speakers, so the tone is never mistaken for the singer.
   */
  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /** Process every complete window waiting in the ring. Returns how many. */
  drain(): number {
    const { sampleRate, windowSize, hopSize } = this.config;
    let processed = 0;
    while (this.ring.peek(this.window)) {
      const started = this.now();
      // The ring may have skipped ahead (a stall), so add what it skipped to keep
      // the time stamp true to the sample clock.
      const start = this.windowStart + this.ring.skipped;
      const estimate = this.muted ? SILENT : this.engine.estimate(this.window, sampleRate);
      const frame = this.tracker.push(estimate, (start + windowSize / 2) / sampleRate);
      if (frame) this.onFrame(frame);
      const elapsed = this.now() - started;
      this.totalMs += elapsed;
      if (elapsed > this.maxMs) this.maxMs = elapsed;
      this.windows++;
      this.ring.advance(hopSize);
      this.windowStart += hopSize;
      processed++;
    }
    return processed;
  }

  stats(): DetectorStats {
    return { windows: this.windows, meanMs: this.windows ? this.totalMs / this.windows : 0, maxMs: this.maxMs };
  }

  /** Samples the ring has overrun by, for diagnostics. */
  get overruns(): number {
    return this.ring.overruns;
  }
}
