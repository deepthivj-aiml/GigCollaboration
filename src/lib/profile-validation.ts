export interface ProfileRecord {
  id: string;
  authUid: string;
  email: string;
  displayName: string;
  headline: string;
  bio: string;
  avatarUrl: string;
  skills: string[];
  interests: string[];
  githubUrl: string;
  portfolioUrl: string;
  orcidId: string;
  resumeFileName: string;
  resumeMimeType: string;
  resumeData?: string;
  weeklyHours: number;
  role: string;
  isSuspended: boolean;
  onboardingCompleted: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PublicProfile {
  id: string;
  displayName: string;
  headline: string;
  bio: string;
  avatarUrl: string;
  skills: string[];
  interests: string[];
  githubUrl: string;
  portfolioUrl: string;
  orcidId: string;
  hasResume: boolean;
  resumeFileName: string;
  weeklyHours: number;
  role: string;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface OwnProfile extends PublicProfile {
  email: string;
  isSuspended: boolean;
}

export interface ResumeAttachmentInput {
  fileName: string;
  mimeType: string;
  base64Data: string;
}

export interface ValidatedResumeAttachment {
  action: 'keep' | 'clear' | 'replace';
  fileName: string;
  mimeType: string;
  base64Data: string;
}

export interface ProfileInput {
  displayName: string;
  headline?: string;
  bio?: string;
  skills?: string[];
  interests?: string[];
  githubUrl?: string;
  portfolioUrl?: string;
  orcidId?: string;
  weeklyHours?: number;
  resume?: ResumeAttachmentInput | { clear: true } | null;
}

export interface ValidatedProfileData {
  displayName: string;
  headline: string;
  bio: string;
  skills: string[];
  interests: string[];
  githubUrl: string;
  portfolioUrl: string;
  orcidId: string;
  weeklyHours: number;
  resume: ValidatedResumeAttachment;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Record<string, string> };

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_RESUME_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
]);

const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function normalizeTagList(input: unknown, maxItems = 25): string[] {
  if (!Array.isArray(input)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }

  return result;
}

export function validateGithubUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== 'github.com' && hostname !== 'www.github.com') {
      return null;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 1 || segments.length > 2) {
      return null;
    }
    const username = segments[0];
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/.test(username)) {
      return null;
    }
    return `https://github.com/${segments.join('/')}`;
  } catch {
    return null;
  }
}

export function isDisallowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Literal IPv4 private / loopback / link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // Literal IPv6 private / link-local ranges
  if (host.includes(':')) {
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return true;
    }
    if (host === '::' || host === '::1' || host.startsWith('::ffff:127.')) {
      return true;
    }
  }

  return false;
}

export function validatePortfolioUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      if (parsed.hostname.toLowerCase() !== 'localhost') {
        return null;
      }
    }
    if (isDisallowedHost(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeAndValidateOrcid(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  let idPart = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol !== 'https:' ||
        (parsed.hostname.toLowerCase() !== 'orcid.org' &&
          parsed.hostname.toLowerCase() !== 'www.orcid.org')
      ) {
        return null;
      }
      idPart = parsed.pathname.replace(/^\/+|\/+$/g, '');
    } catch {
      return null;
    }
  }

  const normalized = idPart.toUpperCase();
  if (!ORCID_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
}

export function sanitizeResumeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? 'resume';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return cleaned || 'resume.pdf';
}

export function validateResumePayload(
  raw: unknown,
): { ok: true; data: ValidatedResumeAttachment } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return {
      ok: true,
      data: { action: 'keep', fileName: '', mimeType: '', base64Data: '' },
    };
  }

  if (typeof raw !== 'object') {
    return { ok: false, error: 'Invalid resume attachment payload.' };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.clear === true) {
    return {
      ok: true,
      data: { action: 'clear', fileName: '', mimeType: '', base64Data: '' },
    };
  }

  const rawName = typeof obj.fileName === 'string' ? obj.fileName.trim() : '';
  const rawMime = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
  const rawBase64 = typeof obj.base64Data === 'string' ? obj.base64Data.trim() : '';

  if (!rawName || !rawBase64) {
    return { ok: false, error: 'Resume file name and contents are required.' };
  }

  const normalizedMime =
    rawMime === 'text/x-markdown' || (rawName.toLowerCase().endsWith('.md') && !rawMime)
      ? 'text/markdown'
      : rawMime || (rawName.toLowerCase().endsWith('.txt') ? 'text/plain' : 'application/pdf');

  if (!ALLOWED_RESUME_MIME_TYPES.has(normalizedMime)) {
    return {
      ok: false,
      error: 'Resume must be a PDF (.pdf), plain text (.txt), or Markdown (.md) file.',
    };
  }

  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return { ok: false, error: 'Invalid resume file encoding.' };
  }

  const decoded = Buffer.from(cleanBase64, 'base64');
  if (decoded.byteLength === 0 || decoded.byteLength > MAX_RESUME_BYTES) {
    return { ok: false, error: 'Resume file must be between 1 byte and 5 MB.' };
  }

  if (normalizedMime === 'application/pdf') {
    const header = decoded.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { ok: false, error: 'Uploaded PDF file does not appear to be a valid PDF.' };
    }
  }

  return {
    ok: true,
    data: {
      action: 'replace',
      fileName: sanitizeResumeFileName(rawName),
      mimeType: normalizedMime,
      base64Data: cleanBase64,
    },
  };
}

