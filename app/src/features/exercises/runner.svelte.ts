import { buildExercise, feedbackFor, midiToHz, scoreExercise, suggestRoot, targetAt } from '@intone/pitch-core';
import type { ExerciseKind, ExercisePlan, Feedback, SessionScore } from '@intone/pitch-core';
import { addSession } from '../history/history-store.ts';
import { recordOf } from '../history/session-record.ts';
import { settings } from '../settings/settings.svelte.ts';
import { tuner } from '../tuner/controller.svelte.ts';
import type { TraceTarget } from '../tuner/trace-renderer.ts';
import { DEFAULT_PREFS, parsePrefs } from './exercise-prefs.ts';
import type { ExercisePrefs } from './exercise-prefs.ts';
import type { MessageKey } from '../../i18n/index.ts';

const KEY = 'intone.exercise';
/** The longest exercise is under 30 s; this holds more than a minute of frames at any supported rate. */
const FRAME_CAPACITY = 8192;
const COUNT_IN_BEATS = 4;
const MIN_COUNT_IN_SECONDS = 2;
/** The run ends this long after the last target, so the final frames are scored. */
const TAIL_SECONDS = 0.3;

export type Phase = 'setup' | 'listening' | 'waiting' | 'countIn' | 'singing' | 'report';

/**
 * One exercise at a time: setup, an optional "hear it", a count-in, the sung
 * run, and the report. It listens to the tuner controller for frames and for
 * the scroll clock, so the exercise runs on the same sample clock as the trace.
 */
export class ExerciseRunner {
  prefs = $state<ExercisePrefs>(load());
  phase = $state<Phase>('setup');
  /** Beats left in the count-in. */
  countdown = $state(0);
  /** Seconds of the exercise sung so far. */
  elapsed = $state(0);
  /** Seconds played so far while "hear it" runs. */
  heard = $state(0);
  score = $state.raw<SessionScore | null>(null);
  feedback = $state.raw<Feedback | null>(null);
  saved = $state<'saved' | 'failed' | null>(null);
  /** A message key explaining why a run ended without a report. */
  notice = $state<MessageKey | null>(null);

  private startAt = 0;
  private count = 0;
  private readonly times = new Float64Array(FRAME_CAPACITY);
  private readonly midis = new Float64Array(FRAME_CAPACITY);
  private readonly scorable = new Uint8Array(FRAME_CAPACITY);
  private targets: TraceTarget[] = [];
  private unsubscribeStop: (() => void) | null = null;
  private listenFrame = 0;
  private listenStart = 0;

  get plan(): ExercisePlan {
    return buildExercise(this.prefs.kind, { rootMidi: this.prefs.rootMidi, bpm: this.prefs.bpm, semitones: this.prefs.semitones });
  }

  get beatSeconds(): number {
    return 60 / this.prefs.bpm;
  }

  get countInSeconds(): number {
    return Math.max(MIN_COUNT_IN_SECONDS, COUNT_IN_BEATS * this.beatSeconds);
  }

  // Setup ----------------------------------------------------------------

  choose(patch: Partial<ExercisePrefs>): void {
    this.prefs = parsePrefs(JSON.stringify({ ...this.prefs, ...patch }));
    try {
      localStorage.setItem(KEY, JSON.stringify(this.prefs));
    } catch {
      // Storage can be blocked; the choice then lasts until the tab closes.
    }
  }

  transpose(semitones: number): void {
    this.choose({ rootMidi: this.prefs.rootMidi + semitones });
  }

  /** Move the exercise to the middle of the singer's saved range. */
  fitRange(): void {
    const range = tuner.savedRange;
    this.choose({ rootMidi: suggestRoot(this.prefs.kind, range ? { lowest: range.lowest, highest: range.highest } : null, this.prefs.semitones) });
  }

  // Hear it --------------------------------------------------------------

  /** Play the whole exercise through the reference tone. Call from a tap. */
  hear(): void {
    if (this.phase !== 'setup') return;
    const plan = this.plan;
    this.phase = 'listening';
    this.heard = 0;
    tuner.session.holdDetection(true);
    // Start the first note inside the tap: iOS Safari only lets an audio context run if it was created in a gesture.
    void tuner.tone.play(midiToHz(plan.segments[0]!.fromMidi, settings.value.a4));
    this.listenStart = performance.now();
    const step = (): void => {
      const t = (performance.now() - this.listenStart) / 1000;
      this.heard = Math.min(t, plan.duration);
      if (t >= plan.duration) {
        this.stopHearing();
        return;
      }
      const midi = targetAt(plan, t);
      // Retune on every frame: a steady note changes only at a boundary, a glide changes smoothly.
      if (!Number.isNaN(midi)) void tuner.tone.play(midiToHz(midi, settings.value.a4));
      this.listenFrame = requestAnimationFrame(step);
    };
    this.listenFrame = requestAnimationFrame(step);
  }

