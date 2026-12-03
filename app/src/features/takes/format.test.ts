import { describe, expect, it } from 'vitest';
import { clock } from './format.ts';

describe('clock', () => {
  it('writes minutes and zero-padded seconds', () => {
    expect([0, 5.9, 60, 75.4, 599.99, -3].map(clock)).toEqual(['0:00', '0:05', '1:00', '1:15', '9:59', '0:00']);
  });
});
