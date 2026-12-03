import { describe, expect, it } from 'vitest';
import { AUDIO_CONSTRAINTS, describeMicError, ignoredProcessing, rememberDeviceId, rememberedDeviceId } from './devices.ts';

const rejection = (name: string, message = '') => Object.assign(new Error(message), { name });

describe('describeMicError', () => {
  it.each([
    ['NotAllowedError', 'Permission denied', 'denied'],
    ['NotAllowedError', 'Permission dismissed', 'dismissed'],
    ['NotFoundError', '', 'no-device'],
    ['NotReadableError', '', 'in-use'],
    ['AbortError', '', 'in-use'],
    ['OverconstrainedError', '', 'saved-device-missing'],
    ['SecurityError', '', 'insecure'],
    ['TypeError', '', 'unsupported'],
    ['SomethingElse', '', 'unknown'],
  ])('maps %s (%s) to %s', (name, message, problem) => {
    expect(describeMicError(rejection(name, message)).problem).toBe(problem);
  });

  it('gives every problem a sentence a person can act on', () => {
    for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'x']) {
      const { message } = describeMicError(rejection(name));
      expect(message.length).toBeGreaterThan(20);
      expect(message).not.toMatch(/Error\b/);
    }
  });

  it('copes with a rejection that is not an Error', () => {
    expect(describeMicError('nope').problem).toBe('unknown');
    expect(describeMicError(null).problem).toBe('unknown');
  });
});

describe('ignoredProcessing', () => {
  it('lists the stages the browser kept on, and ignores settings it did not report', () => {
    expect(ignoredProcessing({ echoCancellation: false, noiseSuppression: false, autoGainControl: false })).toEqual([]);
    expect(ignoredProcessing({ echoCancellation: true, autoGainControl: true })).toEqual(['echo cancellation', 'automatic gain control']);
    expect(ignoredProcessing({})).toEqual([]);
  });
});

describe('constraints', () => {
  it('turn the three speech processors off and ask for mono', () => {
    expect(AUDIO_CONSTRAINTS).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 });
  });
});

describe('remembered device', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  };

  it('stores, returns and forgets the device id', () => {
    const storage = memory();
    expect(rememberedDeviceId(storage)).toBeNull();
    rememberDeviceId('abc', storage);
    expect(rememberedDeviceId(storage)).toBe('abc');
    rememberDeviceId(null, storage);
    expect(rememberedDeviceId(storage)).toBeNull();
  });

  it('carries on when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(rememberedDeviceId(blocked)).toBeNull();
    expect(() => rememberDeviceId('abc', blocked)).not.toThrow();
  });
});
