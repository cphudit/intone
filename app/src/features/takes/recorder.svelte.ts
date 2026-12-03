import type { MessageKey } from '../../i18n/index.ts';
import { tuner } from '../tuner/controller.svelte.ts';
import { addTake, stamp } from './takes-store.ts';

/** A take is cut off here, so one forgotten recording cannot fill the device. */
export const MAX_TAKE_SECONDS = 180;
/** At most this many pitch points: more than the frame rate gives in MAX_TAKE_SECONDS at any supported rate. */
const MAX_POINTS = 24_000;
const PREFERRED_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

/**
 * Records the microphone while it is already open, together with the pitch
 * line, so a take can be played back with the line moving in step. The audio
 * never leaves the device: it goes to IndexedDB and nowhere else.
 */
export class TakeRecorder {
  recording = $state(false);
  seconds = $state(0);
  /** Set when the last take was saved (true), could not be saved (false), or no take was made (null). */
  lastSaved = $state<boolean | null>(null);
  notice = $state<MessageKey | null>(null);

  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private pitch = new Float32Array(0);
  private count = 0;
  private origin = 0;
  private startedAt = 0;
  private timer: number | null = null;
  private savedAt = '';

  /** Call from a tap, while the microphone is on. */
  start(): void {
    const stream = tuner.session.mediaStream;
    this.notice = null;
    if (!stream || typeof MediaRecorder === 'undefined') {
      this.notice = 'takes.unsupported';
      return;
    }
    const mimeType = PREFERRED_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      this.notice = 'takes.unsupported';
      return;
    }
    this.chunks = [];
    this.pitch = new Float32Array(2 * MAX_POINTS);
    this.count = 0;
    // The newest frame is about one analysis window behind the audio the microphone is delivering now.
    const state = tuner.audio;
    const lag = state.windowSize && state.sampleRate ? state.windowSize / state.sampleRate : 0;
    this.origin = tuner.frameClock + lag;
    this.startedAt = performance.now();
    this.savedAt = stamp();
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
    recorder.onstop = () => void this.finish(recorder.mimeType || mimeType || 'audio/webm');
    this.recorder = recorder;
    tuner.takeSink = this.take;
    recorder.start();
    this.recording = true;
    this.seconds = 0;
    this.lastSaved = null;
    this.timer = window.setInterval(() => {
      this.seconds = Math.floor((performance.now() - this.startedAt) / 1000);
      if (this.seconds >= MAX_TAKE_SECONDS) this.stop();
    }, 500);
  }

  /** Stop and keep the take. Also runs by itself when the microphone stops. */
  stop(): void {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  private readonly take = (time: number, displayMidi: number): void => {
    const t = time - this.origin;
    if (t < 0 || this.count >= MAX_POINTS) return;
    this.pitch[2 * this.count] = t;
    this.pitch[2 * this.count + 1] = displayMidi;
    this.count++;
  };

  private async finish(mime: string): Promise<void> {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    tuner.takeSink = null;
    this.recording = false;
    this.recorder = null;
    const durationMs = Math.round(performance.now() - this.startedAt);
    if (this.chunks.length === 0 || this.count === 0) {
      this.lastSaved = null;
      return;
    }
    try {
      await addTake({ savedAt: this.savedAt, durationMs, mime, audio: new Blob(this.chunks, { type: mime }), pitch: this.pitch.slice(0, 2 * this.count) });
      this.lastSaved = true;
    } catch {
      this.lastSaved = false;
    }
    this.chunks = [];
    this.pitch = new Float32Array(0);
  }
}

export const recorder = new TakeRecorder();
