import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from './index.ts';
import {
  collaborationRequests,
  ideas,
  messages,
  profiles,
  projectLinks,
  projectMembers,
  projectMilestones,
  publicationApprovals,
  publications,
} from './schema.ts';
import { getBlockedUserIds, isBlockedBetween } from './safety.ts';
import { isValidUuid, toPublicProfile, type PublicProfile } from '../lib/profile-validation.ts';
import { serializeIdeaForViewer, type PublicIdea } from '../lib/domain-validation.ts';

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

export interface CollaborationRequestItem {
  id: string;
  ideaId: string;
  ideaTitle: string;
  ideaField: string;
  ideaStatus: string;
  roleApplied: string;
  note: string;
  status: string;
  createdAt: string;
  decidedAt: string | null;
  counterpart: PublicProfile;
}

export async function createCollaborationRequest(
  ideaId: string,
  requesterId: string,
  input: { roleApplied: string; note: string },
): Promise<
  | {
      ok: true;
      request: {
        id: string;
        ideaId: string;
        roleApplied: string;
        note: string;
        status: string;
        createdAt: string;
      };
      emailContext: {
        ownerEmail: string;
        ownerName: string;
        requesterName: string;
        ideaTitle: string;
      };
    }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(ideaId)) {
    return { ok: false, status: 400, error: 'Invalid idea ID.' };
  }

  const ideaRows = await db
    .select({
      idea: ideas,
      ownerEmail: profiles.email,
      ownerName: profiles.displayName,
      ownerSuspended: profiles.isSuspended,
    })
    .from(ideas)
    .innerJoin(profiles, eq(ideas.ownerId, profiles.id))
    .where(eq(ideas.id, ideaId))
    .limit(1);

  if (ideaRows.length === 0 || ideaRows[0].idea.status === 'removed' || ideaRows[0].ownerSuspended) {
    return { ok: false, status: 404, error: 'Project idea not found.' };
  }

  const { idea, ownerEmail, ownerName } = ideaRows[0];

  if (idea.ownerId === requesterId) {
    return { ok: false, status: 400, error: 'You already lead this project.' };
  }

  if (idea.status === 'published') {
    return { ok: false, status: 409, error: 'This project has already been published.' };
  }

  if (await isBlockedBetween(requesterId, idea.ownerId)) {
    return { ok: false, status: 403, error: 'Cannot request collaboration with this user.' };
  }

  const existingMember = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(and(eq(projectMembers.ideaId, ideaId), eq(projectMembers.userId, requesterId)))
    .limit(1);

  if (existingMember.length > 0) {
    return { ok: false, status: 409, error: 'You are already a member of this project.' };
  }

  const existingReq = await db
    .select({ id: collaborationRequests.id, status: collaborationRequests.status })
    .from(collaborationRequests)
    .where(
      and(
        eq(collaborationRequests.ideaId, ideaId),
        eq(collaborationRequests.requesterId, requesterId),
      ),
    )
    .limit(1);

  if (existingReq.length > 0) {
    return {
      ok: false,
      status: 409,
      error: `You already submitted a collaboration request (${existingReq[0].status}).`,
    };
  }

  const [requesterRow] = await db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, requesterId))
    .limit(1);

  const [inserted] = await db
    .insert(collaborationRequests)
    .values({
      ideaId,
      requesterId,
      roleApplied: input.roleApplied,
      note: input.note,
      status: 'pending',
    })
    .returning();

  return {
    ok: true,
    request: {
      id: inserted.id,
      ideaId: inserted.ideaId,
      roleApplied: inserted.roleApplied,
      note: inserted.note,
      status: inserted.status,
      createdAt: inserted.createdAt.toISOString(),
    },
    emailContext: {
      ownerEmail,
      ownerName,
      requesterName: requesterRow?.displayName ?? 'A collaborator',
      ideaTitle: idea.title,
    },
  };
}

