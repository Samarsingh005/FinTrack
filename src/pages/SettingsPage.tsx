import { RefreshCw } from 'lucide-react';
import { type ReactNode } from 'react';
import { useApp } from '../state';
import { OpeningBalances } from '../ui/OpeningBalances';
import { formatRelative } from '../ui/relative';
import { toast } from '../ui/Toast';
import { AboutSection, BackupSection, CategoriesSection, NotificationsSection, Section, TimezoneSection, TrashSection } from './settings/sections';

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="text-mute">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

export function SettingsPage() {
  const mode = useApp((s) => s.mode);
  const sync = useApp((s) => s.sync);
  const cloud = useApp((s) => s.cloudConfigured);
  const syncNow = useApp((s) => s.syncNow);
  const lock = useApp((s) => s.lock);
  const resetDummy = useApp((s) => s.resetDummy);

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-display text-3xl">Settings</h1>

      <Section title="Profile">
        <dl className="space-y-3">
          <Row label="Showing" value={mode === 'real' ? 'Your records' : 'Sample data'} />
          {mode === 'real' && <Row label="Opened until" value="Midnight tonight" />}
        </dl>
        {mode === 'real' ? (
          <div className="space-y-2">
            <button type="button" className="btn-quiet" onClick={() => void lock('manual')}>
              Switch to sample data
            </button>
            <p className="text-xs text-mute">Five quick taps anywhere on the screen do the same thing. Your records stay saved.</p>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              className="btn-quiet"
              onClick={async () => {
                await resetDummy();
                toast('Sample data reset');
              }}
            >
              Reset sample data
            </button>
            <p className="text-xs text-mute">Sample data is made up and stays on this device. Changing it never touches real records.</p>
          </div>
        )}
      </Section>

      <Section title="Opening balances">
        <OpeningBalances />
      </Section>

      {mode === 'real' && (
        <Section title="Sync">
          <dl className="space-y-3">
            <Row label="Cloud" value={cloud ? 'Connected' : 'Not set up (saved on this device only)'} />
            {cloud && <Row label="Status" value={sync.state === 'idle' ? (sync.pending > 0 ? `${sync.pending} waiting` : 'Up to date') : sync.message || sync.state} />}
            {cloud && <Row label="Last synced" value={sync.lastSyncedAt ? formatRelative(sync.lastSyncedAt) : 'Not yet'} />}
          </dl>
          {cloud && (
            <button type="button" className="btn-quiet" onClick={() => void syncNow()}>
              <RefreshCw size={15} aria-hidden />
              Sync now
            </button>
          )}
        </Section>
      )}

      <CategoriesSection />
      <NotificationsSection />
      <TrashSection />
      <BackupSection />
      <TimezoneSection />
      <AboutSection version={__APP_VERSION__} mode={mode} />
    </div>
  );
}
