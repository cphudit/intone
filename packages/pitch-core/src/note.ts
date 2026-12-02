/**
 * Note math. Everything is done in the log domain (MIDI numbers, cents),
 * because pitch perception is logarithmic: 10 Hz is a semitone at A2 but
 * a third of a semitone at A4. Smoothing and averaging in Hz would bias
 * results toward high notes.
 *
 * Convention: MIDI 60 = C4 (middle C), MIDI 69 = A4.
 */

/** Concert pitch in Hz. The user can set 415–466 Hz in the app. */
export const DEFAULT_A4 = 440;

/** Fractional MIDI number for a frequency: 69 + 12·log2(f / A4). */
export function hzToMidi(hz: number, a4: number = DEFAULT_A4): number {
  return 69 + 12 * Math.log2(hz / a4);
}

/** Frequency in Hz for a (possibly fractional) MIDI number. */
export function midiToHz(midi: number, a4: number = DEFAULT_A4): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

/**
 * Nearest equal-tempered note. Exactly half-way (±50 cents) rounds up, so a
 * pitch is always reported in the range [−50, +50) cents from its note.
 */
export function nearestMidi(midi: number): number {
  return Math.round(midi);
}

/** Signed deviation from the nearest note in cents, in [−50, +50). */
export function centsFromNearest(midi: number): number {
  return 100 * (midi - nearestMidi(midi));
}

/** Pitch class 0–11 (0 = C) of an integer MIDI note, correct for negative input. */
export function pitchClassOf(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** Scientific-pitch octave of an integer MIDI note: 60 → 4 (C4), 59 → 3 (B3). */
export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}