export async function listRequestsForUser(profileId: string): Promise<{
  incoming: CollaborationRequestItem[];
  outgoing: CollaborationRequestItem[];
}> {
  const blockedIds = await getBlockedUserIds(profileId);

  const incomingRows = await db
    .select({
      req: collaborationRequests,
      ideaTitle: ideas.title,
      ideaField: ideas.field,
      ideaStatus: ideas.status,
      requester: PUBLIC_PROFILE_COLUMNS,
      requesterSuspended: profiles.isSuspended,
    })
    .from(collaborationRequests)
    .innerJoin(ideas, eq(collaborationRequests.ideaId, ideas.id))
    .innerJoin(profiles, eq(collaborationRequests.requesterId, profiles.id))
    .where(and(eq(ideas.ownerId, profileId), ne(ideas.status, 'removed')))
    .orderBy(desc(collaborationRequests.createdAt));

  const outgoingRows = await db
    .select({
      req: collaborationRequests,
      ideaTitle: ideas.title,
      ideaField: ideas.field,
      ideaStatus: ideas.status,
      owner: PUBLIC_PROFILE_COLUMNS,
    })
    .from(collaborationRequests)
    .innerJoin(ideas, eq(collaborationRequests.ideaId, ideas.id))
    .innerJoin(profiles, eq(ideas.ownerId, profiles.id))
    .where(and(eq(collaborationRequests.requesterId, profileId), ne(ideas.status, 'removed')))
    .orderBy(desc(collaborationRequests.createdAt));

  const incoming: CollaborationRequestItem[] = incomingRows
    .filter((row) => !row.requesterSuspended && !blockedIds.has(row.requester.id))
    .map((row) => ({
      id: row.req.id,
      ideaId: row.req.ideaId,
      ideaTitle: row.ideaTitle,
      ideaField: row.ideaField,
      ideaStatus: row.ideaStatus,
      roleApplied: row.req.roleApplied,
      note: row.req.note,
      status: row.req.status,
      createdAt: row.req.createdAt.toISOString(),
      decidedAt: row.req.decidedAt ? row.req.decidedAt.toISOString() : null,
      counterpart: toPublicProfile(row.requester),
    }));

  const outgoing: CollaborationRequestItem[] = outgoingRows
    .filter((row) => !blockedIds.has(row.owner.id))
    .map((row) => ({
      id: row.req.id,
      ideaId: row.req.ideaId,
      ideaTitle: row.ideaTitle,
      ideaField: row.ideaField,
      ideaStatus: row.ideaStatus,
      roleApplied: row.req.roleApplied,
      note: row.req.note,
      status: row.req.status,
      createdAt: row.req.createdAt.toISOString(),
      decidedAt: row.req.decidedAt ? row.req.decidedAt.toISOString() : null,
      counterpart: toPublicProfile(row.owner),
    }));

  return { incoming, outgoing };
}

export async function decideCollaborationRequest(
  requestId: string,
  ownerProfileId: string,
  decision: 'accepted' | 'declined',
): Promise<
  | {
      ok: true;
      requestId: string;
      ideaId: string;
      decision: 'accepted' | 'declined';
      emailContext: {
        requesterEmail: string;
        requesterName: string;
        ideaTitle: string;
      };
    }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(requestId)) {
    return { ok: false, status: 400, error: 'Invalid request ID.' };
  }

  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        req: collaborationRequests,
        idea: ideas,
        requesterEmail: profiles.email,
        requesterName: profiles.displayName,
      })
      .from(collaborationRequests)
      .innerJoin(ideas, eq(collaborationRequests.ideaId, ideas.id))
      .innerJoin(profiles, eq(collaborationRequests.requesterId, profiles.id))
      .where(eq(collaborationRequests.id, requestId))
      .limit(1);

    if (rows.length === 0 || rows[0].idea.status === 'removed') {
      return { ok: false, status: 404, error: 'Collaboration request not found.' };
    }

    const { req, idea, requesterEmail, requesterName } = rows[0];
    if (idea.ownerId !== ownerProfileId) {
      return { ok: false, status: 403, error: 'Only the project owner can respond to requests.' };
    }
    if (req.status !== 'pending') {
      return { ok: false, status: 409, error: `Request has already been ${req.status}.` };
    }

    await tx
      .update(collaborationRequests)
      .set({
        status: decision,
        decidedBy: ownerProfileId,
        decidedAt: new Date(),
      })
      .where(eq(collaborationRequests.id, requestId));

    if (decision === 'accepted') {
      await tx
        .insert(projectMembers)
        .values({
          ideaId: idea.id,
          userId: req.requesterId,
          memberRole: 'collaborator',
          roleLabel: req.roleApplied || 'Collaborator',
        })
        .onConflictDoNothing();

      if (idea.status === 'open') {
        await tx
          .update(ideas)
          .set({ status: 'in_progress', updatedAt: new Date() })
          .where(eq(ideas.id, idea.id));
      }

      const existingPub = await tx
        .select()
        .from(publications)
        .where(eq(publications.ideaId, idea.id))
        .limit(1);

      if (existingPub.length > 0 && existingPub[0].status === 'draft') {
        await tx
          .insert(publicationApprovals)
          .values({
            publicationId: existingPub[0].id,
            userId: req.requesterId,
            approved: false,
            revisionHash: existingPub[0].revisionHash,
          })
          .onConflictDoNothing();
      }
    }

    return {
      ok: true,
      requestId: req.id,
      ideaId: idea.id,
      decision,
      emailContext: {
        requesterEmail,
        requesterName,
        ideaTitle: idea.title,
      },
    };
  });
}

