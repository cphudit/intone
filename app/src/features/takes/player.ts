/**
 * Plays a recorded take through Web Audio. It decodes the whole take up front,
 * so seeking is exact and the position is the audio clock, not a guess:
 * MediaRecorder files often carry no duration, which makes an <audio> element
 * unreliable to scrub. A take is at most three minutes.
 */
export class TakePlayer {
  private readonly ctx: AudioContext;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private startedAt = 0;
  private offset = 0;
  playing = false;

  /** Create from a tap: iOS Safari only lets an audio context run if it was made in a gesture. */
  constructor() {
    this.ctx = new AudioContext();
  }

  /** Seconds, or 0 before a take is loaded. */
  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  /** Where the take is now, in seconds. */
  get position(): number {
    if (!this.playing) return this.offset;
    return Math.min(this.duration, this.offset + (this.ctx.currentTime - this.startedAt));
  }

  async load(audio: Blob): Promise<void> {
    this.buffer = await this.ctx.decodeAudioData(await audio.arrayBuffer());
    await this.ctx.suspend();
  }

  async play(): Promise<void> {
    if (!this.buffer || this.playing) return;
    if (this.offset >= this.duration - 0.05) this.offset = 0;
    await this.ctx.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.ctx.destination);
    source.onended = () => {
      // Ended on its own (not stopped by pause or seek): rest at the end.
      if (this.source === source) {
        this.offset = this.duration;
        this.playing = false;
        this.source = null;
      }
    };
    this.startedAt = this.ctx.currentTime;
    source.start(0, this.offset);
    this.source = source;
    this.playing = true;
  }

  pause(): void {
    if (!this.playing) return;
    this.offset = this.position;
    this.detach();
    this.playing = false;
  }

  /** Move to `seconds`; keeps playing if it was playing. */
  async seek(seconds: number): Promise<void> {
    const target = Math.min(this.duration, Math.max(0, seconds));
    const wasPlaying = this.playing;
    this.detach();
    this.playing = false;
    this.offset = target;
    if (wasPlaying) await this.play();
  }

  dispose(): void {
    this.detach();
    this.playing = false;
    void this.ctx.close().catch(() => undefined);
  }

  private detach(): void {
    const source = this.source;
    this.source = null;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
  }
}