  stopHearing(): void {
    cancelAnimationFrame(this.listenFrame);
    tuner.tone.stop();
    tuner.session.holdDetection(false);
    if (this.phase === 'listening') this.phase = 'setup';
    this.heard = 0;
  }

  // The run --------------------------------------------------------------

  /** Begin: open the microphone if it is off, count in, then sing. Call from a tap. */
  begin(): void {
    if (this.phase !== 'setup') return;
    this.notice = null;
    this.score = null;
    this.feedback = null;
    this.saved = null;
    tuner.frameSink = this.take;
    tuner.paintSink = this.tick;
    this.unsubscribeStop = tuner.onStopped(this.micStopped);
    if (tuner.audio.status === 'running') this.phase = 'waiting';
    else {
      this.phase = 'waiting';
      tuner.start();
    }
  }

  /** Called when the user stops an exercise part-way. */
  cancel(): void {
    this.detach();
    this.phase = 'setup';
    this.notice = 'exercise.stoppedEarly';
  }

  /** Leave the report for the setup screen. */
  close(): void {
    this.phase = 'setup';
    this.score = null;
    this.feedback = null;
    this.notice = null;
  }

  private readonly take = (time: number, midi: number, scorable: boolean): void => {
    if (this.phase !== 'singing' || this.count >= FRAME_CAPACITY) return;
    this.times[this.count] = time;
    this.midis[this.count] = midi;
    this.scorable[this.count] = scorable ? 1 : 0;
    this.count++;
  };

  /** Runs once per paint with the scroll clock (seconds on the frame clock). */
  private readonly tick = (now: number): void => {
    if (this.phase === 'waiting') {
      this.arm(now);
    }
    if (this.phase === 'countIn') {
      this.countdown = Math.max(1, Math.ceil((this.startAt - now) / this.beatSeconds - 1e-6));
      if (now >= this.startAt) this.phase = 'singing';
    }
    if (this.phase === 'singing') {
      const plan = this.plan;
      this.elapsed = Math.min(plan.duration, Math.max(0, now - this.startAt));
      if (now >= this.startAt + plan.duration + TAIL_SECONDS) void this.finish();
    }
  };

  private arm(now: number): void {
    const plan = this.plan;
    this.startAt = now + this.countInSeconds;
    this.count = 0;
    this.elapsed = 0;
    this.targets = plan.segments.map((s) => ({
      start: this.startAt + s.start,
      end: this.startAt + s.end,
      fromMidi: s.fromMidi,
      toMidi: s.toMidi,
    }));
    tuner.targets = this.targets;
    tuner.focusMidi = (plan.lowest + plan.highest) / 2;
    tuner.history.clear();
    this.phase = 'countIn';
  }

  private readonly micStopped = (): void => {
    if (this.phase === 'setup' || this.phase === 'report' || this.phase === 'listening') return;
    this.detach();
    this.phase = 'setup';
    this.notice = 'exercise.micLost';
  };

  private async finish(): Promise<void> {
    const plan = this.plan;
    const frames = Array.from({ length: this.count }, (_, i) => ({
      time: this.times[i]!,
      midi: this.midis[i]!,
      scorable: this.scorable[i] === 1,
    }));
    const hop = this.count > 1 ? (this.times[this.count - 1]! - this.times[0]!) / (this.count - 1) : 0.01;
    const score = scoreExercise(frames, plan, { tolerance: settings.value.tolerance, startTime: this.startAt, hopSeconds: hop });
    this.score = score;
    this.feedback = feedbackFor(score);
    this.detach();
    this.phase = 'report';
    // The report does not need the microphone: release it.
    tuner.stop();
    try {
      await addSession(
        recordOf(score, { kind: this.prefs.kind, rootMidi: this.prefs.rootMidi, bpm: this.prefs.bpm, tolerance: settings.value.tolerance }),
      );
      this.saved = 'saved';
    } catch {
      this.saved = 'failed';
    }
  }

  private detach(): void {
    tuner.frameSink = null;
    tuner.paintSink = null;
    this.unsubscribeStop?.();
    this.unsubscribeStop = null;
    tuner.targets = null;
    tuner.focusMidi = NaN;
  }
}

function load(): ExercisePrefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export const exercise = new ExerciseRunner();

export const kindLabel = (kind: ExerciseKind): MessageKey => `exercise.kind.${kind}`;
