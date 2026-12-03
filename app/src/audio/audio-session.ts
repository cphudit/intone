/**
 * The audio pipeline, from the tap on "Start" to a stream of analysed frames:
 *
 *   getUserMedia (processing off) -> MediaStreamSource -> capture worklet
 *       -> shared ring -> detector worker -> frame ring -> drainFrames()
 *
 * One AudioSession owns the microphone, the AudioContext, the worklet node and
 * the worker. `stop` releases all of them; there is no half-paused state, so
 * a stopped session holds no microphone and no CPU.
 */
import captureWorkletUrl from './capture.worklet.ts?worker&url';
import detectorWorkerUrl from './detector.worker.ts?worker&url';
import { analysisConfigFor, LOW_SAMPLE_RATE } from './analysis-config.ts';
import type { AnalysisConfig } from './analysis-config.ts';
import { AUDIO_CONSTRAINTS, describeMicError, ignoredProcessing, rememberDeviceId, rememberedDeviceId } from './devices.ts';
import type { MicProblem } from './devices.ts';
import type { DetectorStats } from './detector-loop.ts';
import { FRAME_STRIDE, FrameRing } from './frame-ring.ts';
import { FRAME_RING_CAPACITY } from './protocol.ts';
import type { FromWorker, ToWorker, ToWorklet } from './protocol.ts';
import { SampleRing } from './sample-ring.ts';
import { StopPolicy } from './stop-policy.ts';
import { trustedScriptUrl } from './trusted-url.ts';
import { t } from '../i18n/index.ts';
import type { MessageKey } from '../i18n/index.ts';

export type SessionStatus = 'idle' | 'starting' | 'running' | 'stopped' | 'error';
/** Why the session stopped. 'user' is the Pause button; the rest are the session's own doing. */
export type StopCause = 'user' | 'idle' | 'hidden' | 'device-lost';

export interface SessionError {
  problem: MicProblem | 'engine';
  message: string;
}

export interface SessionWarning {
  code: 'processing-ignored' | 'low-sample-rate';
  message: string;
}

export interface SessionState {
  status: SessionStatus;
  error: SessionError | null;
  stopCause: StopCause | null;
  sampleRate: number | null;
  windowSize: number | null;
  /** AudioContext baseLatency + outputLatency, in milliseconds. */
  latencyMs: number | null;
  deviceLabel: string | null;
  warnings: SessionWarning[];
  /** True when audio moves through SharedArrayBuffer rather than messages. */
  sharedTransport: boolean;
  detector: (DetectorStats & { overruns: number }) | null;
}

const INITIAL: SessionState = {
  status: 'idle',
  error: null,
  stopCause: null,
  sampleRate: null,
  windowSize: null,
  latencyMs: null,
  deviceLabel: null,
  warnings: [],
  sharedTransport: false,
  detector: null,
};

const STOP_MESSAGES: Record<StopCause, MessageKey> = {
  user: 'stop.user',
  idle: 'stop.idle',
  hidden: 'stop.hidden',
  'device-lost': 'stop.deviceLost',
};
export const stopMessage = (cause: StopCause): string => t(STOP_MESSAGES[cause]);

/** The parts that depend on the sample rate; rebuilt when the rate changes. */
interface Pipeline {
  config: AnalysisConfig;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  silent: GainNode;
  worker: Worker;
  frames: FrameRing;
}

export interface SessionOptions {
  engine?: 'mpm' | 'yin';
  a4?: number;
  minHz?: number;
  maxHz?: number;
}

export class AudioSession {
  private state: SessionState = INITIAL;
  private readonly listeners = new Set<() => void>();
  private readonly scratch = new Float64Array(FRAME_STRIDE);
  private readonly policy = new StopPolicy();
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private pipeline: Pipeline | null = null;
  private lifetime: AbortController | null = null;
  private timer: number | null = null;
  private seenVoiced = 0;
  private held = false;
  /** Bumped by every start and stop, so a start that was overtaken can tell. */
  private generation = 0;

  constructor(private options: SessionOptions = {}) {}

  getState(): SessionState {
    return this.state;
  }

  /** The live microphone stream, for a recording. Null when the microphone is off. */
  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Call this directly from the tap handler. The AudioContext is created
   * before anything is awaited, because iOS Safari only lets a context run
   * if it was created or resumed inside the gesture.
   */
  async start(): Promise<void> {
    if (this.state.status === 'starting' || this.state.status === 'running') return;
    const generation = ++this.generation;
    this.update({ ...INITIAL, status: 'starting' });

    if (!navigator.mediaDevices?.getUserMedia) {
      const insecure = !window.isSecureContext;
      this.fail(generation, describeMicError({ name: insecure ? 'SecurityError' : 'TypeError' }));
      return;
    }

    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      this.fail(generation, describeMicError({ name: 'TypeError' }));
      return;
    }
    this.ctx = ctx;
    const resumed = ctx.resume();

