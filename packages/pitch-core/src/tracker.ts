import type { PitchEstimate } from './engine.ts';
import { DEFAULT_A4, hzToMidi, midiToHz } from './note.ts';
import { OneEuroFilter } from './one-euro.ts';

export interface TrackerOptions {
  sampleRate: number;
  /** Samples between successive analysis frames. */
  hopSize: number;
  /** Reference pitch of A4 in Hz. Default 440. */
  a4?: number;
  /** Minimum clarity for a frame to be shown. Default 0.80. */
  displayClarity?: number;
  /** Minimum clarity for a frame to count towards the score. Default 0.90. */
  scoringClarity?: number;
  /** Seconds of background noise measured before the level gate is set. Default 1. */
  calibrationSeconds?: number;
  /** The gate sits this far above the measured noise floor. Default 10 dB. */
  gateMarginDb?: number;
  /** Absolute floor for the gate (linear rms), whatever the noise floor. Default 0.001 (-60 dBFS). */
  minLevel?: number;
  /** An octave jump that does not last this long is folded back. Default 60 ms. */
  octaveGuardMs?: number;
  /** How far from an exact octave a jump may be and still count as one. Default 100 cents. */
  octaveToleranceCents?: number;
  /** The note label only moves once the pitch is this far from the held note... Default 60 cents. */
  hysteresisCents?: number;
  /** ...for at least this long. Default 50 ms. */
  hysteresisMs?: number;
  /** The first part of every voiced segment is flagged as the attack. Default 80 ms. */
  attackMs?: number;
  /** Silence this long ends a voiced segment. Default 50 ms. */
  segmentGapMs?: number;
  /** One-Euro settings for the display pitch (cents domain). */
  smoothing?: { minCutoff?: number; beta?: number; derivativeCutoff?: number };
}

/** One analysed moment, delayed by two hops (see PitchTracker). */
export interface TrackedFrame {
  /** Centre time of the frame, in seconds. */
  time: number;
  /** Loud enough (level gate) and clear enough (display gate) to show. */
  voiced: boolean;
  /** voiced, clear enough for scoring, and past the attack. */
  scorable: boolean;
  /** Within the first `attackMs` of a voiced segment. */
  attack: boolean;
  /** Median-filtered, unsmoothed pitch. What scoring uses. */
  hz: number | null;
  midi: number | null;
  /** MIDI note currently shown as the big label (held by hysteresis). */
  note: number | null;
  /** Unsmoothed cents from `note`. Can reach about +-hysteresisCents before the label moves. */
  cents: number | null;
  /** One-Euro smoothed MIDI number. For drawing only, never for scoring. */
  displayMidi: number | null;
  clarity: number;
  rms: number;
}

const MEDIAN = 5;
const CENTRE = 2;

/**
 * Turns the raw per-hop estimates of a PitchEngine into what the UI and the
 * scorer consume. Every stage works in the log (MIDI/cents) domain.
 *
 *   level gate + clarity gate
 *     -> octave guard
 *     -> 5-frame median            (the centre frame is emitted: 2 hops of delay)
 *     -> attack tagging, note hysteresis, One-Euro smoothing
 *
 * `push` returns the frame two hops behind the one just pushed, or null
 * while the median window fills. It reuses one result object, so it does not
 * allocate. To drain the last two frames of a finite recording, push two
 * silent estimates after the final real one.
 */
export class PitchTracker {
  private readonly a4: number;
  private readonly hopSeconds: number;
  private readonly displayClarity: number;
  private readonly scoringClarity: number;
  private readonly gateMarginLinear: number;
  private readonly minLevel: number;
  private readonly octaveGuardSeconds: number;
  private readonly octaveToleranceSemitones: number;
  private readonly hysteresisSemitones: number;
  private readonly hysteresisSeconds: number;
  private readonly attackSeconds: number;
  private readonly gapSeconds: number;
  private readonly calibrationFrames: number;
  private readonly smoother: OneEuroFilter;

  // Level gate.
  private readonly calibrationRms: Float64Array;
  private frames = 0;
  private gate = Infinity;

  // Octave guard (raw-frame stage).
  private anchorMidi = NaN;
  private pendingMidi = NaN;
  private pendingSince = 0;
  private rawGapSeconds = 0;

  // Median window: ring of the last MEDIAN guarded frames.
  private readonly ringTime = new Float64Array(MEDIAN);
  private readonly ringMidi = new Float64Array(MEDIAN);
  private readonly ringClarity = new Float64Array(MEDIAN);
  private readonly ringRms = new Float64Array(MEDIAN);
  private readonly ringVoiced = new Uint8Array(MEDIAN);
  private readonly scratch = new Float64Array(MEDIAN);
  private pushed = 0;

