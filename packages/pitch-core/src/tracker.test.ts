import { describe, expect, it } from 'vitest';
import { midiToHz } from './note.ts';
import { PitchTracker } from './tracker.ts';
import type { TrackedFrame, TrackerOptions } from './tracker.ts';

const sampleRate = 48000;
const hop = 512;
const dt = hop / sampleRate; // 10.67 ms
const CALIBRATION_FRAMES = Math.ceil(sampleRate / hop); // 94

interface Raw {
  hz: number | null;
  clarity: number;
  rms: number;
  centreRms: number;
}

const quiet = (n: number, rms = 0.002): Raw[] =>
  Array.from({ length: n }, () => ({ hz: null, clarity: 0, rms, centreRms: rms }));
const sung = (midi: number | ((i: number) => number), n: number, clarity = 0.97, rms = 0.1): Raw[] =>
  Array.from({ length: n }, (_, i) => ({
    hz: midiToHz(typeof midi === 'function' ? midi(i) : midi),
    clarity,
    rms,
    centreRms: rms,
  }));

/** Feed raw frames, then two silent ones to drain the median delay. */
function run(frames: Raw[], options: Partial<TrackerOptions> = {}): TrackedFrame[] {
  const tracker = new PitchTracker({ sampleRate, hopSize: hop, ...options });
  const out: TrackedFrame[] = [];
  const all = [...frames, ...quiet(2, 0)];
  all.forEach((raw, i) => {
    const frame = tracker.push(raw, i * dt);
    if (frame) out.push({ ...frame });
  });
  return out;
}

/** Output frames that correspond to input frames [from, to). */
const slice = (out: TrackedFrame[], from: number, to: number) => out.slice(from, to);

describe('PitchTracker level gate', () => {
  it('shows nothing while calibrating, then shows loud frames', () => {
    const out = run([...quiet(CALIBRATION_FRAMES), ...sung(60, 20)]);
    expect(out.slice(0, CALIBRATION_FRAMES).every((f) => !f.voiced)).toBe(true);
    expect(out.slice(CALIBRATION_FRAMES + 3, CALIBRATION_FRAMES + 18).every((f) => f.voiced)).toBe(true);
  });

  it('sets the gate 10 dB above the measured noise floor', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    quiet(CALIBRATION_FRAMES, 0.01).forEach((raw, i) => tracker.push(raw, i * dt));
    expect(tracker.levelGate).toBeCloseTo(0.01 * 10 ** 0.5, 6);
  });

  it('rejects frames below the gate even when the engine is confident', () => {
    // Noise floor 0.01 -> gate 0.0316. A 0.02 frame is room noise, 0.1 is singing.
    const out = run([...quiet(CALIBRATION_FRAMES, 0.01), ...sung(60, 10, 0.97, 0.02), ...sung(60, 10, 0.97, 0.1)]);
    expect(out.slice(CALIBRATION_FRAMES + 1, CALIBRATION_FRAMES + 8).every((f) => !f.voiced)).toBe(true);
    expect(out.slice(CALIBRATION_FRAMES + 13, CALIBRATION_FRAMES + 18).every((f) => f.voiced)).toBe(true);
  });

  it('never lets the gate fall under the absolute minimum, even after digital silence', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    quiet(CALIBRATION_FRAMES, 0).forEach((raw, i) => tracker.push(raw, i * dt));
    expect(tracker.levelGate).toBe(0.001);
  });

  it('is robust to a singer who starts early (median, not mean)', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    const early = [...quiet(60, 0.002), ...sung(60, 34, 0.97, 0.2)];
    early.forEach((raw, i) => tracker.push(raw, i * dt));
    expect(tracker.levelGate).toBeLessThan(0.01);
  });
});

describe('PitchTracker clarity gates', () => {
  const prefix = quiet(CALIBRATION_FRAMES);

  it('shows 0.85 but does not score it; scores 0.95 after the attack', () => {
    const out = run([...prefix, ...sung(60, 30, 0.85)]);
    const steady = slice(out, CALIBRATION_FRAMES + 15, CALIBRATION_FRAMES + 25);
    expect(steady.every((f) => f.voiced && !f.scorable)).toBe(true);

    const out2 = run([...prefix, ...sung(60, 30, 0.95)]);
    const steady2 = slice(out2, CALIBRATION_FRAMES + 15, CALIBRATION_FRAMES + 25);
    expect(steady2.every((f) => f.voiced && f.scorable)).toBe(true);
  });

  it('shows nothing below 0.80', () => {
    const out = run([...prefix, ...sung(60, 30, 0.7)]);
    expect(out.slice(CALIBRATION_FRAMES).every((f) => !f.voiced)).toBe(true);
  });

  it('gives no pitch for an unvoiced frame', () => {
    const out = run([...prefix, ...sung(60, 5, 0.5)]);
    const f = out[CALIBRATION_FRAMES + 2]!;
    expect(f.hz).toBeNull();
    expect(f.note).toBeNull();
    expect(f.cents).toBeNull();
  });
});

