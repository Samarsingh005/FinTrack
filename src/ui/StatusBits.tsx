import { Check, CloudOff, RefreshCw, ShieldAlert, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { formatRelative } from './relative';
import { useApp } from '../state';

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Real mode only: whether what you entered has reached the cloud. */
export function SyncChip() {
  const sync = useApp((s) => s.sync);
  const syncNow = useApp((s) => s.syncNow);
  const cloud = useApp((s) => s.cloudConfigured);

  let label: string;
  let Icon = Check;
  let tone = 'text-emerald';
  if (!cloud) {
    label = 'Saved on this device';
    tone = 'text-mute';
  } else if (sync.state === 'syncing') {
    label = 'Syncing';
    Icon = RefreshCw;
    tone = 'text-brand';
  } else if (sync.state === 'offline') {
    label = sync.pending > 0 ? `Offline, ${sync.pending} waiting` : 'Offline';
    Icon = CloudOff;
    tone = 'text-amber';
  } else if (sync.state === 'auth') {
    label = 'Sign in again to sync';
    Icon = ShieldAlert;
    tone = 'text-amber';
  } else if (sync.state === 'error') {
    label = 'Sync problem';
    Icon = TriangleAlert;
    tone = 'text-ruby';
  } else {
    label = sync.pending > 0 ? `${sync.pending} waiting` : 'Synced';
  }

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      disabled={!cloud}
      title={sync.lastSyncedAt ? `Last synced ${formatRelative(sync.lastSyncedAt)}` : sync.message}
      className={`inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 text-xs font-medium ${tone}`}
    >
      <Icon size={13} className={sync.state === 'syncing' ? 'animate-spin' : ''} aria-hidden />
      {label}
    </button>
  );
}

export function SampleChip() {
  return <span className="rounded-full border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-mute">Sample data</span>;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="flex items-center gap-2 border-b border-hairline bg-amber/10 px-4 py-2 text-sm text-amber">
      <CloudOff size={15} aria-hidden />
      You’re offline. Anything you add is saved on this device.
    </div>
  );
}

/**
 * Keeps the installed app fresh. It looks for a new version when the app opens, whenever you come back to it,
 * when the phone gets internet, and every 10 minutes. A new version is applied by itself when nothing is open
 * on screen; if you are in the middle of a form, it asks first so nothing you typed is lost.
 */
const CHECK_EVERY_MS = 10 * 60_000;

function safeToReload(): boolean {
  if (document.querySelector('dialog[open]')) return false;
  const el = document.activeElement;
  return !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement);
}

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine) void registration.update().catch(() => undefined);
      };
      check();
      window.setInterval(check, CHECK_EVERY_MS);
      window.addEventListener('online', check);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });

  // Apply a waiting update straight away when it is safe, and again whenever the app comes back into view.
  useEffect(() => {
    if (!needRefresh) return;
    const tryApply = () => {
      if (document.visibilityState === 'visible' && safeToReload()) void updateServiceWorker(true);
    };
    const id = window.setTimeout(tryApply, 1200);
    document.addEventListener('visibilitychange', tryApply);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', tryApply);
    };
  }, [needRefresh, updateServiceWorker]);

  useEffect(() => {
    if (!offlineReady) return;
    const id = setTimeout(() => setOfflineReady(false), 4000);
    return () => clearTimeout(id);
  }, [offlineReady, setOfflineReady]);

  if (!needRefresh && !offlineReady) return null;
  return (
    <div role="status" className="safe-bottom fixed inset-x-0 bottom-20 z-50 mx-auto w-[min(92vw,26rem)] md:bottom-6">
      <div className="panel flex items-center justify-between gap-3 border-brand/30 px-4 py-3 shadow-lift">
        {needRefresh ? (
          <>
            <p className="text-sm">A new version is ready.</p>
            <div className="flex gap-2">
              <button className="btn-quiet px-3 py-1.5" onClick={() => setNeedRefresh(false)}>
                Later
              </button>
              <button className="btn-primary px-3 py-1.5" onClick={() => void updateServiceWorker(true)}>
                Update
              </button>
            </div>
          </>
        ) : (
          <p className="text-sm">Ready to use offline.</p>
        )}
      </div>
    </div>
  );
}
