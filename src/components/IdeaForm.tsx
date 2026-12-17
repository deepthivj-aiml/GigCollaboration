import React, { useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  COMMITMENT_OPTIONS,
  COMPENSATION_TYPES,
  IDEA_FIELDS,
  type PublicIdea,
} from '../lib/domain-constants.ts';
import { TagInput } from './TagInput.tsx';
import { useAgentControls, useRegisterFormAgent } from './PageFormAgent.tsx';
import { normalizeTagList } from '../lib/profile-validation.ts';

interface IdeaFormProps {
  existingIdea?: PublicIdea | null;
  onCancel: () => void;
  onSaved: (idea: PublicIdea) => void;
}

export function IdeaForm({ existingIdea, onCancel, onSaved }: IdeaFormProps) {
  const isEditing = Boolean(existingIdea);

  const [title, setTitle] = useState(existingIdea?.title ?? '');
  const [field, setField] = useState<string>(existingIdea?.field ?? IDEA_FIELDS[0]);
  const [summary, setSummary] = useState(existingIdea?.summary ?? '');
  const [goal, setGoal] = useState(existingIdea?.goal ?? '');
  const [rolesNeeded, setRolesNeeded] = useState<string[]>(existingIdea?.rolesNeeded ?? []);
  const [skillsNeeded, setSkillsNeeded] = useState<string[]>(existingIdea?.skillsNeeded ?? []);
  const [commitment, setCommitment] = useState<string>(
    existingIdea?.commitment ?? COMMITMENT_OPTIONS[1],
  );
  const [commitmentConfirmed, setCommitmentConfirmed] = useState(isEditing);
  const [compensationType, setCompensationType] = useState<string>(
    existingIdea?.compensationType ?? 'unpaid',
  );
  const [compensationConfirmed, setCompensationConfirmed] = useState(isEditing);
  const [compensationDetails, setCompensationDetails] = useState(
    existingIdea?.compensationDetails ?? '',
  );
  const [isDetailsPrivate, setIsDetailsPrivate] = useState(
    existingIdea?.isDetailsPrivate ?? false,
  );
  const [privateDetails, setPrivateDetails] = useState(
    existingIdea?.privateDetails ?? '',
  );

  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);

  useRegisterFormAgent({
    formType: 'idea',
    pageTitle: isEditing ? 'Edit Idea' : 'Post Idea',
    columns: [
      { key: 'title', label: 'Title', filled: Boolean(title.trim()) },
      { key: 'field', label: 'Field', filled: Boolean(field) },
      { key: 'summary', label: 'Summary', filled: Boolean(summary.trim()) },
      { key: 'goal', label: 'Goal', filled: Boolean(goal.trim()) },
      { key: 'rolesNeeded', label: 'Roles Needed', filled: rolesNeeded.length > 0 },
      { key: 'skillsNeeded', label: 'Skills Needed', filled: skillsNeeded.length > 0 },
      { key: 'commitment', label: 'Commitment', filled: commitmentConfirmed },
      { key: 'compensationType', label: 'Compensation', filled: compensationConfirmed },
      ...(compensationType !== 'unpaid' || compensationDetails.trim()
        ? [{ key: 'compensationDetails', label: 'Comp Note', filled: Boolean(compensationDetails.trim()) }]
        : []),
      ...(isDetailsPrivate
        ? [{ key: 'privateDetails', label: 'Private Details', filled: Boolean(privateDetails.trim()) }]
        : []),
    ],
    currentValues: {
      title,
      field,
      summary,
      goal,
      rolesNeeded,
      skillsNeeded,
      commitment: commitmentConfirmed ? commitment : '',
      compensationType: compensationConfirmed ? compensationType : '',
      compensationDetails,
      isDetailsPrivate,
      privateDetails,
    },
    onApplyFields: (updates) => {
      if (typeof updates.title === 'string') setTitle(updates.title);
      if (typeof updates.field === 'string') setField(updates.field);
      if (typeof updates.summary === 'string') setSummary(updates.summary);
      if (typeof updates.goal === 'string') setGoal(updates.goal);
      if (Array.isArray(updates.rolesNeeded) && updates.rolesNeeded.length > 0) {
        setRolesNeeded((prev) =>
          normalizeTagList([...prev, ...(updates.rolesNeeded as string[])], 12),
        );
      }
      if (Array.isArray(updates.skillsNeeded) && updates.skillsNeeded.length > 0) {
        setSkillsNeeded((prev) =>
          normalizeTagList([...prev, ...(updates.skillsNeeded as string[])], 20),
        );
      }
      if (typeof updates.commitment === 'string') {
        setCommitment(updates.commitment);
        setCommitmentConfirmed(true);
      }
      if (typeof updates.compensationType === 'string') {
        setCompensationType(updates.compensationType);
        setCompensationConfirmed(true);
      }
      if (typeof updates.compensationDetails === 'string') {
        setCompensationDetails(updates.compensationDetails);
      }
      if (typeof updates.isDetailsPrivate === 'boolean') {
        setIsDetailsPrivate(updates.isDetailsPrivate);
      }
      if (typeof updates.privateDetails === 'string') {
        setIsDetailsPrivate(true);
        setPrivateDetails(updates.privateDetails);
      }
    },
    onExecuteAction: async (action, merged) => {
      if (action.type !== 'create_idea' && action.type !== 'update_idea') return;
      const bodyPayload = {
        title: String(merged.title ?? title),
        field: String(merged.field ?? field),
        summary: String(merged.summary ?? summary),
        goal: String(merged.goal ?? goal),
        rolesNeeded: Array.isArray(merged.rolesNeeded)
          ? (merged.rolesNeeded as string[])
          : rolesNeeded,
        skillsNeeded: Array.isArray(merged.skillsNeeded)
          ? (merged.skillsNeeded as string[])
          : skillsNeeded,
        commitment: String(merged.commitment ?? commitment),
        compensationType: String(merged.compensationType ?? compensationType),
        compensationDetails: String(merged.compensationDetails ?? compensationDetails),
        isDetailsPrivate: Boolean(
          typeof merged.isDetailsPrivate === 'boolean'
            ? merged.isDetailsPrivate
            : isDetailsPrivate,
        ),
        privateDetails: String(merged.privateDetails ?? privateDetails),
      };

      const url = isEditing
        ? `/api/ideas/${encodeURIComponent(existingIdea!.id)}`
        : '/api/ideas';
      const method = isEditing ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        body: JSON.stringify({
          ...bodyPayload,
          privateDetails: bodyPayload.isDetailsPrivate ? bodyPayload.privateDetails : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.errors) setErrors(data.errors as Record<string, string>);
        return {
          ok: false,
          message:
            data.error ||
            Object.values((data.errors ?? {}) as Record<string, string>)[0] ||
            'Some idea fields still need details before publishing.',
        };
      }
      const savedIdea = data.idea as PublicIdea;
      onSaved(savedIdea);
      return {
        ok: true,
        message: isEditing
          ? `Updated "${savedIdea.title}".`
          : `Created project "${savedIdea.title}".`,
        linkLabel: 'Open project',
        linkRoute: `#/ideas/${encodeURIComponent(savedIdea.id)}`,
      };
    },
  });

  const { openAgent } = useAgentControls();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setBannerError(null);

    try {
      const url = isEditing
        ? `/api/ideas/${encodeURIComponent(existingIdea!.id)}`
        : '/api/ideas';
      const method = isEditing ? 'PATCH' : 'POST';

      const res = await authFetch(url, {
        method,
        body: JSON.stringify({
          title,
          field,
          summary,
          goal,
          rolesNeeded,
          skillsNeeded,
          commitment,
          compensationType,
          compensationDetails,
          isDetailsPrivate,
          privateDetails: isDetailsPrivate ? privateDetails : '',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors((data.errors as Record<string, string>) ?? {});
        setBannerError(data.error || 'Could not save project idea.');
        return;
      }

      onSaved(data.idea as PublicIdea);
    } catch {
      setBannerError('Unable to save project idea right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </button>

      <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 space-y-8">
        <div className="border-b border-stone-200 pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-stone-900">
              {isEditing ? 'Edit project idea' : 'Post a project or research idea'}
            </h1>
            <p className="mt-2 text-sm text-stone-600">
              Share what you are building or researching, the collaborators you need, and
              optionally keep sensitive technical details private until acceptance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAgent()}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 whitespace-nowrap shrink-0"
          >
            Draft with Agent
          </button>
        </div>

        {bannerError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {bannerError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="sm:col-span-2">
              <label htmlFor="idea-title" className="block text-sm font-medium text-stone-800">
                Project title
              </label>
              <input
                id="idea-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Open-Weights Benchmark for Low-Resource Clinical Triage"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
              {errors.title && <p className="mt-1 text-xs text-red-700">{errors.title}</p>}
            </div>

            <div>
              <label htmlFor="idea-field" className="block text-sm font-medium text-stone-800">
                Field
              </label>
              <select
                id="idea-field"
                value={field}
                onChange={(e) => setField(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              >
                {IDEA_FIELDS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              {errors.field && <p className="mt-1 text-xs text-red-700">{errors.field}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="idea-summary" className="block text-sm font-medium text-stone-800">
              Public summary
            </label>
            <textarea
              id="idea-summary"
              required
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Summarize the problem, motivation, and scope that everyone browsing can see..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            />
            {errors.summary && <p className="mt-1 text-xs text-red-700">{errors.summary}</p>}
          </div>

          <div>
            <label htmlFor="idea-goal" className="block text-sm font-medium text-stone-800">
              Target outcome / goal
            </label>
            <textarea
              id="idea-goal"
              required
              rows={2}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g. Publish an open dataset, evaluation harness, and workshop paper within 10 weeks."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
            />
            {errors.goal && <p className="mt-1 text-xs text-red-700">{errors.goal}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <TagInput
                id="idea-roles"
                label="Roles needed"
                values={rolesNeeded}
                suggestions={[
                  'ML Engineer',
                  'Frontend Engineer',
                  'Data Scientist',
                  'Domain Reviewer',
                  'Systems Engineer',
                ]}
                onChange={setRolesNeeded}
                placeholder="e.g. ML Engineer, Domain Reviewer"
                helperText="Press Enter or comma to add collaborator roles."
                maxItems={12}
              />
              {errors.rolesNeeded && (
                <p className="mt-1 text-xs text-red-700">{errors.rolesNeeded}</p>
              )}
            </div>

            <div>
              <TagInput
                id="idea-skills"
                label="Skills needed"
                values={skillsNeeded}
                suggestions={[
                  'Python',
                  'TypeScript',
                  'PyTorch',
                  'PostgreSQL',
                  'React',
                  'Rust',
                ]}
                onChange={setSkillsNeeded}
                placeholder="e.g. PyTorch, Postgres, Biostatistics"
                helperText="Helps collaborators find your project via skill filters."
                maxItems={20}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label
                htmlFor="idea-commitment"
                className="block text-sm font-medium text-stone-800"
              >
                Weekly commitment
              </label>
              <select
                id="idea-commitment"
                value={commitment}
                onChange={(e) => {
                  setCommitment(e.target.value);
                  setCommitmentConfirmed(true);
                }}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              >
                {COMMITMENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="idea-compensation"
                className="block text-sm font-medium text-stone-800"
              >
                Compensation
              </label>
              <select
                id="idea-compensation"
                value={compensationType}
                onChange={(e) => {
                  setCompensationType(e.target.value);
                  setCompensationConfirmed(true);
                }}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 capitalize focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              >
                {COMPENSATION_TYPES.map((opt) => (
                  <option key={opt} value={opt} className="capitalize">
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="idea-comp-details"
                className="block text-sm font-medium text-stone-800"
              >
                Compensation note (optional)
              </label>
              <input
                id="idea-comp-details"
                type="text"
                value={compensationDetails}
                onChange={(e) => setCompensationDetails(e.target.value)}
                placeholder="e.g. Grant micro-stipend or co-authorship"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 space-y-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isDetailsPrivate}
                onChange={(e) => setIsDetailsPrivate(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-stone-300 text-blue-800 focus:ring-blue-800"
              />
              <div>
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-900">
                  <Lock className="h-3.5 w-3.5 text-stone-600" aria-hidden="true" />
                  Keep implementation / methodology details private until accepted
                </span>
                <p className="mt-0.5 text-xs text-stone-600">
                  Only your public summary and goal appear in search. Accepted collaborators
                  automatically unlock the private details below.
                </p>
              </div>
            </label>

            {isDetailsPrivate && (
              <div>
                <label
                  htmlFor="idea-private-details"
                  className="block text-sm font-medium text-stone-800"
                >
                  Private details (unlocked after acceptance)
                </label>
                <textarea
                  id="idea-private-details"
                  rows={4}
                  value={privateDetails}
                  onChange={(e) => setPrivateDetails(e.target.value)}
                  placeholder="Share proprietary dataset sources, experimental protocol, architecture notes, or evaluation criteria..."
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
                />
                {errors.privateDetails && (
                  <p className="mt-1 text-xs text-red-700">{errors.privateDetails}</p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-stone-200 pt-6">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50"
            >
              {saving ? 'Saving...' : isEditing ? 'Save changes' : 'Publish idea'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
