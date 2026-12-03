/**
 * Hosts the detector off the main thread. In the isolated (SharedArrayBuffer)
 * case the worklet only sends a tick per hop and the worker reads the shared
 * ring; otherwise it receives hop-sized chunks and writes them into a private
 * ring of its own, so detection reads the same way either way.
 */
import { DetectorLoop } from './detector-loop.ts';
import { FRAME_RING_CAPACITY, SAMPLE_RING_CAPACITY } from './protocol.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import { FRAME_STRIDE, FrameRing, encodeFrame } from './frame-ring.ts';
import { SampleRing } from './sample-ring.ts';

// lib.dom types `self` as a Window, whose postMessage wants a target origin.
const scope = self as unknown as {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
};

const STATS_INTERVAL_MS = 1000;

let loop: DetectorLoop | null = null;

function start(message: Extract<ToWorker, { type: 'init' }>): void {
  const { config, samples, frames, port } = message;
  const ring = new SampleRing(samples ?? new ArrayBuffer(SampleRing.byteLength(SAMPLE_RING_CAPACITY)), SAMPLE_RING_CAPACITY);
  const frameRing = frames ? new FrameRing(frames, FRAME_RING_CAPACITY) : null;

  const detector = new DetectorLoop(config, ring, (frame) => {
    if (frameRing) {
      frameRing.push(frame);
      return;
    }
    const record = new Float64Array(FRAME_STRIDE);
    encodeFrame(frame, record, 0);
    scope.postMessage({ type: 'frame', record }, [record.buffer]);
  });
  loop = detector;

  let lastStats = performance.now();
  const run = (): void => {
    detector.drain();
    const now = performance.now();
    if (now - lastStats >= STATS_INTERVAL_MS) {
      lastStats = now;
      scope.postMessage({ type: 'stats', stats: detector.stats(), overruns: detector.overruns });
    }
  };

  port.onmessage = (event: MessageEvent<number | Float32Array>) => {
    const data = event.data;
    if (typeof data !== 'number') {
      ring.write(data);
      // Give the chunk back to the worklet for reuse.
      port.postMessage(data, [data.buffer]);
    }
    run();
  };
  scope.postMessage({ type: 'ready' });
}

scope.onmessage = (event) => {
  try {
    const message = event.data;
    if (message.type === 'init') start(message);
    else loop?.setMuted(message.muted);
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