export interface ProjectSummary {
  ideaId: string;
  title: string;
  field: string;
  commitment: string;
  status: string;
  memberRole: string;
  roleLabel: string;
  memberCount: number;
  milestonesTotal: number;
  milestonesDone: number;
  publicationStatus: string | null;
  updatedAt: string;
}

export async function listUserProjects(profileId: string): Promise<ProjectSummary[]> {
  const memberships = await db
    .select({
      idea: ideas,
      memberRole: projectMembers.memberRole,
      roleLabel: projectMembers.roleLabel,
    })
    .from(projectMembers)
    .innerJoin(ideas, eq(projectMembers.ideaId, ideas.id))
    .where(and(eq(projectMembers.userId, profileId), ne(ideas.status, 'removed')))
    .orderBy(desc(ideas.updatedAt));

  if (memberships.length === 0) {
    return [];
  }

  const ideaIds = memberships.map((m) => m.idea.id);

  const [allMembers, allMilestones, allPubs] = await Promise.all([
    db
      .select({ ideaId: projectMembers.ideaId })
      .from(projectMembers)
      .where(inArray(projectMembers.ideaId, ideaIds)),
    db
      .select({ ideaId: projectMilestones.ideaId, status: projectMilestones.status })
      .from(projectMilestones)
      .where(inArray(projectMilestones.ideaId, ideaIds)),
    db
      .select({ ideaId: publications.ideaId, status: publications.status })
      .from(publications)
      .where(inArray(publications.ideaId, ideaIds)),
  ]);

  const memberCounts = new Map<string, number>();
  for (const row of allMembers) {
    memberCounts.set(row.ideaId, (memberCounts.get(row.ideaId) ?? 0) + 1);
  }

  const milestoneCounts = new Map<string, { total: number; done: number }>();
  for (const ms of allMilestones) {
    const entry = milestoneCounts.get(ms.ideaId) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (ms.status === 'done') entry.done += 1;
    milestoneCounts.set(ms.ideaId, entry);
  }

  const pubMap = new Map(allPubs.map((p) => [p.ideaId, p.status]));

  return memberships.map((m) => {
    const stats = milestoneCounts.get(m.idea.id) ?? { total: 0, done: 0 };
    return {
      ideaId: m.idea.id,
      title: m.idea.title,
      field: m.idea.field,
      commitment: m.idea.commitment,
      status: m.idea.status,
      memberRole: m.memberRole,
      roleLabel: m.roleLabel,
      memberCount: memberCounts.get(m.idea.id) ?? 1,
      milestonesTotal: stats.total,
      milestonesDone: stats.done,
      publicationStatus: pubMap.get(m.idea.id) ?? null,
      updatedAt: m.idea.updatedAt.toISOString(),
    };
  });
}

