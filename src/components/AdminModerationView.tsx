import React, { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, UserPlus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AdminReportItem } from '../lib/domain-constants.ts';

interface AdminAccountItem {
  id: string;
  displayName: string;
  email: string;
  isPrimary: boolean;
  createdAt: string;
}

export function AdminModerationView() {
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [admins, setAdmins] = useState<AdminAccountItem[]>([]);
  const [configuredEmails, setConfiguredEmails] = useState<string[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMessage, setAdminMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/reports?status=${encodeURIComponent(filter)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load moderation queue.');
      }
      const data = await res.json();
      setReports(data.reports ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  const loadModerators = async () => {
    try {
      const res = await authFetch('/api/admin/moderators');
      if (!res.ok) return;
      const data = await res.json();
      setAdmins(data.admins ?? []);
      setConfiguredEmails(data.configuredEmails ?? []);
    } catch {
      // Ignore secondary panel load errors
    }
  };

  useEffect(() => {
    loadReports();
  }, [filter]);

  useEffect(() => {
    loadModerators();
  }, []);

  const handleAction = async (
    reportId: string,
    action: 'dismiss' | 'remove_idea' | 'delete_message' | 'suspend_user' | 'unsuspend_user',
  ) => {
    setBusyId(reportId);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Moderation action failed.');
        return;
      }
      await loadReports();
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAdminEmail.trim();
    if (!trimmed) return;
    setAdminBusy(true);
    setAdminMessage(null);
    try {
      const res = await authFetch('/api/admin/moderators', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed, role: 'admin' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAdminMessage({
          tone: 'error',
          text: data.error || 'Could not grant admin access.',
        });
        return;
      }
      setNewAdminEmail('');
      setAdminMessage({
        tone: 'success',
        text: `${data.account?.email ?? trimmed} now has admin moderation access.`,
      });
      await loadModerators();
    } finally {
      setAdminBusy(false);
    }
  };

  const handleRevokeAdmin = async (email: string) => {
    setAdminBusy(true);
    setAdminMessage(null);
    try {
      const res = await authFetch('/api/admin/moderators', {
        method: 'POST',
        body: JSON.stringify({ email, role: 'member' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAdminMessage({
          tone: 'error',
          text: data.error || 'Could not revoke admin access.',
        });
        return;
      }
      setAdminMessage({
        tone: 'success',
        text: `Removed admin access from ${email}.`,
      });
      await loadModerators();
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-stone-900">
            Moderation Queue
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Review safety reports submitted by community members and manage administrator access.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {(['open', 'resolved', 'dismissed', 'all'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`rounded px-3 py-1.5 capitalize font-medium ${
                filter === status
                  ? 'bg-stone-900 text-white'
                  : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Administrator Access Panel */}
      <section className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-blue-800 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-stone-900">
                Administrator Emails
              </h2>
              <p className="text-xs text-stone-500">
                Default primary admin:{' '}
                <span className="font-mono text-stone-800">
                  {configuredEmails.join(', ') || 'deepthiivjaks@gmail.com'}
                </span>
              </p>
            </div>
          </div>
        </div>

        {admins.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {admins.map((admin) => (
              <div
                key={admin.id}
                className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-xs"
              >
                <span className="font-medium text-stone-900">{admin.displayName}</span>
                <span className="font-mono text-stone-600">{admin.email}</span>
                {admin.isPrimary ? (
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-800">
                    Primary
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={adminBusy}
                    onClick={() => handleRevokeAdmin(admin.email)}
                    className="text-stone-500 hover:text-red-700 font-medium"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleGrantAdmin} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="email"
            required
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            placeholder="Grant admin access to a signed-in user email..."
            aria-label="Additional admin email"
            className="flex-1 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
          />
          <button
            type="submit"
            disabled={adminBusy || !newAdminEmail.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add admin email
          </button>
        </form>

        {adminMessage && (
          <div
            role={adminMessage.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-lg px-3 py-2 text-xs ${
              adminMessage.tone === 'error'
                ? 'border border-red-200 bg-red-50 text-red-800'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {adminMessage.text}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 h-48 animate-pulse" />
      ) : reports.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-10 text-center space-y-2">
          <ShieldAlert className="h-7 w-7 mx-auto text-stone-400" aria-hidden="true" />
          <p className="text-sm text-stone-600">No reports in this queue.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((rep) => (
            <article
              key={rep.id}
              className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-mono uppercase text-stone-500">
                    {rep.targetType} · Reason: {rep.reason} · Status: {rep.status}
                  </div>
                  <h2 className="font-serif text-lg font-semibold text-stone-900">
                    {rep.targetSummary}
                  </h2>
                  <p className="text-xs text-stone-500">
                    Reported by {rep.reporter?.displayName ?? 'Unknown'} on{' '}
                    {new Date(rep.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              {rep.details && (
                <p className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-3 text-sm text-stone-700">
                  {rep.details}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyId === rep.id}
                  onClick={() => handleAction(rep.id, 'dismiss')}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                >
                  Dismiss
                </button>
                {rep.targetType === 'idea' && (
                  <button
                    type="button"
                    disabled={busyId === rep.id}
                    onClick={() => handleAction(rep.id, 'remove_idea')}
                    className="rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-900 disabled:opacity-50"
                  >
                    Remove idea
                  </button>
                )}
                {rep.targetType === 'message' && (
                  <button
                    type="button"
                    disabled={busyId === rep.id}
                    onClick={() => handleAction(rep.id, 'delete_message')}
                    className="rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-900 disabled:opacity-50"
                  >
                    Delete message
                  </button>
                )}
                {rep.targetOwnerId && (
                  <button
                    type="button"
                    disabled={busyId === rep.id}
                    onClick={() =>
                      handleAction(
                        rep.id,
                        rep.targetOwnerSuspended ? 'unsuspend_user' : 'suspend_user',
                      )
                    }
                    className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    {rep.targetOwnerSuspended ? 'Unsuspend user' : 'Suspend user'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

