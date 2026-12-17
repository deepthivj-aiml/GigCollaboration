import crypto from 'crypto';
import { toPublicProfile, type PublicProfile, type ProfileRecord } from './profile-validation.ts';

export const IDEA_FIELDS = [
  'AI & Machine Learning',
  'Biotech & Health',
  'Climate & Energy',
  'Systems & Infrastructure',
  'Human-Computer Interaction',
  'Robotics & Hardware',
  'Economics & Civic Tech',
  'Open Science & Tools',
] as const;

export const COMMITMENT_OPTIONS = [
  '1-5 hrs/wk',
  '5-10 hrs/wk',
  '10-20 hrs/wk',
  '20+ hrs/wk',
] as const;

export const COMPENSATION_TYPES = ['unpaid', 'paid', 'stipend', 'equity'] as const;

export const MILESTONE_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const LINK_CATEGORIES = ['repo', 'docs', 'dataset', 'demo', 'resource'] as const;
export const REPORT_REASONS = [
  'spam',
  'harassment',
  'ip_theft',
  'inappropriate',
  'other',
] as const;

export function validateSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeStringArray(raw: unknown, maxItems = 15, maxLen = 50): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/\s+/g, ' ').slice(0, maxLen);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export interface ValidatedIdeaInput {
  title: string;
  summary: string;
  privateDetails: string;
  isDetailsPrivate: boolean;
  field: string;
  goal: string;
  rolesNeeded: string[];
  skillsNeeded: string[];
  commitment: string;
  compensationType: string;
  compensationDetails: string;
}

export function validateIdeaPayload(
  raw: unknown,
): { ok: true; data: ValidatedIdeaInput } | { ok: false; errors: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid idea payload.' } };
  }
  const b = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const title = typeof b.title === 'string' ? b.title.trim().replace(/\s+/g, ' ') : '';
  if (title.length < 4 || title.length > 140) {
    errors.title = 'Title must be between 4 and 140 characters.';
  }

  const summary = typeof b.summary === 'string' ? b.summary.trim() : '';
  if (summary.length < 20 || summary.length > 1200) {
    errors.summary = 'Public summary must be between 20 and 1,200 characters.';
  }

  const isDetailsPrivate = Boolean(b.isDetailsPrivate);
  const privateDetails = typeof b.privateDetails === 'string' ? b.privateDetails.trim() : '';
  if (privateDetails.length > 5000) {
    errors.privateDetails = 'Private details must be 5,000 characters or fewer.';
  }
  if (isDetailsPrivate && privateDetails.length < 10) {
    errors.privateDetails =
      'Provide at least 10 characters of private details when gating details until acceptance.';
  }

  const field = typeof b.field === 'string' ? b.field.trim() : '';
  if (!field || field.length > 80) {
    errors.field = 'Select or enter a research/project field.';
  }

  const goal = typeof b.goal === 'string' ? b.goal.trim() : '';
  if (goal.length < 10 || goal.length > 800) {
    errors.goal = 'Project goal must be between 10 and 800 characters.';
  }

  const rolesNeeded = normalizeStringArray(b.rolesNeeded, 12, 60);
  if (rolesNeeded.length === 0) {
    errors.rolesNeeded = 'List at least one collaborator role needed.';
  }

  const skillsNeeded = normalizeStringArray(b.skillsNeeded, 20, 40);

  const commitment = typeof b.commitment === 'string' ? b.commitment.trim() : '';
  if (!COMMITMENT_OPTIONS.includes(commitment as (typeof COMMITMENT_OPTIONS)[number])) {
    errors.commitment = 'Select a valid weekly commitment range.';
  }

  const compensationType =
    typeof b.compensationType === 'string' ? b.compensationType.trim().toLowerCase() : 'unpaid';
  if (
    !COMPENSATION_TYPES.includes(
      compensationType as (typeof COMPENSATION_TYPES)[number],
    )
  ) {
    errors.compensationType = 'Select unpaid, paid, stipend, or equity.';
  }

  const compensationDetails =
    typeof b.compensationDetails === 'string'
      ? b.compensationDetails.trim().slice(0, 300)
      : '';

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      title,
      summary,
      privateDetails,
      isDetailsPrivate,
      field,
      goal,
      rolesNeeded,
      skillsNeeded,
      commitment,
      compensationType,
      compensationDetails,
    },
  };
}