async function requireMembership(ideaId: string, userId: string): Promise<
  | { ok: true; memberRole: string }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(ideaId)) {
    return { ok: false, status: 400, error: 'Invalid project ID.' };
  }

  const ideaRows = await db
    .select({ id: ideas.id, status: ideas.status })
    .from(ideas)
    .where(eq(ideas.id, ideaId))
    .limit(1);

  if (ideaRows.length === 0 || ideaRows[0].status === 'removed') {
    return { ok: false, status: 404, error: 'Project not found.' };
  }

  const member = await db
    .select({ memberRole: projectMembers.memberRole })
    .from(projectMembers)
    .where(and(eq(projectMembers.ideaId, ideaId), eq(projectMembers.userId, userId)))
    .limit(1);

  if (member.length === 0) {
    return {
      ok: false,
      status: 403,
      error: 'Workspace and messaging unlock only after your collaboration request is accepted.',
    };
  }

  return { ok: true, memberRole: member[0].memberRole };
}

export interface WorkspaceMember {
  id: string;
  memberRole: string;
  roleLabel: string;
  joinedAt: string;
  profile: PublicProfile;
}

export interface WorkspaceMessage {
  id: string;
  ideaId: string;
  senderId: string;
  sender: PublicProfile;
  body: string;
  createdAt: string;
}

export interface WorkspaceMilestone {
  id: string;
  ideaId: string;
  title: string;
  description: string;
  status: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceLink {
  id: string;
  ideaId: string;
  label: string;
  url: string;
  category: string;
  addedBy: string;
  createdAt: string;
}

export interface WorkspacePublication {
  id: string;
  ideaId: string;
  abstract: string;
  repoUrl: string;
  demoUrl: string;
  paperUrl: string;
  status: string;
  revisionHash: string;
  publishedAt: string | null;
  updatedAt: string;
  approvals: Array<{
    userId: string;
    displayName: string;
    roleLabel: string;
    approved: boolean;
    approvedAt: string | null;
  }>;
  approvedCount: number;
  totalMembers: number;
  allApproved: boolean;
}

export interface ProjectWorkspaceData {
  idea: PublicIdea;
  myRole: string;
  members: WorkspaceMember[];
  milestones: WorkspaceMilestone[];
  links: WorkspaceLink[];
  messages: WorkspaceMessage[];
  publication: WorkspacePublication | null;
}

export async function getProjectWorkspace(
  ideaId: string,
  viewerId: string,
): Promise<{ ok: true; data: ProjectWorkspaceData } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, viewerId);
  if (!access.ok) return access;

  const [ideaRows, memberRows, milestoneRows, linkRows, messageRows, pubRows] =
    await Promise.all([
      db
        .select({ idea: ideas, owner: PUBLIC_PROFILE_COLUMNS })
        .from(ideas)
        .innerJoin(profiles, eq(ideas.ownerId, profiles.id))
        .where(eq(ideas.id, ideaId))
        .limit(1),
      db
        .select({
          id: projectMembers.id,
          memberRole: projectMembers.memberRole,
          roleLabel: projectMembers.roleLabel,
          joinedAt: projectMembers.joinedAt,
          profile: PUBLIC_PROFILE_COLUMNS,
        })
        .from(projectMembers)
        .innerJoin(profiles, eq(projectMembers.userId, profiles.id))
        .where(eq(projectMembers.ideaId, ideaId))
        .orderBy(asc(projectMembers.joinedAt)),
      db
        .select()
        .from(projectMilestones)
        .where(eq(projectMilestones.ideaId, ideaId))
        .orderBy(asc(projectMilestones.sortOrder), asc(projectMilestones.createdAt)),
      db
        .select()
        .from(projectLinks)
        .where(eq(projectLinks.ideaId, ideaId))
        .orderBy(desc(projectLinks.createdAt)),
      db
        .select({
          msg: messages,
          sender: PUBLIC_PROFILE_COLUMNS,
        })
        .from(messages)
        .innerJoin(profiles, eq(messages.senderId, profiles.id))
        .where(eq(messages.ideaId, ideaId))
        .orderBy(asc(messages.createdAt))
        .limit(200),
      db
        .select()
        .from(publications)
        .where(eq(publications.ideaId, ideaId))
        .limit(1),
    ]);

  if (ideaRows.length === 0) {
    return { ok: false, status: 404, error: 'Project not found.' };
  }

  let publication: WorkspacePublication | null = null;
  if (pubRows.length > 0) {
    const pub = pubRows[0];
    const approvalRows = await db
      .select()
      .from(publicationApprovals)
      .where(eq(publicationApprovals.publicationId, pub.id));

    const approvalMap = new Map(approvalRows.map((a) => [a.userId, a]));

    const approvals = memberRows.map((member) => {
      const a = approvalMap.get(member.profile.id);
      const validApproval = Boolean(a && a.approved && a.revisionHash === pub.revisionHash);
      return {
        userId: member.profile.id,
        displayName: member.profile.displayName,
        roleLabel: member.roleLabel || member.memberRole,
        approved: validApproval,
        approvedAt: validApproval && a?.approvedAt ? a.approvedAt.toISOString() : null,
      };
    });

    const approvedCount = approvals.filter((a) => a.approved).length;

    publication = {
      id: pub.id,
      ideaId: pub.ideaId,
      abstract: pub.abstract,
      repoUrl: pub.repoUrl,
      demoUrl: pub.demoUrl,
      paperUrl: pub.paperUrl,
      status: pub.status,
      revisionHash: pub.revisionHash,
      publishedAt: pub.publishedAt ? pub.publishedAt.toISOString() : null,
      updatedAt: pub.updatedAt.toISOString(),
      approvals,
      approvedCount,
      totalMembers: memberRows.length,
      allApproved: memberRows.length > 0 && approvedCount === memberRows.length,
    };
  }

  return {
    ok: true,
    data: {
      idea: serializeIdeaForViewer(
        ideaRows[0].idea,
        ideaRows[0].owner,
        true,
        memberRows.length,
      ),
      myRole: access.memberRole,
      members: memberRows.map((m) => ({
        id: m.id,
        memberRole: m.memberRole,
        roleLabel: m.roleLabel,
        joinedAt: m.joinedAt.toISOString(),
        profile: toPublicProfile(m.profile),
      })),
      milestones: milestoneRows.map((ms) => ({
        id: ms.id,
        ideaId: ms.ideaId,
        title: ms.title,
        description: ms.description,
        status: ms.status,
        dueDate: ms.dueDate,
        createdAt: ms.createdAt.toISOString(),
        updatedAt: ms.updatedAt.toISOString(),
      })),
      links: linkRows.map((lk) => ({
        id: lk.id,
        ideaId: lk.ideaId,
        label: lk.label,
        url: lk.url,
        category: lk.category,
        addedBy: lk.addedBy,
        createdAt: lk.createdAt.toISOString(),
      })),
      messages: messageRows.map((m) => ({
        id: m.msg.id,
        ideaId: m.msg.ideaId,
        senderId: m.msg.senderId,
        sender: toPublicProfile(m.sender),
        body: m.msg.body,
        createdAt: m.msg.createdAt.toISOString(),
      })),
      publication,
    },
  };
}

