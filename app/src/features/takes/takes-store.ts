import { TAKES, request } from '../history/history-store.ts';

/** A recorded take: the audio, and the pitch line to draw beside it. Kept on this device only. */
export interface TakeRecord {
  /** ISO date and time the recording started. */
  savedAt: string;
  durationMs: number;
  /** MIME type of `audio`, as the browser's MediaRecorder produced it. */
  mime: string;
  audio: Blob;
  /** Interleaved pairs: seconds from the start of the audio, smoothed MIDI pitch (NaN when nothing was sung). */
  pitch: Float32Array;
}

export interface StoredTake extends TakeRecord {
  id: number;
}

export async function addTake(take: TakeRecord): Promise<number> {
  return Number(await request(TAKES, 'readwrite', (s) => s.add(take)));
}

/** Newest first. */
export async function listTakes(): Promise<StoredTake[]> {
  const all = await request<StoredTake[]>(TAKES, 'readonly', (s) => s.getAll());
  return all.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteTake(id: number): Promise<void> {
  await request(TAKES, 'readwrite', (s) => s.delete(id));
}

/** Check a stored take before it is played: IndexedDB can hold anything an old version wrote. */
export function isTake(value: unknown): value is StoredTake {
  if (typeof value !== 'object' || value === null) return false;
  const take = value as Partial<StoredTake>;
  return (
    typeof take.id === 'number' &&
    typeof take.savedAt === 'string' &&
    typeof take.durationMs === 'number' &&
    take.audio instanceof Blob &&
    take.pitch instanceof Float32Array &&
    take.pitch.length % 2 === 0
  );
}

/** The current time as an ISO string, for stamping a take. */
export function stamp(): string {
  return new Date().toISOString();
}