export function validateCollaborationRequestPayload(raw: unknown):
  | { ok: true; data: { roleApplied: string; note: string } }
  | { ok: false; errors: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid request payload.' } };
  }
  const b = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const roleApplied =
    typeof b.roleApplied === 'string' ? b.roleApplied.trim().slice(0, 80) : '';
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length < 10 || note.length > 1000) {
    errors.note = 'Short note must be between 10 and 1,000 characters.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, data: { roleApplied, note } };
}

export function validateMessagePayload(
  raw: unknown,
): { ok: true; data: { body: string } } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid message payload.' };
  }
  const body =
    typeof (raw as Record<string, unknown>).body === 'string'
      ? ((raw as Record<string, unknown>).body as string).trim()
      : '';
  if (body.length < 1 || body.length > 2000) {
    return { ok: false, error: 'Message must be between 1 and 2,000 characters.' };
  }
  return { ok: true, data: { body } };
}

export function validateMilestonePayload(raw: unknown):
  | {
      ok: true;
      data: {
        title: string;
        description: string;
        status: string;
        dueDate: string | null;
      };
    }
  | { ok: false; errors: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid milestone payload.' } };
  }
  const b = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const title = typeof b.title === 'string' ? b.title.trim().replace(/\s+/g, ' ') : '';
  if (title.length < 2 || title.length > 140) {
    errors.title = 'Milestone title must be between 2 and 140 characters.';
  }

  const description =
    typeof b.description === 'string' ? b.description.trim().slice(0, 1000) : '';

  const status = typeof b.status === 'string' ? b.status.trim() : 'todo';
  if (!MILESTONE_STATUSES.includes(status as (typeof MILESTONE_STATUSES)[number])) {
    errors.status = 'Invalid milestone status.';
  }

  let dueDate: string | null = null;
  if (typeof b.dueDate === 'string' && b.dueDate.trim()) {
    const trimmed = b.dueDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      errors.dueDate = 'Due date must be YYYY-MM-DD.';
    } else {
      dueDate = trimmed;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, data: { title, description, status, dueDate } };
}

export function validateProjectLinkPayload(raw: unknown):
  | { ok: true; data: { label: string; url: string; category: string } }
  | { ok: false; errors: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid link payload.' } };
  }
  const b = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const label = typeof b.label === 'string' ? b.label.trim().replace(/\s+/g, ' ') : '';
  if (label.length < 2 || label.length > 80) {
    errors.label = 'Label must be between 2 and 80 characters.';
  }

  const urlRaw = typeof b.url === 'string' ? b.url : '';
  const url = validateSafeHttpUrl(urlRaw);
  if (!url) {
    errors.url = 'Enter a valid http:// or https:// URL.';
  }

  const category = typeof b.category === 'string' ? b.category.trim() : 'resource';
  if (!LINK_CATEGORIES.includes(category as (typeof LINK_CATEGORIES)[number])) {
    errors.category = 'Invalid link category.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, data: { label, url: url!, category } };
}

export function validatePublicationPayload(raw: unknown):
  | {
      ok: true;
      data: {
        abstract: string;
        repoUrl: string;
        demoUrl: string;
        paperUrl: string;
        revisionHash: string;
      };
    }
  | { ok: false; errors: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid publication payload.' } };
  }
  const b = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const abstract = typeof b.abstract === 'string' ? b.abstract.trim() : '';
  if (abstract.length < 30 || abstract.length > 4000) {
    errors.abstract = 'Abstract must be between 30 and 4,000 characters.';
  }

  const repoUrl = validateSafeHttpUrl(typeof b.repoUrl === 'string' ? b.repoUrl : '');
  if (repoUrl === null) {
    errors.repoUrl = 'Repository link must be a valid http(s) URL.';
  }

  const demoUrl = validateSafeHttpUrl(typeof b.demoUrl === 'string' ? b.demoUrl : '');
  if (demoUrl === null) {
    errors.demoUrl = 'Demo link must be a valid http(s) URL.';
  }

  const paperUrl = validateSafeHttpUrl(typeof b.paperUrl === 'string' ? b.paperUrl : '');
  if (paperUrl === null) {
    errors.paperUrl = 'Paper link must be a valid http(s) URL.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const revisionHash = computePublicationRevisionHash({
    abstract,
    repoUrl: repoUrl ?? '',
    demoUrl: demoUrl ?? '',
    paperUrl: paperUrl ?? '',
  });

  return {
    ok: true,
    data: {
      abstract,
      repoUrl: repoUrl ?? '',
      demoUrl: demoUrl ?? '',
      paperUrl: paperUrl ?? '',
      revisionHash,
    },
  };
}

