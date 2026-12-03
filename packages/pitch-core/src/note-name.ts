import { nearestMidi, octaveOf, pitchClassOf } from './note.ts';

/**
 * letter:  C D E F G A B
 * solfege: Do Re Mi Fa Sol La Si (fixed do: Do is always C)
 * german:  C D E F G A H, with B meaning B-flat and -is endings for sharps
 */
export type NoteNaming = 'letter' | 'solfege' | 'german';

/** Which spelling to use for the five black keys. */
export type Accidental = 'sharp' | 'flat';

export interface NoteNameOptions {
  naming?: NoteNaming;
  accidental?: Accidental;
  /** Append the scientific-pitch octave (C4 = middle C = MIDI 60). Default true. */
  octave?: boolean;
}

// Index = pitch class, C = 0.
const LETTER_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const LETTER_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] as const;
const SOLFEGE_SHARP = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'] as const;
const SOLFEGE_FLAT = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'] as const;
// German: H is B natural; B is B-flat. The flat spelling of A-sharp is B, so
// the sharp and flat tables differ only where a black key has two names.
const GERMAN_SHARP = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'Ais', 'H'] as const;
const GERMAN_FLAT = ['C', 'Des', 'D', 'Es', 'E', 'F', 'Ges', 'G', 'As', 'A', 'B', 'H'] as const;

const TABLES: Record<NoteNaming, Record<Accidental, readonly string[]>> = {
  letter: { sharp: LETTER_SHARP, flat: LETTER_FLAT },
  solfege: { sharp: SOLFEGE_SHARP, flat: SOLFEGE_FLAT },
  german: { sharp: GERMAN_SHARP, flat: GERMAN_FLAT },
};

/**
 * Name of the nearest equal-tempered note. The spelling is a display choice
 * (C♯ or D♭), not a key-aware one: Intone never claims to know the key.
 */
export function noteName(midi: number, options: NoteNameOptions = {}): string {
  const { naming = 'letter', accidental = 'sharp', octave = true } = options;
  const nearest = nearestMidi(midi);
  const name = TABLES[naming][accidental][pitchClassOf(nearest)]!;
  return octave ? `${name}${octaveOf(nearest)}` : name;
}

/** True for the five black keys of an octave. */
export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(pitchClassOf(nearestMidi(midi)));
}
