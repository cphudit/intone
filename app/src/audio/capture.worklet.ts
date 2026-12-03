/**
 * Runs on the audio rendering thread, so process() must be quick and must not
 * allocate. It only moves samples: detection happens in the worker.
 *
 * Isolated pages: each 128-sample render quantum is appended to a shared ring
 * and a tick (the number 1) is posted to the worker once per hop. No audio
 * travels in a message.
 * Other pages: quanta are gathered into hop-sized chunks that are transferred
 * to the worker. The worker sends each chunk back so it can be reused, so the
 * steady state allocates nothing there either.
 */
import { SampleRing } from './sample-ring.ts';
import type { ToWorklet } from './protocol.ts';

interface CaptureOptions {
  processorOptions: { samples: SharedArrayBuffer | null; capacity: number; hop: number };
}

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly ring: SampleRing | null;
  private readonly hop: number;
  private out: MessagePort | null = null;
  private sinceTick = 0;
  private chunk: Float32Array;
  private filled = 0;
  private readonly spare: Float32Array[] = [];

  constructor(options: CaptureOptions) {
    super();
    const { samples, capacity, hop } = options.processorOptions;
    this.ring = samples ? new SampleRing(samples, capacity) : null;
    this.hop = hop;
    this.chunk = new Float32Array(hop);
    this.port.onmessage = (event: MessageEvent<ToWorklet>) => {
      this.out = event.data.port;
      // The worker hands transferred chunks back for reuse.
      this.out.onmessage = (back: MessageEvent<Float32Array>) => {
        this.spare.push(back.data);
      };
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const quantum = inputs[0]?.[0];
    // No input while the microphone is not connected (or has ended): keep the node alive.
    if (!quantum || !this.out) return true;

    if (this.ring) {
      this.ring.write(quantum);
      this.sinceTick += quantum.length;
      if (this.sinceTick >= this.hop) {
        this.sinceTick -= this.hop;
        this.out.postMessage(1);
      }
      return true;
    }

    let offset = 0;
    while (offset < quantum.length) {
      const take = Math.min(quantum.length - offset, this.hop - this.filled);
      this.chunk.set(quantum.subarray(offset, offset + take), this.filled);
      this.filled += take;
      offset += take;
      if (this.filled === this.hop) {
        this.out.postMessage(this.chunk, [this.chunk.buffer]);
        this.chunk = this.spare.pop() ?? new Float32Array(this.hop);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('intone-capture', CaptureProcessor);
