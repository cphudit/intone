/**
 * The reference tone: a sine with a few soft harmonics, so it is easy to match
 * and does not sound like a test signal. It runs in an AudioContext of its own
 * (created in the tap that plays it), separate from the microphone pipeline, so
 * starting or stopping it never disturbs listening.
 */

/** Relative strength of harmonics 1 to 4. Falls off quickly: warm, not buzzy. */
const HARMONICS = [1, 0.35, 0.12, 0.04];
const LEVEL = 0.18;
const FADE_IN = 0.04;
const FADE_OUT = 0.25;

export class ReferenceTone {
  private ctx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gain: GainNode | null = null;

  get playing(): boolean {
    return this.oscillator !== null;
  }

  /** Start (or retune) the tone. Call from a user gesture. */
  async play(hz: number): Promise<void> {
    if (this.ctx && this.oscillator) {
      this.oscillator.frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.02);
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    await ctx.resume();
    const wave = ctx.createPeriodicWave(new Float32Array(HARMONICS.length + 1), Float32Array.from([0, ...HARMONICS]));
    const oscillator = ctx.createOscillator();
    oscillator.setPeriodicWave(wave);
    oscillator.frequency.value = hz;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + FADE_IN);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    this.oscillator = oscillator;
    this.gain = gain;
  }

  /** Fade out and release the audio device. Safe to call when nothing plays. */
  stop(): void {
    const { ctx, oscillator, gain } = this;
    this.ctx = null;
    this.oscillator = null;
    this.gain = null;
    if (!ctx || !oscillator || !gain) return;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE_OUT);
    oscillator.stop(now + FADE_OUT + 0.02);
    oscillator.onended = () => void ctx.close().catch(() => undefined);
  }
}
