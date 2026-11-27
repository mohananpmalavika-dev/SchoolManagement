export interface QueueIdentity { id: string; tenantId: string; role: string }
export interface QueuedWrite {
  id: string; userId: string; tenantId: string; role: string; path: string;
  body: string; createdAt: number; updatedAt: number;
  status: 'pending' | 'sending' | 'review'; message?: string;
}
const database = 'krypton-offline-writes-v1';
const storeName = 'writes';
const maxAge = 7 * 86400000;
let identity: QueueIdentity | null = null;
let connection: Promise<IDBDatabase> | null = null;
export const queueChanged = 'offline-writes-changed';
export function setQueueIdentity(value: QueueIdentity | null) { identity = value ? { ...value } : null; }
export function getQueueIdentity() { return identity; }
function changed() { if (typeof window !== 'undefined') window.dispatchEvent(new Event(queueChanged)); }

function open(): Promise<IDBDatabase> {
  return connection ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onerror = () => { connection = null; reject(request.error); };
    request.onblocked = () => { connection = null; reject(new Error('Offline storage is blocked by another window.')); };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); connection = null; };
      resolve(request.result);
    };
  });
}
async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error || request.error || new Error('Offline storage is unavailable.'));
  });
}
export async function listQueuedWrites(user: QueueIdentity): Promise<QueuedWrite[]> {
  const rows = await transact<QueuedWrite[]>('readonly', store => store.getAll());
  return rows.filter(row => row.userId === user.id && (user.role === 'SUPER_ADMIN' || row.tenantId === user.tenantId)).sort((a, b) => a.createdAt - b.createdAt);
}
export async function putQueuedWrite(row: QueuedWrite) {
  await transact('readwrite', store => store.put(row)); changed();
  if (row.status === 'pending' && typeof navigator !== 'undefined' && navigator.serviceWorker) {
    void navigator.serviceWorker.ready.then(registration => (registration as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }).sync?.register('krypton-offline-writes')).catch(() => undefined);
  }
}
export async function removeQueuedWrite(id: string) {
  await transact('readwrite', store => store.delete(id)); changed();
}
export function queueable(path: string, method: string, body: any) {
  if (method.toLowerCase() !== 'post') return false;
  if (['/workspace/register', '/workspace/gradebook'].includes(path)) return !!body?.expectedVersions;
  return ['/workspace/payments', '/operations/admissions'].includes(path);
}
class QueuePolicyError extends Error {}
async function reserveQueuedWrite(user: QueueIdentity, tenantId: string, path: string, body: string): Promise<QueuedWrite> {
  const db = await open();
  return new Promise((resolve, reject) => {
    // The lookup and insert must share a read/write transaction. Separate reads
    // allow simultaneous Save actions in different tabs to create two commands.
    const tx = db.transaction(storeName, 'readwrite'), store = tx.objectStore(storeName);
    const request = store.getAll();
    let result: QueuedWrite;
    let failure: Error | undefined;
    request.onsuccess = () => {
      const existing = (request.result as QueuedWrite[]).filter(row => row.userId === user.id && (user.role === 'SUPER_ADMIN' || row.tenantId === user.tenantId));
      const duplicate = existing.find(row => row.tenantId === tenantId && row.path === path && row.body === body);
      if (duplicate?.status === 'review') failure = new QueuePolicyError('This write is already awaiting review in Pending writes.');
      else if (duplicate) { result = duplicate; return; }
      else if (existing.length >= 250) failure = new QueuePolicyError('Review or sync Pending writes before adding more.');
      if (failure) { tx.abort(); return; }
      result = { id: crypto.randomUUID(), userId: user.id, tenantId, role: user.role, path, body, createdAt: Date.now(), updatedAt: Date.now(), status: 'sending' };
      store.add(result);
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(failure || tx.error || request.error || new Error('Offline storage is unavailable.'));
  });
}
export async function prepareQueuedWrite(path: string, method: string, data: unknown, selectedTenant?: string): Promise<QueuedWrite | null> {
  const user = identity;
  if (!user) return null;
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  if (!queueable(path, method, parsed)) return null;
  const tenantId = user.role === 'SUPER_ADMIN' ? selectedTenant : user.tenantId;
  if (!tenantId) throw new Error('Choose a school workspace before saving.');
  if (body.length > 100000) throw new Error('This write is too large for offline saving.');
  try {
    const row = await reserveQueuedWrite(user, tenantId, path, body);
    changed();
    return row;
  } catch (error) {
    if (typeof navigator !== 'undefined' && navigator.onLine && !(error instanceof QueuePolicyError)) return null;
    throw error instanceof Error ? error : new Error('Offline storage is unavailable. Reconnect before saving.');
  }
}
export function offlineHeaders(row: QueuedWrite): Record<string, string> {
  return { 'X-Offline-Command-ID': row.id, 'X-Offline-User-ID': row.userId, 'X-Offline-Tenant-ID': row.tenantId,
    ...(row.role === 'SUPER_ADMIN' ? { 'x-tenant-id': row.tenantId } : {}) };
}
export class OfflineQueuedError extends Error {
  readonly queued = true;
  constructor() { super('Saved on this device and waiting to sync. Open Pending writes to check its status.'); }
}
export async function writeFailed(row: QueuedWrite, status?: number, detail?: string) {
  const networkFailure = status === undefined;
  await putQueuedWrite({ ...row, updatedAt: Date.now(), status: networkFailure || status === 401 ? 'pending' : 'review',
    message: detail || (networkFailure ? 'Waiting for a connection.' : 'Review this write and the saved records before resubmitting.') });
}

async function claim(id: string): Promise<QueuedWrite | null> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite'), store = tx.objectStore(storeName);
    const request = store.get(id);
    let result: QueuedWrite | null = null;
    request.onsuccess = () => {
      const row = request.result as QueuedWrite | undefined;
      if (!row || row.status === 'review' || row.status === 'sending' && Date.now() - row.updatedAt < 90000) return;
      if (Date.now() - row.createdAt > maxAge) { store.put({ ...row, status: 'review', message: 'This write is over seven days old. Review current records before resubmitting.' }); return; }
      result = { ...row, status: 'sending', updatedAt: Date.now() }; store.put(result);
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
/** The caller must revalidate the identity with /auth/me before invoking replay. */
export async function replayQueuedWrites(user: QueueIdentity, send: (row: QueuedWrite) => Promise<void>) {
  const rows = await listQueuedWrites(user);
  for (const candidate of rows) {
    if (identity?.id !== user.id || identity.tenantId !== user.tenantId || identity.role !== user.role) break;
    const row = await claim(candidate.id);
    if (!row) continue;
    if (row.role !== user.role) { await putQueuedWrite({ ...row, status: 'review', message: 'Account permissions changed. Review this write.' }); continue; }
    try { await send(row); await removeQueuedWrite(row.id); window.dispatchEvent(new Event('offline-writes-synced')); }
    catch (error) {
      const failure = error as { response?: { status?: number; data?: { message?: string } }; message?: string };
      await writeFailed(row, failure.response?.status, failure.response?.data?.message);
      if (!failure.response || [401, 403].includes(failure.response.status || 0)) break;
    }
  }
  changed();
}
