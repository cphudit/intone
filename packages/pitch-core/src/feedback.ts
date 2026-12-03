import type { SessionScore } from './scoring.ts';

/**
 * One specific sentence about a session, chosen from the numbers by fixed
 * rules. It returns a code and its parameters, not text, so the app can word
 * it in any language and name notes the way the singer prefers.
 */
export type Feedback =
  | { code: 'quiet'; heardPercent: number }
  | { code: 'drift'; cents: number; direction: 'flat' | 'sharp'; seconds: number }
  | { code: 'register'; cents: number; direction: 'flat' | 'sharp'; side: 'above' | 'below'; midi: number }
  | { code: 'bias'; cents: number; direction: 'flat' | 'sharp' }
  | { code: 'wobble'; cents: number }
  | { code: 'steady'; averageCents: number; inTunePercent: number };

/** Approximate bands, from the spec: 10 cents is about professional, 10 to 20 solid, over 25 needs work. */
export type SkillBand = 'precise' | 'solid' | 'developing' | 'building';

export function skillBand(meanAbsCents: number): SkillBand {
  if (meanAbsCents <= 10) return 'precise';
  if (meanAbsCents <= 20) return 'solid';
  if (meanAbsCents <= 25) return 'developing';
  return 'building';
}

const MIN_COVERAGE = 0.3;
const DRIFT_CENTS = 12;
const REGISTER_GAP_CENTS = 15;
const REGISTER_BIAS_CENTS = 10;
const BIAS_CENTS = 10;
const WOBBLE_CENTS = 18;

export function feedbackFor(score: SessionScore): Feedback {
  if (score.coverage < MIN_COVERAGE) return { code: 'quiet', heardPercent: Math.round(100 * score.coverage) };

  let drifting: { cents: number; seconds: number } | null = null;
  for (const note of score.notes) {
    if (note.driftCents === null || note.driftSeconds === null) continue;
    if (Math.abs(note.driftCents) >= DRIFT_CENTS && (!drifting || Math.abs(note.driftCents) > Math.abs(drifting.cents))) {
      drifting = { cents: note.driftCents, seconds: note.driftSeconds };
    }
  }
  if (drifting) {
    return { code: 'drift', cents: Math.round(Math.abs(drifting.cents)), direction: drifting.cents < 0 ? 'flat' : 'sharp', seconds: Math.round(drifting.seconds) };
  }

  const reg = score.register;
  if (reg && Math.abs(reg.highBiasCents - reg.lowBiasCents) >= REGISTER_GAP_CENTS) {
    const high = Math.abs(reg.highBiasCents) >= Math.abs(reg.lowBiasCents);
    const cents = high ? reg.highBiasCents : reg.lowBiasCents;
    if (Math.abs(cents) >= REGISTER_BIAS_CENTS) {
      return { code: 'register', cents: Math.round(Math.abs(cents)), direction: cents < 0 ? 'flat' : 'sharp', side: high ? 'above' : 'below', midi: reg.splitMidi };
    }
  }

  if (Math.abs(score.biasCents) >= BIAS_CENTS) {
    return { code: 'bias', cents: Math.round(Math.abs(score.biasCents)), direction: score.biasCents < 0 ? 'flat' : 'sharp' };
  }

  if (score.jitterCents !== null && score.jitterCents >= WOBBLE_CENTS) {
    return { code: 'wobble', cents: Math.round(score.jitterCents) };
  }

  return { code: 'steady', averageCents: Math.round(score.meanAbsCents), inTunePercent: Math.round(100 * score.timeInTune) };
}
