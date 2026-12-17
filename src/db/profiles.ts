import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { profiles } from './schema.ts';
import {
  isValidUuid,
  toOwnProfile,
  toPublicProfile,
  type OwnProfile,
  type PublicProfile,
  type ValidatedProfileData,
} from '../lib/profile-validation.ts';

interface AuthSeed {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
}

export const DEFAULT_ADMIN_EMAIL = 'deepthiivjaks@gmail.com';

export function getConfiguredAdminEmails(): Set<string> {
  const extra = (process.env.ADMIN_EMAIL ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return new Set([DEFAULT_ADMIN_EMAIL, ...extra]);
}

export async function getOrCreateProfileFromAuth(seed: AuthSeed): Promise<OwnProfile> {
  try {
    const fallbackName =
      (seed.name && seed.name.trim()) ||
      (seed.email ? seed.email.split('@')[0] : '') ||
      'Researcher';
    const isConfiguredAdmin =
      Boolean(seed.email) && getConfiguredAdminEmails().has(seed.email.trim().toLowerCase());

    const existing = await db
      .select()
      .from(profiles)
      .where(eq(profiles.authUid, seed.uid))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      const nextEmail = seed.email || current.email;
      const nextAvatar = current.avatarUrl || seed.picture || '';
      const nextRole = isConfiguredAdmin ? 'admin' : current.role;

      if (
        nextEmail !== current.email ||
        nextAvatar !== current.avatarUrl ||
        nextRole !== current.role
      ) {
        const updated = await db
          .update(profiles)
          .set({
            email: nextEmail,
            avatarUrl: nextAvatar,
            role: nextRole,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, current.id))
          .returning();
        return toOwnProfile(updated[0]);
      }

      return toOwnProfile(current);
    }

    const inserted = await db
      .insert(profiles)
      .values({
        authUid: seed.uid,
        email: seed.email,
        displayName: fallbackName.slice(0, 80),
        avatarUrl: seed.picture ?? '',
        role: isConfiguredAdmin ? 'admin' : 'member',
      })
      .onConflictDoUpdate({
        target: profiles.authUid,
        set: {
          email: seed.email,
          role: isConfiguredAdmin ? 'admin' : undefined,
          updatedAt: new Date(),
        },
      })
      .returning();

    return toOwnProfile(inserted[0]);
  } catch (error) {
    console.error('Database profile upsert failed:', error);
    throw new Error('Could not load your profile. Please try again.', { cause: error });
  }
}

export async function updateProfileByAuthUid(
  uid: string,
  data: ValidatedProfileData,
): Promise<OwnProfile | null> {
  try {
    const resumeUpdates =
      data.resume.action === 'replace'
        ? {
            resumeFileName: data.resume.fileName,
            resumeMimeType: data.resume.mimeType,
            resumeData: data.resume.base64Data,
          }
        : data.resume.action === 'clear'
          ? {
              resumeFileName: '',
              resumeMimeType: '',
              resumeData: '',
            }
          : {};

    const updated = await db
      .update(profiles)
      .set({
        displayName: data.displayName,
        headline: data.headline,
        bio: data.bio,
        skills: data.skills,
        interests: data.interests,
        githubUrl: data.githubUrl,
        portfolioUrl: data.portfolioUrl,
        orcidId: data.orcidId,
        weeklyHours: data.weeklyHours,
        ...resumeUpdates,
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(profiles.authUid, uid))
      .returning();

    if (updated.length === 0) {
      return null;
    }
    return toOwnProfile(updated[0]);
  } catch (error) {
    console.error('Database profile update failed:', error);
    throw new Error('Could not save your profile. Please try again.', { cause: error });
  }
}

export async function getPublicProfileById(id: string): Promise<PublicProfile | null> {
  if (!isValidUuid(id)) {
    return null;
  }

  try {
    const rows = await db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        headline: profiles.headline,
        bio: profiles.bio,
        avatarUrl: profiles.avatarUrl,
        skills: profiles.skills,
        interests: profiles.interests,
        githubUrl: profiles.githubUrl,
        portfolioUrl: profiles.portfolioUrl,
        orcidId: profiles.orcidId,
        resumeFileName: profiles.resumeFileName,
        weeklyHours: profiles.weeklyHours,
        role: profiles.role,
        onboardingCompleted: profiles.onboardingCompleted,
        createdAt: profiles.createdAt,
        updatedAt: profiles.updatedAt,
      })
      .from(profiles)
      .where(and(eq(profiles.id, id), eq(profiles.isSuspended, false)))
      .limit(1);

    if (rows.length === 0) {
      return null;
    }
    return toPublicProfile(rows[0]);
  } catch (error) {
    console.error('Database public profile lookup failed:', error);
    throw new Error('Could not load collaborator profile.', { cause: error });
  }
}

