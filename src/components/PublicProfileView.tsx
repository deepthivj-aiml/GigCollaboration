import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Flag, ShieldBan } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PublicProfile } from '../lib/profile-validation.ts';
import { ReportModal } from './ReportModal.tsx';

interface PublicProfileViewProps {
  profileId: string;
  isOwnProfile: boolean;
  isSignedIn?: boolean;
  onBack: () => void;
  onEditOwn: () => void;
}

export function PublicProfileView({
  profileId,
  isOwnProfile,
  isSignedIn = false,
  onBack,
  onEditOwn,
}: PublicProfileViewProps) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const url = `/api/profiles/${encodeURIComponent(profileId)}`;
    const fetcher = isSignedIn ? authFetch(url) : fetch(url);
    fetcher
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Collaborator profile not found.');
        }
        return res.json();
      })
      .then((data) => {
        if (active) setProfile(data.profile);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load profile.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profileId, isSignedIn]);

  const handleBlock = async () => {
    if (!profile) return;
    setBlocking(true);
    try {
      const res = await authFetch('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ blockedUserId: profile.id }),
      });
      if (res.ok) {
        onBack();
      } else {
        const data = await res.json().catch(() => ({}));
        setSafetyMessage(data.error || 'Could not block user.');
      }
    } finally {
      setBlocking(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="h-6 w-36 rounded bg-stone-200 animate-pulse" />
        <div className="rounded-xl border border-stone-200 bg-white p-8 space-y-4">
          <div className="h-8 w-64 rounded bg-stone-200 animate-pulse" />
          <div className="h-4 w-96 rounded bg-stone-100 animate-pulse" />
          <div className="h-24 w-full rounded bg-stone-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to directory
        </button>
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <h1 className="font-serif text-2xl font-semibold text-stone-900">
            Profile unavailable
          </h1>
          <p className="mt-2 text-sm text-stone-600">{error ?? 'Profile not found.'}</p>
        </div>
      </div>
    );
  }

  const initials = profile.displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const joinedDate = new Date(profile.createdAt).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to directory
        </button>

        {isOwnProfile && (
          <button
            type="button"
            onClick={onEditOwn}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0 transition-colors"
          >
            Edit profile
          </button>
        )}
      </div>

      <article className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-start gap-5 border-b border-stone-200 pb-6">
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-full object-cover border border-stone-200 shrink-0"
            />
          ) : (
            <div className="h-16 w-16 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center font-serif text-xl font-semibold text-stone-700 shrink-0">
              {initials || 'R'}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-3xl font-semibold text-stone-900">
              {profile.displayName}
            </h1>
            {profile.headline && (
              <p className="mt-1 text-base text-stone-600">{profile.headline}</p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500">
              <span className="font-mono tabular-nums font-medium text-stone-700">
                {profile.weeklyHours} hrs/week availability
              </span>
              <span aria-hidden="true">·</span>
              <span>Joined {joinedDate}</span>
              {profile.githubUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={profile.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium"
                  >
                    GitHub
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </>
              )}
              {profile.portfolioUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={profile.portfolioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium"
                  >
                    Portfolio
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </>
              )}
              {profile.hasResume && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`/api/profiles/${encodeURIComponent(profile.id)}/resume`}
                    className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium"
                  >
                    Resume ({profile.resumeFileName})
                  </a>
                </>
              )}
              {profile.orcidId && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`https://orcid.org/${profile.orcidId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-800 hover:underline font-mono"
                  >
                    ORCID {profile.orcidId}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </>
              )}
            </div>
          </div>
        </header>

        <section className="space-y-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Background
          </h2>
          <p className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
            {profile.bio || 'No biography provided yet.'}
          </p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-stone-200 pt-6">
          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Skills
            </h2>
            {profile.skills.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {profile.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-stone-800"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-stone-500">No skills listed.</p>
            )}
          </div>

          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Research & Project Interests
            </h2>
            {profile.interests.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {profile.interests.map((interest) => (
                  <span
                    key={interest}
                    className="rounded border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-stone-800"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-stone-500">No interests listed.</p>
            )}
          </div>
        </section>

        {isSignedIn && !isOwnProfile && (
          <footer className="border-t border-stone-200 pt-4 flex flex-wrap items-center justify-end gap-4 text-xs text-stone-500">
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="inline-flex items-center gap-1 hover:text-red-700 transition-colors"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              Report profile
            </button>
            <button
              type="button"
              onClick={handleBlock}
              disabled={blocking}
              className="inline-flex items-center gap-1 hover:text-red-700 transition-colors disabled:opacity-50"
            >
              <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
              {blocking ? 'Blocking...' : `Block ${profile.displayName}`}
            </button>
          </footer>
        )}
      </article>

      {safetyMessage && (
        <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800">
          {safetyMessage}
        </div>
      )}

      {showReportModal && (
        <ReportModal
          targetType="profile"
          targetId={profile.id}
          targetLabel={profile.displayName}
          onClose={() => setShowReportModal(false)}
          onSubmitted={() => {
            setShowReportModal(false);
            setSafetyMessage('Report submitted for moderator review.');
          }}
        />
      )}
    </div>
  );
}
