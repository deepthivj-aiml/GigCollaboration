import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from './index.ts';
import { ideas, messages, profiles, reports, userBlocks } from './schema.ts';
import { isValidUuid, toPublicProfile, type PublicProfile } from '../lib/profile-validation.ts';

export async function getBlockedUserIds(viewerProfileId?: string | null): Promise<Set<string>> {
  if (!viewerProfileId || !isValidUuid(viewerProfileId)) {
    return new Set();
  }

  const rows = await db
    .select({
      blockerId: userBlocks.blockerId,
      blockedId: userBlocks.blockedId,
    })
    .from(userBlocks)
    .where(
      or(
        eq(userBlocks.blockerId, viewerProfileId),
        eq(userBlocks.blockedId, viewerProfileId),
      ),
    );

  const ids = new Set<string>();
  for (const row of rows) {
    if (row.blockerId !== viewerProfileId) ids.add(row.blockerId);
    if (row.blockedId !== viewerProfileId) ids.add(row.blockedId);
  }
  return ids;
}

export async function isBlockedBetween(userA: string, userB: string): Promise<boolean> {
  if (!isValidUuid(userA) || !isValidUuid(userB) || userA === userB) {
    return false;
  }

  const rows = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, userA), eq(userBlocks.blockedId, userB)),
        and(eq(userBlocks.blockerId, userB), eq(userBlocks.blockedId, userA)),
      ),
    )
    .limit(1);

  return rows.length > 0;
}

export async function blockUser(
  blockerId: string,
  blockedId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!isValidUuid(blockedId)) {
    return { ok: false, status: 400, error: 'Invalid user ID.' };
  }
  if (blockerId === blockedId) {
    return { ok: false, status: 400, error: 'You cannot block yourself.' };
  }

  const target = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, blockedId))
    .limit(1);

  if (target.length === 0) {
    return { ok: false, status: 404, error: 'User not found.' };
  }

  await db
    .insert(userBlocks)
    .values({ blockerId, blockedId })
    .onConflictDoNothing();

  return { ok: true };
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<boolean> {
  if (!isValidUuid(blockedId)) {
    return false;
  }

  const deleted = await db
    .delete(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)))
    .returning({ id: userBlocks.id });

  return deleted.length > 0;
}

export async function listBlockedUsers(
  blockerId: string,
): Promise<Array<{ id: string; blockedUser: PublicProfile; createdAt: string }>> {
  const rows = await db
    .select({
      id: userBlocks.id,
      createdAt: userBlocks.createdAt,
      profile: {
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
      },
    })
    .from(userBlocks)
    .innerJoin(profiles, eq(userBlocks.blockedId, profiles.id))
    .where(eq(userBlocks.blockerId, blockerId))
    .orderBy(desc(userBlocks.createdAt));

  return rows.map((row) => ({
    id: row.id,
    blockedUser: toPublicProfile(row.profile),
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createReport(
  reporterId: string,
  input: {
    targetType: 'idea' | 'profile' | 'message';
    targetId: string;
    reason: string;
    details: string;
  },
): Promise<{ ok: true; reportId: string } | { ok: false; status: number; error: string }> {
  if (!isValidUuid(input.targetId)) {
    return { ok: false, status: 400, error: 'Invalid report target ID.' };
  }

  if (input.targetType === 'idea') {
    const found = await db
      .select({ id: ideas.id })
      .from(ideas)
      .where(eq(ideas.id, input.targetId))
      .limit(1);
    if (found.length === 0) {
      return { ok: false, status: 404, error: 'Reported idea was not found.' };
    }
  } else if (input.targetType === 'profile') {
    if (input.targetId === reporterId) {
      return { ok: false, status: 400, error: 'You cannot report your own profile.' };
    }
    const found = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, input.targetId))
      .limit(1);
    if (found.length === 0) {
      return { ok: false, status: 404, error: 'Reported profile was not found.' };
    }
  } else if (input.targetType === 'message') {
    const found = await db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.id, input.targetId))
      .limit(1);
    if (found.length === 0) {
      return { ok: false, status: 404, error: 'Reported message was not found.' };
    }
  }

  const inserted = await db
    .insert(reports)
    .values({
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details,
    })
    .returning({ id: reports.id });

  return { ok: true, reportId: inserted[0].id };
}

export interface AdminReportItem {
  id: string;
  targetType: string;
  targetId: string;
  targetSummary: string;
  targetOwnerId: string | null;
  targetOwnerSuspended: boolean;
  reason: string;
  details: string;
  status: string;
  resolutionNote: string;
  createdAt: string;
  reviewedAt: string | null;
  reporter: PublicProfile | null;
}

