import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  FolderKanban,
  Lock,
  Pencil,
  ShieldBan,
  Unlock,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { OwnProfile } from '../lib/profile-validation.ts';
import type { IdeaDetailPayload, PublicIdea } from '../lib/domain-constants.ts';
import { ReportModal } from './ReportModal.tsx';
import { useAgentControls, useRegisterFormAgent } from './PageFormAgent.tsx';

interface IdeaDetailViewProps {
  ideaId: string;
  currentUser: OwnProfile | null;
  onSignIn: () => void;
  onBack: () => void;
  onEditIdea: (idea: PublicIdea) => void;
  onOpenWorkspace: (ideaId: string) => void;
  onSelectProfile: (profileId: string) => void;
}

export function IdeaDetailView({
  ideaId,
  currentUser,
  onSignIn,
  onBack,
  onEditIdea,
  onOpenWorkspace,
  onSelectProfile,
}: IdeaDetailViewProps) {
  const [detail, setDetail] = useState<IdeaDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [roleApplied, setRoleApplied] = useState('');
  const [note, setNote] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);

  const [showReportModal, setShowReportModal] = useState(false);
  const [safetyFeedback, setSafetyFeedback] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const url = `/api/ideas/${encodeURIComponent(ideaId)}`;
      const res = currentUser ? await authFetch(url) : await fetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Project idea unavailable.');
      }
      const data = (await res.json()) as IdeaDetailPayload;
      setDetail(data);
      if (data.idea.rolesNeeded.length > 0 && !roleApplied) {
        setRoleApplied(data.idea.rolesNeeded[0]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load project idea.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [ideaId, currentUser?.id]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRequest(true);
    setRequestFeedback(null);

    try {
      const res = await authFetch(`/api/ideas/${encodeURIComponent(ideaId)}/requests`, {
        method: 'POST',
        body: JSON.stringify({ roleApplied, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRequestFeedback(data.error || data.errors?.note || 'Could not send request.');
        return;
      }
      setShowRequestForm(false);
      setNote('');
      await loadDetail();
    } catch {
      setRequestFeedback('Network error while sending request.');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleBlockOwner = async () => {
    if (!detail) return;
    setBlocking(true);
    try {
      const res = await authFetch('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ blockedUserId: detail.idea.ownerId }),
      });
      if (res.ok) {
        onBack();
      } else {
        const data = await res.json().catch(() => ({}));
        setSafetyFeedback(data.error || 'Could not block user.');
      }
    } finally {
      setBlocking(false);
    }
  };

  const canApply = Boolean(
    detail &&
      currentUser?.id !== detail.idea.ownerId &&
      !detail.myMembership &&
      !detail.myRequest &&
      detail.idea.status !== 'published',
  );

  useRegisterFormAgent(
    canApply && detail
      ? {
          formType: 'request',
          pageTitle: 'Collaboration Request',
          columns: [
            { key: 'roleApplied', label: 'Role', filled: Boolean(roleApplied.trim()) },
            { key: 'note', label: 'Intro Note', filled: Boolean(note.trim()) },
          ],
          currentValues: { roleApplied, note },
          contextHint: detail.idea.rolesNeeded.join(', '),
          onApplyFields: (updates) => {
            let applied = false;
            if (typeof updates.roleApplied === 'string') {
              setRoleApplied(updates.roleApplied);
              applied = true;
            }
            if (typeof updates.note === 'string') {
              setNote(updates.note);
              applied = true;
            }
            if (applied) {
              setShowRequestForm(true);
            }
          },
          onExecuteAction: async (action, merged) => {
            if (action.type !== 'send_request') return;
            const role = String(merged.roleApplied ?? roleApplied).trim() || detail.idea.rolesNeeded[0] || 'Collaborator';
            const introNote = String(merged.note ?? note).trim();
            if (introNote.length < 10) {
              setShowRequestForm(true);
              return {
                ok: false,
                message: 'Please share a brief 1-2 sentence introduction note before sending.',
              };
            }
            const res = await authFetch(
              `/api/ideas/${encodeURIComponent(ideaId)}/requests`,
              {
                method: 'POST',
                body: JSON.stringify({ roleApplied: role, note: introNote }),
              },
            );
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              return { ok: false, message: data.error || 'Could not send request.' };
            }
            setShowRequestForm(false);
            setNote('');
            await loadDetail();
            return {
              ok: true,
              message: `Collaboration request sent for "${role}".`,
              linkLabel: 'View Requests',
              linkRoute: '#/requests',
            };
          },
        }
      : null,
  );

  const { openAgent } = useAgentControls();

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="h-6 w-32 rounded bg-stone-200 animate-pulse" />
        <div className="rounded-xl border border-stone-200 bg-white p-8 space-y-4">
          <div className="h-8 w-80 rounded bg-stone-200 animate-pulse" />
          <div className="h-24 w-full rounded bg-stone-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to ideas
        </button>
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <h1 className="font-serif text-2xl font-semibold text-stone-900">
            Idea unavailable
          </h1>
          <p className="mt-2 text-sm text-stone-600">{error ?? 'Project idea not found.'}</p>
        </div>
      </div>
    );
  }

  const { idea, myMembership, myRequest } = detail;
  const isOwner = currentUser?.id === idea.ownerId;
  const isMember = Boolean(myMembership);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to explore
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {isOwner && (
            <button
              type="button"
              onClick={() => onEditIdea(idea)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit idea
            </button>
          )}
          {isMember && (
            <button
              type="button"
              onClick={() => onOpenWorkspace(idea.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
            >
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              Open workspace
            </button>
          )}
        </div>
      </div>

      {safetyFeedback && (
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800">
          {safetyFeedback}
        </div>
      )}

      <article className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 space-y-8">
        <header className="space-y-4 border-b border-stone-200 pb-6">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-stone-500">
            <span className="font-medium text-stone-800">{idea.field}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{idea.commitment}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{idea.compensationType}</span>
            {idea.compensationDetails && (
              <>
                <span aria-hidden="true">·</span>
                <span>{idea.compensationDetails}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="capitalize font-medium text-stone-700">
              Status: {idea.status.replace('_', ' ')}
            </span>
          </div>

          <h1 className="font-serif text-3xl font-semibold text-stone-900">{idea.title}</h1>

          <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-stone-600">
            <div>
              Proposed by{' '}
              <button
                type="button"
                onClick={() => onSelectProfile(idea.owner.id)}
                className="font-medium text-blue-800 hover:underline"
              >
                {idea.owner.displayName}
              </button>
              {idea.owner.headline && (
                <span className="text-stone-500"> — {idea.owner.headline}</span>
              )}
            </div>
            <span className="text-xs font-mono tabular-nums text-stone-500">
              {idea.memberCount} team member(s)
            </span>
          </div>
        </header>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Summary
          </h2>
          <p className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
            {idea.summary}
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Project Goal
          </h2>
          <p className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
            {idea.goal}
          </p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-stone-200 pt-6">
          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Roles Needed {canApply ? '(click role to apply)' : ''}
            </h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {idea.rolesNeeded.map((role) =>
                canApply && currentUser ? (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      setRoleApplied(role);
                      setShowRequestForm(true);
                    }}
                    className="rounded border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-stone-800 hover:border-blue-800 hover:text-blue-800 transition-colors"
                  >
                    {role}
                  </button>
                ) : (
                  <span
                    key={role}
                    className="rounded border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-stone-800"
                  >
                    {role}
                  </span>
                ),
              )}
            </div>
          </div>

          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Skills Needed
            </h2>
            {idea.skillsNeeded.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {idea.skillsNeeded.map((skill) => (
                  <span
                    key={skill}
                    className="rounded border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-stone-800"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-stone-500">Open to adaptable skillsets.</p>
            )}
          </div>
        </section>

        {idea.isDetailsPrivate && (
          <section className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-stone-600">
              {idea.detailsLocked ? (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Private Technical Details (Locked)
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Private Technical Details (Unlocked for Members)
                </>
              )}
            </div>
            {idea.detailsLocked ? (
              <p className="text-sm text-stone-600">
                The project lead marked detailed methodology and architecture notes as private.
                Send a collaboration request below—once accepted, these details and team
                messaging unlock automatically.
              </p>
            ) : (
              <p className="text-sm text-stone-800 leading-relaxed whitespace-pre-line">
                {idea.privateDetails}
              </p>
            )}
          </section>
        )}

        {!isOwner && !isMember && (
          <section className="border-t border-stone-200 pt-6 space-y-4">
            {!currentUser ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-stone-900">
                    Interested in collaborating?
                  </h2>
                  <p className="text-sm text-stone-600">
                    Sign in to send a short note to the project lead. Email addresses stay hidden.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0"
                >
                  Sign in to request interest
                </button>
              </div>
            ) : myRequest ? (
              <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-4 flex items-start gap-3">
                {myRequest.status === 'pending' ? (
                  <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2
                    className="h-5 w-5 text-stone-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-1 text-sm">
                  <p className="font-medium text-stone-900 capitalize">
                    Your collaboration request is {myRequest.status}
                  </p>
                  <p className="text-xs text-stone-600">
                    Role: {myRequest.roleApplied || 'General contributor'} · Note: &ldquo;
                    {myRequest.note}&rdquo;
                  </p>
                </div>
              </div>
            ) : idea.status === 'published' ? (
              <p className="text-sm text-stone-600">
                This project has already published its final outcomes.
              </p>
            ) : showRequestForm ? (
              <form onSubmit={handleRequestSubmit} className="space-y-4">
                <h2 className="font-serif text-xl font-semibold text-stone-900">
                  Request interest
                </h2>
                {requestFeedback && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                  >
                    {requestFeedback}
                  </div>
                )}
                <div>
                  <label
                    htmlFor="request-role"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Role you are applying for
                  </label>
                  <input
                    id="request-role"
                    type="text"
                    value={roleApplied}
                    onChange={(e) => setRoleApplied(e.target.value)}
                    placeholder="e.g. ML Engineer"
                    className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="request-note"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Short introduction note
                  </label>
                  <textarea
                    id="request-note"
                    required
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Briefly explain your relevant experience and what you would like to contribute..."
                    className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
                  />
                </div>
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowRequestForm(false)}
                    className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingRequest}
                    className="rounded-lg bg-blue-800 px-5 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50"
                  >
                    {submittingRequest ? 'Sending...' : 'Send request'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-stone-900">
                    Request to join this project
                  </h2>
                  <p className="text-sm text-stone-600">
                    Send a short note to the lead. You will receive an email when they accept
                    or decline.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openAgent(
                        `Draft a strong collaboration request for the ${roleApplied || idea.rolesNeeded[0] || 'collaborator'} role using my profile skills and send it for me.`,
                      )
                    }
                    className="rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-800 whitespace-nowrap shrink-0"
                  >
                    Ask Agent to Request
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRequestForm(true)}
                    className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0"
                  >
                    Request interest
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {currentUser && !isOwner && (
          <footer className="border-t border-stone-200 pt-4 flex flex-wrap items-center justify-end gap-4 text-xs text-stone-500">
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="inline-flex items-center gap-1 hover:text-red-700 transition-colors"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              Report idea
            </button>
            <button
              type="button"
              onClick={handleBlockOwner}
              disabled={blocking}
              className="inline-flex items-center gap-1 hover:text-red-700 transition-colors disabled:opacity-50"
            >
              <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
              {blocking ? 'Blocking...' : `Block ${idea.owner.displayName}`}
            </button>
          </footer>
        )}
      </article>

      {showReportModal && (
        <ReportModal
          targetType="idea"
          targetId={idea.id}
          targetLabel={idea.title}
          onClose={() => setShowReportModal(false)}
          onSubmitted={() => {
            setShowReportModal(false);
            setSafetyFeedback('Report submitted for moderator review.');
          }}
        />
      )}
    </div>
  );
}