  // Centre-frame stage.
  private inSegment = false;
  private segmentStart = 0;
  private centreGapSeconds = 0;
  private note = NaN;
  private candidateNote = NaN;
  private candidateSince = 0;
  private lastCentreTime = NaN;

  private readonly result: TrackedFrame = {
    time: 0,
    voiced: false,
    scorable: false,
    attack: false,
    hz: null,
    midi: null,
    note: null,
    cents: null,
    displayMidi: null,
    clarity: 0,
    rms: 0,
  };

  constructor(options: TrackerOptions) {
    const { sampleRate, hopSize } = options;
    this.a4 = options.a4 ?? DEFAULT_A4;
    this.hopSeconds = hopSize / sampleRate;
    this.displayClarity = options.displayClarity ?? 0.8;
    this.scoringClarity = options.scoringClarity ?? 0.9;
    this.gateMarginLinear = 10 ** ((options.gateMarginDb ?? 10) / 20);
    this.minLevel = options.minLevel ?? 0.001;
    this.octaveGuardSeconds = (options.octaveGuardMs ?? 60) / 1000;
    this.octaveToleranceSemitones = (options.octaveToleranceCents ?? 100) / 100;
    this.hysteresisSemitones = (options.hysteresisCents ?? 60) / 100;
    this.hysteresisSeconds = (options.hysteresisMs ?? 50) / 1000;
    this.attackSeconds = (options.attackMs ?? 80) / 1000;
    this.gapSeconds = (options.segmentGapMs ?? 50) / 1000;
    this.calibrationFrames = Math.max(1, Math.ceil(((options.calibrationSeconds ?? 1) * sampleRate) / hopSize));
    this.calibrationRms = new Float64Array(this.calibrationFrames);
    this.smoother = new OneEuroFilter(
      options.smoothing?.minCutoff ?? 1.5,
      options.smoothing?.beta ?? 0.01,
      options.smoothing?.derivativeCutoff ?? 1,
    );
  }

  /** Forget everything, including the noise-floor calibration. */
  reset(): void {
    this.frames = 0;
    this.gate = Infinity;
    this.anchorMidi = NaN;
    this.pendingMidi = NaN;
    this.rawGapSeconds = 0;
    this.pushed = 0;
    this.inSegment = false;
    this.centreGapSeconds = 0;
    this.note = NaN;
    this.candidateNote = NaN;
    this.lastCentreTime = NaN;
    this.smoother.reset();
  }

  /** The level gate in linear rms, or Infinity while still calibrating. */
  get levelGate(): number {
    return this.gate;
  }

  /**
   * @param estimate raw engine output for one frame
   * @param time centre time of that frame in seconds
   */
  push(estimate: PitchEstimate, time: number): TrackedFrame | null {
    const rms = estimate.rms;
    // The gate looks at the middle of the window, so that a window that merely
    // overlaps the edge of a note is not let through (see PitchEstimate.centreRms).
    const level = estimate.centreRms;

    // 1. Level gate. The first calibrationFrames frames only listen.
    if (this.frames < this.calibrationFrames) {
      this.calibrationRms[this.frames] = level;
      this.frames++;
      if (this.frames === this.calibrationFrames) this.finishCalibration();
    }
    const loudEnough = level >= this.gate;
    const voiced =
      loudEnough && estimate.hz !== null && estimate.hz > 0 && estimate.clarity >= this.displayClarity;

    // 2. Octave guard, on the raw frame.
    let midi = NaN;
    if (voiced) {
      midi = this.guardOctave(hzToMidi(estimate.hz!, this.a4), time);
      this.rawGapSeconds = 0;
    } else {
      this.rawGapSeconds += this.hopSeconds;
      if (this.rawGapSeconds >= this.gapSeconds) {
        this.anchorMidi = NaN;
        this.pendingMidi = NaN;
      }
    }

    // 3. Median window.
    const slot = this.pushed % MEDIAN;
    this.ringTime[slot] = time;
    this.ringMidi[slot] = midi;
    this.ringClarity[slot] = estimate.clarity;
    this.ringRms[slot] = rms;
    this.ringVoiced[slot] = voiced ? 1 : 0;
    this.pushed++;
    if (this.pushed <= CENTRE) return null;
    return this.emitCentre();
  }

  /**
   * Noise floor = median centre level over the calibration period (robust
   * against a singer who starts a little early), then + the margin.
   */
  private finishCalibration(): void {
    const sorted = this.calibrationRms;
    sorted.sort();
    const noise = sorted[sorted.length >> 1]!;
    this.gate = Math.max(noise * this.gateMarginLinear, this.minLevel);
  }

