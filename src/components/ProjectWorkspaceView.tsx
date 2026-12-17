import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FileCheck2,
  Flag,
  Link2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { OwnProfile } from '../lib/profile-validation.ts';
import {
  LINK_CATEGORIES,
  type ProjectWorkspaceData,
} from '../lib/domain-constants.ts';
import { ReportModal } from './ReportModal.tsx';
import { useRegisterFormAgent } from './PageFormAgent.tsx';

interface ProjectWorkspaceViewProps {
  ideaId: string;
  currentUser: OwnProfile;
  onBack: () => void;
  onOpenPublish: (ideaId: string) => void;
  onOpenIdea: (ideaId: string) => void;
  onSelectProfile: (profileId: string) => void;
}

export function ProjectWorkspaceView({
  ideaId,
  currentUser,
  onBack,
  onOpenPublish,
  onOpenIdea,
  onSelectProfile,
}: ProjectWorkspaceViewProps) {
  const [workspace, setWorkspace] = useState<ProjectWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Milestones form
  const [msTitle, setMsTitle] = useState('');
  const [msDueDate, setMsDueDate] = useState('');
  const [addingMs, setAddingMs] = useState(false);

  // Links form
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkCategory, setLinkCategory] = useState<string>('repo');
  const [addingLink, setAddingLink] = useState(false);

  // Messaging form
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [msFilter, setMsFilter] = useState<'all' | 'todo' | 'in_progress' | 'done'>('all');

  // Report message modal
  const [reportingMessageId, setReportingMessageId] = useState<string | null>(null);
  const [safetyBanner, setSafetyBanner] = useState<string | null>(null);

  const loadWorkspace = async () => {
    setError(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load project workspace.');
      }
      const data = await res.json();
      setWorkspace(data.workspace);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadWorkspace();
  }, [ideaId]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim()) return;
    setAddingMs(true);
    setActionError(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}/milestones`, {
        method: 'POST',
        body: JSON.stringify({
          title: msTitle.trim(),
          status: 'todo',
          dueDate: msDueDate || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'Could not add milestone.');
        return;
      }
      setMsTitle('');
      setMsDueDate('');
      await loadWorkspace();
    } finally {
      setAddingMs(false);
    }
  };

  const handleCycleMilestoneStatus = async (milestoneId: string, currentStatus: string) => {
    const nextStatus =
      currentStatus === 'todo'
        ? 'in_progress'
        : currentStatus === 'in_progress'
          ? 'done'
          : 'todo';
    const res = await authFetch(
      `/api/projects/${encodeURIComponent(ideaId)}/milestones/${encodeURIComponent(milestoneId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      },
    );
    if (res.ok) {
      await loadWorkspace();
    }
  };

  const handleDeleteMilestone = async (milestoneId: string) => {
    const res = await authFetch(
      `/api/projects/${encodeURIComponent(ideaId)}/milestones/${encodeURIComponent(milestoneId)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      await loadWorkspace();
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkLabel.trim() || !linkUrl.trim()) return;
    setAddingLink(true);
    setActionError(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}/links`, {
        method: 'POST',
        body: JSON.stringify({
          label: linkLabel.trim(),
          url: linkUrl.trim(),
          category: linkCategory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.errors?.url || data.error || 'Could not save link.');
        return;
      }
      setLinkLabel('');
      setLinkUrl('');
      await loadWorkspace();
    } finally {
      setAddingLink(false);
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    const res = await authFetch(
      `/api/projects/${encodeURIComponent(ideaId)}/links/${encodeURIComponent(linkId)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      await loadWorkspace();
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setSendingMsg(true);
    setActionError(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: msgBody.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'Could not send message.');
        return;
      }
      setMsgBody('');
      await loadWorkspace();
    } finally {
      setSendingMsg(false);
    }
  };

  useRegisterFormAgent(
    workspace
      ? {
          formType: 'workspace',
          pageTitle: 'Workspace',
          columns: [
            { key: 'milestoneTitle', label: 'Milestone Title', filled: Boolean(msTitle.trim()) },
            { key: 'milestoneDueDate', label: 'Due Date', filled: Boolean(msDueDate.trim()) },
            { key: 'linkLabel', label: 'Link Label', filled: Boolean(linkLabel.trim()) },
            { key: 'linkUrl', label: 'Link URL', filled: Boolean(linkUrl.trim()) },
            { key: 'linkCategory', label: 'Link Category', filled: Boolean(linkCategory) },
            { key: 'messageBody', label: 'Team Message', filled: Boolean(msgBody.trim()) },
          ],
          currentValues: {
            milestoneTitle: msTitle,
            milestoneDueDate: msDueDate,
            linkLabel,
            linkUrl,
            linkCategory,
            messageBody: msgBody,
          },
          contextHint: [
            `Project: ${workspace.idea.title}`,
            workspace.milestones.length > 0
              ? `Milestones: ${workspace.milestones
                  .map((m) => `${m.id}: "${m.title}" [${m.status}]`)
                  .join(', ')}`
              : '',
          ]
            .filter(Boolean)
            .join(' | '),
          onApplyFields: (updates) => {
            if (typeof updates.milestoneTitle === 'string') setMsTitle(updates.milestoneTitle);
            if (typeof updates.milestoneDueDate === 'string') setMsDueDate(updates.milestoneDueDate);
            if (typeof updates.linkLabel === 'string') setLinkLabel(updates.linkLabel);
            if (typeof updates.linkUrl === 'string') setLinkUrl(updates.linkUrl);
            if (typeof updates.linkCategory === 'string') setLinkCategory(updates.linkCategory);
            if (typeof updates.messageBody === 'string') setMsgBody(updates.messageBody);
          },
          onExecuteAction: async (action, merged) => {
            if (action.type === 'add_milestone') {
              const titleVal = String(merged.milestoneTitle ?? msTitle).trim();
              if (titleVal.length < 2) {
                return { ok: false, message: 'Provide a milestone title (at least 2 chars).' };
              }
              const due = String(merged.milestoneDueDate ?? msDueDate).trim() || null;
              const res = await authFetch(
                `/api/projects/${encodeURIComponent(ideaId)}/milestones`,
                {
                  method: 'POST',
                  body: JSON.stringify({ title: titleVal, status: 'todo', dueDate: due }),
                },
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) return { ok: false, message: data.error || 'Could not add milestone.' };
              setMsTitle('');
              setMsDueDate('');
              await loadWorkspace();
              return { ok: true, message: `Added milestone "${titleVal}".` };
            }
            if (action.type === 'cycle_milestone' && action.targetId) {
              const ms = workspace.milestones.find((m) => m.id === action.targetId);
              if (!ms) return { ok: false, message: 'Milestone not found.' };
              await handleCycleMilestoneStatus(ms.id, ms.status);
              return { ok: true, message: `Updated status for "${ms.title}".` };
            }
            if (action.type === 'add_link') {
              const labelVal = String(merged.linkLabel ?? linkLabel).trim();
              const urlVal = String(merged.linkUrl ?? linkUrl).trim();
              const catVal = String(merged.linkCategory ?? linkCategory).trim() || 'repo';
              if (!labelVal || !urlVal) {
                return { ok: false, message: 'Provide both link label and https:// URL.' };
              }
              const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}/links`, {
                method: 'POST',
                body: JSON.stringify({ label: labelVal, url: urlVal, category: catVal }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) return { ok: false, message: data.error || 'Could not save link.' };
              setLinkLabel('');
              setLinkUrl('');
              await loadWorkspace();
              return { ok: true, message: `Saved shared link "${labelVal}".` };
            }
            if (action.type === 'send_message') {
              const text = String(merged.messageBody ?? msgBody).trim();
              if (!text) return { ok: false, message: 'Provide a message to send.' };
              const res = await authFetch(
                `/api/projects/${encodeURIComponent(ideaId)}/messages`,
                {
                  method: 'POST',
                  body: JSON.stringify({ body: text }),
                },
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) return { ok: false, message: data.error || 'Could not send message.' };
              setMsgBody('');
              await loadWorkspace();
              return { ok: true, message: 'Message posted to team discussion.' };
            }
            return undefined;
          },
        }
      : null,
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-6 w-36 rounded bg-stone-200 animate-pulse" />
        <div className="rounded-xl border border-stone-200 bg-white p-8 h-64 animate-pulse" />
      </div>
    );
  }

  if (error || !workspace) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to projects
        </button>
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <h1 className="font-serif text-2xl font-semibold text-stone-900">
            Workspace restricted
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            {error ?? 'You do not have access to this workspace.'}
          </p>
        </div>
      </div>
    );
  }

  const { idea, members, milestones, links, messages, publication } = workspace;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All projects
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenIdea(idea.id)}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50"
          >
            View public idea
          </button>
          <button
            type="button"
            onClick={() => onOpenPublish(idea.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900"
          >
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            {publication?.status === 'published'
              ? 'Published outcome'
              : 'Prepare publication'}
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-stone-500">
          <span className="font-medium text-stone-800">{idea.field}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{idea.status.replace('_', ' ')}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{members.length} team member(s)</span>
        </div>
        <h1 className="font-serif text-3xl font-semibold text-stone-900">{idea.title}</h1>
        <p className="text-sm text-stone-600 leading-relaxed">{idea.goal}</p>
        {idea.isDetailsPrivate && idea.privateDetails && (
          <div className="mt-3 rounded-lg border border-stone-200 bg-[#FAF9F6] p-4 text-sm text-stone-700">
            <span className="block text-xs font-medium uppercase tracking-wider text-stone-500 mb-1">
              Private Technical Notes
            </span>
            <span className="whitespace-pre-line">{idea.privateDetails}</span>
          </div>
        )}
      </section>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {actionError}
        </div>
      )}

      {safetyBanner && (
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800">
          {safetyBanner}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column: Milestones + Shared Links + Members */}
        <div className="lg:col-span-7 space-y-8">
          <section className="rounded-xl border border-stone-200 bg-white p-6 space-y-5">
            <div className="space-y-3 border-b border-stone-200 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-xl font-semibold text-stone-900">Milestones</h2>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 text-xs">
                  {(['all', 'todo', 'in_progress', 'done'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setMsFilter(status)}
                      className={`rounded-md px-2.5 py-1 capitalize transition-colors whitespace-nowrap ${
                        msFilter === status
                          ? 'bg-white text-stone-900 font-medium shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {status.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
              {milestones.length > 0 && (
                <div className="flex items-center gap-3">
                  <div className="h-1.5 flex-1 rounded-full bg-stone-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 transition-[width] duration-200"
                      style={{
                        width: `${Math.round(
                          (milestones.filter((m) => m.status === 'done').length /
                            milestones.length) *
                            100,
                        )}%`,
                      }}
                    />
                  </div>
                  <span className="text-xs font-mono tabular-nums text-stone-500">
                    {milestones.filter((m) => m.status === 'done').length}/{milestones.length} done
                  </span>
                </div>
              )}
            </div>

            <form onSubmit={handleAddMilestone} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={msTitle}
                onChange={(e) => setMsTitle(e.target.value)}
                placeholder="Add milestone (e.g. Curate evaluation set)..."
                className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none"
              />
              <input
                type="date"
                value={msDueDate}
                onChange={(e) => setMsDueDate(e.target.value)}
                aria-label="Due date"
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700 focus:border-blue-800 focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingMs || !msTitle.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </form>

            {milestones.filter((m) => msFilter === 'all' || m.status === msFilter).length === 0 ? (
              <p className="text-sm text-stone-500">
                {milestones.length === 0
                  ? 'No milestones created yet.'
                  : 'No milestones in this status.'}
              </p>
            ) : (
              <ul className="divide-y divide-stone-100">
                {milestones
                  .filter((m) => msFilter === 'all' || m.status === msFilter)
                  .map((ms) => (
                  <li
                    key={ms.id}
                    className="py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <button
                      type="button"
                      onClick={() => handleCycleMilestoneStatus(ms.id, ms.status)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1 group"
                      title="Click to cycle status: todo -> in progress -> done"
                    >
                      {ms.status === 'done' ? (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-700 shrink-0"
                          aria-hidden="true"
                        />
                      ) : ms.status === 'in_progress' ? (
                        <Clock className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                      ) : (
                        <Circle className="h-4 w-4 text-stone-400 shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={`truncate ${
                          ms.status === 'done'
                            ? 'line-through text-stone-400'
                            : 'text-stone-800 font-medium'
                        }`}
                      >
                        {ms.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-3 shrink-0 text-xs text-stone-500">
                      <span className="capitalize font-mono">
                        {ms.status.replace('_', ' ')}
                      </span>
                      {ms.dueDate && <span className="font-mono">{ms.dueDate}</span>}
                      <button
                        type="button"
                        onClick={() => handleDeleteMilestone(ms.id)}
                        aria-label={`Delete ${ms.title}`}
                        className="text-stone-400 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-stone-200 bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h2 className="font-serif text-xl font-semibold text-stone-900">
                Shared Links & Repositories
              </h2>
              <Link2 className="h-4 w-4 text-stone-400" aria-hidden="true" />
            </div>

            <form onSubmit={handleAddLink} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Label (e.g. GitHub Repo)"
                className="sm:col-span-4 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none"
              />
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                className="sm:col-span-5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none"
              />
              <select
                value={linkCategory}
                onChange={(e) => setLinkCategory(e.target.value)}
                aria-label="Link category"
                className="sm:col-span-3 rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800 capitalize"
              >
                {LINK_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-12 flex justify-end">
                <button
                  type="submit"
                  disabled={addingLink || !linkLabel.trim() || !linkUrl.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save link
                </button>
              </div>
            </form>

            {links.length === 0 ? (
              <p className="text-sm text-stone-500">No shared links yet.</p>
            ) : (
              <ul className="divide-y divide-stone-100">
                {links.map((lk) => (
                  <li
                    key={lk.id}
                    className="py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <a
                        href={lk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium text-blue-800 hover:underline truncate"
                      >
                        {lk.label}
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      <span className="ml-2 text-xs capitalize font-mono text-stone-500">
                        [{lk.category}]
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteLink(lk.id)}
                      aria-label={`Remove ${lk.label}`}
                      className="text-stone-400 hover:text-red-700 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-stone-900 border-b border-stone-200 pb-3">
              Team Members ({members.length})
            </h2>
            <ul className="divide-y divide-stone-100">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectProfile(m.profile.id)}
                      className="font-medium text-stone-900 hover:text-blue-800 hover:underline"
                    >
                      {m.profile.displayName}
                    </button>
                    {m.profile.headline && (
                      <p className="text-xs text-stone-500">{m.profile.headline}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-stone-600">
                    {m.roleLabel || m.memberRole}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Right column: Post-acceptance In-App Messaging */}
        <section className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-stone-500" aria-hidden="true" />
              <h2 className="font-serif text-xl font-semibold text-stone-900">
                Team Discussion
              </h2>
            </div>
            <span className="text-xs text-stone-500">Emails hidden</span>
          </div>

          <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <p className="text-sm text-stone-500 py-8 text-center">
                No messages yet. Start coordinating next steps with your collaborators.
              </p>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderId === currentUser.id;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-lg border p-3.5 space-y-1.5 text-sm ${
                      isMine
                        ? 'border-blue-200 bg-blue-50/40'
                        : 'border-stone-200 bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                      <button
                        type="button"
                        onClick={() => onSelectProfile(msg.sender.id)}
                        className="font-medium text-stone-800 hover:underline"
                      >
                        {msg.sender.displayName}
                      </button>
                      <div className="flex items-center gap-2">
                        <span className="font-mono">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {!isMine && (
                          <button
                            type="button"
                            onClick={() => setReportingMessageId(msg.id)}
                            title="Report message"
                            aria-label="Report message"
                            className="text-stone-400 hover:text-red-700"
                          >
                            <Flag className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-stone-800 whitespace-pre-line leading-relaxed">
                      {msg.body}
                    </p>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSendMessage} className="border-t border-stone-200 pt-4 space-y-2.5">
            <textarea
              rows={2}
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              placeholder="Write a message to accepted team members..."
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-800 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingMsg || !msgBody.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {sendingMsg ? 'Sending...' : 'Send message'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {reportingMessageId && (
        <ReportModal
          targetType="message"
          targetId={reportingMessageId}
          targetLabel="Workspace message"
          onClose={() => setReportingMessageId(null)}
          onSubmitted={() => {
            setReportingMessageId(null);
            setSafetyBanner('Message reported to moderators.');
          }}
        />
      )}
    </div>
  );
}