export function validateProfilePayload(raw: unknown): ValidationResult<ValidatedProfileData> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { form: 'Invalid profile payload.' } };
  }

  const body = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const displayName =
    typeof body.displayName === 'string' ? body.displayName.trim().replace(/\s+/g, ' ') : '';
  if (displayName.length < 2 || displayName.length > 80) {
    errors.displayName = 'Display name must be between 2 and 80 characters.';
  }

  const headline =
    typeof body.headline === 'string' ? body.headline.trim().replace(/\s+/g, ' ') : '';
  if (headline.length > 140) {
    errors.headline = 'Headline must be 140 characters or fewer.';
  }

  const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
  if (bio.length > 1500) {
    errors.bio = 'Bio must be 1,500 characters or fewer.';
  }

  const githubRaw = typeof body.githubUrl === 'string' ? body.githubUrl : '';
  const normalizedGithub = validateGithubUrl(githubRaw);
  if (normalizedGithub === null) {
    errors.githubUrl = 'Enter a valid https://github.com/username profile link.';
  }

  const portfolioRaw = typeof body.portfolioUrl === 'string' ? body.portfolioUrl : '';
  const normalizedPortfolio = validatePortfolioUrl(portfolioRaw);
  if (normalizedPortfolio === null) {
    errors.portfolioUrl = 'Enter a valid public https:// portfolio or website URL.';
  }

  const orcidRaw = typeof body.orcidId === 'string' ? body.orcidId : '';
  const normalizedOrcid = normalizeAndValidateOrcid(orcidRaw);
  if (normalizedOrcid === null) {
    errors.orcidId = 'ORCID iD must match 0000-0000-0000-0000 (or https://orcid.org/...).';
  }

  const weeklyHoursRaw =
    typeof body.weeklyHours === 'number'
      ? body.weeklyHours
      : typeof body.weeklyHours === 'string' && body.weeklyHours.trim() !== ''
        ? Number(body.weeklyHours)
        : 0;

  if (!Number.isInteger(weeklyHoursRaw) || weeklyHoursRaw < 0 || weeklyHoursRaw > 80) {
    errors.weeklyHours = 'Weekly availability must be a whole number from 0 to 80 hours.';
  }

  const resumeCheck = validateResumePayload(body.resume);
  if (!resumeCheck.ok) {
    errors.resume = resumeCheck.error;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      displayName,
      headline,
      bio,
      skills: normalizeTagList(body.skills),
      interests: normalizeTagList(body.interests),
      githubUrl: normalizedGithub ?? '',
      portfolioUrl: normalizedPortfolio ?? '',
      orcidId: normalizedOrcid ?? '',
      weeklyHours: weeklyHoursRaw,
      resume: resumeCheck.ok
        ? resumeCheck.data
        : { action: 'keep', fileName: '', mimeType: '', base64Data: '' },
    },
  };
}

export function toPublicProfile(
  row: Omit<ProfileRecord, 'email' | 'authUid' | 'isSuspended' | 'resumeData' | 'resumeMimeType'>,
): PublicProfile {
  return {
    id: row.id,
    displayName: row.displayName,
    headline: row.headline,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    skills: row.skills ?? [],
    interests: row.interests ?? [],
    githubUrl: row.githubUrl,
    portfolioUrl: row.portfolioUrl ?? '',
    orcidId: row.orcidId,
    hasResume: Boolean(row.resumeFileName),
    resumeFileName: row.resumeFileName ?? '',
    weeklyHours: row.weeklyHours,
    role: row.role,
    onboardingCompleted: row.onboardingCompleted,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

export function toOwnProfile(row: ProfileRecord): OwnProfile {
  return {
    ...toPublicProfile(row),
    email: row.email,
    isSuspended: row.isSuspended,
  };
}
