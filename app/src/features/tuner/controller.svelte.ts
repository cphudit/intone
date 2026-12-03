import { RangeFinder, midiToHz, noteName, octaveOf } from '@intone/pitch-core';
import { AudioSession } from '../../audio/audio-session.ts';
import { Field, FRAME_STRIDE, Flag } from '../../audio/frame-ring.ts';
import { rememberDeviceId } from '../../audio/devices.ts';
import { loadRange, saveRange } from '../range/range-store.ts';
import type { SavedRange } from '../range/range-store.ts';
import { settings } from '../settings/settings.svelte.ts';
import { announcement } from './advice.ts';
import { TraceHistory } from './history.ts';
import { Spring } from './spring.ts';
import { ReferenceTone } from './tone.ts';
import { FREE_NOW_FRACTION } from './trace-renderer.ts';
import type { TraceRenderer, TraceTarget } from './trace-renderer.ts';

const HISTORY_POINTS = 2048;
/** The last note stays on screen, faded, this long after the voice stops. */
const FADE_SECONDS = 1.5;
/** Screen readers hear a new note or direction at most this often. */
const ANNOUNCE_SECONDS = 1.5;
/** The scroll clock never runs further ahead of the newest frame than this. */
const MAX_LEAD_SECONDS = 0.05;
/** During an exercise the now line sits left of centre, so the next notes of the target line are in view. */
const EXERCISE_NOW_FRACTION = 0.3;

export interface LiveReading {
  /** A note is on screen (maybe faded). */
  hasNote: boolean;
  /** The reading is current, not a fading memory. */
  live: boolean;
  /** Note name without the octave, e.g. "E" or "Do♯". */
  name: string;
  octave: number | null;
  cents: number | null;
  hz: number | null;
  clarity: number;
}

/** Called for every analysed frame, in order. `scorable` frames are clear enough to score and past the attack. */
export type FrameSink = (time: number, midi: number, scorable: boolean) => void;

const EMPTY: LiveReading = { hasNote: false, live: false, name: '—', octave: null, cents: null, hz: null, clarity: 0 };

/**
 * Everything the screens share: the audio session, the trace history, the live
 * reading and the needle, the reference tone and the range test. One instance
 * runs for the life of the page; components only read it.
 */
export class TunerController {
  readonly session = new AudioSession({ a4: settings.value.a4 });
  readonly history = new TraceHistory(HISTORY_POINTS);
  readonly tone = new ReferenceTone();
  private readonly needle = new Spring(18);
  private readonly rangeFinder = new RangeFinder();

  audio = $state.raw(this.session.getState());
  reading = $state.raw<LiveReading>(EMPTY);
  /** Spring-smoothed cents for the needle, -50..50. */
  needleCents = $state(0);
  /** Sentence for screen readers, refreshed at most every 1.5 s. */
  announcement = $state('');
  tonePlaying = $state(false);
  toneMidi = $state(60);
  /** True once the headphone reminder has been acknowledged on this page. */
  toneReminded = $state(false);
  rangeRunning = $state(false);
  /** A test has been run since the page loaded, so an empty result means nothing was held. */
  rangeAttempted = $state(false);
  rangeResult = $state.raw<{ lowest: number | null; highest: number | null }>({ lowest: null, highest: null });
  savedRange = $state.raw<SavedRange | null>(loadRange());

  /** An exercise listens here: every frame, and the scroll clock once per paint. Plain fields, so no reactivity cost per frame. */
  frameSink: FrameSink | null = null;
  paintSink: ((now: number) => void) | null = null;
  /** A recording listens here: every frame's smoothed pitch (NaN when unvoiced). */
  takeSink: ((time: number, displayMidi: number) => void) | null = null;
  private stopListeners: (() => void)[] = [];
  /** An exercise's target line and where to keep the view, read by the renderer on every paint. */
  targets: readonly TraceTarget[] | null = null;
  focusMidi = NaN;