export async function listProjectMessages(
  ideaId: string,
  viewerId: string,
): Promise<{ ok: true; messages: WorkspaceMessage[] } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, viewerId);
  if (!access.ok) return access;

  const rows = await db
    .select({
      msg: messages,
      sender: PUBLIC_PROFILE_COLUMNS,
    })
    .from(messages)
    .innerJoin(profiles, eq(messages.senderId, profiles.id))
    .where(eq(messages.ideaId, ideaId))
    .orderBy(asc(messages.createdAt))
    .limit(200);

  return {
    ok: true,
    messages: rows.map((m) => ({
      id: m.msg.id,
      ideaId: m.msg.ideaId,
      senderId: m.msg.senderId,
      sender: toPublicProfile(m.sender),
      body: m.msg.body,
      createdAt: m.msg.createdAt.toISOString(),
    })),
  };
}

export async function createProjectMessage(
  ideaId: string,
  senderId: string,
  body: string,
): Promise<{ ok: true; message: WorkspaceMessage } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, senderId);
  if (!access.ok) return access;

  const [inserted] = await db
    .insert(messages)
    .values({ ideaId, senderId, body })
    .returning();

  const [senderRow] = await db
    .select(PUBLIC_PROFILE_COLUMNS)
    .from(profiles)
    .where(eq(profiles.id, senderId))
    .limit(1);

  return {
    ok: true,
    message: {
      id: inserted.id,
      ideaId: inserted.ideaId,
      senderId: inserted.senderId,
      sender: toPublicProfile(senderRow),
      body: inserted.body,
      createdAt: inserted.createdAt.toISOString(),
    },
  };
}