    let stream: MediaStream;
    try {
      stream = await this.openStream();
      await resumed;
    } catch (error) {
      this.fail(generation, describeMicError(error));
      return;
    }
    if (generation !== this.generation) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    this.stream = stream;

    try {
      await ctx.audioWorklet.addModule(trustedScriptUrl(captureWorkletUrl));
      if (generation !== this.generation) return;
      this.watch(ctx, stream);
      this.pipeline = this.buildPipeline(ctx, stream);
    } catch (error) {
      console.error(error);
      this.fail(generation, { problem: 'engine', message: t('mic.error.engine') });
      return;
    }

    const track = stream.getAudioTracks()[0]!;
    const settings = track.getSettings();
    const warnings: SessionWarning[] = [];
    const ignored = ignoredProcessing(settings);
    if (ignored.length > 0) {
      warnings.push({
        code: 'processing-ignored',
        message: t('warning.processing', { stages: ignored.join(', ') }),
      });
    }
    rememberDeviceId(settings.deviceId ?? null);
    this.update({
      status: 'running',
      deviceLabel: track.label || null,
      warnings: [...warnings, ...this.rateWarnings(ctx.sampleRate)],
    });
  }

  /** Release the microphone and everything built on it. Safe to call at any time. */
  stop(cause: StopCause = 'user'): void {
    this.generation++;
    this.teardown();
    this.update({ ...INITIAL, status: 'stopped', stopCause: cause });
  }

  /**
   * Change detector settings (for example A4). A running pipeline is rebuilt so
   * the new value takes effect at once; the microphone stays open.
   */
  updateOptions(options: SessionOptions): void {
    this.options = { ...this.options, ...options };
    const { ctx, stream } = this;
    if (ctx && stream && this.pipeline) {
      this.teardownPipeline();
      this.pipeline = this.buildPipeline(ctx, stream);
    }
  }

  /**
   * Hold detection while a reference tone plays through the speakers, so the
   * tone is not read as the singer's voice. The noise calibration is kept.
   */
  holdDetection(held: boolean): void {
    this.held = held;
    this.pipeline?.worker.postMessage({ type: 'mute', muted: held } satisfies ToWorker);
  }

  /**
   * Hand every frame produced since the last call to `visit`, oldest first.
   * The record is reused between calls (see Field and Flag in frame-ring.ts).
   * Allocation-free, so it can run on every animation frame.
   */
  drainFrames(visit: (record: Float64Array) => void): void {
    const frames = this.pipeline?.frames;
    if (!frames) return;
    while (frames.pop(this.scratch)) visit(this.scratch);
  }

  private async openStream(): Promise<MediaStream> {
    const saved = rememberedDeviceId();
    const ask = (deviceId: string | null) =>
      navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { ...AUDIO_CONSTRAINTS, deviceId: { exact: deviceId } } : AUDIO_CONSTRAINTS,
      });
    try {
      return await ask(saved);
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (saved && (name === 'OverconstrainedError' || name === 'NotFoundError')) {
        // The microphone chosen last time is gone: forget it and use the default.
        rememberDeviceId(null);
        return await ask(null);
      }
      throw error;
    }
  }

  private buildPipeline(ctx: AudioContext, stream: MediaStream): Pipeline {
    const config = analysisConfigFor(ctx.sampleRate, this.options);
    const shared = crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const samples = shared ? new SharedArrayBuffer(SampleRing.byteLength(config.ringCapacity)) : null;
    const framesBuffer = shared
      ? new SharedArrayBuffer(FrameRing.byteLength(FRAME_RING_CAPACITY))
      : new ArrayBuffer(FrameRing.byteLength(FRAME_RING_CAPACITY));
    const frames = new FrameRing(framesBuffer, FRAME_RING_CAPACITY);

    const worker = new Worker(trustedScriptUrl(detectorWorkerUrl), { type: 'module' });
    const channel = new MessageChannel();
    const node = new AudioWorkletNode(ctx, 'intone-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { samples, capacity: config.ringCapacity, hop: config.hopSize },
    });
    node.port.postMessage({ type: 'port', port: channel.port1 } satisfies ToWorklet, [channel.port1]);

    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const message = event.data;
      if (message.type === 'frame') frames.pushRecord(message.record);
      else if (message.type === 'stats') this.update({ detector: { ...message.stats, overruns: message.overruns } });
      else if (message.type === 'error') console.error('detector worker:', message.message);
    };
    worker.postMessage(
      { type: 'init', config, samples: samples, frames: shared ? (framesBuffer as SharedArrayBuffer) : null, port: channel.port2 } satisfies ToWorker,
      [channel.port2],
    );
    if (this.held) worker.postMessage({ type: 'mute', muted: true } satisfies ToWorker);

    // The worklet must be connected towards the destination or some engines do
    // not run it. A zero gain keeps the microphone out of the speakers.
    const source = ctx.createMediaStreamSource(stream);
    const silent = ctx.createGain();
    silent.gain.value = 0;
    source.connect(node);
    node.connect(silent);
    silent.connect(ctx.destination);

    this.update({
      sampleRate: ctx.sampleRate,
      windowSize: config.windowSize,
      latencyMs: ((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000,
      sharedTransport: shared,
      detector: null,
    });
    return { config, source, node, silent, worker, frames };
  }

  private teardownPipeline(): void {
    const pipeline = this.pipeline;
    if (!pipeline) return;
    pipeline.source.disconnect();
    pipeline.node.disconnect();
    pipeline.silent.disconnect();
    pipeline.node.port.close();
    pipeline.worker.terminate();
    this.pipeline = null;
  }

  private teardown(): void {
    this.lifetime?.abort();
    this.lifetime = null;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.teardownPipeline();
    if (this.stream) for (const track of this.stream.getTracks()) track.stop();
    this.stream = null;
    const ctx = this.ctx;
    this.ctx = null;
    // close() is asynchronous and can reject if the context is already closed.
    void ctx?.close().catch(() => undefined);
  }

  /** Listeners and the timer that live as long as the microphone is open. */
  private watch(ctx: AudioContext, stream: MediaStream): void {
    const lifetime = new AbortController();
    this.lifetime = lifetime;
    const { signal } = lifetime;

    this.policy.start(performance.now(), document.hidden);
    this.seenVoiced = 0;

    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => this.stop('device-lost'), { signal });

    document.addEventListener(
      'visibilitychange',
      () => {
        this.policy.visibilityChanged(performance.now(), document.hidden);
        // Nothing is shown while the tab is hidden, so stop the audio thread and
        // the detector with it; the microphone itself is released by the policy.
        if (document.hidden) void ctx.suspend().catch(() => undefined);
        else this.recover(ctx);
      },
      { signal },
    );
    ctx.addEventListener('statechange', () => this.recover(ctx), { signal });
    navigator.mediaDevices.addEventListener('devicechange', () => this.recover(ctx), { signal });

    // One slow timer, only while the microphone is open.
    this.timer = window.setInterval(() => {
      const now = performance.now();
      const voiced = this.pipeline?.frames.voicedCount() ?? 0;
      if (voiced !== this.seenVoiced) {
        this.seenVoiced = voiced;
        this.policy.voiced(now);
      }
      const reason = this.policy.due(now);
      if (reason) this.stop(reason);
    }, 1000);
  }

  /**
   * After the tab returns, the device changes or the context is interrupted:
   * restart a suspended context (iOS), and rebuild the detector if the context
   * now runs at another sample rate (iOS after headphones connect).
   */
  private recover(ctx: AudioContext): void {
    // A hidden tab stays suspended; coming back to it calls this again.
    if (ctx !== this.ctx || document.hidden) return;
    if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') void ctx.resume().catch(() => undefined);
    const stream = this.stream;
    if (stream && this.pipeline && ctx.sampleRate !== this.pipeline.config.sampleRate) {
      this.teardownPipeline();
      this.pipeline = this.buildPipeline(ctx, stream);
      this.update({ warnings: this.rateWarnings(ctx.sampleRate) });
    }
  }

  private rateWarnings(sampleRate: number): SessionWarning[] {
    if (sampleRate >= LOW_SAMPLE_RATE) return this.state.warnings.filter((w) => w.code !== 'low-sample-rate');
    return [
      ...this.state.warnings.filter((w) => w.code !== 'low-sample-rate'),
      {
        code: 'low-sample-rate',
        message: t('warning.lowRate'),
      },
    ];
  }

  private fail(generation: number, error: SessionError): void {
    if (generation !== this.generation) return;
    this.teardown();
    this.update({ ...INITIAL, status: 'error', error });
  }

  private update(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}