export async function listReportsAdmin(statusFilter?: string): Promise<AdminReportItem[]> {
  const rows = await db
    .select()
    .from(reports)
    .where(statusFilter && statusFilter !== 'all' ? eq(reports.status, statusFilter) : undefined)
    .orderBy(desc(reports.createdAt))
    .limit(100);

  if (rows.length === 0) {
    return [];
  }

  const reporterIds = Array.from(new Set(rows.map((r) => r.reporterId)));
  const ideaIds = Array.from(
    new Set(rows.filter((r) => r.targetType === 'idea').map((r) => r.targetId)),
  );
  const profileTargetIds = Array.from(
    new Set(rows.filter((r) => r.targetType === 'profile').map((r) => r.targetId)),
  );
  const messageIds = Array.from(
    new Set(rows.filter((r) => r.targetType === 'message').map((r) => r.targetId)),
  );

  const [profileRows, ideaRows, messageRows] = await Promise.all([
    db
      .select()
      .from(profiles)
      .where(inArray(profiles.id, Array.from(new Set([...reporterIds, ...profileTargetIds])))),
    ideaIds.length > 0 ? db.select().from(ideas).where(inArray(ideas.id, ideaIds)) : Promise.resolve([]),
    messageIds.length > 0
      ? db.select().from(messages).where(inArray(messages.id, messageIds))
      : Promise.resolve([]),
  ]);

  // Also fetch idea owners & message senders to inspect suspension state
  const extraOwnerIds = Array.from(
    new Set([
      ...ideaRows.map((i) => i.ownerId),
      ...messageRows.map((m) => m.senderId),
    ]),
  ).filter((id) => !profileRows.some((p) => p.id === id));

  const extraProfiles =
    extraOwnerIds.length > 0
      ? await db.select().from(profiles).where(inArray(profiles.id, extraOwnerIds))
      : [];

  const allProfiles = [...profileRows, ...extraProfiles];
  const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
  const ideaMap = new Map(ideaRows.map((i) => [i.id, i]));
  const messageMap = new Map(messageRows.map((m) => [m.id, m]));

  return rows.map((row) => {
    const reporterRow = profileMap.get(row.reporterId);
    let targetSummary = `${row.targetType} (${row.targetId.slice(0, 8)})`;
    let targetOwnerId: string | null = null;
    let targetOwnerSuspended = false;

    if (row.targetType === 'idea') {
      const idea = ideaMap.get(row.targetId);
      if (idea) {
        targetSummary = `Idea: "${idea.title}" [${idea.status}]`;
        targetOwnerId = idea.ownerId;
        targetOwnerSuspended = Boolean(profileMap.get(idea.ownerId)?.isSuspended);
      } else {
        targetSummary = 'Idea (deleted)';
      }
    } else if (row.targetType === 'profile') {
      const p = profileMap.get(row.targetId);
      if (p) {
        targetSummary = `Profile: ${p.displayName}${p.isSuspended ? ' [suspended]' : ''}`;
        targetOwnerId = p.id;
        targetOwnerSuspended = p.isSuspended;
      } else {
        targetSummary = 'Profile (deleted)';
      }
    } else if (row.targetType === 'message') {
      const msg = messageMap.get(row.targetId);
      if (msg) {
        targetSummary = `Message: "${msg.body.slice(0, 100)}"`;
        targetOwnerId = msg.senderId;
        targetOwnerSuspended = Boolean(profileMap.get(msg.senderId)?.isSuspended);
      } else {
        targetSummary = 'Message (removed)';
      }
    }

    return {
      id: row.id,
      targetType: row.targetType,
      targetId: row.targetId,
      targetSummary,
      targetOwnerId,
      targetOwnerSuspended,
      reason: row.reason,
      details: row.details,
      status: row.status,
      resolutionNote: row.resolutionNote,
      createdAt: row.createdAt.toISOString(),
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      reporter: reporterRow ? toPublicProfile(reporterRow) : null,
    };
  });
}

export type ModerationAction =
  | 'dismiss'
  | 'remove_idea'
  | 'delete_message'
  | 'suspend_user'
  | 'unsuspend_user';

export async function resolveReportAdmin(
  reportId: string,
  adminProfileId: string,
  action: ModerationAction,
  resolutionNote = '',
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!isValidUuid(reportId)) {
    return { ok: false, status: 400, error: 'Invalid report ID.' };
  }

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(reports)
      .where(eq(reports.id, reportId))
      .limit(1);

    if (existing.length === 0) {
      return { ok: false, status: 404, error: 'Report not found.' };
    }

    const report = existing[0];
    let nextStatus = 'resolved';

    if (action === 'dismiss') {
      nextStatus = 'dismissed';
    } else if (action === 'remove_idea') {
      if (report.targetType !== 'idea') {
        return { ok: false, status: 400, error: 'Report target is not an idea.' };
      }
      await tx
        .update(ideas)
        .set({ status: 'removed', updatedAt: new Date() })
        .where(eq(ideas.id, report.targetId));
    } else if (action === 'delete_message') {
      if (report.targetType !== 'message') {
        return { ok: false, status: 400, error: 'Report target is not a message.' };
      }
      await tx.delete(messages).where(eq(messages.id, report.targetId));
    } else if (action === 'suspend_user' || action === 'unsuspend_user') {
      let targetUserId: string | null = null;
      if (report.targetType === 'profile') {
        targetUserId = report.targetId;
      } else if (report.targetType === 'idea') {
        const ideaRows = await tx
          .select({ ownerId: ideas.ownerId })
          .from(ideas)
          .where(eq(ideas.id, report.targetId))
          .limit(1);
        targetUserId = ideaRows[0]?.ownerId ?? null;
      } else if (report.targetType === 'message') {
        const msgRows = await tx
          .select({ senderId: messages.senderId })
          .from(messages)
          .where(eq(messages.id, report.targetId))
          .limit(1);
        targetUserId = msgRows[0]?.senderId ?? null;
      }

      if (!targetUserId) {
        return { ok: false, status: 404, error: 'Target account could not be resolved.' };
      }
      if (targetUserId === adminProfileId) {
        return { ok: false, status: 400, error: 'You cannot suspend your own account.' };
      }

      await tx
        .update(profiles)
        .set({
          isSuspended: action === 'suspend_user',
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, targetUserId));
    }

    await tx
      .update(reports)
      .set({
        status: nextStatus,
        reviewedBy: adminProfileId,
        resolutionNote: resolutionNote.trim().slice(0, 500),
        reviewedAt: new Date(),
      })
      .where(eq(reports.id, reportId));

    return { ok: true };
  });
}
