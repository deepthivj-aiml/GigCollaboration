import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from './index.ts';
import {
  collaborationRequests,
  ideas,
  profiles,
  projectMembers,
} from './schema.ts';
import { getBlockedUserIds, isBlockedBetween } from './safety.ts';
import { isValidUuid } from '../lib/profile-validation.ts';
import {
  serializeIdeaForViewer,
  type PublicIdea,
  type ValidatedIdeaInput,
} from '../lib/domain-validation.ts';

const PUBLIC_PROFILE_COLUMNS = {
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
};

export async function createIdea(
  ownerId: string,
  input: ValidatedIdeaInput,
): Promise<PublicIdea> {
  return db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(ideas)
      .values({
        ownerId,
        title: input.title,
        summary: input.summary,
        privateDetails: input.privateDetails,
        isDetailsPrivate: input.isDetailsPrivate,
        field: input.field,
        goal: input.goal,
        rolesNeeded: input.rolesNeeded,
        skillsNeeded: input.skillsNeeded,
        commitment: input.commitment,
        compensationType: input.compensationType,
        compensationDetails: input.compensationDetails,
        status: 'open',
      })
      .returning();

    await tx.insert(projectMembers).values({
      ideaId: inserted.id,
      userId: ownerId,
      memberRole: 'owner',
      roleLabel: 'Project Lead',
    });

    const [owner] = await tx
      .select(PUBLIC_PROFILE_COLUMNS)
      .from(profiles)
      .where(eq(profiles.id, ownerId))
      .limit(1);

    return serializeIdeaForViewer(inserted, owner, true, 1);
  });
}

export async function updateIdea(
  ideaId: string,
  ownerId: string,
  input: ValidatedIdeaInput,
): Promise<{ ok: true; idea: PublicIdea } | { ok: false; status: number; error: string }> {
  if (!isValidUuid(ideaId)) {
    return { ok: false, status: 400, error: 'Invalid idea ID.' };
  }

  const existing = await db
    .select()
    .from(ideas)
    .where(eq(ideas.id, ideaId))
    .limit(1);

  if (existing.length === 0 || existing[0].status === 'removed') {
    return { ok: false, status: 404, error: 'Project idea not found.' };
  }

  if (existing[0].ownerId !== ownerId) {
    return { ok: false, status: 403, error: 'Only the project owner can edit this idea.' };
  }

  const [updated] = await db
    .update(ideas)
    .set({
      title: input.title,
      summary: input.summary,
      privateDetails: input.privateDetails,
      isDetailsPrivate: input.isDetailsPrivate,
      field: input.field,
      goal: input.goal,
      rolesNeeded: input.rolesNeeded,
      skillsNeeded: input.skillsNeeded,
      commitment: input.commitment,
      compensationType: input.compensationType,
      compensationDetails: input.compensationDetails,
      updatedAt: new Date(),
    })
    .where(eq(ideas.id, ideaId))
    .returning();

  const [ownerRows, memberRows] = await Promise.all([
    db.select(PUBLIC_PROFILE_COLUMNS).from(profiles).where(eq(profiles.id, ownerId)).limit(1),
    db
      .select({ id: projectMembers.id })
      .from(projectMembers)
      .where(eq(projectMembers.ideaId, ideaId)),
  ]);

  return {
    ok: true,
    idea: serializeIdeaForViewer(updated, ownerRows[0], true, memberRows.length || 1),
  };
}

export interface ListIdeasFilter {
  q?: string;
  field?: string;
  skill?: string;
  commitment?: string;
  compensationType?: string;
  viewerProfileId?: string | null;
  viewerIsAdmin?: boolean;
}

