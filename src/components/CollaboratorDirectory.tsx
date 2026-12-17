import React, { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Search } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { OwnProfile, PublicProfile } from '../lib/profile-validation.ts';

interface CollaboratorDirectoryProps {
  currentUser: OwnProfile | null;
  onSignIn: () => void;
  onOpenOwnProfile: () => void;
  onSelectProfile: (id: string) => void;
}

export function CollaboratorDirectory({
  currentUser,
  onSignIn,
  onOpenOwnProfile,
  onSelectProfile,
}: CollaboratorDirectoryProps) {
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      const url = search.trim()
        ? `/api/profiles?q=${encodeURIComponent(search.trim())}`
        : '/api/profiles';

      const req = currentUser
        ? authFetch(url, { signal: controller.signal })
        : fetch(url, { signal: controller.signal });

      req
        .then(async (res) => {
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.error || 'Failed to load collaborator directory.');
          }
          return res.json();
        })
        .then((data) => {
          if (active) setProfiles(data.profiles ?? []);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (active) {
            setError(
              err instanceof Error ? err.message : 'Unable to load collaborators.',
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, currentUser?.id]);

  return (
    <div className="space-y-10">
      <section className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-8 space-y-4">
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Research & Engineering Commons
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900">
            Find researchers and builders ready to collaborate on real ideas
          </h1>
          <p className="max-w-2xl text-base text-stone-600 leading-relaxed">
            Create your collaborator profile with verified GitHub and ORCID links, technical
            skills, research interests, and weekly availability—while keeping your email private.
          </p>
        </div>

        <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-end gap-3">
          {!currentUser ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 py-3 text-sm font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0 transition-colors"
            >
              Sign up with Google
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenOwnProfile}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 py-3 text-sm font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0 transition-colors"
            >
              {currentUser.onboardingCompleted
                ? 'Update my profile'
                : 'Complete my profile'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-stone-900">
              Collaborator Directory
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Browse active contributors by skill, research interest, or focus area.
            </p>
          </div>

          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skills, interests, or names..."
              aria-label="Search collaborators"
              className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            />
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
              >
                <div className="h-5 w-40 rounded bg-stone-200 animate-pulse" />
                <div className="h-4 w-56 rounded bg-stone-100 animate-pulse" />
                <div className="h-16 w-full rounded bg-stone-100 animate-pulse" />
              </div>
            ))}
          </div>
        ) : profiles.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center space-y-3">
            <h3 className="font-serif text-xl font-semibold text-stone-900">
              {search.trim()
                ? 'No collaborators match that search'
                : 'No completed profiles yet'}
            </h3>
            <p className="mx-auto max-w-md text-sm text-stone-600">
              {search.trim()
                ? 'Try clearing your search or checking a broader skill keyword.'
                : 'Be the first collaborator in the directory by signing in and saving your profile.'}
            </p>
            <div className="pt-2">
              {search.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
                >
                  Clear search
                </button>
              ) : !currentUser ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
                >
                  Sign up with Google
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenOwnProfile}
                  className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
                >
                  Complete my profile
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {profiles.map((person) => {
              const initials = person.displayName
                .split(' ')
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() ?? '')
                .join('');

              return (
                <article
                  key={person.id}
                  className="rounded-xl border border-stone-200 bg-white p-6 flex flex-col justify-between gap-5 hover:border-stone-300 transition-colors"
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-3.5">
                      {person.avatarUrl ? (
                        <img
                          src={person.avatarUrl}
                          alt={person.displayName}
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 rounded-full object-cover border border-stone-200 shrink-0"
                        />
                      ) : (
                        <div className="h-11 w-11 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center font-serif text-base font-semibold text-stone-700 shrink-0">
                          {initials || 'R'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-serif text-lg font-semibold text-stone-900 truncate">
                          <button
                            type="button"
                            onClick={() => onSelectProfile(person.id)}
                            className="text-left hover:text-blue-800 transition-colors"
                          >
                            {person.displayName}
                          </button>
                        </h3>
                        {person.headline && (
                          <p className="mt-0.5 text-xs text-stone-600 line-clamp-1">
                            {person.headline}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-stone-500 font-mono tabular-nums">
                          <span>{person.weeklyHours} hrs/week</span>
                          {person.orcidId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>ORCID</span>
                            </>
                          )}
                          {person.githubUrl && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>GitHub</span>
                            </>
                          )}
                          {person.portfolioUrl && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Portfolio</span>
                            </>
                          )}
                          {person.hasResume && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Resume</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {person.bio && (
                      <p className="text-sm text-stone-600 line-clamp-3 leading-relaxed">
                        {person.bio}
                      </p>
                    )}

                    {person.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {person.skills.slice(0, 5).map((skill) => (
                          <button
                            key={skill}
                            type="button"
                            onClick={() =>
                              setSearch(search.toLowerCase() === skill.toLowerCase() ? '' : skill)
                            }
                            title={`Filter directory by ${skill}`}
                            className={`rounded border px-2 py-0.5 text-xs transition-colors ${
                              search.toLowerCase() === skill.toLowerCase()
                                ? 'border-blue-800 bg-blue-50 text-blue-900 font-medium'
                                : 'border-stone-200 bg-[#FAF9F6] text-stone-700 hover:border-stone-400'
                            }`}
                          >
                            {skill}
                          </button>
                        ))}
                        {person.skills.length > 5 && (
                          <span className="text-xs text-stone-500 self-center font-mono tabular-nums">
                            +{person.skills.length - 5}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-stone-200 pt-4 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectProfile(person.id)}
                      className="font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0"
                    >
                      View profile
                    </button>

                    <div className="flex items-center gap-3">
                      {person.githubUrl && (
                        <a
                          href={person.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900 whitespace-nowrap shrink-0"
                        >
                          GitHub
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                      {person.portfolioUrl && (
                        <a
                          href={person.portfolioUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900 whitespace-nowrap shrink-0"
                        >
                          Portfolio
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
