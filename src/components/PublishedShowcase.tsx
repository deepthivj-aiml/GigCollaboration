import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Search } from 'lucide-react';
import type { PublishedProjectDetail } from '../lib/domain-constants.ts';

interface PublishedListProps {
  onOpenPublication: (id: string) => void;
}

export function PublishedList({ onOpenPublication }: PublishedListProps) {
  const [items, setItems] = useState<PublishedProjectDetail[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      const url = q.trim()
        ? `/api/published?q=${encodeURIComponent(q.trim())}`
        : '/api/published';
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));
      if (active) {
        setItems(data.published ?? []);
        setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-stone-900">
            Published Research & Projects
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Completed collaborations released publicly with unanimous contributor approval.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search published works..."
            aria-label="Search published works"
            className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-stone-200 bg-white p-6 h-48" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-600">
          No published outcomes match your query yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-stone-200 bg-white p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span className="font-medium text-stone-700">{item.field}</span>
                  <span className="font-mono">
                    {new Date(item.publishedAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                </div>
                <h2 className="font-serif text-xl font-semibold text-stone-900">
                  <button
                    type="button"
                    onClick={() => onOpenPublication(item.id)}
                    className="text-left hover:text-blue-800 transition-colors"
                  >
                    {item.title}
                  </button>
                </h2>
                <p className="text-sm text-stone-600 line-clamp-3 leading-relaxed">
                  {item.abstract}
                </p>
              </div>

              <div className="border-t border-stone-200 pt-4 flex items-center justify-between gap-3 text-xs">
                <span className="text-stone-500 truncate">
                  {item.contributors.map((c) => c.profile.displayName).join(', ')}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenPublication(item.id)}
                  className="font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0"
                >
                  Read publication
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

interface PublishedDetailProps {
  publicationId: string;
  onBack: () => void;
  onSelectProfile: (profileId: string) => void;
}

export function PublishedDetail({
  publicationId,
  onBack,
  onSelectProfile,
}: PublishedDetailProps) {
  const [item, setItem] = useState<PublishedProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/published/${encodeURIComponent(publicationId)}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Published project not found.');
        }
        return res.json();
      })
      .then((data) => setItem(data.publication))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load publication.'),
      )
      .finally(() => setLoading(false));
  }, [publicationId]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto rounded-xl border border-stone-200 bg-white p-8 h-64 animate-pulse" />
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All published works
        </button>
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
          {error ?? 'Publication not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All published works
      </button>

      <article className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 space-y-8">
        <header className="border-b border-stone-200 pb-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-stone-500">
            <span className="font-medium text-stone-800">{item.field}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Published{' '}
              {new Date(item.publishedAt).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-stone-900">{item.title}</h1>
        </header>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Abstract
          </h2>
          <p className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
            {item.abstract}
          </p>
        </section>

        {(item.repoUrl || item.demoUrl || item.paperUrl) && (
          <section className="border-t border-stone-200 pt-6 space-y-3">
            <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Artifacts & Links
            </h2>
            <div className="flex flex-wrap gap-3">
              {item.repoUrl && (
                <a
                  href={item.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-blue-800 hover:bg-stone-50"
                >
                  Repository
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {item.demoUrl && (
                <a
                  href={item.demoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-blue-800 hover:bg-stone-50"
                >
                  Live Demo
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {item.paperUrl && (
                <a
                  href={item.paperUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-blue-800 hover:bg-stone-50"
                >
                  Paper / Preprint
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </section>
        )}

        <section className="border-t border-stone-200 pt-6 space-y-4">
          <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Contributors ({item.contributors.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {item.contributors.map((c) => (
              <div
                key={c.profile.id}
                className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-4 space-y-1"
              >
                <button
                  type="button"
                  onClick={() => onSelectProfile(c.profile.id)}
                  className="font-serif text-base font-semibold text-stone-900 hover:text-blue-800 hover:underline text-left"
                >
                  {c.profile.displayName}
                </button>
                <p className="text-xs text-stone-600">{c.roleLabel || c.memberRole}</p>
              </div>
            ))}
          </div>
        </section>
      </article>
    </div>
  );
}