export async function createMilestone(
  ideaId: string,
  userId: string,
  input: { title: string; description: string; status: string; dueDate: string | null },
): Promise<{ ok: true; milestone: WorkspaceMilestone } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;

  const [inserted] = await db
    .insert(projectMilestones)
    .values({
      ideaId,
      title: input.title,
      description: input.description,
      status: input.status,
      dueDate: input.dueDate,
      createdBy: userId,
    })
    .returning();

  return {
    ok: true,
    milestone: {
      id: inserted.id,
      ideaId: inserted.ideaId,
      title: inserted.title,
      description: inserted.description,
      status: inserted.status,
      dueDate: inserted.dueDate,
      createdAt: inserted.createdAt.toISOString(),
      updatedAt: inserted.updatedAt.toISOString(),
    },
  };
}

export async function updateMilestone(
  ideaId: string,
  milestoneId: string,
  userId: string,
  input: Partial<{ title: string; description: string; status: string; dueDate: string | null }>,
): Promise<{ ok: true; milestone: WorkspaceMilestone } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;
  if (!isValidUuid(milestoneId)) {
    return { ok: false, status: 400, error: 'Invalid milestone ID.' };
  }

  const [updated] = await db
    .update(projectMilestones)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.ideaId, ideaId)))
    .returning();

  if (!updated) {
    return { ok: false, status: 404, error: 'Milestone not found.' };
  }

  return {
    ok: true,
    milestone: {
      id: updated.id,
      ideaId: updated.ideaId,
      title: updated.title,
      description: updated.description,
      status: updated.status,
      dueDate: updated.dueDate,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  };
}

export async function deleteMilestone(
  ideaId: string,
  milestoneId: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;
  if (!isValidUuid(milestoneId)) {
    return { ok: false, status: 400, error: 'Invalid milestone ID.' };
  }

  const deleted = await db
    .delete(projectMilestones)
    .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.ideaId, ideaId)))
    .returning({ id: projectMilestones.id });

  if (deleted.length === 0) {
    return { ok: false, status: 404, error: 'Milestone not found.' };
  }
  return { ok: true };
}

export async function createProjectLink(
  ideaId: string,
  userId: string,
  input: { label: string; url: string; category: string },
): Promise<{ ok: true; link: WorkspaceLink } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;

  const [inserted] = await db
    .insert(projectLinks)
    .values({
      ideaId,
      label: input.label,
      url: input.url,
      category: input.category,
      addedBy: userId,
    })
    .returning();

  return {
    ok: true,
    link: {
      id: inserted.id,
      ideaId: inserted.ideaId,
      label: inserted.label,
      url: inserted.url,
      category: inserted.category,
      addedBy: inserted.addedBy,
      createdAt: inserted.createdAt.toISOString(),
    },
  };
}

export async function deleteProjectLink(
  ideaId: string,
  linkId: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;
  if (!isValidUuid(linkId)) {
    return { ok: false, status: 400, error: 'Invalid link ID.' };
  }

  const deleted = await db
    .delete(projectLinks)
    .where(and(eq(projectLinks.id, linkId), eq(projectLinks.ideaId, ideaId)))
    .returning({ id: projectLinks.id });

  if (deleted.length === 0) {
    return { ok: false, status: 404, error: 'Link not found.' };
  }
  return { ok: true };
}

