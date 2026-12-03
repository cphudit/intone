/**
 * When to let go of the microphone by ourselves. A live mic is the most
 * sensitive thing this app holds, so it is released when the singer pauses (a
 * user action, handled by the caller), after a long silence, and when the tab
 * has been out of sight for a while. Time is passed in, so this is testable
 * without timers.
 */
export interface StopPolicyOptions {
  /** No voiced frame for this long. Default 5 minutes. */
  idleMs?: number;
  /** Tab hidden for this long. Default 30 seconds. */
  hiddenMs?: number;
}

export type StopReason = 'idle' | 'hidden';

export class StopPolicy {
  private readonly idleMs: number;
  private readonly hiddenMs: number;
  private lastVoiced = 0;
  private hiddenSince: number | null = null;

  constructor(options: StopPolicyOptions = {}) {
    this.idleMs = options.idleMs ?? 5 * 60_000;
    this.hiddenMs = options.hiddenMs ?? 30_000;
  }

  /** Begin counting. `hidden` is true if the tab is not visible right now. */
  start(now: number, hidden: boolean): void {
    this.lastVoiced = now;
    this.hiddenSince = hidden ? now : null;
  }

  voiced(now: number): void {
    this.lastVoiced = now;
  }

  visibilityChanged(now: number, hidden: boolean): void {
    this.hiddenSince = hidden ? (this.hiddenSince ?? now) : null;
  }

  /** The reason to stop now, or null. */
  due(now: number): StopReason | null {
    if (this.hiddenSince !== null && now - this.hiddenSince >= this.hiddenMs) return 'hidden';
    if (now - this.lastVoiced >= this.idleMs) return 'idle';
    return null;
  }
}
