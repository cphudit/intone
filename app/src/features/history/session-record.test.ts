import { describe, expect, it } from 'vitest';
import { MAX_IMPORT_BYTES, parseHistory, serializeHistory } from './session-record.ts';
import type { SessionRecord } from './session-record.ts';

const session: SessionRecord = {
  savedAt: '2026-12-03T10:00:00.000Z', kind: 'scale', rootMidi: 60, bpm: 72, tolerance: 15,
  meanAbsCents: 14.2, biasCents: -6, timeInTune: 0.62, jitterCents: 7.5, longestInTuneSeconds: 1.4, coverage: 0.93,
  vibrato: { rateHz: 5.8, extentCents: 35 }, heat: [{ midi: 60, meanAbsCents: 9 }, { midi: 67, meanAbsCents: 21 }],
};

describe('history export and import', () => {
  it('round-trips what it exported', () => {
    const result = parseHistory(serializeHistory([session, { ...session, vibrato: null, jitterCents: null }]));
    expect(result).toEqual({ ok: true, sessions: [session, { ...session, vibrato: null, jitterCents: null }] });
  });

  it('leaves the database key out of an export', () => {
    expect(serializeHistory([{ ...session, id: 42 } as SessionRecord])).not.toContain('"id"');
  });

  it('refuses text that is not JSON, or not ours', () => {
    expect(parseHistory('not json')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseHistory('{"format":"other","version":1,"sessions":[]}')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseHistory('{"format":"intone-history","version":2,"sessions":[]}')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseHistory('[]')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseHistory('null')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('refuses a session with an impossible value, and keeps nothing from a bad file', () => {
    const bad = (patch: object) => parseHistory(serializeHistory([session, { ...session, ...patch } as SessionRecord]));
    expect(bad({ timeInTune: 1.5 })).toEqual({ ok: false, reason: 'invalid' });
    expect(bad({ kind: 'yodel' })).toEqual({ ok: false, reason: 'invalid' });
    expect(bad({ meanAbsCents: 'lots' })).toEqual({ ok: false, reason: 'invalid' });
    expect(bad({ savedAt: 'yesterday' })).toEqual({ ok: false, reason: 'invalid' });
    expect(bad({ heat: [{ midi: 200, meanAbsCents: 1 }] })).toEqual({ ok: false, reason: 'invalid' });
    expect(bad({ vibrato: { rateHz: 6 } })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('copies only known fields', () => {
    const text = JSON.stringify({ format: 'intone-history', version: 1, sessions: [{ ...session, extra: '<script>' }] });
    const result = parseHistory(text);
    expect(result.ok && 'extra' in result.sessions[0]!).toBe(false);
  });

  it('refuses a file over the size cap without parsing it', () => {
    expect(parseHistory(' '.repeat(MAX_IMPORT_BYTES + 1))).toEqual({ ok: false, reason: 'too-large' });
  });
});
