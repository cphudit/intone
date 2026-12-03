/**
 * A critically damped spring: it reaches its target as fast as it can without
 * overshooting. The brief asks for this on the needle (omega 18 rad/s settles
 * in about 250 ms). The closed-form step is exact for any time step, so a long
 * frame after a tab switch cannot make it unstable the way Euler integration would.
 *
 *   x(t) = target + (a + b t) e^(-w t),  a = x0 - target,  b = v0 + w a
 */
export class Spring {
  value = 0;
  private velocity = 0;

  constructor(private readonly omega = 18) {}

  step(target: number, seconds: number): number {
    const a = this.value - target;
    const b = this.velocity + this.omega * a;
    const decay = Math.exp(-this.omega * seconds);
    this.value = target + (a + b * seconds) * decay;
    this.velocity = (b - this.omega * (a + b * seconds)) * decay;
    return this.value;
  }

  /** Jump to a value with no motion, for reduced-motion users or a fresh start. */
  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}
