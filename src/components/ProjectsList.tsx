import React, { useEffect, useState } from 'react';
import { ArrowRight, FolderKanban } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ProjectSummary } from '../lib/domain-constants.ts';

interface ProjectsListProps {
  onOpenWorkspace: (ideaId: string) => void;
  onExploreIdeas: () => void;
}

export function ProjectsList({ onOpenWorkspace, onExploreIdeas }: ProjectsListProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    authFetch('/api/projects')
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Could not load project workspaces.');
        }
        return res.json();
      })
      .then((data) => {
        if (active) setProjects(data.projects ?? []);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load projects.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="h-8 w-56 rounded bg-stone-200 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-stone-200 bg-white p-6 h-40" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="border-b border-stone-200 pb-5">
        <h1 className="font-serif text-3xl font-semibold text-stone-900">
          Project Workspaces
        </h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Active teams you lead or joined. Coordinate milestones, shared resources, messaging,
          and publication approvals.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {projects.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-10 text-center space-y-3">
          <FolderKanban className="h-8 w-8 mx-auto text-stone-400" aria-hidden="true" />
          <h2 className="font-serif text-xl font-semibold text-stone-900">
            No active workspaces yet
          </h2>
          <p className="mx-auto max-w-md text-sm text-stone-600">
            Post a project idea or request to join an existing initiative. Workspaces unlock as
            soon as a request is accepted.
          </p>
          <button
            type="button"
            onClick={onExploreIdeas}
            className="mt-2 inline-flex items-center gap-2 rounded-lg bg-blue-800 px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            Explore ideas
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {projects.map((project) => (
            <article
              key={project.ideaId}
              className="rounded-xl border border-stone-200 bg-white p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <span className="font-medium text-stone-700">{project.field}</span>
                  <span className="capitalize font-mono">{project.status.replace('_', ' ')}</span>
                </div>
                <h2 className="font-serif text-xl font-semibold text-stone-900">
                  {project.title}
                </h2>
                <p className="text-xs text-stone-600">
                  Your role: <span className="font-medium text-stone-800">{project.roleLabel || project.memberRole}</span>
                </p>
              </div>

              <div className="border-t border-stone-200 pt-4 flex items-center justify-between text-xs text-stone-600">
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span>{project.memberCount} member(s)</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {project.milestonesDone}/{project.milestonesTotal} milestones
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenWorkspace(project.ideaId)}
                  className="inline-flex items-center gap-1 font-medium text-blue-800 hover:underline"
                >
                  Open workspace
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
