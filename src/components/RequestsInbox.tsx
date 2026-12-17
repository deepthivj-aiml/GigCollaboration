import React, { useEffect, useState } from 'react';
import { Check, FolderKanban, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CollaborationRequestItem } from '../lib/domain-constants.ts';
import { useRegisterFormAgent } from './PageFormAgent.tsx';

interface RequestsInboxProps {
  onOpenIdea: (ideaId: string) => void;
  onOpenWorkspace: (ideaId: string) => void;
  onSelectProfile: (profileId: string) => void;
}

export function RequestsInbox({
  onOpenIdea,
  onOpenWorkspace,
  onSelectProfile,
}: RequestsInboxProps) {
  const [incoming, setIncoming] = useState<CollaborationRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<CollaborationRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'accepted' | 'declined'>('all');

  const loadRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/requests');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load collaboration requests.');
      }
      const data = await res.json();
      setIncoming(data.incoming ?? []);
      setOutgoing(data.outgoing ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleDecide = async (
    requestId: string,
    decision: 'accepted' | 'declined',
  ) => {
    setBusyId(requestId);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/requests/${encodeURIComponent(requestId)}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not update request.');
        return;
      }

      setFeedback(
        decision === 'accepted'
          ? 'Request accepted. Project workspace and messaging are now unlocked for this collaborator.'
          : 'Request declined.',
      );
      await loadRequests();
    } catch {
      setError('Failed to process decision.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingIncoming = incoming.filter((r) => r.status === 'pending');

  useRegisterFormAgent({
    formType: 'assistant',
    pageTitle: 'Requests Inbox',
    columns: [],
    currentValues: {},
    contextHint:
      pendingIncoming.length > 0
        ? `Pending incoming requests -> ${pendingIncoming
            .map(
              (r) =>
                `${r.id}: ${r.counterpart.displayName} wants to join "${r.ideaTitle}" as ${r.roleApplied}`,
            )
            .join(' ; ')}`
        : 'No pending incoming requests.',
    quickActions: pendingIncoming.slice(0, 2).map((r) => ({
      label: `Accept ${r.counterpart.displayName}`,
      prompt: `Accept the pending collaboration request from ${r.counterpart.displayName} (request id ${r.id}).`,
    })),
    onApplyFields: () => {},
    onExecuteAction: async (action) => {
      if (action.type === 'decide_request' && action.targetId && action.decision) {
        await handleDecide(action.targetId, action.decision);
        return {
          ok: true,
          message:
            action.decision === 'accepted'
              ? 'Request accepted and workspace unlocked.'
              : 'Request declined.',
        };
      }
      return undefined;
    },
  });

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="h-8 w-60 rounded bg-stone-200 animate-pulse" />
        <div className="rounded-xl border border-stone-200 bg-white p-8 space-y-4">
          <div className="h-5 w-72 rounded bg-stone-200 animate-pulse" />
          <div className="h-20 w-full rounded bg-stone-100 animate-pulse" />
        </div>
      </div>
    );
  }

  const filteredIncoming =
    statusFilter === 'all' ? incoming : incoming.filter((r) => r.status === statusFilter);
  const filteredOutgoing =
    statusFilter === 'all' ? outgoing : outgoing.filter((r) => r.status === statusFilter);

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="border-b border-stone-200 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-stone-900">
            Collaboration Requests
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Review incoming requests for your ideas and track responses to your applications.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 text-xs self-start sm:self-auto">
          {(['all', 'pending', 'accepted', 'declined'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 capitalize transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-white text-stone-900 font-medium shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {feedback}
        </div>
      )}

      <section className="space-y-4">
        <h2 className="font-serif text-xl font-semibold text-stone-900">
          Incoming Requests ({filteredIncoming.length})
        </h2>

        {filteredIncoming.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
            No incoming requests match this filter.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredIncoming.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs text-stone-500">
                      For{' '}
                      <button
                        type="button"
                        onClick={() => onOpenIdea(item.ideaId)}
                        className="font-medium text-blue-800 hover:underline"
                      >
                        {item.ideaTitle}
                      </button>
                      {item.roleApplied && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>Role: {item.roleApplied}</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-serif text-lg font-semibold text-stone-900">
                      <button
                        type="button"
                        onClick={() => onSelectProfile(item.counterpart.id)}
                        className="hover:text-blue-800 hover:underline text-left"
                      >
                        {item.counterpart.displayName}
                      </button>
                    </h3>
                    {item.counterpart.headline && (
                      <p className="text-xs text-stone-600">{item.counterpart.headline}</p>
                    )}
                  </div>

                  <span className="text-xs font-mono uppercase tracking-wide text-stone-600 shrink-0">
                    {item.status}
                  </span>
                </div>

                <p className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-3.5 text-sm text-stone-700 leading-relaxed">
                  {item.note}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectProfile(item.counterpart.id)}
                    className="text-xs font-medium text-blue-800 hover:underline"
                  >
                    Inspect collaborator profile
                  </button>

                  {item.status === 'pending' ? (
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleDecide(item.id, 'declined')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleDecide(item.id, 'accepted')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Accept collaborator
                      </button>
                    </div>
                  ) : item.status === 'accepted' ? (
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace(item.ideaId)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 hover:underline"
                    >
                      <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                      Open project workspace
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-xl font-semibold text-stone-900">
          Outgoing Requests ({filteredOutgoing.length})
        </h2>

        {filteredOutgoing.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
            No outgoing requests match this filter.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredOutgoing.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-stone-200 bg-white p-6 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-stone-900">
                      <button
                        type="button"
                        onClick={() => onOpenIdea(item.ideaId)}
                        className="hover:text-blue-800 hover:underline text-left"
                      >
                        {item.ideaTitle}
                      </button>
                    </h3>
                    <p className="mt-1 text-xs text-stone-500">
                      Led by{' '}
                      <button
                        type="button"
                        onClick={() => onSelectProfile(item.counterpart.id)}
                        className="font-medium text-stone-800 hover:underline"
                      >
                        {item.counterpart.displayName}
                      </button>
                      {item.roleApplied && ` · Applied as ${item.roleApplied}`}
                    </p>
                  </div>

                  <span
                    className={`text-xs font-mono uppercase tracking-wide shrink-0 ${
                      item.status === 'accepted'
                        ? 'text-emerald-700'
                        : item.status === 'declined'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>

                <p className="text-sm text-stone-600">&ldquo;{item.note}&rdquo;</p>

                {item.status === 'accepted' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace(item.ideaId)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900"
                    >
                      <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                      Open workspace & messaging
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
