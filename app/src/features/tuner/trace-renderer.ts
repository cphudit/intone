import { isBlackKey } from '@intone/pitch-core';
import type { TraceHistory } from './history.ts';

/** Colours and font read from the CSS tokens, so both themes and any later re-skin come for free. */
interface Palette {
  paper: string;
  ink: string;
  ink2: string;
  staff: string;
  rail: string;
  railBlack: string;
  band: string;
  voice: string;
  mono: string;
}

/** A stretch of an exercise's target line, in seconds on the same clock as the frames. */
export interface TraceTarget {
  start: number;
  end: number;
  fromMidi: number;
  toMidi: number;
}

export interface TraceFrameState {
  /** Seconds on the sample clock of the newest point. */
  now: number;
  /** The note the singer is on (MIDI), NaN if none: the in-tune band sits on it. */
  heldNote: number;
  /** Half-width of the in-tune band in cents. */
  tolerance: number;
  /** Scroll in whole-second steps instead of continuously. */
  reducedMotion: boolean;
  /** An exercise's target line, drawn as corridors the width of the tolerance. Null in free singing. */
  targets: readonly TraceTarget[] | null;
  /** Keep this note at the centre of the view instead of following the voice. NaN to follow the voice. */
  focusMidi: number;
  /** Where the "now" line sits across the plot, 0 to 1. Free singing keeps it near the right edge; an exercise moves it left to show what is coming. */
  nowFraction: number;
}

const RAIL_WIDTH = 48;
const SECONDS = 12;
/** In free singing the newest point sits here, as a fraction of the plot width; the rest is room to the right. */
export const FREE_NOW_FRACTION = 0.88;
/** Semitones visible top to bottom. */
const SPAN = 16;
/** A gap this long between points breaks the line. */
const BREAK_SECONDS = 0.15;
const LANE_LABEL_MIN_PX = 18;

/**
 * Draws the scrolling piano-roll: key rail, note lanes, in-tune band, the
 * voice line and the "now" dot. One canvas, scaled for the device pixel ratio.
 * `draw` runs on every animation frame and allocates nothing: label strings
 * are cached and paths are drawn directly.
 */