  private renderer: TraceRenderer | null = null;
  private frameRequest = 0;
  private lastFrameTime = 0;
  private lastFramePerf = 0;
  private lastVoicedTime = -Infinity;
  /** Whether the newest frame seen was voiced: a paint with no new frame says nothing about the voice. */
  private lastFrameVoiced = false;
  private lastAnnounceTime = -Infinity;
  private lastAnnounced = '';
  private heldNote = NaN;
  /** A copy of the newest voiced frame of a paint: drainFrames reuses its record, so a reference would be overwritten by the next frame. */
  private readonly newestVoiced = new Float64Array(FRAME_STRIDE);
  private lastPerf = 0;

  constructor() {
    this.session.subscribe(() => {
      this.audio = this.session.getState();
      if (this.audio.status === 'running') this.startLoop();
      else {
        this.endLoop();
        // 'starting' is the way in, not a stop.
        if (this.audio.status !== 'starting') for (const listener of [...this.stopListeners]) listener();
      }
    });
  }

  /** Be told when the microphone stops, however it stops. Returns the way to stop listening. */
  onStopped(listener: () => void): () => void {
    this.stopListeners.push(listener);
    return () => {
      this.stopListeners = this.stopListeners.filter((l) => l !== listener);
    };
  }

  /** Sample-clock time of the newest frame, in seconds. */
  get frameClock(): number {
    return this.lastFrameTime;
  }

  attachRenderer(renderer: TraceRenderer | null): void {
    this.renderer = renderer;
  }

  /** The newest note label (MIDI) the singer is on, NaN if none. */
  get currentNote(): number {
    return this.heldNote;
  }

  start(): void {
    void this.session.start();
  }

  stop(): void {
    this.stopRange();
    this.session.stop('user');
  }

  /** Switch to another microphone: remember it, then reopen. Called from the picker's change event (a gesture). */
  chooseInput(deviceId: string | null): void {
    rememberDeviceId(deviceId);
    if (this.audio.status === 'running') {
      this.session.stop('user');
      void this.session.start();
    }
  }

  applyA4(a4: number): void {
    this.session.updateOptions({ a4 });
    this.history.clear();
  }

  // Reference tone ------------------------------------------------------

  async playTone(): Promise<void> {
    await this.tone.play(midiToHz(this.toneMidi, settings.value.a4));
    this.tonePlaying = true;
    if (!settings.value.headphones) this.session.holdDetection(true);
  }

  stopTone(): void {
    this.tone.stop();
    this.tonePlaying = false;
    this.session.holdDetection(false);
  }

  setToneNote(midi: number): void {
    this.toneMidi = midi;
    if (this.tonePlaying) void this.tone.play(midiToHz(midi, settings.value.a4));
  }

  /** The headphone setting changed while a tone plays: listening follows it. */
  headphonesChanged(): void {
    if (this.tonePlaying) this.session.holdDetection(!settings.value.headphones);
  }

  // Range test ----------------------------------------------------------

  startRange(): void {
    this.rangeFinder.reset();
    this.rangeResult = { lowest: null, highest: null };
    this.rangeAttempted = true;
    this.rangeRunning = true;
  }

  stopRange(): void {
    this.rangeRunning = false;
  }

  keepRange(): void {
    const { lowest, highest } = this.rangeResult;
    if (lowest === null || highest === null) return;
    this.savedRange = saveRange(lowest, highest);
  }

  // Frame loop ----------------------------------------------------------

  private startLoop(): void {
    if (this.frameRequest) return;
    this.lastPerf = performance.now();
    this.lastFramePerf = this.lastPerf;
    this.frameRequest = requestAnimationFrame(this.paint);
  }

  private endLoop(): void {
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    this.history.clear();
    this.reading = EMPTY;
    this.needle.snap(0);
    this.needleCents = 0;
    this.heldNote = NaN;
    this.announcement = '';
    this.lastVoicedTime = -Infinity;
    this.lastFrameVoiced = false;
    this.lastFrameTime = 0;
    this.rangeRunning = false;
    if (this.tonePlaying && this.audio.status !== 'starting') this.stopTone();
  }