export function computePublicationRevisionHash(input: {
  abstract: string;
  repoUrl: string;
  demoUrl: string;
  paperUrl: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        abstract: input.abstract.trim(),
        repoUrl: input.repoUrl.trim(),
        demoUrl: input.demoUrl.trim(),
        paperUrl: input.paperUrl.trim(),
      }),
    )
    .digest('hex')
    .slice(0, 16);
}

export function validateReportPayload(raw: unknown):
  | { ok: true; data: { targetType: 'idea' | 'profile' | 'message'; targetId: string; reason: string; details: string } }
  | { ok: false; errors: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid report payload.' } };
  }
  const b = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const targetType = b.targetType;
  if (targetType !== 'idea' && targetType !== 'profile' && targetType !== 'message') {
    errors.targetType = 'Invalid report target type.';
  }

  const targetId = typeof b.targetId === 'string' ? b.targetId.trim() : '';
  if (!targetId) {
    errors.targetId = 'Target ID is required.';
  }

  const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
  if (!REPORT_REASONS.includes(reason as (typeof REPORT_REASONS)[number])) {
    errors.reason = 'Select a valid report reason.';
  }

  const details = typeof b.details === 'string' ? b.details.trim().slice(0, 1000) : '';

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      targetType: targetType as 'idea' | 'profile' | 'message',
      targetId,
      reason,
      details,
    },
  };
}

export interface PublicIdea {
  id: string;
  ownerId: string;
  owner: PublicProfile;
  title: string;
  summary: string;
  isDetailsPrivate: boolean;
  privateDetails: string | null;
  detailsLocked: boolean;
  field: string;
  goal: string;
  rolesNeeded: string[];
  skillsNeeded: string[];
  commitment: string;
  compensationType: string;
  compensationDetails: string;
  status: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export function serializeIdeaForViewer(
  ideaRow: {
    id: string;
    ownerId: string;
    title: string;
    summary: string;
    privateDetails: string;
    isDetailsPrivate: boolean;
    field: string;
    goal: string;
    rolesNeeded: string[];
    skillsNeeded: string[];
    commitment: string;
    compensationType: string;
    compensationDetails: string;
    status: string;
    createdAt: Date | string;
    updatedAt: Date | string;
  },
  ownerRow: Omit<ProfileRecord, 'email' | 'authUid' | 'isSuspended' | 'resumeData' | 'resumeMimeType'>,
  canViewPrivate: boolean,
  memberCount = 1,
): PublicIdea {
  const locked = Boolean(ideaRow.isDetailsPrivate && !canViewPrivate);
  return {
    id: ideaRow.id,
    ownerId: ideaRow.ownerId,
    owner: toPublicProfile(ownerRow),
    title: ideaRow.title,
    summary: ideaRow.summary,
    isDetailsPrivate: ideaRow.isDetailsPrivate,
    privateDetails: locked ? null : ideaRow.privateDetails,
    detailsLocked: locked,
    field: ideaRow.field,
    goal: ideaRow.goal,
    rolesNeeded: ideaRow.rolesNeeded ?? [],
    skillsNeeded: ideaRow.skillsNeeded ?? [],
    commitment: ideaRow.commitment,
    compensationType: ideaRow.compensationType,
    compensationDetails: ideaRow.compensationDetails,
    status: ideaRow.status,
    memberCount,
    createdAt:
      ideaRow.createdAt instanceof Date
        ? ideaRow.createdAt.toISOString()
        : String(ideaRow.createdAt),
    updatedAt:
      ideaRow.updatedAt instanceof Date
        ? ideaRow.updatedAt.toISOString()
        : String(ideaRow.updatedAt),
  };
}