export async function getProfileResumeById(id: string): Promise<{
  fileName: string;
  mimeType: string;
  base64Data: string;
} | null> {
  if (!isValidUuid(id)) {
    return null;
  }

  try {
    const rows = await db
      .select({
        fileName: profiles.resumeFileName,
        mimeType: profiles.resumeMimeType,
        base64Data: profiles.resumeData,
      })
      .from(profiles)
      .where(and(eq(profiles.id, id), eq(profiles.isSuspended, false)))
      .limit(1);

    if (rows.length === 0 || !rows[0].fileName || !rows[0].base64Data) {
      return null;
    }
    return rows[0];
  } catch (error) {
    console.error('Database resume lookup failed:', error);
    throw new Error('Could not load attached resume.', { cause: error });
  }
}

export async function listPublicProfiles(query?: string): Promise<PublicProfile[]> {
  try {
    const rows = await db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        headline: profiles.headline,
        bio: profiles.bio,
        avatarUrl: profiles.avatarUrl,
        skills: profiles.skills,
        interests: profiles.interests,
        githubUrl: profiles.githubUrl,
        portfolioUrl: profiles.portfolioUrl,
        orcidId: profiles.orcidId,
        resumeFileName: profiles.resumeFileName,
        weeklyHours: profiles.weeklyHours,
        role: profiles.role,
        onboardingCompleted: profiles.onboardingCompleted,
        createdAt: profiles.createdAt,
        updatedAt: profiles.updatedAt,
      })
      .from(profiles)
      .where(and(eq(profiles.isSuspended, false), eq(profiles.onboardingCompleted, true)))
      .orderBy(desc(profiles.updatedAt))
      .limit(60);

    const mapped = rows.map((row) => toPublicProfile(row));
    const trimmed = query?.trim().toLowerCase();
    if (!trimmed) {
      return mapped;
    }

    return mapped.filter((profile) => {
      const haystack = [
        profile.displayName,
        profile.headline,
        profile.bio,
        ...profile.skills,
        ...profile.interests,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmed);
    });
  } catch (error) {
    console.error('Database public profile listing failed:', error);
    throw new Error('Could not load collaborator directory.', { cause: error });
  }
}

export async function listAdminAccounts(): Promise<{
  configuredEmails: string[];
  admins: Array<{
    id: string;
    displayName: string;
    email: string;
    isPrimary: boolean;
    createdAt: string;
  }>;
}> {
  const configured = getConfiguredAdminEmails();
  const rows = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      email: profiles.email,
      createdAt: profiles.createdAt,
    })
    .from(profiles)
    .where(eq(profiles.role, 'admin'))
    .orderBy(profiles.createdAt);

  return {
    configuredEmails: Array.from(configured),
    admins: rows.map((row) => ({
      id: row.id,
      displayName: row.displayName,
      email: row.email,
      isPrimary: configured.has(row.email.trim().toLowerCase()),
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function setAdminRoleByEmail(
  rawEmail: string,
  role: 'admin' | 'member',
  actorProfileId: string,
): Promise<
  | { ok: true; account: { id: string; displayName: string; email: string; role: string } }
  | { ok: false; status: number; error: string }
> {
  const normalized = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { ok: false, status: 400, error: 'Enter a valid email address.' };
  }

  const configured = getConfiguredAdminEmails();
  if (role === 'member' && configured.has(normalized)) {
    return {
      ok: false,
      status: 400,
      error: 'Primary configured administrator emails cannot be removed.',
    };
  }

  const matches = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      email: profiles.email,
      role: profiles.role,
    })
    .from(profiles)
    .where(sql`lower(${profiles.email}) = ${normalized}`)
    .limit(1);

  if (matches.length === 0) {
    return {
      ok: false,
      status: 404,
      error:
        'No account found for that email yet. Have them sign in with Google once first.',
    };
  }

  const target = matches[0];
  if (target.id === actorProfileId && role === 'member') {
    return { ok: false, status: 400, error: 'You cannot remove your own admin access.' };
  }

  const [updated] = await db
    .update(profiles)
    .set({ role, updatedAt: new Date() })
    .where(eq(profiles.id, target.id))
    .returning({
      id: profiles.id,
      displayName: profiles.displayName,
      email: profiles.email,
      role: profiles.role,
    });

  return { ok: true, account: updated };
}