export class TraceRenderer {
  private readonly context: CanvasRenderingContext2D;
  private palette: Palette = {
    paper: '#f3efe6', ink: '#1b1a17', ink2: '#5c5649', staff: '#d9d2c3',
    rail: '#e9e3d6', railBlack: '#3a3731', band: '#e3e7da', voice: '#d9500b', mono: 'monospace',
  };
  private width = 0;
  private height = 0;
  private centre = 60;
  private lastNow = NaN;
  private readonly labels: (string | undefined)[] = new Array<string | undefined>(128);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly history: TraceHistory,
    private labelFor: (midi: number) => string,
  ) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is not available');
    this.context = context;
  }

  /** Re-read the colour tokens (call when the theme changes). */
  readPalette(): void {
    const style = getComputedStyle(document.documentElement);
    const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    const p = this.palette;
    p.paper = get('--paper', p.paper);
    p.ink = get('--ink', p.ink);
    p.ink2 = get('--ink-2', p.ink2);
    p.staff = get('--staff', p.staff);
    p.rail = get('--rail', p.rail);
    p.railBlack = get('--rail-black', p.railBlack);
    p.band = get('--band', p.band);
    p.voice = get('--voice', p.voice);
    p.mono = get('--font-mono', p.mono);
  }

  setLabeler(labelFor: (midi: number) => string): void {
    this.labelFor = labelFor;
    this.labels.fill(undefined);
  }

  /** Match the backing store to the CSS size and the device pixel ratio. */
  resize(): void {
    const ratio = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  draw(state: TraceFrameState): void {
    const c = this.context;
    const { width, height, palette } = this;
    const dt = Number.isNaN(this.lastNow) ? 0 : Math.max(0, state.now - this.lastNow);
    this.lastNow = state.now;
    if (Number.isNaN(state.focusMidi)) this.followVoice(dt);
    else this.centre = state.focusMidi;

    const plotX = RAIL_WIDTH;
    const plotWidth = width - RAIL_WIDTH;
    const nowX = plotX + plotWidth * state.nowFraction;
    // The scale is fixed: 12 seconds fill the part of the plot a free-singing trace uses.
    const pxPerSecond = (plotWidth * FREE_NOW_FRACTION) / SECONDS;
    const pxPerSemitone = height / SPAN;
    const yOf = (midi: number): number => height / 2 - (midi - this.centre) * pxPerSemitone;
    const scrollNow = state.reducedMotion ? Math.floor(state.now) : state.now;
    const xOf = (time: number): number => nowX - (scrollNow - time) * pxPerSecond;

    c.fillStyle = palette.paper;
    c.fillRect(0, 0, width, height);

    const first = Math.floor(this.centre - SPAN / 2) - 1;
    const last = Math.ceil(this.centre + SPAN / 2) + 1;

    // In-tune band on the note being sung (an exercise draws its own corridors instead).
    const half = (state.tolerance / 100) * pxPerSemitone;
    if (!Number.isNaN(state.heldNote) && !state.targets) {
      c.fillStyle = palette.band;
      c.fillRect(plotX, yOf(state.heldNote) - half, plotWidth, half * 2);
    }

    // Lanes and the key rail.
    c.textBaseline = 'middle';
    c.font = `12px ${palette.mono}`;
    for (let midi = first; midi <= last; midi++) {
      if (midi < 0 || midi > 127) continue;
      const y = yOf(midi);
      const black = isBlackKey(midi);
      c.fillStyle = black ? palette.railBlack : palette.rail;
      c.fillRect(0, y - pxPerSemitone / 2, RAIL_WIDTH, pxPerSemitone);
      const isC = midi % 12 === 0;
      c.strokeStyle = palette.staff;
      c.lineWidth = isC ? 1.75 : 1;
      c.setLineDash(black ? [3, 4] : []);
      c.beginPath();
      c.moveTo(plotX, y);
      c.lineTo(width, y);
      c.stroke();
      if (isC || (!black && pxPerSemitone >= LANE_LABEL_MIN_PX)) {
        c.fillStyle = black ? palette.paper : palette.ink2;
        c.fillText(this.label(midi), 6, y);
      }
    }
    c.setLineDash([]);
    c.strokeStyle = palette.ink2;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(plotX + 0.5, 0);
    c.lineTo(plotX + 0.5, height);
    c.stroke();

    // The "now" line.
    c.setLineDash([2, 4]);
    c.beginPath();
    c.moveTo(nowX, 0);
    c.lineTo(nowX, height);
    c.stroke();
    c.setLineDash([]);

    if (state.targets) this.drawTargets(state, xOf, yOf, plotX, half);
    this.drawVoice(xOf, yOf, plotX, nowX);
  }

  /** The exercise's target line: one corridor per segment, as tall as the in-tune band is wide. */
  private drawTargets(state: TraceFrameState, xOf: (t: number) => number, yOf: (m: number) => number, plotX: number, half: number): void {
    const c = this.context;
    const { width, palette } = this;
    c.lineJoin = 'round';
    for (const target of state.targets!) {
      const rawStart = xOf(target.start);
      const rawEnd = xOf(target.end);
      if (rawEnd < plotX || rawStart > width) continue;
      const x0 = Math.max(plotX, rawStart);
      const x1 = Math.min(width, rawEnd);
      const span = rawEnd - rawStart;
      const m0 = target.fromMidi + ((target.toMidi - target.fromMidi) * (x0 - rawStart)) / span;
      const m1 = target.fromMidi + ((target.toMidi - target.fromMidi) * (x1 - rawStart)) / span;
      const y0 = yOf(m0);
      const y1 = yOf(m1);
      const current = state.now >= target.start && state.now <= target.end;
      c.beginPath();
      c.moveTo(x0, y0 - half);
      c.lineTo(x1, y1 - half);
      c.lineTo(x1, y1 + half);
      c.lineTo(x0, y0 + half);
      c.closePath();
      c.fillStyle = palette.band;
      c.fill();
      c.strokeStyle = current ? palette.ink : palette.ink2;
      c.lineWidth = current ? 2 : 1;
      c.stroke();
      // The exact target, down the middle of its corridor.
      c.setLineDash([4, 4]);
      c.lineWidth = 1;
      c.strokeStyle = palette.ink2;
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
      c.setLineDash([]);
    }
  }

  private drawVoice(xOf: (t: number) => number, yOf: (m: number) => number, plotX: number, nowX: number): void {
    const c = this.context;
    const h = this.history;
    c.strokeStyle = this.palette.voice;
    c.lineWidth = 2.5;
    c.lineJoin = 'round';
    c.lineCap = 'round';

    // Two passes: the steady line solid, the attack (first 80 ms of a note) dotted.
    for (let pass = 0; pass < 2; pass++) {
      const attackPass = pass === 1;
      c.setLineDash(attackPass ? [1, 5] : []);
      c.beginPath();
      let drawing = false;
      for (let i = 0; i < h.length; i++) {
        const x = xOf(h.time(i));
        if (x < plotX - 4) continue;
        const midi = h.midi(i);
        const usable = h.voiced(i) && !Number.isNaN(midi) && h.attack(i) === attackPass;
        const joins = drawing && i > 0 && h.time(i) - h.time(i - 1) <= BREAK_SECONDS;
        if (!usable) {
          drawing = false;
          continue;
        }
        if (joins) c.lineTo(x, yOf(midi));
        else {
          // Start the dotted attack from the end of the previous point so it joins the line.
          c.moveTo(x, yOf(midi));
        }
        drawing = true;
      }
      c.stroke();
    }
    c.setLineDash([]);

    // The newest voiced point: a dot with a paper-coloured ring.
    const n = h.length;
    if (n === 0) return;
    const newest = n - 1;
    const midi = h.midi(newest);
    if (!h.voiced(newest) || Number.isNaN(midi)) return;
    const x = Math.min(xOf(h.time(newest)), nowX + 40);
    c.fillStyle = this.palette.voice;
    c.strokeStyle = this.palette.paper;
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(x, yOf(midi), 5, 0, Math.PI * 2);
    c.stroke();
    c.fill();
  }

  /** Glide the visible window toward where the singer has been lately, so the line stays in view. */
  private followVoice(dt: number): void {
    const h = this.history;
    let sum = 0;
    let count = 0;
    for (let i = h.length - 1; i >= 0 && count < 120; i--) {
      const midi = h.midi(i);
      if (h.voiced(i) && !Number.isNaN(midi)) {
        sum += midi;
        count++;
      }
    }
    if (count === 0) return;
    const target = sum / count;
    const gap = target - this.centre;
    // Move only once the voice nears the edge of the view, then ease in (time constant ~0.4 s).
    if (Math.abs(gap) > SPAN * 0.25) this.centre += gap * (1 - Math.exp(-dt / 0.4));
  }

  private label(midi: number): string {
    let text = this.labels[midi];
    if (text === undefined) {
      text = this.labelFor(midi);
      this.labels[midi] = text;
    }
    return text;
  }
}