describe('PitchTracker timing', () => {
  it('returns null twice, then the frame two hops behind', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    expect(tracker.push({ hz: null, clarity: 0, rms: 0, centreRms: 0 }, 0)).toBeNull();
    expect(tracker.push({ hz: null, clarity: 0, rms: 0, centreRms: 0 }, dt)).toBeNull();
    const first = tracker.push({ hz: null, clarity: 0, rms: 0, centreRms: 0 }, 2 * dt);
    expect(first?.time).toBeCloseTo(0, 12);
  });

  it('reuses one result object (allocation-free)', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    const raw = { hz: null, clarity: 0, rms: 0, centreRms: 0 };
    tracker.push(raw, 0);
    tracker.push(raw, dt);
    const a = tracker.push(raw, 2 * dt);
    const b = tracker.push(raw, 3 * dt);
    expect(a).toBe(b);
  });
});

describe('PitchTracker median filter', () => {
  const prefix = quiet(CALIBRATION_FRAMES);

  it('removes a single-frame spike of 300 cents', () => {
    const out = run([...prefix, ...sung((i) => (i === 15 ? 63 : 60), 30)]);
    for (const f of slice(out, CALIBRATION_FRAMES + 3, CALIBRATION_FRAMES + 28)) {
      expect(Math.abs(f.midi! - 60)).toBeLessThan(0.01);
    }
  });

  it('does not flatten a 6 Hz vibrato of +-50 cents', () => {
    const vibrato = (i: number) => 60 + 0.5 * Math.sin(2 * Math.PI * 6 * i * dt);
    const out = run([...prefix, ...sung(vibrato, 120)]);
    const steady = slice(out, CALIBRATION_FRAMES + 20, CALIBRATION_FRAMES + 110);
    const peak = Math.max(...steady.map((f) => f.midi! - 60));
    // A 5-frame (53 ms) median is a mild low-pass at 6 Hz; the swing must survive.
    expect(peak).toBeGreaterThan(0.43);
  });

  it('reports unsmoothed midi that tracks the input exactly on a steady note', () => {
    const out = run([...prefix, ...sung(64.2, 30)]);
    expect(out[CALIBRATION_FRAMES + 15]!.midi).toBeCloseTo(64.2, 9);
  });
});

describe('PitchTracker octave guard', () => {
  const prefix = quiet(CALIBRATION_FRAMES);
  const A4 = 69;

  it('folds back an octave error shorter than 60 ms', () => {
    // 5 frames = 53 ms of A5 inside a sustained A4: beyond what the median can remove.
    const out = run([...prefix, ...sung(A4, 20), ...sung(A4 + 12, 5), ...sung(A4, 20)]);
    for (const f of slice(out, CALIBRATION_FRAMES + 3, CALIBRATION_FRAMES + 40)) {
      expect(Math.abs(f.midi! - A4)).toBeLessThan(0.01);
    }
  });

  it('folds back a downward octave error too', () => {
    const out = run([...prefix, ...sung(A4, 20), ...sung(A4 - 12, 4), ...sung(A4, 20)]);
    for (const f of slice(out, CALIBRATION_FRAMES + 3, CALIBRATION_FRAMES + 40)) {
      expect(Math.abs(f.midi! - A4)).toBeLessThan(0.01);
    }
  });

  it('accepts a sustained octave leap after the guard period', () => {
    const out = run([...prefix, ...sung(A4, 20), ...sung(A4 + 12, 30)]);
    const after = out.slice(CALIBRATION_FRAMES + 20, CALIBRATION_FRAMES + 50);
    expect(Math.abs(after[after.length - 1]!.midi! - (A4 + 12))).toBeLessThan(0.01);
    // It is held for a while first (this is the price of the guard)...
    expect(Math.abs(after[2]!.midi! - A4)).toBeLessThan(0.01);
    // ...but not longer than ~60 ms plus the 2-hop median delay.
    const firstOnNewOctave = after.findIndex((f) => Math.abs(f.midi! - (A4 + 12)) < 0.01);
    expect(firstOnNewOctave).toBeLessThanOrEqual(Math.ceil(0.06 / dt) + 2);
  });

  it('does not guard an octave leap that follows a rest', () => {
    const out = run([...prefix, ...sung(A4, 20), ...quiet(10, 0), ...sung(A4 + 12, 20)]);
    const start = CALIBRATION_FRAMES + 30;
    expect(Math.abs(out[start + 2]!.midi! - (A4 + 12))).toBeLessThan(0.01);
  });

  it('leaves non-octave jumps alone', () => {
    const out = run([...prefix, ...sung(A4, 20), ...sung(A4 + 7, 20)]);
    expect(Math.abs(out[CALIBRATION_FRAMES + 20 + 5]!.midi! - (A4 + 7))).toBeLessThan(0.01);
  });
});

