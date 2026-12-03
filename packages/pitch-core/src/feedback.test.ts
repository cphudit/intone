import { describe, expect, it } from 'vitest';
import { feedbackFor, skillBand } from './feedback.ts';
import type { NoteScore, SessionScore } from './scoring.ts';

const note = (over: Partial<NoteScore> = {}): NoteScore => ({
  index: 0, midi: 60, glide: false, seconds: 3, meanAbsCents: 5, biasCents: 0, inTune: 1, jitterCents: 3, vibrato: null,
  driftCents: 0, driftSeconds: 3, longestInTuneSeconds: 3, ...over,
});

const session = (over: Partial<SessionScore> = {}): SessionScore => ({
  notes: [note()], coverage: 1, seconds: 3, meanAbsCents: 5, biasCents: 0, timeInTune: 1, jitterCents: 3, vibrato: null,
  longestInTuneSeconds: 3, register: null, heat: [], ...over,
});

describe('feedbackFor', () => {
  it('says what it heard when it heard little', () => {
    expect(feedbackFor(session({ coverage: 0.12 }))).toEqual({ code: 'quiet', heardPercent: 12 });
  });

  it('names the biggest drift first, with its direction and length', () => {
    const notes = [note({ driftCents: -18, driftSeconds: 3.4 }), note({ driftCents: 14, driftSeconds: 3 })];
    expect(feedbackFor(session({ notes, biasCents: -20 }))).toEqual({ code: 'drift', cents: 18, direction: 'flat', seconds: 3 });
  });

  it('finds a register problem: flat only in the upper half', () => {
    const register = { splitMidi: 64, lowBiasCents: 2, highBiasCents: -22 };
    expect(feedbackFor(session({ register, biasCents: -10 }))).toEqual({ code: 'register', cents: 22, direction: 'flat', side: 'above', midi: 64 });
  });

  it('reports an overall lean when nothing more specific stands out', () => {
    expect(feedbackFor(session({ biasCents: 14 }))).toEqual({ code: 'bias', cents: 14, direction: 'sharp' });
  });

  it('reports wobble in held notes', () => {
    expect(feedbackFor(session({ jitterCents: 22.4 }))).toEqual({ code: 'wobble', cents: 22 });
  });

  it('falls back to the numbers themselves, never a vague compliment', () => {
    expect(feedbackFor(session({ meanAbsCents: 7.6, timeInTune: 0.874 }))).toEqual({ code: 'steady', averageCents: 8, inTunePercent: 87 });
  });
});

describe('skillBand', () => {
  it('uses the 10, 20 and 25 cent limits', () => {
    expect([8, 10, 10.1, 20, 22, 25, 30].map(skillBand)).toEqual(['precise', 'precise', 'solid', 'solid', 'developing', 'developing', 'building']);
  });
});
