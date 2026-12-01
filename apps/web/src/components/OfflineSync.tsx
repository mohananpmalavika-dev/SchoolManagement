'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/contexts/AuthContext';
import { listQueuedWrites, offlineHeaders, putQueuedWrite, queueChanged, removeQueuedWrite, replayQueuedWrites, type QueuedWrite } from '@/lib/offline-queue';

export function OfflineSync() {
  const { user } = useAuth();
  const [storedRows, setRows] = useState<QueuedWrite[]>([]);
  // Never render the previous account's queue while account-change effects settle.
  const rows = user ? storedRows.filter(row => row.userId === user.id &&
    (user.role === 'SUPER_ADMIN' || row.tenantId === user.tenantId)) : [];
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const syncing = useRef(false);
  const identity = user ? JSON.stringify([user.id, user.tenantId, user.role]) : '';
  const mountedUser = useRef('');
  useEffect(() => {
    mountedUser.current = identity;
    return () => { mountedUser.current = ''; };
  }, [identity]);
  const load = useCallback(async () => {
    if (!user) { setRows([]); return; }
    try { const writes = await listQueuedWrites(user); if (mountedUser.current === identity) setRows(writes); }
    catch { /* Storage may be unavailable in private browsing. Online writes still work. */ }
  }, [user, identity]);
  const sync = useCallback(async () => {
    if (!user || syncing.current || !navigator.onLine) return;
    syncing.current = true; setBusy(true); setError('');
    try {
      const pending = await listQueuedWrites(user);
      if (!pending.some(row => row.status === 'pending' || row.status === 'sending' && Date.now() - row.updatedAt >= 90000)) return;
      // Cookies or bearer tokens may now belong to another account. Check before replay.
      const { data: current } = await apiClient.get('/auth/me');
      if (current.id !== user.id || current.tenantId !== user.tenantId || current.role !== user.role) throw new Error('Sign in to the original account before syncing.');
      await replayQueuedWrites(user, async row => { await apiClient.post(row.path, JSON.parse(row.body), { headers: offlineHeaders(row) }); });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Sign in and reconnect before syncing.'); }
    finally { syncing.current = false; setBusy(false); await load(); }
  }, [user, load]);
  useEffect(() => {
    setRows([]);
    if (!user) return;
    const changed = () => { void load(); };
    const connection = () => { setOnline(navigator.onLine); if (navigator.onLine) void sync(); };
    const message = (event: MessageEvent) => { if (event.data?.type === 'OFFLINE_SYNC_REQUESTED') void sync(); };
    window.addEventListener(queueChanged, changed);
    window.addEventListener('online', connection); window.addEventListener('offline', connection);
    navigator.serviceWorker?.addEventListener('message', message);
    const timer = window.setInterval(() => { void load(); if (navigator.onLine) void sync(); }, 30000);
    setOnline(navigator.onLine); void load(); void sync();
    return () => { window.removeEventListener(queueChanged, changed); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); navigator.serviceWorker?.removeEventListener('message', message); window.clearInterval(timer); };
  }, [user, load, sync]);
  if (!user || !rows.length && online) return null;
  return <section className="state-box mb-4" aria-label="Pending writes">
    <p role="status"><strong>{online ? 'Pending writes' : 'Offline'}</strong> · {rows.length} writes on this device awaiting confirmation.</p>
    <p className="text-sm">Attendance, marks, manual fee receipts and admission applications sync after you reconnect and sign in. Queued writes are not yet official school records.</p>
    {error && <p role="alert">{error}</p>}
    {!!rows.length && <><button type="button" className="underline mt-2" disabled={busy || !online} onClick={() => void sync()}>{busy ? 'Syncing…' : 'Sync now'}</button>
      <details className="mt-3"><summary>Review pending writes</summary><ul className="space-y-4 mt-3">{rows.map(row => <li key={row.id} className="border rounded p-3">
        <p>{row.path.replace('/workspace/', '').replace('/operations/', '')} · {new Date(row.createdAt).toLocaleString()} · {row.status === 'review' ? 'Needs review' : 'Awaiting confirmation'}</p>
        {row.message && <p>{row.message}</p>}
        <details><summary>Saved values</summary><pre className="text-xs overflow-auto max-h-48">{JSON.stringify(JSON.parse(row.body), null, 2)}</pre></details>
        {row.status === 'review' && <button type="button" className="underline mr-4" disabled={busy || !online} onClick={async () => { await putQueuedWrite({ ...row, status: 'pending' }); await sync(); }}>Check server outcome</button>}
        <button type="button" className="underline" disabled={busy} onClick={async () => { if (window.confirm('Remove this local copy? This does not undo any write already saved on the server.')) { await removeQueuedWrite(row.id); await load(); } }}>Remove local copy</button>
      </li>)}</ul></details></>}
  </section>;
}
