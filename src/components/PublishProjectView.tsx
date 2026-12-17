import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, FileCheck2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { OwnProfile } from '../lib/profile-validation.ts';
import type { ProjectWorkspaceData } from '../lib/domain-constants.ts';
import { useRegisterFormAgent } from './PageFormAgent.tsx';

interface PublishProjectViewProps {
  ideaId: string;
  currentUser: OwnProfile;
  onBackToWorkspace: (ideaId: string) => void;
  onViewPublished: (id: string) => void;
}

export function PublishProjectView({
  ideaId,
  currentUser,
  onBackToWorkspace,
  onViewPublished,
}: PublishProjectViewProps) {
  const [workspace, setWorkspace] = useState<ProjectWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [abstract, setAbstract] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [paperUrl, setPaperUrl] = useState('');

  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = async () => {
    setError(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load publication workspace.');
      }
      const data = await res.json();
      const ws = data.workspace as ProjectWorkspaceData;
      setWorkspace(ws);
      if (ws.publication) {
        setAbstract(ws.publication.abstract);
        setRepoUrl(ws.publication.repoUrl);
        setDemoUrl(ws.publication.demoUrl);
        setPaperUrl(ws.publication.paperUrl);
      } else {
        setAbstract(ws.idea.summary);
        const repoLink = ws.links.find((l) => l.category === 'repo')?.url ?? '';
        const demoLink = ws.links.find((l) => l.category === 'demo')?.url ?? '';
        setRepoUrl(repoLink);
        setDemoUrl(demoLink);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load publish page.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [ideaId]);

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDraft(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(ideaId)}/publish`, {
        method: 'PUT',
        body: JSON.stringify({ abstract, repoUrl, demoUrl, paperUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstFieldError = data.errors
          ? Object.values(data.errors as Record<string, string>)[0]
          : null;
        setError(firstFieldError || data.error || 'Could not save draft.');
        return;
      }
      setFeedback(
        'Draft saved. Every team member must approve the latest revision before publishing.',
      );
      await loadData();
    } finally {
      setSavingDraft(false);
    }
  };

  const handleToggleApproval = async (approved: boolean) => {
    setApproving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/projects/${encodeURIComponent(ideaId)}/publish/approve`,
        {
          method: 'POST',
          body: JSON.stringify({ approved }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not update approval.');
        return;
      }
      await loadData();
    } finally {
      setApproving(false);
    }
  };

  const handleFinalize = async () => {
    setFinalizing(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/projects/${encodeURIComponent(ideaId)}/publish/finalize`,
        { method: 'POST' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'All members must approve before publishing.');
        return;
      }
      await loadData();
      if (data.publication?.id) {
        onViewPublished(data.publication.id);
      }
    } finally {
      setFinalizing(false);
    }
  };

  const canEditDraft = Boolean(workspace && workspace.publication?.status !== 'published');
  useRegisterFormAgent(
    canEditDraft
      ? {
          formType: 'publish',
          pageTitle: 'Publish Project',
          columns: [
            { key: 'abstract', label: 'Public Abstract', filled: Boolean(abstract.trim()) },
            { key: 'repoUrl', label: 'Repository URL', filled: Boolean(repoUrl.trim()) },
            { key: 'demoUrl', label: 'Live Demo URL', filled: Boolean(demoUrl.trim()) },
            { key: 'paperUrl', label: 'Paper URL', filled: Boolean(paperUrl.trim()) },
          ],
          currentValues: { abstract, repoUrl, demoUrl, paperUrl },
          contextHint: workspace?.idea.title,
          onApplyFields: (updates) => {
            if (typeof updates.abstract === 'string') setAbstract(updates.abstract);
            if (typeof updates.repoUrl === 'string') setRepoUrl(updates.repoUrl);
            if (typeof updates.demoUrl === 'string') setDemoUrl(updates.demoUrl);
            if (typeof updates.paperUrl === 'string') setPaperUrl(updates.paperUrl);
          },
          onExecuteAction: async (action, merged) => {
            if (action.type === 'save_publish_draft') {
              const res = await authFetch(
                `/api/projects/${encodeURIComponent(ideaId)}/publish`,
                {
                  method: 'PUT',
                  body: JSON.stringify({
                    abstract: String(merged.abstract ?? abstract),
                    repoUrl: String(merged.repoUrl ?? repoUrl),
                    demoUrl: String(merged.demoUrl ?? demoUrl),
                    paperUrl: String(merged.paperUrl ?? paperUrl),
                  }),
                },
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                return { ok: false, message: data.error || 'Could not save publication draft.' };
              }
              await loadData();
              return { ok: true, message: 'Publication draft saved for member sign-off.' };
            }
            if (action.type === 'approve_publication') {
              const res = await authFetch(
                `/api/projects/${encodeURIComponent(ideaId)}/publish/approve`,
                {
                  method: 'POST',
                  body: JSON.stringify({ approved: true }),
                },
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                return { ok: false, message: data.error || 'Could not record approval.' };
              }
              await loadData();
              return { ok: true, message: 'Recorded your approval on the current revision.' };
            }
            if (action.type === 'finalize_publication') {
              const res = await authFetch(
                `/api/projects/${encodeURIComponent(ideaId)}/publish/finalize`,
                { method: 'POST' },
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                return {
                  ok: false,
                  message: data.error || 'All members must approve before publishing.',
                };
              }
              await loadData();
              if (data.publication?.id) {
                onViewPublished(data.publication.id);
              }
              return { ok: true, message: 'Project published publicly!' };
            }
            return undefined;
          },
        }
      : null,
  );

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto rounded-xl border border-stone-200 bg-white p-8 h-64 animate-pulse" />
    );
  }

  if (!workspace) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <button
          type="button"
          onClick={() => onBackToWorkspace(ideaId)}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to workspace
        </button>
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error || 'Workspace unavailable.'}
        </div>
      </div>
    );
  }

  const pub = workspace.publication;
  const isPublished = pub?.status === 'published';
  const myApproval = pub?.approvals.find((a) => a.userId === currentUser.id);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button
        type="button"
        onClick={() => onBackToWorkspace(ideaId)}
        className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to workspace
      </button>

      <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 space-y-8">
        <header className="border-b border-stone-200 pb-6 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Unanimous Team Publication
          </p>
          <h1 className="font-serif text-3xl font-semibold text-stone-900">
            Publish: {workspace.idea.title}
          </h1>
          <p className="text-sm text-stone-600">
            Prepare your public abstract, repository, demo, and paper links. Editing the draft
            creates a new revision that requires unanimous approval from all{' '}
            <span className="font-mono">{workspace.members.length}</span> team member(s).
          </p>
        </header>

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

        {isPublished && pub && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-emerald-900">
              This project is publicly published with unanimous contributor sign-off.
            </div>
            <button
              type="button"
              onClick={() => onViewPublished(pub.id)}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              View public page
            </button>
          </div>
        )}

        <form onSubmit={handleSaveDraft} className="space-y-5">
          <div>
            <label htmlFor="pub-abstract" className="block text-sm font-medium text-stone-800">
              Public Abstract
            </label>
            <textarea
              id="pub-abstract"
              rows={5}
              required
              disabled={isPublished}
              value={abstract}
              onChange={(e) => setAbstract(e.target.value)}
              placeholder="Summarize your methodology, key results, and contributions..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 disabled:bg-stone-50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pub-repo" className="block text-sm font-medium text-stone-800">
                Repository URL
              </label>
              <input
                id="pub-repo"
                type="text"
                disabled={isPublished}
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/..."
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 disabled:bg-stone-50"
              />
            </div>

            <div>
              <label htmlFor="pub-demo" className="block text-sm font-medium text-stone-800">
                Live Demo URL
              </label>
              <input
                id="pub-demo"
                type="text"
                disabled={isPublished}
                value={demoUrl}
                onChange={(e) => setDemoUrl(e.target.value)}
                placeholder="https://demo.example.org"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 disabled:bg-stone-50"
              />
            </div>

            <div>
              <label htmlFor="pub-paper" className="block text-sm font-medium text-stone-800">
                Paper / Preprint URL
              </label>
              <input
                id="pub-paper"
                type="text"
                disabled={isPublished}
                value={paperUrl}
                onChange={(e) => setPaperUrl(e.target.value)}
                placeholder="https://arxiv.org/abs/..."
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 disabled:bg-stone-50"
              />
            </div>
          </div>

          {!isPublished && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingDraft}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
              >
                {savingDraft ? 'Saving draft...' : 'Save draft revision'}
              </button>
            </div>
          )}
        </form>

        <section className="border-t border-stone-200 pt-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl font-semibold text-stone-900">
                Contributor Sign-Off
              </h2>
              {pub && (
                <p className="text-xs font-mono text-stone-500 mt-0.5">
                  Revision {pub.revisionHash} · {pub.approvedCount}/{pub.totalMembers} approved
                </p>
              )}
            </div>

            {pub && !isPublished && (
              <button
                type="button"
                disabled={approving}
                onClick={() => handleToggleApproval(!(myApproval?.approved ?? false))}
                className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                  myApproval?.approved
                    ? 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                    : 'bg-stone-900 text-white hover:bg-stone-800'
                }`}
              >
                {myApproval?.approved ? 'Revoke my approval' : 'Approve current revision'}
              </button>
            )}
          </div>

          {!pub ? (
            <p className="text-sm text-stone-500">
              Save a publication draft above to initiate member approvals.
            </p>
          ) : (
            <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-[#FAF9F6] px-4">
              {pub.approvals.map((item) => (
                <li
                  key={item.userId}
                  className="py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <span className="font-medium text-stone-900">{item.displayName}</span>
                    <span className="ml-2 text-xs text-stone-500">({item.roleLabel})</span>
                  </div>
                  {item.approved ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Approved
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      Pending
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          {pub && !isPublished && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <p className="text-xs text-stone-500">
                {pub.allApproved
                  ? 'All contributors approved. Ready for public release.'
                  : `${pub.totalMembers - pub.approvedCount} remaining approval(s) required before publishing.`}
              </p>
              <button
                type="button"
                disabled={!pub.allApproved || finalizing}
                onClick={handleFinalize}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                {finalizing ? 'Publishing...' : 'Publish project publicly'}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