  private readonly paint = (perf: number): void => {
    const dt = Math.min(0.1, (perf - this.lastPerf) / 1000);
    this.lastPerf = perf;
    const naming = { naming: settings.value.naming, accidental: settings.value.accidental };
    let haveVoiced = false;

    this.session.drainFrames((record) => {
      const voiced = (record[Field.Flags]! & Flag.Voiced) !== 0;
      const scorable = (record[Field.Flags]! & Flag.Scorable) !== 0;
      const attack = (record[Field.Flags]! & Flag.Attack) !== 0;
      const time = record[Field.Time]!;
      const note = record[Field.Note]!;
      this.history.push(time, voiced ? record[Field.DisplayMidi]! : NaN, note, voiced, attack);
      if (this.rangeRunning) this.rangeFinder.push(time, scorable, voiced ? note : null);
      this.lastFrameTime = time;
      this.lastFramePerf = perf;
      this.lastFrameVoiced = voiced;
      this.frameSink?.(time, record[Field.Midi]!, scorable);
      this.takeSink?.(time, voiced ? record[Field.DisplayMidi]! : NaN);
      if (voiced) {
        this.lastVoicedTime = time;
        this.heldNote = note;
        this.newestVoiced.set(record);
        haveVoiced = true;
      }
    });

    this.refreshRange();

    // The scroll clock: the sample clock of the newest frame, carried forward
    // by the wall clock between frames so the trace moves smoothly at 60 fps.
    const lead = Math.min(MAX_LEAD_SECONDS, (perf - this.lastFramePerf) / 1000);
    const now = this.lastFrameTime + lead;
    this.paintSink?.(now);

    if (haveVoiced) {
      const record = this.newestVoiced;
      const midi = record[Field.Note]!;
      const cents = record[Field.Cents]!;
      this.reading = {
        hasNote: true,
        live: true,
        name: noteName(midi, { ...naming, octave: false }),
        octave: octaveOf(midi),
        cents,
        hz: record[Field.Hz]!,
        clarity: record[Field.Clarity]!,
      };
      this.announce(now, noteName(midi, naming), cents);
    } else if (this.reading.live && !this.lastFrameVoiced) {
      // The voice stopped: keep the note, faded, for a moment.
      this.reading = { ...this.reading, live: false, cents: null, hz: null, clarity: 0 };
    } else if (this.reading.hasNote && !this.reading.live && now - this.lastVoicedTime > FADE_SECONDS) {
      this.reading = EMPTY;
      this.heldNote = NaN;
    }

    const target = this.reading.live && this.reading.cents !== null ? Math.max(-50, Math.min(50, this.reading.cents)) : 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) this.needle.snap(target);
    else this.needle.step(target, dt);
    this.needleCents = this.needle.value;

    this.renderer?.draw({
      now,
      heldNote: this.reading.live ? this.heldNote : NaN,
      tolerance: settings.value.tolerance,
      reducedMotion: reduced,
      targets: this.targets,
      focusMidi: this.focusMidi,
      nowFraction: this.targets ? EXERCISE_NOW_FRACTION : FREE_NOW_FRACTION,
    });
    this.frameRequest = requestAnimationFrame(this.paint);
  };

  private announce(now: number, note: string, cents: number): void {
    if (now - this.lastAnnounceTime < ANNOUNCE_SECONDS) return;
    const text = announcement(note, cents, settings.value.tolerance);
    if (text === this.lastAnnounced) return;
    this.lastAnnounced = text;
    this.lastAnnounceTime = now;
    this.announcement = text;
  }

  private refreshRange(): void {
    if (!this.rangeRunning) return;
    const range = this.rangeFinder.range;
    if (range.lowest !== this.rangeResult.lowest || range.highest !== this.rangeResult.highest) this.rangeResult = range;
  }
}

export const tuner = new TunerController();
