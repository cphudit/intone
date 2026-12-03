import type { SessionRecord, StoredSession } from './session-record.ts';

/**
 * The only place the app keeps more than a few settings: an IndexedDB database
 * on this device. `sessions` holds the numbers of each finished exercise;
 * `takes` holds recordings (see takes-store.ts). Nothing here ever leaves the
 * device, and `clearAllData` removes all of it.
 */
export const DB_NAME = 'intone';
const DB_VERSION = 1;
export const SESSIONS = 'sessions';
export const TAKES = 'takes';

let opening: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS)) db.createObjectStore(SESSIONS, { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains(TAKES)) db.createObjectStore(TAKES, { keyPath: 'id', autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new Error('IndexedDB is not available'));
    };
    request.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
  });
  return opening;
}

/** Run one request inside its own transaction and resolve with its result. */
export async function request<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const req = run(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(req.result);
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB request failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function addSession(record: SessionRecord): Promise<number> {
  return Number(await request(SESSIONS, 'readwrite', (s) => s.add(record)));
}

/** Oldest first. */
export async function listSessions(): Promise<StoredSession[]> {
  const all = await request<StoredSession[]>(SESSIONS, 'readonly', (s) => s.getAll());
  return all.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
}

export async function deleteSession(id: number): Promise<void> {
  await request(SESSIONS, 'readwrite', (s) => s.delete(id));
}

/** Add imported sessions in one transaction: all or none. */
export async function addSessions(records: readonly SessionRecord[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(SESSIONS, 'readwrite');
    const store = transaction.objectStore(SESSIONS);
    for (const record of records) store.add(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Import failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Import aborted'));
  });
}

/**
 * "Delete all my data": the database, and every setting the app keeps in
 * localStorage. The page should reload afterwards so nothing stale stays on screen.
 */
export async function clearAllData(): Promise<void> {
  if (opening) {
    (await opening.catch(() => null))?.close();
    opening = null;
  }
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Could not delete the database'));
    req.onblocked = () => resolve();
  });
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('intone.')) localStorage.removeItem(key);
  } catch {
    // Storage can be blocked; there is then nothing of ours in it.
  }
}
