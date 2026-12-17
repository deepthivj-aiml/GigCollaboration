import React, { useState } from 'react';
import { X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { REPORT_REASONS } from '../lib/domain-constants.ts';
import { useRegisterFormAgent } from './PageFormAgent.tsx';

interface ReportModalProps {
  targetType: 'idea' | 'profile' | 'message';
  targetId: string;
  targetLabel: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function ReportModal({
  targetType,
  targetId,
  targetLabel,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reason, setReason] = useState<string>('spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useRegisterFormAgent({
    formType: 'report',
    pageTitle: 'Safety Report',
    columns: [
      { key: 'reason', label: 'Reason', filled: Boolean(reason) },
      { key: 'details', label: 'Details', filled: Boolean(details.trim()) },
    ],
    currentValues: { reason, details },
    contextHint: `${targetType}: ${targetLabel}`,
    onApplyFields: (updates) => {
      if (typeof updates.reason === 'string') setReason(updates.reason);
      if (typeof updates.details === 'string') setDetails(updates.details);
    },
    onExecuteAction: async (action, merged) => {
      if (action.type !== 'submit_report') return;
      const res = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reason: String(merged.reason ?? reason),
          details: String(merged.details ?? details),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data.error || 'Could not submit report.' };
      }
      onSubmitted();
      return { ok: true, message: 'Safety report submitted to moderators.' };
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          details,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not submit report.');
        return;
      }
      onSubmitted();
    } catch {
      setError('Could not reach the server to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 space-y-5 shadow-lg">
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <h2 id="report-modal-title" className="font-serif text-xl font-semibold text-stone-900">
              Submit safety report
            </h2>
            <p className="mt-1 text-xs text-stone-500 truncate">{targetLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="report-reason" className="block text-sm font-medium text-stone-800">
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            >
              {REPORT_REASONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-details" className="block text-sm font-medium text-stone-800">
              Context for moderators (optional)
            </label>
            <textarea
              id="report-details"
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={1000}
              placeholder="Briefly describe what happened or why this violates community guidelines..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
