import type { AnalysisConfig } from './analysis-config.ts';
import type { DetectorStats } from './detector-loop.ts';

/** Frames kept in the result ring: about 2.8 s at 90 frames/s, far more than a render frame needs. */
export const FRAME_RING_CAPACITY = 256;
/** Samples in the sample ring: 8 analysis windows of 2048, so the worker can stall for ~170 ms. */
export const SAMPLE_RING_CAPACITY = 16384;

/** Main thread to the detector worker. */
export type ToWorker =
  | {
      type: 'init';
      config: AnalysisConfig;
      /** Shared sample ring (isolated pages) or null: chunks then arrive on `port`. */
      samples: SharedArrayBuffer | null;
      /** Shared frame ring or null: frames are then posted back as records. */
      frames: SharedArrayBuffer | null;
      /** Receives ticks (shared ring) or sample chunks (fallback) from the worklet. */
      port: MessagePort;
    }
  | { type: 'mute'; muted: boolean };

/** Detector worker to the main thread. */
export type FromWorker =
  | { type: 'ready' }
  /** Fallback transport only: one frame record (see FrameRing). */
  | { type: 'frame'; record: Float64Array }
  | { type: 'stats'; stats: DetectorStats; overruns: number }
  | { type: 'error'; message: string };

/** Main thread to the capture worklet. */
export interface ToWorklet {
  type: 'port';
  /** The worklet posts ticks or chunks straight to the detector worker through this. */
  port: MessagePort;
}