describe('PitchTracker note hysteresis', () => {
  const prefix = quiet(CALIBRATION_FRAMES);
  const C4 = 60;

  it('holds the label for a 65-cent excursion shorter than 50 ms', () => {
    const out = run([...prefix, ...sung(C4, 20), ...sung(C4 + 0.65, 3), ...sung(C4, 20)]);
    expect(out.slice(CALIBRATION_FRAMES, CALIBRATION_FRAMES + 43).every((f) => !f.voiced || f.note === C4)).toBe(true);
  });

  it('moves the label after a sustained excursion beyond 60 cents', () => {
    const out = run([...prefix, ...sung(C4, 20), ...sung(C4 + 0.65, 20)]);
    const last = out[CALIBRATION_FRAMES + 38]!;
    expect(last.note).toBe(C4 + 1);
    expect(last.cents).toBeCloseTo(-35, 4);
  });

  it('keeps the label at 55 cents sharp however long it lasts', () => {
    const out = run([...prefix, ...sung(C4, 20), ...sung(C4 + 0.55, 60)]);
    expect(out.slice(CALIBRATION_FRAMES, CALIBRATION_FRAMES + 78).every((f) => !f.voiced || f.note === C4)).toBe(true);
    expect(out[CALIBRATION_FRAMES + 60]!.cents).toBeCloseTo(55, 4);
  });

  it('starts a fresh label for every voiced segment', () => {
    const out = run([...prefix, ...sung(C4, 20), ...quiet(10, 0), ...sung(C4 + 2, 20)]);
    expect(out[CALIBRATION_FRAMES + 35]!.note).toBe(C4 + 2);
  });
});

describe('PitchTracker attack tagging', () => {
  it('flags the first 80 ms of a voiced segment and nothing else', () => {
    const out = run([...quiet(CALIBRATION_FRAMES), ...sung(60, 40)]);
    const voiced = out.filter((f) => f.voiced);
    const attack = voiced.filter((f) => f.attack);
    expect(attack.length).toBe(Math.ceil(0.08 / dt - 1e-6));
    expect(attack.every((f) => !f.scorable)).toBe(true);
    expect(voiced.slice(0, attack.length).every((f) => f.attack)).toBe(true);
    expect(voiced.slice(attack.length).every((f) => !f.attack && f.scorable)).toBe(true);
  });

  it('starts a new attack after a rest', () => {
    const out = run([...quiet(CALIBRATION_FRAMES), ...sung(60, 30), ...quiet(10, 0), ...sung(62, 30)]);
    expect(out[CALIBRATION_FRAMES + 40 + 2]!.attack).toBe(true);
    expect(out[CALIBRATION_FRAMES + 40 + 20]!.attack).toBe(false);
  });
});

describe('PitchTracker display smoothing', () => {
  it('smooths displayMidi without touching the scoring pitch', () => {
    let seed = 99;
    const jitter = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 0xffffffff - 0.5) * 0.3; // +-15 cents
    };
    const noise = Array.from({ length: 200 }, jitter);
    const out = run([...quiet(CALIBRATION_FRAMES), ...sung((i) => 60 + noise[i]!, 200)]);
    const steady = out.slice(CALIBRATION_FRAMES + 50, CALIBRATION_FRAMES + 190);
    const spread = (xs: number[]) => Math.sqrt(xs.reduce((s, x) => s + (x - 60) ** 2, 0) / xs.length);
    expect(spread(steady.map((f) => f.displayMidi!))).toBeLessThan(0.6 * spread(steady.map((f) => f.midi!)));
  });
});

describe('PitchTracker A4 setting', () => {
  it('measures against the configured A4', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop, a4: 415 });
    const raw = { hz: 415, clarity: 0.97, rms: 0.1, centreRms: 0.1 };
    let last: TrackedFrame | null = null;
    quiet(CALIBRATION_FRAMES).forEach((q, i) => tracker.push(q, i * dt));
    for (let i = 0; i < 30; i++) last = tracker.push(raw, (CALIBRATION_FRAMES + i) * dt);
    expect(last!.note).toBe(69);
    expect(last!.cents).toBeCloseTo(0, 6);
  });
});

describe('PitchTracker centre-level gate', () => {
  it('ignores a frame that is loud overall but silent in the middle', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    quiet(CALIBRATION_FRAMES).forEach((q, i) => tracker.push(q, i * dt));
    // A window that only overlaps the edge of a note: loud rms, silent centre.
    const edge = { hz: midiToHz(60), clarity: 0.97, rms: 0.1, centreRms: 0 };
    const out: (TrackedFrame | null)[] = [];
    for (let i = 0; i < 10; i++) out.push(tracker.push(edge, (CALIBRATION_FRAMES + i) * dt));
    expect(out.filter((f): f is TrackedFrame => f !== null).every((f) => !f.voiced)).toBe(true);
  });

  it('calibrates on the centre level too', () => {
    const tracker = new PitchTracker({ sampleRate, hopSize: hop });
    for (let i = 0; i < CALIBRATION_FRAMES; i++) tracker.push({ hz: null, clarity: 0, rms: 0.5, centreRms: 0.01 }, i * dt);
    expect(tracker.levelGate).toBeCloseTo(0.01 * 10 ** 0.5, 6);
  });
});
