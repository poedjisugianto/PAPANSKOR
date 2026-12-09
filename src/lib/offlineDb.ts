import Dexie, { type Table } from 'dexie';

export interface OfflineKvRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export type OfflineMutationKind = 'SCORES' | 'SCORE_LOGS' | 'EVENT_UPDATE';

export interface PendingMutationRecord {
  id?: number;
  dedupKey: string;
  eventId: string;
  kind: OfflineMutationKind;
  payload: unknown;
  createdAt: number;
  updatedAt: number;
  retryCount: number;
  lastError?: string;
}

class ArcusOfflineDB extends Dexie {
  kvStore!: Table<OfflineKvRecord, string>;
  pendingMutations!: Table<PendingMutationRecord, number>;

  constructor() {
    super('arcus_digital_offline_v1');
    this.version(1).stores({
      kvStore: 'key, updatedAt',
      pendingMutations: '++id, dedupKey, eventId, kind, updatedAt'
    });
  }
}

let dbInstance: ArcusOfflineDB | null = null;
let idbBlocked = false;

function getOfflineDb(): ArcusOfflineDB | null {
  if (idbBlocked || typeof window === 'undefined' || !('indexedDB' in window)) {
    return null;
  }
  if (!dbInstance) {
    try {
      dbInstance = new ArcusOfflineDB();
    } catch {
      idbBlocked = true;
      return null;
    }
  }
  return dbInstance;
}

export async function saveOfflineSnapshot<T>(key: string, value: T): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  try {
    await db.kvStore.put({
      key,
      value,
      updatedAt: Date.now()
    });
  } catch (err) {
    console.warn('[Dexie] Failed to write snapshot:', err);
  }
}

export async function loadOfflineSnapshot<T>(key: string): Promise<T | null> {
  const db = getOfflineDb();
  if (!db) return null;
  try {
    const rec = await db.kvStore.get(key);
    return (rec?.value as T) ?? null;
  } catch (err) {
    console.warn('[Dexie] Failed to read snapshot:', err);
    return null;
  }
}

export async function enqueueOfflineMutation(
  eventId: string,
  kind: OfflineMutationKind,
  payload: unknown,
  dedupKey: string,
  lastError?: string
): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  const now = Date.now();
  try {
    const existing = await db.pendingMutations.where('dedupKey').equals(dedupKey).first();
    if (existing?.id !== undefined) {
      await db.pendingMutations.update(existing.id, {
        payload,
        updatedAt: now,
        lastError
      });
    } else {
      await db.pendingMutations.add({
        dedupKey,
        eventId,
        kind,
        payload,
        createdAt: now,
        updatedAt: now,
        retryCount: 0,
        lastError
      });
    }
  } catch (err) {
    console.warn('[Dexie] Failed to enqueue offline mutation:', err);
  }
}

export async function listPendingMutations(): Promise<PendingMutationRecord[]> {
  const db = getOfflineDb();
  if (!db) return [];
  try {
    return await db.pendingMutations.orderBy('updatedAt').toArray();
  } catch {
    return [];
  }
}

export async function getPendingMutationCount(): Promise<number> {
  const db = getOfflineDb();
  if (!db) return 0;
  try {
    return await db.pendingMutations.count();
  } catch {
    return 0;
  }
}

export async function removePendingMutation(id: number): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  try {
    await db.pendingMutations.delete(id);
  } catch (err) {
    console.warn('[Dexie] Failed to delete pending mutation:', err);
  }
}

export async function markPendingMutationRetry(id: number, errorMessage: string): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  try {
    const existing = await db.pendingMutations.get(id);
    if (!existing) return;
    await db.pendingMutations.update(id, {
      retryCount: (existing.retryCount || 0) + 1,
      lastError: errorMessage,
      updatedAt: Date.now()
    });
  } catch {
    // ignore
  }
}