export async function listIdeas(filters: ListIdeasFilter = {}): Promise<PublicIdea[]> {
  const blockedIds = await getBlockedUserIds(filters.viewerProfileId);

  const rows = await db
    .select({
      idea: ideas,
      owner: PUBLIC_PROFILE_COLUMNS,
    })
    .from(ideas)
    .innerJoin(profiles, eq(ideas.ownerId, profiles.id))
    .where(and(ne(ideas.status, 'removed'), eq(profiles.isSuspended, false)))
    .orderBy(desc(ideas.updatedAt))
    .limit(120);

  if (rows.length === 0) {
    return [];
  }

  const ideaIds = rows.map((r) => r.idea.id);
  const memberRows = await db
    .select({
      ideaId: projectMembers.ideaId,
      userId: projectMembers.userId,
    })
    .from(projectMembers)
    .where(inArray(projectMembers.ideaId, ideaIds));

  const memberCountMap = new Map<string, number>();
  const viewerMemberSet = new Set<string>();

  for (const m of memberRows) {
    memberCountMap.set(m.ideaId, (memberCountMap.get(m.ideaId) ?? 0) + 1);
    if (filters.viewerProfileId && m.userId === filters.viewerProfileId) {
      viewerMemberSet.add(m.ideaId);
    }
  }

  const qLower = filters.q?.trim().toLowerCase() || '';
  const fieldFilter = filters.field?.trim().toLowerCase() || '';
  const skillFilter = filters.skill?.trim().toLowerCase() || '';
  const commitmentFilter = filters.commitment?.trim() || '';
  const compFilter = filters.compensationType?.trim().toLowerCase() || '';

  const serialized: PublicIdea[] = [];

  for (const { idea, owner } of rows) {
    if (blockedIds.has(idea.ownerId)) continue;

    if (fieldFilter && idea.field.toLowerCase() !== fieldFilter) {
      continue;
    }

    if (commitmentFilter && idea.commitment !== commitmentFilter) {
      continue;
    }

    if (compFilter && idea.compensationType.toLowerCase() !== compFilter) {
      continue;
    }

    if (skillFilter) {
      const hasSkill =
        idea.skillsNeeded.some((s) => s.toLowerCase().includes(skillFilter)) ||
        idea.rolesNeeded.some((r) => r.toLowerCase().includes(skillFilter));
      if (!hasSkill) continue;
    }

    if (qLower) {
      const haystack = [
        idea.title,
        idea.summary,
        idea.field,
        idea.goal,
        ...idea.rolesNeeded,
        ...idea.skillsNeeded,
        owner.displayName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(qLower)) continue;
    }

    const canViewPrivate =
      Boolean(filters.viewerIsAdmin) ||
      (Boolean(filters.viewerProfileId) &&
        (filters.viewerProfileId === idea.ownerId || viewerMemberSet.has(idea.id)));

    serialized.push(
      serializeIdeaForViewer(
        idea,
        owner,
        canViewPrivate,
        memberCountMap.get(idea.id) ?? 1,
      ),
    );
  }

  return serialized;
}

export interface IdeaDetailResult {
  idea: PublicIdea;
  myMembership: {
    memberRole: string;
    roleLabel: string;
    joinedAt: string;
  } | null;
  myRequest: {
    id: string;
    roleApplied: string;
    note: string;
    status: string;
    createdAt: string;
  } | null;
}

export async function getIdeaDetail(
  ideaId: string,
  viewerProfileId?: string | null,
  viewerIsAdmin = false,
): Promise<
  | { ok: true; data: IdeaDetailResult }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(ideaId)) {
    return { ok: false, status: 400, error: 'Invalid idea ID.' };
  }

  const rows = await db
    .select({
      idea: ideas,
      owner: PUBLIC_PROFILE_COLUMNS,
      ownerSuspended: profiles.isSuspended,
    })
    .from(ideas)
    .innerJoin(profiles, eq(ideas.ownerId, profiles.id))
    .where(eq(ideas.id, ideaId))
    .limit(1);

  if (rows.length === 0) {
    return { ok: false, status: 404, error: 'Project idea not found.' };
  }

  const { idea, owner, ownerSuspended } = rows[0];
  if ((idea.status === 'removed' || ownerSuspended) && !viewerIsAdmin) {
    return { ok: false, status: 404, error: 'Project idea not available.' };
  }

  if (viewerProfileId && (await isBlockedBetween(viewerProfileId, idea.ownerId))) {
    return { ok: false, status: 404, error: 'Project idea not available.' };
  }

  const members = await db
    .select({
      userId: projectMembers.userId,
      memberRole: projectMembers.memberRole,
      roleLabel: projectMembers.roleLabel,
      joinedAt: projectMembers.joinedAt,
    })
    .from(projectMembers)
    .where(eq(projectMembers.ideaId, ideaId));

  const myMemberRow = viewerProfileId
    ? members.find((m) => m.userId === viewerProfileId) ?? null
    : null;

  let myRequestRow: {
    id: string;
    roleApplied: string;
    note: string;
    status: string;
    createdAt: Date;
  } | null = null;

  if (viewerProfileId && viewerProfileId !== idea.ownerId) {
    const reqs = await db
      .select({
        id: collaborationRequests.id,
        roleApplied: collaborationRequests.roleApplied,
        note: collaborationRequests.note,
        status: collaborationRequests.status,
        createdAt: collaborationRequests.createdAt,
      })
      .from(collaborationRequests)
      .where(
        and(
          eq(collaborationRequests.ideaId, ideaId),
          eq(collaborationRequests.requesterId, viewerProfileId),
        ),
      )
      .limit(1);
    myRequestRow = reqs[0] ?? null;
  }

  const canViewPrivate =
    viewerIsAdmin ||
    Boolean(
      viewerProfileId && (viewerProfileId === idea.ownerId || myMemberRow !== null),
    );

  return {
    ok: true,
    data: {
      idea: serializeIdeaForViewer(idea, owner, canViewPrivate, members.length || 1),
      myMembership: myMemberRow
        ? {
            memberRole: myMemberRow.memberRole,
            roleLabel: myMemberRow.roleLabel,
            joinedAt: myMemberRow.joinedAt.toISOString(),
          }
        : null,
      myRequest: myRequestRow
        ? {
            id: myRequestRow.id,
            roleApplied: myRequestRow.roleApplied,
            note: myRequestRow.note,
            status: myRequestRow.status,
            createdAt: myRequestRow.createdAt.toISOString(),
          }
        : null,
    },
  };
}
