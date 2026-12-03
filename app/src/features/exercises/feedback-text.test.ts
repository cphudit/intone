import { describe, expect, it } from 'vitest';
import { feedbackText } from './feedback-text.ts';

describe('feedbackText', () => {
  it('words a drift with its size, direction and length', () => {
    expect(feedbackText({ code: 'drift', cents: 18, direction: 'flat', seconds: 3 }, {})).toBe(
      'Your long notes drift about 18 cents flat over 3 seconds; support the end of the breath.',
    );
  });

  it('names the register boundary note in the singer\'s own naming', () => {
    const feedback = { code: 'register', cents: 22, direction: 'flat', side: 'above', midi: 64 } as const;
    expect(feedbackText(feedback, {})).toContain('from E4 upward');
    expect(feedbackText(feedback, { naming: 'solfege' })).toContain('from Mi4 upward');
  });

  it('always has a sentence for every code, with the numbers filled in', () => {
    const all = [
      { code: 'quiet', heardPercent: 12 },
      { code: 'bias', cents: 14, direction: 'sharp' },
      { code: 'wobble', cents: 22 },
      { code: 'steady', averageCents: 8, inTunePercent: 87 },
    ] as const;
    for (const feedback of all) expect(feedbackText(feedback, {})).not.toMatch(/\{\w+\}/);
  });
});