  /**
   * A jump of about an octave away from the running pitch is almost always
   * the detector locking onto a harmonic or sub-harmonic. Fold it back by the
   * octave until it has lasted octaveGuardMs, then believe it. A singer's
   * real octave leap therefore appears after at most one guard period.
   */
  private guardOctave(midi: number, time: number): number {
    if (Number.isNaN(this.anchorMidi)) {
      this.anchorMidi = midi;
      return midi;
    }
    const jump = midi - this.anchorMidi;
    const octaves = Math.round(jump / 12);
    const isOctaveJump =
      octaves !== 0 && Math.abs(octaves) <= 2 && Math.abs(jump - 12 * octaves) <= this.octaveToleranceSemitones;
    if (!isOctaveJump) {
      this.pendingMidi = NaN;
      this.anchorMidi = midi;
      return midi;
    }
    if (Number.isNaN(this.pendingMidi) || Math.abs(midi - this.pendingMidi) > this.octaveToleranceSemitones) {
      this.pendingMidi = midi;
      this.pendingSince = time;
    }
    if (time - this.pendingSince >= this.octaveGuardSeconds - 1e-9) {
      this.pendingMidi = NaN;
      this.anchorMidi = midi;
      return midi;
    }
    const folded = midi - 12 * octaves;
    this.anchorMidi = folded;
    return folded;
  }

  private emitCentre(): TrackedFrame {
    const out = this.result;
    const centreIndex = this.pushed - 1 - CENTRE;
    const slot = centreIndex % MEDIAN;
    const time = this.ringTime[slot]!;
    const clarity = this.ringClarity[slot]!;
    out.time = time;
    out.clarity = clarity;
    out.rms = this.ringRms[slot]!;

    if (this.ringVoiced[slot] === 0) {
      this.centreGapSeconds += Number.isNaN(this.lastCentreTime) ? this.hopSeconds : time - this.lastCentreTime;
      this.lastCentreTime = time;
      if (this.centreGapSeconds >= this.gapSeconds) {
        this.inSegment = false;
        this.note = NaN;
        this.candidateNote = NaN;
      }
      out.voiced = false;
      out.scorable = false;
      out.attack = false;
      out.hz = null;
      out.midi = null;
      out.note = null;
      out.cents = null;
      out.displayMidi = null;
      return out;
    }
    this.centreGapSeconds = 0;
    this.lastCentreTime = time;

    const midi = this.medianOfWindow(centreIndex);
    if (!this.inSegment) {
      this.inSegment = true;
      this.segmentStart = time;
      this.smoother.reset();
      this.note = NaN;
      this.candidateNote = NaN;
    }
    const attack = time - this.segmentStart < this.attackSeconds - 1e-9;

    this.updateNote(midi, time);
    out.voiced = true;
    out.attack = attack;
    out.scorable = !attack && clarity >= this.scoringClarity;
    out.midi = midi;
    out.hz = midiToHz(midi, this.a4);
    out.note = this.note;
    out.cents = 100 * (midi - this.note);
    out.displayMidi = this.smoother.filter(100 * midi, this.hopSeconds) / 100;
    return out;
  }

  /** Median of the voiced guarded values in the (up to) 5 frames around the centre. */
  private medianOfWindow(centreIndex: number): number {
    const values = this.scratch;
    let n = 0;
    const first = Math.max(0, centreIndex - CENTRE);
    const last = Math.min(this.pushed - 1, centreIndex + CENTRE);
    for (let i = first; i <= last; i++) {
      const s = i % MEDIAN;
      if (this.ringVoiced[s] === 0) continue;
      // Insertion sort: at most five elements, and allocation-free.
      const v = this.ringMidi[s]!;
      let j = n++;
      while (j > 0 && values[j - 1]! > v) {
        values[j] = values[j - 1]!;
        j--;
      }
      values[j] = v;
    }
    const mid = n >> 1;
    return n % 2 === 1 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
  }

  /**
   * Note hysteresis. The label stays put until the pitch is more than
   * hysteresisCents from it and has stayed there for hysteresisMs. Without
   * this the label flickers whenever a singer sits near a note boundary.
   */
  private updateNote(midi: number, time: number): void {
    if (Number.isNaN(this.note)) {
      this.note = Math.round(midi);
      this.candidateNote = NaN;
      return;
    }
    if (Math.abs(midi - this.note) <= this.hysteresisSemitones) {
      this.candidateNote = NaN;
      return;
    }
    const target = Math.round(midi);
    if (target === this.note) {
      this.candidateNote = NaN;
      return;
    }
    if (target !== this.candidateNote) {
      this.candidateNote = target;
      this.candidateSince = time;
    }
    if (time - this.candidateSince >= this.hysteresisSeconds - 1e-9) {
      this.note = target;
      this.candidateNote = NaN;
    }
  }
}
