import React, { useEffect, useState } from 'react';
import { ArrowRight, Lock, Plus, Search, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { OwnProfile } from '../lib/profile-validation.ts';
import {
  COMMITMENT_OPTIONS,
  COMPENSATION_TYPES,
  IDEA_FIELDS,
  type PublicIdea,
} from '../lib/domain-constants.ts';
import { useAgentControls, useRegisterFormAgent } from './PageFormAgent.tsx';

interface ExploreIdeasProps {
  currentUser: OwnProfile | null;
  onSignIn: () => void;
  onPostIdea: () => void;
  onOpenIdea: (id: string) => void;
  onOpenCollaborators: () => void;
  onSelectProfile: (id: string) => void;
}

export function ExploreIdeas({
  currentUser,
  onSignIn,
  onPostIdea,
  onOpenIdea,
  onOpenCollaborators,
  onSelectProfile,
}: ExploreIdeasProps) {
  const [ideas, setIdeas] = useState<PublicIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [field, setField] = useState('');
  const [skill, setSkill] = useState('');
  const [commitment, setCommitment] = useState('');
  const [compensationType, setCompensationType] = useState('');

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (field) params.set('field', field);
        if (skill.trim()) params.set('skill', skill.trim());
        if (commitment) params.set('commitment', commitment);
        if (compensationType) params.set('compensationType', compensationType);

        const qs = params.toString();
        const url = qs ? `/api/ideas?${qs}` : '/api/ideas';
        const res = currentUser ? await authFetch(url) : await fetch(url);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to load ideas.');
        }
        const data = await res.json();
        if (active) setIdeas(data.ideas ?? []);
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load project ideas.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, field, skill, commitment, compensationType, currentUser]);

  const hasFilters = Boolean(q || field || skill || commitment || compensationType);
  const { openAgent } = useAgentControls();

  const ideasContext = ideas
    .slice(0, 12)
    .map(
      (i) =>
        `${i.id}: "${i.title}" (${i.field}; roles: ${i.rolesNeeded.join(', ') || 'Collaborator'})`,
    )
    .join(' ; ');

  useRegisterFormAgent({
    formType: 'explore',
    pageTitle: 'Explore & Create',
    columns: [
      { key: 'q', label: 'Keyword', filled: Boolean(q.trim()) },
      { key: 'field', label: 'Field', filled: Boolean(field) },
      { key: 'skill', label: 'Skill', filled: Boolean(skill.trim()) },
      { key: 'commitment', label: 'Commitment', filled: Boolean(commitment) },
      { key: 'compensationType', label: 'Compensation', filled: Boolean(compensationType) },
    ],
    currentValues: { q, field, skill, commitment, compensationType },
    contextHint: ideasContext ? `Visible projects -> ${ideasContext}` : '',
    onApplyFields: (updates) => {
      if (typeof updates.q === 'string') setQ(updates.q);
      if (typeof updates.field === 'string') setField(updates.field);
      if (typeof updates.skill === 'string') setSkill(updates.skill);
      if (typeof updates.commitment === 'string') setCommitment(updates.commitment);
      if (typeof updates.compensationType === 'string') {
        setCompensationType(updates.compensationType);
      }
    },
  });

  const clearFilters = () => {
    setQ('');
    setField('');
    setSkill('');
    setCommitment('');
    setCompensationType('');
  };

  const uniqueFieldsCount = new Set(ideas.map((i) => i.field)).size;
  const openRolesCount = ideas.reduce((acc, i) => acc + i.rolesNeeded.length, 0);
  const totalMembersCount = ideas.reduce((acc, i) => acc + i.memberCount, 0);

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-stone-200 bg-white overflow-hidden">
        <div className="p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <p className="text-xs font-medium tracking-wide text-stone-500">
              Research & Project Commons
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900">
              Post research ideas, match with collaborators, and publish open work together
            </h1>
            <p className="max-w-2xl text-base text-stone-600 leading-relaxed">
              Browse active initiatives by field, skill, or weekly commitment—or open the
              Colloquium Agent to create a project, draft requests, and manage workspaces by voice or chat.
            </p>
          </div>

          <div className="lg:col-span-4 flex flex-col items-stretch sm:items-end justify-end gap-2.5">
            {!currentUser ? (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 py-3 text-sm font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0 transition-colors"
              >
                Sign in to collaborate
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onPostIdea}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 py-3 text-sm font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Post an idea
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                openAgent(
                  'Create a project for me—ask me what topic I have in mind or draft it from my prompt.',
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-800 whitespace-nowrap shrink-0 transition-colors"
            >
              Ask Agent to Create Project
            </button>
            <button
              type="button"
              onClick={onOpenCollaborators}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Users className="h-4 w-4 text-stone-500" aria-hidden="true" />
              Browse collaborators
            </button>
          </div>
        </div>

        <div className="border-t border-stone-200 bg-[#FAF9F6] px-6 sm:px-10 py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-stone-500 block">Visible Projects</span>
            <span className="font-mono text-base font-semibold tabular-nums text-stone-900">
              {ideas.length}
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Research Fields</span>
            <span className="font-mono text-base font-semibold tabular-nums text-stone-900">
              {uniqueFieldsCount}
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Open Roles</span>
            <span className="font-mono text-base font-semibold tabular-nums text-stone-900">
              {openRolesCount}
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Active Contributors</span>
            <span className="font-mono text-base font-semibold tabular-nums text-stone-900">
              {totalMembersCount}
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-6">
        <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search title, goal, or keyword..."
                aria-label="Search ideas"
                className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
            </div>

            <select
              value={field}
              onChange={(e) => setField(e.target.value)}
              aria-label="Filter by field"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            >
              <option value="">All fields</option>
              {IDEA_FIELDS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="Filter by skill (e.g. Python)"
              aria-label="Filter by skill"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            />

            <select
              value={commitment}
              onChange={(e) => setCommitment(e.target.value)}
              aria-label="Filter by commitment"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            >
              <option value="">Any commitment</option>
              {COMMITMENT_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-stone-100 text-xs text-stone-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-stone-500">Compensation:</span>
              <button
                type="button"
                onClick={() => setCompensationType('')}
                className={`rounded px-2.5 py-1 transition-colors ${
                  compensationType === ''
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                All
              </button>
              {COMPENSATION_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setCompensationType(type)}
                  className={`rounded px-2.5 py-1 capitalize transition-colors ${
                    compensationType === type
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-blue-800 hover:underline"
              >
                Clear filters
              </button>
            )}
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

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
              >
                <div className="h-5 w-48 rounded bg-stone-200 animate-pulse" />
                <div className="h-4 w-72 rounded bg-stone-100 animate-pulse" />
                <div className="h-16 w-full rounded bg-stone-100 animate-pulse" />
              </div>
            ))}
          </div>
        ) : ideas.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center space-y-3">
            <h2 className="font-serif text-xl font-semibold text-stone-900">
              {hasFilters ? 'No project ideas match these filters' : 'No project ideas posted yet'}
            </h2>
            <p className="mx-auto max-w-md text-sm text-stone-600">
              {hasFilters
                ? 'Try clearing a filter or broadening your skill keyword.'
                : 'Start the first collaboration by posting a project or research proposal.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {ideas.map((idea) => (
              <article
                key={idea.id}
                className="rounded-xl border border-stone-200 bg-white p-6 flex flex-col justify-between gap-5 hover:border-stone-300 transition-colors"
              >
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                    <span className="font-medium text-stone-700">{idea.field}</span>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span>{idea.commitment}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{idea.compensationType}</span>
                      {idea.isDetailsPrivate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-stone-600">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Gated details
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <h2 className="font-serif text-xl font-semibold text-stone-900">
                      <button
                        type="button"
                        onClick={() => onOpenIdea(idea.id)}
                        className="text-left hover:text-blue-800 transition-colors"
                      >
                        {idea.title}
                      </button>
                    </h2>
                    <p className="mt-2 text-sm text-stone-600 line-clamp-3 leading-relaxed">
                      {idea.summary}
                    </p>
                  </div>

                  <div className="space-y-2 pt-1">
                    {idea.rolesNeeded.length > 0 && (
                      <div className="text-xs text-stone-600">
                        <span className="font-medium text-stone-800">Roles needed: </span>
                        {idea.rolesNeeded.join(', ')}
                      </div>
                    )}
                    {idea.skillsNeeded.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {idea.skillsNeeded.slice(0, 6).map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setSkill(skill.toLowerCase() === tag.toLowerCase() ? '' : tag)}
                            title={`Filter by ${tag}`}
                            className={`rounded border px-2 py-0.5 text-xs transition-colors ${
                              skill.toLowerCase() === tag.toLowerCase()
                                ? 'border-blue-800 bg-blue-50 text-blue-900 font-medium'
                                : 'border-stone-200 bg-[#FAF9F6] text-stone-700 hover:border-stone-400'
                            }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-stone-200 pt-4 text-xs">
                  <div className="text-stone-500">
                    Led by{' '}
                    <button
                      type="button"
                      onClick={() => onSelectProfile(idea.owner.id)}
                      className="font-medium text-stone-800 hover:text-blue-800 hover:underline"
                    >
                      {idea.owner.displayName}
                    </button>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{idea.memberCount} member(s)</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenIdea(idea.id)}
                    className="font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0"
                  >
                    View idea
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
