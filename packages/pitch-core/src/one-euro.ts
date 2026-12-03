/**
 * One-Euro filter (Casiez, Roussel and Vogel, CHI 2012): a low-pass whose
 * cutoff rises with the signal's speed. Slow drift is smoothed hard, which
 * steadies the needle; fast moves such as vibrato and scoops pass with
 * little lag.
 *
 * Feed it values in a LOG domain (cents or MIDI numbers), never Hz: equal
 * musical intervals must get equal smoothing at every register.
 */
export class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly derivativeCutoff: number;
  private x = 0;
  private dx = 0;
  private primed = false;

  /**
   * @param minCutoff Hz; cutoff when the signal is still. Lower = steadier.
   * @param beta cutoff increase per unit of speed (units of the input per
   *   second). In cents, 0.01 lifts the cutoff by ~19 Hz at vibrato speed.
   * @param derivativeCutoff Hz; smoothing applied to the speed estimate.
   */
  constructor(minCutoff: number, beta: number, derivativeCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.derivativeCutoff = derivativeCutoff;
  }

  reset(): void {
    this.primed = false;
  }

  /** @param dt seconds since the previous sample (must be > 0). */
  filter(value: number, dt: number): number {
    if (!this.primed) {
      this.primed = true;
      this.x = value;
      this.dx = 0;
      return value;
    }
    const speed = (value - this.x) / dt;
    this.dx += smoothingFactor(this.derivativeCutoff, dt) * (speed - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += smoothingFactor(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

function smoothingFactor(cutoffHz: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dt);
}
