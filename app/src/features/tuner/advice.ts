import { t } from '../../i18n/index.ts';

export type Direction = 'flat' | 'sharp' | 'in-tune' | 'none';

export interface Advice {
  direction: Direction;
  /** One sentence, in a teacher's voice. */
  text: string;
}

/** Past this many cents the advice changes from "slightly" to plain flat or sharp. */
const SLIGHT_LIMIT = 25;

/**
 * The advice for how far off the note is. `cents` is null when nothing
 * is being shown. Direction is also drawn as a triangle and the needle
 * position: colour is never the only cue.
 */
export function advise(cents: number | null, tolerance: number): Advice {
  if (cents === null) return { direction: 'none', text: t('advice.none') };
  const size = Math.abs(cents);
  if (size <= tolerance) return { direction: 'in-tune', text: t('advice.inTune') };
  if (cents < 0) return { direction: 'flat', text: t(size <= SLIGHT_LIMIT ? 'advice.slightlyFlat' : 'advice.flat') };
  return { direction: 'sharp', text: t(size <= SLIGHT_LIMIT ? 'advice.slightlySharp' : 'advice.sharp') };
}

/** What a screen reader hears, e.g. "E4, 20 cents flat". */
export function announcement(note: string, cents: number, tolerance: number): string {
  const rounded = Math.round(Math.abs(cents));
  if (Math.abs(cents) <= tolerance || rounded === 0) return t('announce.inTune', { note });
  return t(cents < 0 ? 'announce.flat' : 'announce.sharp', { note, cents: rounded });
}
