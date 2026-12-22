'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RotateCcw } from 'lucide-react';
import { AdminShell } from '@/components/admin/admin-shell';
import { Problems } from '@/components/admin/ui';
import { useUI } from '@/components/providers/ui-provider';

interface Version {
  id: string;
  file: 'settings' | 'products';
  savedAt: string;
  summary: string;
}

export default function AdminHistoryPage() {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [writable, setWritable] = useState<boolean | undefined>();
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const { toast } = useUI();

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/history', { cache: 'no-store' }).catch(() => null);
    if (!res?.ok) return setProblems(['Could not load the history.']);
    const data = (await res.json()) as { versions: Version[]; writable: boolean };
    setVersions(data.versions);
    setWritable(data.writable);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(version: Version) {
    setBusy(true);
    setProblems([]);
    const res = await fetch('/api/admin/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: version.id }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy(false);
    setAsking(null);
    if (!res?.ok) return setProblems(data?.problems ?? ['That version could not be restored.']);
    toast({ title: `${label(version)} restored`, description: 'What it replaced is in the list now.', variant: 'success' });
    void load();
  }

  return (
    <AdminShell
      title="History"
      description="Every save keeps the version before it, on this computer. Restoring one can itself be undone."
      writable={writable}
    >
      <Problems problems={problems} />
      <div className="rounded-card border border-line bg-surface">
        {versions === null && problems.length === 0 && <div className="skeleton h-40 rounded-card" />}
        {versions?.length === 0 && (
          <p className="flex items-center gap-3 p-6 text-sm text-ink-muted">
            <History size={18} aria-hidden />
            {writable === false
              ? 'A deployed store keeps its history in git. Run the studio locally to see earlier saves.'
              : 'Nothing yet. The first version appears when you save a change.'}
          </p>
        )}
        <ul className="divide-y divide-line">
          {versions?.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div>
                <p className="text-sm font-medium text-ink">{label(v)}</p>
                <p className="text-xs text-ink-muted">
                  {new Date(v.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                  {v.summary}
                </p>
              </div>
              {asking === v.id ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => restore(v)} disabled={busy} className="btn-primary px-5 py-2 text-sm">
                    {busy && <Loader2 size={14} className="animate-spin" />} Restore it
                  </button>
                  <button type="button" onClick={() => setAsking(null)} className="btn-ghost text-sm">
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setAsking(v.id)} className="btn-outline px-5 py-2 text-sm">
                  <RotateCcw size={14} aria-hidden /> Restore
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </AdminShell>
  );
}

const label = (v: Version) => (v.file === 'settings' ? 'Store settings' : 'Products');
