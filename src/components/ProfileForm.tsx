import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { TagInput } from './TagInput.tsx';
import { useAgentControls, useRegisterFormAgent } from './PageFormAgent.tsx';
import {
  MAX_RESUME_BYTES,
  normalizeTagList,
  validatePortfolioUrl,
  validateProfilePayload,
  type OwnProfile,
  type ResumeAttachmentInput,
} from '../lib/profile-validation.ts';

interface ProfileFormProps {
  profile: OwnProfile;
  onSave: (payload: {
    displayName: string;
    headline: string;
    bio: string;
    skills: string[];
    interests: string[];
    githubUrl: string;
    portfolioUrl: string;
    orcidId: string;
    weeklyHours: number;
    resume?: ResumeAttachmentInput | { clear: true } | null;
  }) => Promise<{ ok: boolean; errors?: Record<string, string>; message?: string }>;
  onViewPublicProfile: (id: string) => void;
}

const SKILL_SUGGESTIONS = [
  'TypeScript',
  'Python',
  'PyTorch',
  'Bioinformatics',
  'Data Visualization',
  'Rust',
  'Statistics',
  'Experiment Design',
];

const INTEREST_SUGGESTIONS = [
  'Climate Modeling',
  'AI Safety',
  'Computational Biology',
  'Open Hardware',
  'Human-Computer Interaction',
  'Civic Tech',
  'Medical Imaging',
  'Distributed Systems',
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function ProfileForm({
  profile,
  onSave,
  onViewPublicProfile,
}: ProfileFormProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [headline, setHeadline] = useState(profile.headline);
  const [bio, setBio] = useState(profile.bio);
  const [skills, setSkills] = useState<string[]>(profile.skills);
  const [interests, setInterests] = useState<string[]>(profile.interests);
  const [githubUrl, setGithubUrl] = useState(profile.githubUrl);
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolioUrl);
  const [orcidId, setOrcidId] = useState(profile.orcidId);
  const [weeklyHours, setWeeklyHours] = useState<number>(profile.weeklyHours);
  const [weeklyHoursConfirmed, setWeeklyHoursConfirmed] = useState(
    profile.onboardingCompleted || profile.weeklyHours > 0,
  );

  const [pendingResume, setPendingResume] = useState<
    ResumeAttachmentInput | { clear: true } | null
  >(null);
  const [displayedResumeName, setDisplayedResumeName] = useState(
    profile.hasResume ? profile.resumeFileName : '',
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [importingPortfolio, setImportingPortfolio] = useState(false);
  const [importingResume, setImportingResume] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setHeadline(profile.headline);
    setBio(profile.bio);
    setSkills(profile.skills);
    setInterests(profile.interests);
    setGithubUrl(profile.githubUrl);
    setPortfolioUrl(profile.portfolioUrl);
    setOrcidId(profile.orcidId);
    setWeeklyHours(profile.weeklyHours);
    setWeeklyHoursConfirmed(profile.onboardingCompleted || profile.weeklyHours > 0);
    setPendingResume(null);
    setDisplayedResumeName(profile.hasResume ? profile.resumeFileName : '');
  }, [profile]);

  const applySuggestedFields = (suggested: {
    displayName?: string;
    headline?: string;
    bio?: string;
    skills?: string[];
    interests?: string[];
    githubUrl?: string;
    portfolioUrl?: string;
    orcidId?: string;
    weeklyHours?: number;
  }) => {
    if (suggested.displayName) setDisplayName(suggested.displayName);
    if (suggested.headline) setHeadline(suggested.headline);
    if (suggested.bio) setBio(suggested.bio);
    if (Array.isArray(suggested.skills) && suggested.skills.length > 0) {
      setSkills((prev) => normalizeTagList([...prev, ...suggested.skills!]));
    }
    if (Array.isArray(suggested.interests) && suggested.interests.length > 0) {
      setInterests((prev) => normalizeTagList([...prev, ...suggested.interests!]));
    }
    if (suggested.githubUrl) {
      setGithubUrl(suggested.githubUrl);
    }
    if (suggested.portfolioUrl) {
      setPortfolioUrl(suggested.portfolioUrl);
    }
    if (suggested.orcidId) {
      setOrcidId(suggested.orcidId);
    }
    if (typeof suggested.weeklyHours === 'number') {
      setWeeklyHours(suggested.weeklyHours);
      setWeeklyHoursConfirmed(true);
    }
  };

  useRegisterFormAgent({
    formType: 'profile',
    pageTitle: 'Profile',
    columns: [
      { key: 'displayName', label: 'Display Name', filled: Boolean(displayName.trim()) },
      { key: 'headline', label: 'Headline', filled: Boolean(headline.trim()) },
      { key: 'bio', label: 'Bio', filled: Boolean(bio.trim()) },
      { key: 'skills', label: 'Skills', filled: skills.length > 0 },
      { key: 'interests', label: 'Interests', filled: interests.length > 0 },
      { key: 'githubUrl', label: 'GitHub', filled: Boolean(githubUrl.trim()) },
      { key: 'portfolioUrl', label: 'Portfolio', filled: Boolean(portfolioUrl.trim()) },
      { key: 'orcidId', label: 'ORCID iD', filled: Boolean(orcidId.trim()) },
      { key: 'weeklyHours', label: 'Weekly Hours', filled: weeklyHoursConfirmed && weeklyHours > 0 },
    ],
    currentValues: {
      displayName,
      headline,
      bio,
      skills,
      interests,
      githubUrl,
      portfolioUrl,
      orcidId,
      weeklyHours: weeklyHoursConfirmed ? weeklyHours : 0,
    },
    onApplyFields: (updates) => applySuggestedFields(updates as Parameters<typeof applySuggestedFields>[0]),
    onExecuteAction: async (action, merged) => {
      if (action.type !== 'save_profile') return;
      const payload = {
        displayName: String(merged.displayName ?? displayName),
        headline: String(merged.headline ?? headline),
        bio: String(merged.bio ?? bio),
        skills: Array.isArray(merged.skills) ? (merged.skills as string[]) : skills,
        interests: Array.isArray(merged.interests)
          ? (merged.interests as string[])
          : interests,
        githubUrl: String(merged.githubUrl ?? githubUrl),
        portfolioUrl: String(merged.portfolioUrl ?? portfolioUrl),
        orcidId: String(merged.orcidId ?? orcidId),
        weeklyHours:
          typeof merged.weeklyHours === 'number' ? merged.weeklyHours : weeklyHours,
        resume: pendingResume,
      };
      const check = validateProfilePayload(payload);
      if (!check.ok) {
        setErrors(check.errors);
        const firstErr = Object.values(check.errors)[0] || 'Please review highlighted fields.';
        return { ok: false, message: firstErr };
      }
      setErrors({});
      const result = await onSave({ ...check.data, resume: pendingResume });
      if (!result.ok) {
        if (result.errors) setErrors(result.errors);
        return { ok: false, message: result.message || 'Could not save profile.' };
      }
      setPendingResume(null);
      setStatusMessage('Profile saved and published to the collaborator directory.');
      return {
        ok: true,
        message: 'Profile saved to the directory.',
        linkLabel: 'View public profile',
        linkRoute: `#/u/${encodeURIComponent(profile.id)}`,
      };
    },
  });

  const { openAgent } = useAgentControls();

  const handleAutofillPortfolio = async () => {
    setImportFeedback(null);
    const normalized = validatePortfolioUrl(portfolioUrl);
    if (!normalized) {
      setErrors((prev) => ({
        ...prev,
        portfolioUrl: 'Enter a valid public https:// portfolio or website URL.',
      }));
      return;
    }

    setErrors((prev) => {
      const next = { ...prev };
      delete next.portfolioUrl;
      return next;
    });
    setPortfolioUrl(normalized);
    setImportingPortfolio(true);

    try {
      const res = await authFetch('/api/profile/autofill', {
        method: 'POST',
        body: JSON.stringify({ mode: 'portfolio', portfolioUrl: normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportFeedback({
          tone: 'error',
          text:
            data.error ||
            'Could not read that portfolio page—you can still attach the link and fill fields below.',
        });
        return;
      }

      applySuggestedFields(data.suggested ?? {});
      setImportFeedback({
        tone: 'success',
        text: data.message || 'Autofilled fields from your portfolio link.',
      });
    } catch (err: unknown) {
      setImportFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to reach portfolio autofill.',
      });
    } finally {
      setImportingPortfolio(false);
    }
  };

  const handleResumeSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportFeedback(null);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.resume;
      return next;
    });

    if (file.size > MAX_RESUME_BYTES) {
      setErrors((prev) => ({
        ...prev,
        resume: 'Resume file must be 5 MB or smaller.',
      }));
      return;
    }

    const lower = file.name.toLowerCase();
    const mimeType =
      file.type ||
      (lower.endsWith('.pdf')
        ? 'application/pdf'
        : lower.endsWith('.md')
          ? 'text/markdown'
          : lower.endsWith('.txt')
            ? 'text/plain'
            : '');

    if (
      mimeType !== 'application/pdf' &&
      mimeType !== 'text/plain' &&
      mimeType !== 'text/markdown'
    ) {
      setErrors((prev) => ({
        ...prev,
        resume: 'Upload a PDF (.pdf), plain text (.txt), or Markdown (.md) resume.',
      }));
      return;
    }

    try {
      const base64Data = await readFileAsBase64(file);
      const attachment: ResumeAttachmentInput = {
        fileName: file.name,
        mimeType,
        base64Data,
      };
      setPendingResume(attachment);
      setDisplayedResumeName(file.name);

      setImportingResume(true);
      const res = await authFetch('/api/profile/autofill', {
        method: 'POST',
        body: JSON.stringify({ mode: 'resume', ...attachment }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportFeedback({
          tone: 'error',
          text:
            data.error ||
            'Resume attached, but automatic extraction failed. You can fill fields manually below.',
        });
        return;
      }

      applySuggestedFields(data.suggested ?? {});
      setImportFeedback({
        tone: 'success',
        text: data.message || 'Resume attached and fields autofilled below.',
      });
    } catch (err: unknown) {
      setImportFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not process resume file.',
      });
    } finally {
      setImportingResume(false);
    }
  };

  const handleRemoveResume = () => {
    setPendingResume({ clear: true });
    setDisplayedResumeName('');
    setImportFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);

    const payload = {
      displayName,
      headline,
      bio,
      skills,
      interests,
      githubUrl,
      portfolioUrl,
      orcidId,
      weeklyHours,
      resume: pendingResume,
    };

    const clientCheck = validateProfilePayload(payload);
    if (!clientCheck.ok) {
      setErrors(clientCheck.errors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const result = await onSave({
        displayName: clientCheck.data.displayName,
        headline: clientCheck.data.headline,
        bio: clientCheck.data.bio,
        skills: clientCheck.data.skills,
        interests: clientCheck.data.interests,
        githubUrl: clientCheck.data.githubUrl,
        portfolioUrl: clientCheck.data.portfolioUrl,
        orcidId: clientCheck.data.orcidId,
        weeklyHours: clientCheck.data.weeklyHours,
        resume: pendingResume,
      });
      if (!result.ok) {
        if (result.errors) setErrors(result.errors);
        setErrorMessage(result.message ?? 'Please review the highlighted fields.');
      } else {
        setPendingResume(null);
        setStatusMessage('Profile saved and published to the collaborator directory.');
      }
    } finally {
      setSaving(false);
    }
  };

  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="space-y-8">
      <div className="border-b border-stone-200 pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-wider uppercase text-stone-500">
            {profile.onboardingCompleted ? 'Collaborator Profile' : 'Onboarding · Step 1'}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-stone-900">
            {profile.onboardingCompleted
              ? 'Manage your researcher & builder profile'
              : 'Complete your collaborator profile'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-600 leading-relaxed">
            Optionally attach a portfolio link or resume to autofill your profile, or fill
            in your skills, interests, and availability directly below.
          </p>
        </div>

        {profile.onboardingCompleted ? (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openAgent()}
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 whitespace-nowrap shrink-0 transition-colors"
            >
              Fill with Agent
            </button>
            <button
              type="button"
              onClick={() => onViewPublicProfile(profile.id)}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0 transition-colors"
            >
              View public profile
              <ExternalLink className="h-4 w-4 text-stone-500" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openAgent()}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 whitespace-nowrap shrink-0 transition-colors"
          >
            Fill with Agent
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6"
        >
          <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-4 py-3 flex items-start gap-3">
            <Lock className="h-4 w-4 text-stone-500 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-xs text-stone-600 leading-relaxed">
              <span className="font-medium text-stone-800">Private account email:</span>{' '}
              <span className="font-mono">{profile.email}</span>
              <span className="block mt-0.5">
                Used only for collaboration notifications. Never exposed on your public profile or
                in-app messages.
              </span>
            </div>
          </div>

          <section className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">
                Attach Portfolio or Resume (Optional)
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Autofill editable fields from a personal website or resume—or skip this and
                fill everything out manually below.
              </p>
            </div>

            <div>
              <label
                htmlFor="portfolioUrl"
                className="block text-xs font-medium text-stone-800"
              >
                Portfolio / Personal Website Link
              </label>
              <div className="mt-1.5 flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Globe
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400"
                    aria-hidden="true"
                  />
                  <input
                    id="portfolioUrl"
                    type="url"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://your-portfolio.dev"
                    className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAutofillPortfolio}
                  disabled={importingPortfolio || !portfolioUrl.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${importingPortfolio ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {importingPortfolio ? 'Reading...' : 'Autofill from link'}
                </button>
              </div>
              {errors.portfolioUrl && (
                <p className="mt-1 text-xs text-red-700">{errors.portfolioUrl}</p>
              )}
            </div>

            <div className="border-t border-stone-200 pt-3">
              <span className="block text-xs font-medium text-stone-800">
                Resume / CV (PDF, TXT, or MD · max 5 MB)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                onChange={handleResumeSelect}
                className="sr-only"
                id="resumeUpload"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importingResume}
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Upload className="h-4 w-4 text-stone-500" aria-hidden="true" />
                  {importingResume
                    ? 'Extracting resume...'
                    : displayedResumeName
                      ? 'Replace resume'
                      : 'Upload resume'}
                </button>

                {displayedResumeName && (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-700">
                    <FileText className="h-3.5 w-3.5 text-stone-500 shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-[200px]">{displayedResumeName}</span>
                    <button
                      type="button"
                      onClick={handleRemoveResume}
                      aria-label="Remove attached resume"
                      className="text-stone-400 hover:text-red-700 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
              {errors.resume && (
                <p className="mt-1 text-xs text-red-700">{errors.resume}</p>
              )}
            </div>

            {importFeedback && (
              <div
                role={importFeedback.tone === 'error' ? 'alert' : 'status'}
                className={`rounded-md px-3 py-2 text-xs ${
                  importFeedback.tone === 'error'
                    ? 'border border-red-200 bg-red-50 text-red-800'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {importFeedback.text}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="displayName"
                className="block text-sm font-medium text-stone-900"
              >
                Display Name <span className="text-red-700">*</span>
              </label>
              <input
                id="displayName"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                maxLength={80}
                placeholder="Dr. Maya Lin"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
              {errors.displayName && (
                <p className="mt-1 text-xs text-red-700">{errors.displayName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="headline"
                className="block text-sm font-medium text-stone-900"
              >
                Headline / Role
              </label>
              <input
                id="headline"
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                maxLength={140}
                placeholder="ML Systems Engineer · Open Climate Research"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
              {errors.headline && (
                <p className="mt-1 text-xs text-red-700">{errors.headline}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="bio" className="block text-sm font-medium text-stone-900">
              Background & Collaboration Goals
            </label>
            <textarea
              id="bio"
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={1500}
              placeholder="Summarize your technical or research background, recent work, and the kinds of collaborations you want to join."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            />
            <div className="mt-1 flex justify-between text-xs text-stone-500">
              <span>
                {errors.bio ? (
                  <span className="text-red-700">{errors.bio}</span>
                ) : (
                  'Markdown not required; plain prose.'
                )}
              </span>
              <span className="font-mono tabular-nums">{bio.length}/1500</span>
            </div>
          </div>

          <TagInput
            id="skills-input"
            label="Skills"
            helperText="Press Enter or comma after each skill."
            placeholder="e.g., PyTorch, Causal Inference, React"
            values={skills}
            suggestions={SKILL_SUGGESTIONS}
            onChange={setSkills}
          />

          <TagInput
            id="interests-input"
            label="Research & Project Interests"
            helperText="Domains or problem spaces you want to explore."
            placeholder="e.g., Protein Design, Civic Data"
            values={interests}
            suggestions={INTEREST_SUGGESTIONS}
            onChange={setInterests}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-stone-200">
            <div>
              <label
                htmlFor="githubUrl"
                className="block text-sm font-medium text-stone-900"
              >
                GitHub Profile URL
              </label>
              <input
                id="githubUrl"
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/username"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
              {errors.githubUrl && (
                <p className="mt-1 text-xs text-red-700">{errors.githubUrl}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="orcidId"
                className="block text-sm font-medium text-stone-900"
              >
                ORCID iD
              </label>
              <input
                id="orcidId"
                type="text"
                value={orcidId}
                onChange={(e) => setOrcidId(e.target.value)}
                placeholder="0000-0002-1825-0097"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 font-mono text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
              {errors.orcidId && (
                <p className="mt-1 text-xs text-red-700">{errors.orcidId}</p>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-stone-200">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="weeklyHours"
                className="block text-sm font-medium text-stone-900"
              >
                Weekly Availability
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-stone-900">
                {weeklyHours} hrs/week
              </span>
            </div>
            <div className="mt-3 flex items-center gap-4">
              <input
                id="weeklyHours"
                type="range"
                min={0}
                max={60}
                step={1}
                value={Math.min(60, Math.max(0, weeklyHours))}
                onChange={(e) => {
                  setWeeklyHours(Number(e.target.value));
                  setWeeklyHoursConfirmed(true);
                }}
                className="flex-1 accent-blue-800"
              />
              <input
                aria-label="Weekly availability hours"
                type="number"
                min={0}
                max={80}
                value={weeklyHours}
                onChange={(e) => {
                  setWeeklyHours(Number(e.target.value) || 0);
                  setWeeklyHoursConfirmed(true);
                }}
                className="w-20 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
            </div>
            {errors.weeklyHours && (
              <p className="mt-1 text-xs text-red-700">{errors.weeklyHours}</p>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2"
            >
              <Check className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              {saving ? 'Saving profile...' : 'Save profile'}
            </button>
          </div>
        </form>

        <aside className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-6 sm:p-7 space-y-5">
          <div className="border-b border-stone-200 pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Public Profile Preview
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Exactly what collaborators see—your email is never displayed.
            </p>
          </div>

          <div className="flex items-start gap-4">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={displayName || 'Collaborator avatar'}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-full object-cover border border-stone-200 shrink-0"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center font-serif text-lg font-semibold text-stone-700 shrink-0">
                {initials || 'R'}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-serif text-xl font-semibold text-stone-900 truncate">
                {displayName.trim() || 'Your Name'}
              </h2>
              <p className="mt-0.5 text-sm text-stone-600">
                {headline.trim() || 'Add a headline describing your focus'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-500 font-mono tabular-nums">
                <span>{weeklyHours} hrs/week</span>
                {githubUrl && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>GitHub</span>
                  </>
                )}
                {portfolioUrl && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Portfolio</span>
                  </>
                )}
                {displayedResumeName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Resume</span>
                  </>
                )}
                {orcidId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>ORCID {orcidId}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
            {bio.trim() || 'Your background and collaboration goals will appear here.'}
          </p>

          <div className="space-y-3 border-t border-stone-200 pt-4">
            <div>
              <h3 className="text-xs font-medium uppercase tracking-wider text-stone-500">
                Skills
              </h3>
              {skills.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-xs text-stone-700"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-xs text-stone-400">No skills added yet.</p>
              )}
            </div>

            <div>
              <h3 className="text-xs font-medium uppercase tracking-wider text-stone-500">
                Interests
              </h3>
              {interests.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {interests.map((interest) => (
                    <span
                      key={interest}
                      className="rounded border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-xs text-stone-700"
                    >
                      {interest}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-xs text-stone-400">No interests added yet.</p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
