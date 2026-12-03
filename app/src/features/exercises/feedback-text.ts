import { noteName } from '@intone/pitch-core';
import type { Feedback, NoteNameOptions } from '@intone/pitch-core';
import { t } from '../../i18n/index.ts';

/** The sentence for a feedback code, with notes named the way the singer prefers. */
export function feedbackText(feedback: Feedback, naming: NoteNameOptions): string {
  switch (feedback.code) {
    case 'quiet':
      return t('feedback.quiet', { heardPercent: feedback.heardPercent });
    case 'drift':
      return t(feedback.direction === 'flat' ? 'feedback.drift.flat' : 'feedback.drift.sharp', { cents: feedback.cents, seconds: feedback.seconds });
    case 'register': {
      const key = `feedback.register.${feedback.direction}.${feedback.side}` as const;
      return t(key, { cents: feedback.cents, note: noteName(feedback.midi, naming) });
    }
    case 'bias':
      return t(feedback.direction === 'flat' ? 'feedback.bias.flat' : 'feedback.bias.sharp', { cents: feedback.cents });
    case 'wobble':
      return t('feedback.wobble', { cents: feedback.cents });
    case 'steady':
      return t('feedback.steady', { averageCents: feedback.averageCents, inTunePercent: feedback.inTunePercent });
  }
}