export async function upsertPublicationDraft(
  ideaId: string,
  userId: string,
  input: {
    abstract: string;
    repoUrl: string;
    demoUrl: string;
    paperUrl: string;
    revisionHash: string;
  },
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(publications)
      .where(eq(publications.ideaId, ideaId))
      .limit(1);

    if (existing.length > 0 && existing[0].status === 'published') {
      return { ok: false, status: 409, error: 'Published pages cannot be modified once finalized.' };
    }

    let publicationId: string;
    const hashChanged =
      existing.length === 0 || existing[0].revisionHash !== input.revisionHash;

    if (existing.length === 0) {
      const [inserted] = await tx
        .insert(publications)
        .values({
          ideaId,
          abstract: input.abstract,
          repoUrl: input.repoUrl,
          demoUrl: input.demoUrl,
          paperUrl: input.paperUrl,
          revisionHash: input.revisionHash,
          status: 'draft',
        })
        .returning({ id: publications.id });
      publicationId = inserted.id;
    } else {
      publicationId = existing[0].id;
      await tx
        .update(publications)
        .set({
          abstract: input.abstract,
          repoUrl: input.repoUrl,
          demoUrl: input.demoUrl,
          paperUrl: input.paperUrl,
          revisionHash: input.revisionHash,
          updatedAt: new Date(),
        })
        .where(eq(publications.id, publicationId));
    }

    if (hashChanged) {
      await tx
        .delete(publicationApprovals)
        .where(eq(publicationApprovals.publicationId, publicationId));

      const members = await tx
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(eq(projectMembers.ideaId, ideaId));

      if (members.length > 0) {
        await tx.insert(publicationApprovals).values(
          members.map((m) => ({
            publicationId,
            userId: m.userId,
            approved: false,
            revisionHash: input.revisionHash,
          })),
        );
      }
    }

    return { ok: true };
  });
}

export async function setPublicationApproval(
  ideaId: string,
  userId: string,
  approved: boolean,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;

  const pubRows = await db
    .select()
    .from(publications)
    .where(eq(publications.ideaId, ideaId))
    .limit(1);

  if (pubRows.length === 0) {
    return {
      ok: false,
      status: 404,
      error: 'Save a publish draft before submitting approval.',
    };
  }

  const pub = pubRows[0];
  if (pub.status === 'published') {
    return { ok: false, status: 409, error: 'Project is already published.' };
  }

  await db
    .insert(publicationApprovals)
    .values({
      publicationId: pub.id,
      userId,
      approved,
      revisionHash: pub.revisionHash,
      approvedAt: approved ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: [publicationApprovals.publicationId, publicationApprovals.userId],
      set: {
        approved,
        revisionHash: pub.revisionHash,
        approvedAt: approved ? new Date() : null,
      },
    });

  return { ok: true };
}

export async function finalizePublication(
  ideaId: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const access = await requireMembership(ideaId, userId);
  if (!access.ok) return access;

  return db.transaction(async (tx) => {
    const pubRows = await tx
      .select()
      .from(publications)
      .where(eq(publications.ideaId, ideaId))
      .limit(1);

    if (pubRows.length === 0) {
      return { ok: false, status: 404, error: 'Create a publication draft first.' };
    }

    const pub = pubRows[0];
    if (pub.status === 'published') {
      return { ok: false, status: 409, error: 'Project is already published.' };
    }

    const [members, approvals] = await Promise.all([
      tx
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(eq(projectMembers.ideaId, ideaId)),
      tx
        .select()
        .from(publicationApprovals)
        .where(eq(publicationApprovals.publicationId, pub.id)),
    ]);

    if (members.length === 0) {
      return { ok: false, status: 400, error: 'Project has no members.' };
    }

    const approvedSet = new Set(
      approvals
        .filter((a) => a.approved && a.revisionHash === pub.revisionHash)
        .map((a) => a.userId),
    );

    const pendingCount = members.filter((m) => !approvedSet.has(m.userId)).length;
    if (pendingCount > 0) {
      return {
        ok: false,
        status: 409,
        error: `Cannot publish yet: ${pendingCount} member(s) have not approved the current revision.`,
      };
    }

    const now = new Date();
    await tx
      .update(publications)
      .set({ status: 'published', publishedAt: now, updatedAt: now })
      .where(eq(publications.id, pub.id));

    await tx
      .update(ideas)
      .set({ status: 'published', updatedAt: now })
      .where(eq(ideas.id, ideaId));

    return { ok: true };
  });
}

