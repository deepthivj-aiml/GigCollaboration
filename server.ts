import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  optionalAuth,
  requireActiveProfile,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  getOrCreateProfileFromAuth,
  getProfileResumeById,
  getPublicProfileById,
  listAdminAccounts,
  listPublicProfiles,
  setAdminRoleByEmail,
  updateProfileByAuthUid,
} from './src/db/profiles.ts';
import {
  sanitizeResumeFileName,
  validatePortfolioUrl,
  validateProfilePayload,
} from './src/lib/profile-validation.ts';
import {
  autofillFromPortfolioUrl,
  autofillFromResumeFile,
} from './src/lib/profile-import.ts';
import {
  runFormAgentTurn,
  validateFormAgentPayload,
} from './src/lib/form-agent.ts';
import {
  MILESTONE_STATUSES,
  validateCollaborationRequestPayload,
  validateIdeaPayload,
  validateMessagePayload,
  validateMilestonePayload,
  validateProjectLinkPayload,
  validatePublicationPayload,
  validateReportPayload,
} from './src/lib/domain-validation.ts';
import {
  sendInterestRequestEmail,
  sendRequestDecisionEmail,
} from './src/lib/email.ts';
import { checkRateLimit } from './src/db/rate-limit.ts';
import { createIdea, getIdeaDetail, listIdeas, updateIdea } from './src/db/ideas.ts';
import {
  createCollaborationRequest,
  createMilestone,
  createProjectLink,
  createProjectMessage,
  decideCollaborationRequest,
  deleteMilestone,
  deleteProjectLink,
  finalizePublication,
  getProjectWorkspace,
  getPublishedProjectById,
  listProjectMessages,
  listPublishedProjects,
  listRequestsForUser,
  listUserProjects,
  setPublicationApproval,
  updateMilestone,
  upsertPublicationDraft,
} from './src/db/collaboration.ts';
import {
  blockUser,
  createReport,
  getBlockedUserIds,
  isBlockedBetween,
  listBlockedUsers,
  listReportsAdmin,
  resolveReportAdmin,
  unblockUser,
  type ModerationAction,
} from './src/db/safety.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODERATION_ACTIONS = new Set<ModerationAction>([
  'dismiss',
  'remove_idea',
  'delete_message',
  'suspend_user',
  'unsuspend_user',
]);

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Account & Profiles (Feature 1)
  // ---------------------------------------------------------------------------

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const profile = await getOrCreateProfileFromAuth({
        uid,
        email,
        name: typeof req.user!.name === 'string' ? req.user!.name : undefined,
        picture: typeof req.user!.picture === 'string' ? req.user!.picture : undefined,
      });

      if (profile.isSuspended) {
        res.status(403).json({ error: 'Account is currently suspended.' });
        return;
      }

      res.json({ profile });
    } catch (error: unknown) {
      console.error('GET /api/me failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to load profile.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';

      const existing = await getOrCreateProfileFromAuth({
        uid,
        email,
        name: typeof req.user!.name === 'string' ? req.user!.name : undefined,
        picture: typeof req.user!.picture === 'string' ? req.user!.picture : undefined,
      });

      if (existing.isSuspended) {
        res.status(403).json({ error: 'Account is currently suspended.' });
        return;
      }

      const validation = validateProfilePayload(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
        return;
      }

      const updated = await updateProfileByAuthUid(uid, validation.data);
      if (!updated) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }

      res.json({ profile: updated });
    } catch (error: unknown) {
      console.error('PUT /api/me failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to save profile.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/profile/autofill', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const mode = body?.mode;

      if (mode === 'portfolio') {
        const rawUrl = typeof body?.portfolioUrl === 'string' ? body.portfolioUrl : '';
        const normalizedUrl = validatePortfolioUrl(rawUrl);
        if (!normalizedUrl) {
          res.status(400).json({
            error: 'Enter a valid public https:// portfolio or website URL.',
          });
          return;
        }
        const result = await autofillFromPortfolioUrl(normalizedUrl);
        res.json(result);
        return;
      }

      if (mode === 'resume') {
        const fileName = typeof body?.fileName === 'string' ? body.fileName : '';
        const mimeType = typeof body?.mimeType === 'string' ? body.mimeType : '';
        const base64Data = typeof body?.base64Data === 'string' ? body.base64Data : '';

        if (!fileName || !base64Data) {
          res.status(400).json({ error: 'Please select a resume file to extract.' });
          return;
        }

        const result = await autofillFromResumeFile({
          fileName,
          mimeType,
          base64Data,
        });
        res.json(result);
        return;
      }

      res.status(400).json({ error: 'Unsupported autofill mode.' });
    } catch (error: unknown) {
      console.error('POST /api/profile/autofill failed:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Could not extract profile fields from the provided source.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/ai/form-agent', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const allowed = await checkRateLimit(`ai:agent:${req.profile!.id}`, 40, 3600);
      if (!allowed) {
        res.status(429).json({ error: 'Too many form agent requests. Please try again later.' });
        return;
      }

      const validation = validateFormAgentPayload(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const result = await runFormAgentTurn(validation.data);
      res.json(result);
    } catch (error: unknown) {
      console.error('POST /api/ai/form-agent failed:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Could not process your answer right now.';
      res.status(422).json({ error: message });
    }
  });

  app.get('/api/profiles', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const [profiles, blockedIds] = await Promise.all([
        listPublicProfiles(q),
        getBlockedUserIds(req.profile?.id),
      ]);
      const visible =
        blockedIds.size > 0 ? profiles.filter((p) => !blockedIds.has(p.id)) : profiles;
      res.json({ profiles: visible });
    } catch (error: unknown) {
      console.error('GET /api/profiles failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to load profiles.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/profiles/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (req.profile && (await isBlockedBetween(req.profile.id, req.params.id))) {
        res.status(404).json({ error: 'Collaborator profile not found.' });
        return;
      }
      const profile = await getPublicProfileById(req.params.id);
      if (!profile) {
        res.status(404).json({ error: 'Collaborator profile not found.' });
        return;
      }
      res.json({ profile });
    } catch (error: unknown) {
      console.error('GET /api/profiles/:id failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to load profile.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/profiles/:id/resume', async (req, res) => {
    try {
      const resume = await getProfileResumeById(req.params.id);
      if (!resume) {
        res.status(404).json({ error: 'No resume attached to this profile.' });
        return;
      }

      const safeName = sanitizeResumeFileName(resume.fileName);
      const buffer = Buffer.from(resume.base64Data, 'base64');
      res.setHeader('Content-Type', resume.mimeType || 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.send(buffer);
    } catch (error: unknown) {
      console.error('GET /api/profiles/:id/resume failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to download resume.';
      res.status(500).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Ideas & Browse / Search (Features 2 & 3)
  // ---------------------------------------------------------------------------

  app.get('/api/ideas', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const ideas = await listIdeas({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        field: typeof req.query.field === 'string' ? req.query.field : undefined,
        skill: typeof req.query.skill === 'string' ? req.query.skill : undefined,
        commitment:
          typeof req.query.commitment === 'string' ? req.query.commitment : undefined,
        compensationType:
          typeof req.query.compensationType === 'string'
            ? req.query.compensationType
            : undefined,
        viewerProfileId: req.profile?.id ?? null,
        viewerIsAdmin: req.profile?.role === 'admin',
      });
      res.json({ ideas });
    } catch (error: unknown) {
      console.error('GET /api/ideas failed:', error);
      res.status(500).json({ error: 'Failed to load ideas.' });
    }
  });

  app.post('/api/ideas', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const limit = await checkRateLimit(`ideas:create:${req.profile!.id}`, 10, 3600);
      if (!limit.allowed) {
        res.status(429).json({
          error: `Rate limit reached. Try again in ${limit.retryAfterSeconds}s.`,
        });
        return;
      }

      const validation = validateIdeaPayload(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
        return;
      }

      const idea = await createIdea(req.profile!.id, validation.data);
      res.status(201).json({ idea });
    } catch (error: unknown) {
      console.error('POST /api/ideas failed:', error);
      res.status(500).json({ error: 'Failed to publish idea.' });
    }
  });

  app.get('/api/ideas/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await getIdeaDetail(
        req.params.id,
        req.profile?.id ?? null,
        req.profile?.role === 'admin',
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result.data);
    } catch (error: unknown) {
      console.error('GET /api/ideas/:id failed:', error);
      res.status(500).json({ error: 'Failed to load project idea.' });
    }
  });

  app.patch('/api/ideas/:id', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const validation = validateIdeaPayload(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
        return;
      }

      const result = await updateIdea(req.params.id, req.profile!.id, validation.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ idea: result.idea });
    } catch (error: unknown) {
      console.error('PATCH /api/ideas/:id failed:', error);
      res.status(500).json({ error: 'Failed to update project idea.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Collaboration Requests + Email Notifications (Feature 4)
  // ---------------------------------------------------------------------------

  app.post(
    '/api/ideas/:id/requests',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const limit = await checkRateLimit(`requests:create:${req.profile!.id}`, 15, 3600);
        if (!limit.allowed) {
          res.status(429).json({
            error: `Too many collaboration requests. Try again in ${limit.retryAfterSeconds}s.`,
          });
          return;
        }

        const validation = validateCollaborationRequestPayload(req.body);
        if (!validation.ok) {
          res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
          return;
        }

        const created = await createCollaborationRequest(
          req.params.id,
          req.profile!.id,
          validation.data,
        );
        if (!created.ok) {
          res.status(created.status).json({ error: created.error });
          return;
        }

        const emailStatus = await sendInterestRequestEmail({
          ownerEmail: created.emailContext.ownerEmail,
          ownerName: created.emailContext.ownerName,
          requesterName: created.emailContext.requesterName,
          ideaTitle: created.emailContext.ideaTitle,
          ideaId: created.request.ideaId,
          roleApplied: created.request.roleApplied,
          note: created.request.note,
        });

        res.status(201).json({
          request: created.request,
          emailNotification: emailStatus,
        });
      } catch (error: unknown) {
        console.error('POST /api/ideas/:id/requests failed:', error);
        res.status(500).json({ error: 'Failed to send collaboration request.' });
      }
    },
  );

  app.get('/api/requests', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const data = await listRequestsForUser(req.profile!.id);
      res.json(data);
    } catch (error: unknown) {
      console.error('GET /api/requests failed:', error);
      res.status(500).json({ error: 'Failed to load requests.' });
    }
  });

  app.post(
    '/api/requests/:id/decide',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const decision = req.body?.decision;
        if (decision !== 'accepted' && decision !== 'declined') {
          res.status(400).json({ error: 'Decision must be accepted or declined.' });
          return;
        }

        const result = await decideCollaborationRequest(
          req.params.id,
          req.profile!.id,
          decision,
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        const emailStatus = await sendRequestDecisionEmail({
          requesterEmail: result.emailContext.requesterEmail,
          requesterName: result.emailContext.requesterName,
          ideaTitle: result.emailContext.ideaTitle,
          ideaId: result.ideaId,
          decision: result.decision,
        });

        res.json({
          ok: true,
          requestId: result.requestId,
          ideaId: result.ideaId,
          decision: result.decision,
          emailNotification: emailStatus,
        });
      } catch (error: unknown) {
        console.error('POST /api/requests/:id/decide failed:', error);
        res.status(500).json({ error: 'Failed to process decision.' });
      }
    },
  );

  // ---------------------------------------------------------------------------
  // Project Workspaces, Milestones, Links & Post-Acceptance Messaging (Features 5 & 6)
  // ---------------------------------------------------------------------------

  app.get('/api/projects', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const projects = await listUserProjects(req.profile!.id);
      res.json({ projects });
    } catch (error: unknown) {
      console.error('GET /api/projects failed:', error);
      res.status(500).json({ error: 'Failed to load your projects.' });
    }
  });

  app.get(
    '/api/projects/:id',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const result = await getProjectWorkspace(req.params.id, req.profile!.id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ workspace: result.data });
      } catch (error: unknown) {
        console.error('GET /api/projects/:id failed:', error);
        res.status(500).json({ error: 'Failed to load workspace.' });
      }
    },
  );

  app.get(
    '/api/projects/:id/messages',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const result = await listProjectMessages(req.params.id, req.profile!.id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ messages: result.messages });
      } catch (error: unknown) {
        console.error('GET /api/projects/:id/messages failed:', error);
        res.status(500).json({ error: 'Failed to load messages.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/messages',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const limit = await checkRateLimit(`messages:send:${req.profile!.id}`, 40, 60);
        if (!limit.allowed) {
          res.status(429).json({
            error: `Messaging rate limit reached. Wait ${limit.retryAfterSeconds}s.`,
          });
          return;
        }

        const validation = validateMessagePayload(req.body);
        if (!validation.ok) {
          res.status(400).json({ error: validation.error });
          return;
        }

        const result = await createProjectMessage(
          req.params.id,
          req.profile!.id,
          validation.data.body,
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.status(201).json({ message: result.message });
      } catch (error: unknown) {
        console.error('POST /api/projects/:id/messages failed:', error);
        res.status(500).json({ error: 'Failed to send message.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/milestones',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const validation = validateMilestonePayload(req.body);
        if (!validation.ok) {
          res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
          return;
        }
        const result = await createMilestone(req.params.id, req.profile!.id, validation.data);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.status(201).json({ milestone: result.milestone });
      } catch (error: unknown) {
        console.error('POST /api/projects/:id/milestones failed:', error);
        res.status(500).json({ error: 'Failed to create milestone.' });
      }
    },
  );

  app.patch(
    '/api/projects/:id/milestones/:milestoneId',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as Record<string, unknown> | undefined;
        if (!body || typeof body !== 'object') {
          res.status(400).json({ error: 'Invalid update payload.' });
          return;
        }

        const updates: Partial<{
          title: string;
          description: string;
          status: string;
          dueDate: string | null;
        }> = {};

        if (body.title !== undefined) {
          const title = typeof body.title === 'string' ? body.title.trim() : '';
          if (title.length < 2 || title.length > 140) {
            res.status(400).json({ error: 'Milestone title must be 2–140 characters.' });
            return;
          }
          updates.title = title;
        }
        if (body.description !== undefined) {
          updates.description =
            typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
        }
        if (body.status !== undefined) {
          const status = typeof body.status === 'string' ? body.status.trim() : '';
          if (!MILESTONE_STATUSES.includes(status as (typeof MILESTONE_STATUSES)[number])) {
            res.status(400).json({ error: 'Invalid milestone status.' });
            return;
          }
          updates.status = status;
        }
        if (body.dueDate !== undefined) {
          if (body.dueDate === null || body.dueDate === '') {
            updates.dueDate = null;
          } else if (
            typeof body.dueDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())
          ) {
            updates.dueDate = body.dueDate.trim();
          } else {
            res.status(400).json({ error: 'Due date must be YYYY-MM-DD.' });
            return;
          }
        }

        const result = await updateMilestone(
          req.params.id,
          req.params.milestoneId,
          req.profile!.id,
          updates,
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ milestone: result.milestone });
      } catch (error: unknown) {
        console.error('PATCH /api/projects/:id/milestones/:milestoneId failed:', error);
        res.status(500).json({ error: 'Failed to update milestone.' });
      }
    },
  );

  app.delete(
    '/api/projects/:id/milestones/:milestoneId',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const result = await deleteMilestone(
          req.params.id,
          req.params.milestoneId,
          req.profile!.id,
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ ok: true });
      } catch (error: unknown) {
        console.error('DELETE /api/projects/:id/milestones/:milestoneId failed:', error);
        res.status(500).json({ error: 'Failed to delete milestone.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/links',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const validation = validateProjectLinkPayload(req.body);
        if (!validation.ok) {
          res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
          return;
        }
        const result = await createProjectLink(req.params.id, req.profile!.id, validation.data);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.status(201).json({ link: result.link });
      } catch (error: unknown) {
        console.error('POST /api/projects/:id/links failed:', error);
        res.status(500).json({ error: 'Failed to save link.' });
      }
    },
  );

  app.delete(
    '/api/projects/:id/links/:linkId',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const result = await deleteProjectLink(
          req.params.id,
          req.params.linkId,
          req.profile!.id,
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ ok: true });
      } catch (error: unknown) {
        console.error('DELETE /api/projects/:id/links/:linkId failed:', error);
        res.status(500).json({ error: 'Failed to delete link.' });
      }
    },
  );

  // ---------------------------------------------------------------------------
  // Publish Page & Unanimous Member Approval (Feature 7)
  // ---------------------------------------------------------------------------

  app.put(
    '/api/projects/:id/publish',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const validation = validatePublicationPayload(req.body);
        if (!validation.ok) {
          res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
          return;
        }
        const saved = await upsertPublicationDraft(
          req.params.id,
          req.profile!.id,
          validation.data,
        );
        if (!saved.ok) {
          res.status(saved.status).json({ error: saved.error });
          return;
        }
        const workspace = await getProjectWorkspace(req.params.id, req.profile!.id);
        if (!workspace.ok) {
          res.status(workspace.status).json({ error: workspace.error });
          return;
        }
        res.json({ publication: workspace.data.publication });
      } catch (error: unknown) {
        console.error('PUT /api/projects/:id/publish failed:', error);
        res.status(500).json({ error: 'Failed to save publication draft.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/publish/approve',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const approved = Boolean(req.body?.approved ?? true);
        const result = await setPublicationApproval(req.params.id, req.profile!.id, approved);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        const workspace = await getProjectWorkspace(req.params.id, req.profile!.id);
        if (!workspace.ok) {
          res.status(workspace.status).json({ error: workspace.error });
          return;
        }
        res.json({ publication: workspace.data.publication });
      } catch (error: unknown) {
        console.error('POST /api/projects/:id/publish/approve failed:', error);
        res.status(500).json({ error: 'Failed to record approval.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/publish/finalize',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        const result = await finalizePublication(req.params.id, req.profile!.id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        const workspace = await getProjectWorkspace(req.params.id, req.profile!.id);
        if (!workspace.ok) {
          res.status(workspace.status).json({ error: workspace.error });
          return;
        }
        res.json({ publication: workspace.data.publication });
      } catch (error: unknown) {
        console.error('POST /api/projects/:id/publish/finalize failed:', error);
        res.status(500).json({ error: 'Failed to publish project.' });
      }
    },
  );

  app.get('/api/published', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const published = await listPublishedProjects(q);
      res.json({ published });
    } catch (error: unknown) {
      console.error('GET /api/published failed:', error);
      res.status(500).json({ error: 'Failed to load published projects.' });
    }
  });

  app.get('/api/published/:id', async (req, res) => {
    try {
      const publication = await getPublishedProjectById(req.params.id);
      if (!publication) {
        res.status(404).json({ error: 'Published project not found.' });
        return;
      }
      res.json({ publication });
    } catch (error: unknown) {
      console.error('GET /api/published/:id failed:', error);
      res.status(500).json({ error: 'Failed to load published project.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Safety: Blocks, Reports & Admin Moderation (Feature 8)
  // ---------------------------------------------------------------------------

  app.get('/api/blocks', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const blocks = await listBlockedUsers(req.profile!.id);
      res.json({ blocks });
    } catch (error: unknown) {
      console.error('GET /api/blocks failed:', error);
      res.status(500).json({ error: 'Failed to load blocked users.' });
    }
  });

  app.post('/api/blocks', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const targetId =
        typeof req.body?.blockedUserId === 'string' ? req.body.blockedUserId.trim() : '';
      const result = await blockUser(req.profile!.id, targetId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true });
    } catch (error: unknown) {
      console.error('POST /api/blocks failed:', error);
      res.status(500).json({ error: 'Failed to block user.' });
    }
  });

  app.delete(
    '/api/blocks/:userId',
    requireAuth,
    requireActiveProfile,
    async (req: AuthRequest, res) => {
      try {
        await unblockUser(req.profile!.id, req.params.userId);
        res.json({ ok: true });
      } catch (error: unknown) {
        console.error('DELETE /api/blocks/:userId failed:', error);
        res.status(500).json({ error: 'Failed to unblock user.' });
      }
    },
  );

  app.post('/api/reports', requireAuth, requireActiveProfile, async (req: AuthRequest, res) => {
    try {
      const limit = await checkRateLimit(`reports:create:${req.profile!.id}`, 10, 3600);
      if (!limit.allowed) {
        res.status(429).json({
          error: `Report rate limit reached. Try again in ${limit.retryAfterSeconds}s.`,
        });
        return;
      }

      const validation = validateReportPayload(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: 'Validation failed.', errors: validation.errors });
        return;
      }

      const created = await createReport(req.profile!.id, validation.data);
      if (!created.ok) {
        res.status(created.status).json({ error: created.error });
        return;
      }
      res.status(201).json({ ok: true, reportId: created.reportId });
    } catch (error: unknown) {
      console.error('POST /api/reports failed:', error);
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  app.get(
    '/api/admin/reports',
    requireAuth,
    requireActiveProfile,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const status = typeof req.query.status === 'string' ? req.query.status : 'all';
        const reports = await listReportsAdmin(status);
        res.json({ reports });
      } catch (error: unknown) {
        console.error('GET /api/admin/reports failed:', error);
        res.status(500).json({ error: 'Failed to load moderation queue.' });
      }
    },
  );

  app.patch(
    '/api/admin/reports/:id',
    requireAuth,
    requireActiveProfile,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const action = req.body?.action as ModerationAction;
        if (!MODERATION_ACTIONS.has(action)) {
          res.status(400).json({ error: 'Invalid moderation action.' });
          return;
        }
        const resolutionNote =
          typeof req.body?.resolutionNote === 'string' ? req.body.resolutionNote : '';

        const result = await resolveReportAdmin(
          req.params.id,
          req.profile!.id,
          action,
          resolutionNote,
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ ok: true });
      } catch (error: unknown) {
        console.error('PATCH /api/admin/reports/:id failed:', error);
        res.status(500).json({ error: 'Failed to apply moderation action.' });
      }
    },
  );

  app.get(
    '/api/admin/moderators',
    requireAuth,
    requireActiveProfile,
    requireAdmin,
    async (_req: AuthRequest, res) => {
      try {
        const result = await listAdminAccounts();
        res.json(result);
      } catch (error: unknown) {
        console.error('GET /api/admin/moderators failed:', error);
        res.status(500).json({ error: 'Failed to load administrator accounts.' });
      }
    },
  );

  app.post(
    '/api/admin/moderators',
    requireAuth,
    requireActiveProfile,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const email = typeof req.body?.email === 'string' ? req.body.email : '';
        const role = req.body?.role === 'member' ? 'member' : 'admin';
        const result = await setAdminRoleByEmail(email, role, req.profile!.id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ ok: true, account: result.account });
      } catch (error: unknown) {
        console.error('POST /api/admin/moderators failed:', error);
        res.status(500).json({ error: 'Failed to update administrator access.' });
      }
    },
  );

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Colloquium server running on http://0.0.0.0:${port}`);
  });
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
