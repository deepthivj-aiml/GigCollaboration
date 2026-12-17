import 'dotenv/config';
import type { AddressInfo } from 'net';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db/index.ts';
import { profiles } from '../src/db/schema.ts';

const { mockSendInterestEmail, mockSendDecisionEmail } = vi.hoisted(() => ({
  mockSendInterestEmail: vi.fn(async () => ({ sent: true })),
  mockSendDecisionEmail: vi.fn(async () => ({ sent: true })),
}));

const testRunSuffix = Date.now().toString(36);
const testUsers: Record<
  string,
  { uid: string; email: string; name: string }
> = {
  'token-owner': {
    uid: `e2e-owner-${testRunSuffix}`,
    email: `owner.${testRunSuffix}@colloquium.invalid`,
    name: 'E2E Owner',
  },
  'token-collab': {
    uid: `e2e-collab-${testRunSuffix}`,
    email: `collab.${testRunSuffix}@colloquium.invalid`,
    name: 'E2E Collaborator',
  },
  'token-outsider': {
    uid: `e2e-outsider-${testRunSuffix}`,
    email: `outsider.${testRunSuffix}@colloquium.invalid`,
    name: 'E2E Outsider',
  },
  'token-admin': {
    uid: `e2e-admin-${testRunSuffix}`,
    email: 'deepthiivjaks@gmail.com',
    name: 'E2E Moderator',
  },
};

vi.mock('../src/lib/firebase-admin.ts', () => ({
  adminAuth: {
    verifyIdToken: vi.fn(async (token: string) => {
      const user = testUsers[token];
      if (!user) throw new Error('Invalid test token');
      return user;
    }),
  },
}));

vi.mock('../src/lib/email.ts', () => ({
  sendInterestRequestEmail: mockSendInterestEmail,
  sendRequestDecisionEmail: mockSendDecisionEmail,
}));

import { createApiApp } from '../server.ts';