export interface PublishedProjectDetail {
  id: string;
  ideaId: string;
  title: string;
  field: string;
  goal: string;
  abstract: string;
  repoUrl: string;
  demoUrl: string;
  paperUrl: string;
  publishedAt: string;
  contributors: Array<{
    memberRole: string;
    roleLabel: string;
    profile: PublicProfile;
  }>;
}

export async function listPublishedProjects(q?: string): Promise<PublishedProjectDetail[]> {
  const rows = await db
    .select({
      pub: publications,
      idea: ideas,
    })
    .from(publications)
    .innerJoin(ideas, eq(publications.ideaId, ideas.id))
    .where(and(eq(publications.status, 'published'), ne(ideas.status, 'removed')))
    .orderBy(desc(publications.publishedAt))
    .limit(60);

  if (rows.length === 0) return [];

  const ideaIds = rows.map((r) => r.idea.id);
  const memberRows = await db
    .select({
      ideaId: projectMembers.ideaId,
      memberRole: projectMembers.memberRole,
      roleLabel: projectMembers.roleLabel,
      profile: PUBLIC_PROFILE_COLUMNS,
    })
    .from(projectMembers)
    .innerJoin(profiles, eq(projectMembers.userId, profiles.id))
    .where(inArray(projectMembers.ideaId, ideaIds))
    .orderBy(asc(projectMembers.joinedAt));

  const memberMap = new Map<string, PublishedProjectDetail['contributors']>();
  for (const m of memberRows) {
    const list = memberMap.get(m.ideaId) ?? [];
    list.push({
      memberRole: m.memberRole,
      roleLabel: m.roleLabel,
      profile: toPublicProfile(m.profile),
    });
    memberMap.set(m.ideaId, list);
  }

  const trimmed = q?.trim().toLowerCase() || '';
  return rows
    .map((r) => ({
      id: r.pub.id,
      ideaId: r.idea.id,
      title: r.idea.title,
      field: r.idea.field,
      goal: r.idea.goal,
      abstract: r.pub.abstract,
      repoUrl: r.pub.repoUrl,
      demoUrl: r.pub.demoUrl,
      paperUrl: r.pub.paperUrl,
      publishedAt: (r.pub.publishedAt ?? r.pub.updatedAt).toISOString(),
      contributors: memberMap.get(r.idea.id) ?? [],
    }))
    .filter((item) => {
      if (!trimmed) return true;
      const hay = [
        item.title,
        item.field,
        item.abstract,
        ...item.contributors.map((c) => c.profile.displayName),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(trimmed);
    });
}

export async function getPublishedProjectById(
  id: string,
): Promise<PublishedProjectDetail | null> {
  if (!isValidUuid(id)) return null;

  const rows = await db
    .select({
      pub: publications,
      idea: ideas,
    })
    .from(publications)
    .innerJoin(ideas, eq(publications.ideaId, ideas.id))
    .where(
      and(
        eq(publications.status, 'published'),
        ne(ideas.status, 'removed'),
      ),
    )
    .limit(60);

  const match = rows.find((r) => r.pub.id === id || r.idea.id === id);
  if (!match) return null;

  const memberRows = await db
    .select({
      memberRole: projectMembers.memberRole,
      roleLabel: projectMembers.roleLabel,
      profile: PUBLIC_PROFILE_COLUMNS,
    })
    .from(projectMembers)
    .innerJoin(profiles, eq(projectMembers.userId, profiles.id))
    .where(eq(projectMembers.ideaId, match.idea.id))
    .orderBy(asc(projectMembers.joinedAt));

  return {
    id: match.pub.id,
    ideaId: match.idea.id,
    title: match.idea.title,
    field: match.idea.field,
    goal: match.idea.goal,
    abstract: match.pub.abstract,
    repoUrl: match.pub.repoUrl,
    demoUrl: match.pub.demoUrl,
    paperUrl: match.pub.paperUrl,
    publishedAt: (match.pub.publishedAt ?? match.pub.updatedAt).toISOString(),
    contributors: memberRows.map((m) => ({
      memberRole: m.memberRole,
      roleLabel: m.roleLabel,
      profile: toPublicProfile(m.profile),
    })),
  };
}