describe('Colloquium End-to-End API & Cloud SQL Flows (Features 2–8)', () => {
  let baseUrl = '';
  let server: ReturnType<ReturnType<typeof createApiApp>['listen']>;

  let ownerProfileId = '';
  let collabProfileId = '';
  let outsiderProfileId = '';
  let adminProfileId = '';
  let createdIdeaId = '';
  let secondIdeaId = '';
  let requestId = '';
  let publicationId = '';

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const loadProfile = async (token: string) => {
      const res = await fetch(`${baseUrl}/api/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      return body.profile;
    };

    const [ownerP, collabP, outsiderP, adminP] = await Promise.all([
      loadProfile('token-owner'),
      loadProfile('token-collab'),
      loadProfile('token-outsider'),
      loadProfile('token-admin'),
    ]);

    ownerProfileId = ownerP.id;
    collabProfileId = collabP.id;
    outsiderProfileId = outsiderP.id;
    adminProfileId = adminP.id;
    expect(adminP.role).toBe('admin');
  }, 20000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    // Clean up only the ephemeral test user profiles (cascades to test ideas, requests, messages, etc.)
    const uids = [
      testUsers['token-owner'].uid,
      testUsers['token-collab'].uid,
      testUsers['token-outsider'].uid,
    ];
    await db.delete(profiles).where(inArray(profiles.authUid, uids));
    if (adminProfileId) {
      await db.delete(profiles).where(inArray(profiles.authUid, [testUsers['token-admin'].uid]));
    }
  }, 20000);

  it('serves seeded dummy profiles, ideas, and published showcase cleanly without leaking emails', async () => {
    const [profilesRes, ideasRes, publishedRes] = await Promise.all([
      fetch(`${baseUrl}/api/profiles`),
      fetch(`${baseUrl}/api/ideas?field=${encodeURIComponent('Biotech & Health')}`),
      fetch(`${baseUrl}/api/published`),
    ]);

    expect(profilesRes.status).toBe(200);
    expect(ideasRes.status).toBe(200);
    expect(publishedRes.status).toBe(200);

    const profilesBody = await profilesRes.json();
    const ideasBody = await ideasRes.json();
    const publishedBody = await publishedRes.json();

    expect(profilesBody.profiles.length).toBeGreaterThanOrEqual(5);
    expect(ideasBody.ideas.length).toBeGreaterThanOrEqual(1);
    expect(publishedBody.published.length).toBeGreaterThanOrEqual(1);

    // Ensure zero email leaks across all public endpoints
    expect(JSON.stringify(profilesBody)).not.toContain('.invalid');
    expect(JSON.stringify(ideasBody)).not.toContain('.invalid');
    expect(JSON.stringify(publishedBody)).not.toContain('.invalid');

    // Seeded private idea should mask privateDetails for anonymous viewer
    const seededPrivate = ideasBody.ideas.find(
      (i: { isDetailsPrivate: boolean }) => i.isDetailsPrivate,
    );
    expect(seededPrivate).toBeDefined();
    expect(seededPrivate.detailsLocked).toBe(true);
    expect(seededPrivate.privateDetails).toBeNull();
  });

  it('creates a private idea, hides private details from non-members, and supports search/filters', async () => {
    const createRes = await fetch(`${baseUrl}/api/ideas`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: `Deterministic Hydro Model ${testRunSuffix}`,
        summary:
          'Collaborative benchmark for urban watershed flood routing and sensor calibration.',
        field: 'Climate & Energy',
        goal: 'Release open calibration dataset, validation suite, and paper.',
        rolesNeeded: ['Hydrologist', 'TypeScript Engineer'],
        skillsNeeded: ['Python', 'PostgreSQL', 'TypeScript'],
        commitment: '10-20 hrs/wk',
        compensationType: 'stipend',
        compensationDetails: 'Grant supported',
        isDetailsPrivate: true,
        privateDetails: 'Proprietary municipal gauge calibration weights and site coordinates.',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    createdIdeaId = created.idea.id;
    expect(created.idea.privateDetails).toContain('municipal gauge');

    // Anonymous or non-member view masks privateDetails
    const anonDetailRes = await fetch(`${baseUrl}/api/ideas/${createdIdeaId}`);
    expect(anonDetailRes.status).toBe(200);
    const anonDetail = await anonDetailRes.json();
    expect(anonDetail.idea.detailsLocked).toBe(true);
    expect(anonDetail.idea.privateDetails).toBeNull();

    // Skill & commitment filter finds it
    const filterRes = await fetch(
      `${baseUrl}/api/ideas?field=${encodeURIComponent('Climate & Energy')}&skill=PostgreSQL&commitment=${encodeURIComponent('10-20 hrs/wk')}`,
    );
    expect(filterRes.status).toBe(200);
    const filterBody = await filterRes.json();
    expect(filterBody.ideas.some((i: { id: string }) => i.id === createdIdeaId)).toBe(true);
  });

  it('blocks workspace & messaging before acceptance, then unlocks all features after acceptance + sends emails', async () => {
    // 1. Collaborator cannot access workspace or messages before acceptance
    const lockedWs = await fetch(`${baseUrl}/api/projects/${createdIdeaId}`, {
      headers: { Authorization: 'Bearer token-collab' },
    });
    expect(lockedWs.status).toBe(403);

    const lockedMsg = await fetch(`${baseUrl}/api/projects/${createdIdeaId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-collab',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: 'Should be rejected' }),
    });
    expect(lockedMsg.status).toBe(403);

    // 2. Collaborator sends Request Interest -> owner gets email notification
    const reqRes = await fetch(`${baseUrl}/api/ideas/${createdIdeaId}/requests`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-collab',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        roleApplied: 'TypeScript Engineer',
        note: 'I have built sensor telemetry dashboards and Postgres pipelines.',
      }),
    });
    expect(reqRes.status).toBe(201);
    const reqBody = await reqRes.json();
    requestId = reqBody.request.id;

    expect(mockSendInterestEmail).toHaveBeenCalledTimes(1);
    expect(mockSendInterestEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerEmail: testUsers['token-owner'].email,
        ideaId: createdIdeaId,
      }),
    );

    // Requests inbox must NEVER expose emails
    const inboxRes = await fetch(`${baseUrl}/api/requests`, {
      headers: { Authorization: 'Bearer token-owner' },
    });
    expect(inboxRes.status).toBe(200);
    const inboxBody = await inboxRes.json();
    expect(inboxBody.incoming.some((r: { id: string }) => r.id === requestId)).toBe(true);
    expect(JSON.stringify(inboxBody)).not.toContain('.invalid');

    // 3. Owner accepts request -> requester gets decision email
    const decideRes = await fetch(`${baseUrl}/api/requests/${requestId}/decide`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ decision: 'accepted' }),
    });
    expect(decideRes.status).toBe(200);
    expect(mockSendDecisionEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        requesterEmail: testUsers['token-collab'].email,
        decision: 'accepted',
      }),
    );

    // 4. Collaborator now sees private details, sends messages, adds milestones & links
    const unlockedDetailRes = await fetch(`${baseUrl}/api/ideas/${createdIdeaId}`, {
      headers: { Authorization: 'Bearer token-collab' },
    });
    const unlockedDetail = await unlockedDetailRes.json();
    expect(unlockedDetail.idea.detailsLocked).toBe(false);
    expect(unlockedDetail.idea.privateDetails).toContain('municipal gauge');

    const msgRes = await fetch(`${baseUrl}/api/projects/${createdIdeaId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-collab',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: 'Glad to join! Let us set up the schema milestone.' }),
    });
    expect(msgRes.status).toBe(201);
    const msgBody = await msgRes.json();
    expect(msgBody.message.sender).not.toHaveProperty('email');

    const msRes = await fetch(`${baseUrl}/api/projects/${createdIdeaId}/milestones`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-collab',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Calibrate Gauge Stations',
        status: 'in_progress',
        dueDate: '2027-02-01',
      }),
    });
    expect(msRes.status).toBe(201);

    const linkRes = await fetch(`${baseUrl}/api/projects/${createdIdeaId}/links`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        label: 'Main Repo',
        url: 'https://github.com/example/hydro-bench',
        category: 'repo',
      }),
    });
    expect(linkRes.status).toBe(201);
  }, 20000);

  it('enforces unanimous approval of the current revision before publishing', async () => {
    // Save draft
    const draftRes = await fetch(`${baseUrl}/api/projects/${createdIdeaId}/publish`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        abstract:
          'We benchmarked urban flood routing calibration across 18 municipal stream gauges.',
        repoUrl: 'https://github.com/example/hydro-bench',
        demoUrl: 'https://example.org/hydro-demo',
        paperUrl: 'https://arxiv.org/abs/2602.00112',
      }),
    });
    expect(draftRes.status).toBe(200);
    const draftBody = await draftRes.json();
    expect(draftBody.publication.allApproved).toBe(false);

    // Owner approves alone (1/2) -> finalize must fail 409
    await fetch(`${baseUrl}/api/projects/${createdIdeaId}/publish/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approved: true }),
    });

    const partialFinalize = await fetch(
      `${baseUrl}/api/projects/${createdIdeaId}/publish/finalize`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer token-owner' },
      },
    );
    expect(partialFinalize.status).toBe(409);

    // Editing draft resets prior approvals
    await fetch(`${baseUrl}/api/projects/${createdIdeaId}/publish`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        abstract:
          'Updated abstract: we benchmarked urban flood routing calibration across 24 gauges.',
        repoUrl: 'https://github.com/example/hydro-bench',
        demoUrl: 'https://example.org/hydro-demo',
        paperUrl: 'https://arxiv.org/abs/2602.00112',
      }),
    });

    // Both owner & collaborator approve the latest revision
    const approveBoth = async (token: string) => {
      const r = await fetch(`${baseUrl}/api/projects/${createdIdeaId}/publish/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ approved: true }),
      });
      expect(r.status).toBe(200);
      return r.json();
    };

    await approveBoth('token-owner');
    const secondApproval = await approveBoth('token-collab');
    expect(secondApproval.publication.allApproved).toBe(true);

    // Finalize now succeeds!
    const finalizeRes = await fetch(
      `${baseUrl}/api/projects/${createdIdeaId}/publish/finalize`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer token-collab' },
      },
    );
    expect(finalizeRes.status).toBe(200);
    const finalized = await finalizeRes.json();
    expect(finalized.publication.status).toBe('published');
    publicationId = finalized.publication.id;

    // Public showcase shows it with both contributors and zero emails
    const pubDetailRes = await fetch(`${baseUrl}/api/published/${publicationId}`);
    expect(pubDetailRes.status).toBe(200);
    const pubDetail = await pubDetailRes.json();
    expect(pubDetail.publication.contributors).toHaveLength(2);
    expect(JSON.stringify(pubDetail)).not.toContain('.invalid');
  }, 20000);

  it('enforces safety: user blocking, content reporting, and admin moderation', async () => {
    // Owner creates a second idea to test block & moderation removal
    const res2 = await fetch(`${baseUrl}/api/ideas`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: `Moderation Target Idea ${testRunSuffix}`,
        summary: 'Test idea to verify block filtering and moderator removal workflow.',
        field: 'Open Science & Tools',
        goal: 'Verify safety workflows in automated test suite.',
        rolesNeeded: ['Reviewer'],
        skillsNeeded: ['Testing'],
        commitment: '1-5 hrs/wk',
        compensationType: 'unpaid',
        isDetailsPrivate: false,
      }),
    });
    expect(res2.status).toBe(201);
    secondIdeaId = (await res2.json()).idea.id;

    // Outsider blocks owner -> owner's ideas hidden from outsider browse & direct fetch
    const blockRes = await fetch(`${baseUrl}/api/blocks`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-outsider',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ blockedUserId: ownerProfileId }),
    });
    expect(blockRes.status).toBe(201);

    const blockedBrowse = await fetch(`${baseUrl}/api/ideas`, {
      headers: { Authorization: 'Bearer token-outsider' },
    });
    const blockedBrowseBody = await blockedBrowse.json();
    expect(
      blockedBrowseBody.ideas.some((i: { id: string }) => i.id === secondIdeaId),
    ).toBe(false);

    const blockedRequest = await fetch(`${baseUrl}/api/ideas/${secondIdeaId}/requests`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-outsider',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        note: 'Trying to request while blocked should fail cleanly.',
      }),
    });
    expect(blockedRequest.status).toBe(403);

    // Collaborator submits a report on secondIdeaId
    const reportRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-collab',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        targetType: 'idea',
        targetId: secondIdeaId,
        reason: 'spam',
        details: 'Automated moderation integration test.',
      }),
    });
    expect(reportRes.status).toBe(201);
    const { reportId } = await reportRes.json();

    // Non-admin cannot view admin queue
    const nonAdminQueue = await fetch(`${baseUrl}/api/admin/reports`, {
      headers: { Authorization: 'Bearer token-collab' },
    });
    expect(nonAdminQueue.status).toBe(403);

    // Admin reviews queue and removes flagged idea
    const adminQueue = await fetch(`${baseUrl}/api/admin/reports?status=open`, {
      headers: { Authorization: 'Bearer token-admin' },
    });
    expect(adminQueue.status).toBe(200);
    const adminQueueBody = await adminQueue.json();
    expect(adminQueueBody.reports.some((r: { id: string }) => r.id === reportId)).toBe(true);

    const resolveRes = await fetch(`${baseUrl}/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'remove_idea',
        resolutionNote: 'Removed in E2E moderation test.',
      }),
    });
    expect(resolveRes.status).toBe(200);

    // Flagged idea is no longer publicly visible
    const afterRemoval = await fetch(`${baseUrl}/api/ideas/${secondIdeaId}`);
    expect(afterRemoval.status).toBe(404);

    // Admin lists moderators and can grant/revoke admin access for another user
    const nonAdminMods = await fetch(`${baseUrl}/api/admin/moderators`, {
      headers: { Authorization: 'Bearer token-collab' },
    });
    expect(nonAdminMods.status).toBe(403);

    const grantRes = await fetch(`${baseUrl}/api/admin/moderators`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: testUsers['token-collab'].email,
        role: 'admin',
      }),
    });
    expect(grantRes.status).toBe(200);

    const modsRes = await fetch(`${baseUrl}/api/admin/moderators`, {
      headers: { Authorization: 'Bearer token-admin' },
    });
    expect(modsRes.status).toBe(200);
    const modsBody = await modsRes.json();
    expect(
      modsBody.admins.some(
        (a: { email: string }) => a.email === testUsers['token-collab'].email,
      ),
    ).toBe(true);

    const revokeRes = await fetch(`${baseUrl}/api/admin/moderators`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: testUsers['token-collab'].email,
        role: 'member',
      }),
    });
    expect(revokeRes.status).toBe(200);

    // Verify outsider can unblock cleanly
    const unblockRes = await fetch(`${baseUrl}/api/blocks/${ownerProfileId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-outsider' },
    });
    expect(unblockRes.status).toBe(200);
    expect(collabProfileId).toBeTruthy();
    expect(outsiderProfileId).toBeTruthy();
  }, 20000);
});
