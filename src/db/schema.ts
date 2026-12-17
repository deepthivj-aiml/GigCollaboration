import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  date,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  authUid: text('auth_uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  headline: text('headline').notNull().default(''),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  skills: text('skills').array().notNull().default(sql`'{}'::text[]`),
  interests: text('interests').array().notNull().default(sql`'{}'::text[]`),
  githubUrl: text('github_url').notNull().default(''),
  portfolioUrl: text('portfolio_url').notNull().default(''),
  orcidId: text('orcid_id').notNull().default(''),
  resumeFileName: text('resume_file_name').notNull().default(''),
  resumeMimeType: text('resume_mime_type').notNull().default(''),
  resumeData: text('resume_data').notNull().default(''),
  weeklyHours: integer('weekly_hours').notNull().default(5),
  role: text('role').notNull().default('member'),
  isSuspended: boolean('is_suspended').notNull().default(false),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const ideas = pgTable('ideas', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  privateDetails: text('private_details').notNull().default(''),
  isDetailsPrivate: boolean('is_details_private').notNull().default(false),
  field: text('field').notNull(),
  goal: text('goal').notNull(),
  rolesNeeded: text('roles_needed').array().notNull().default(sql`'{}'::text[]`),
  skillsNeeded: text('skills_needed').array().notNull().default(sql`'{}'::text[]`),
  commitment: text('commitment').notNull(),
  compensationType: text('compensation_type').notNull().default('unpaid'),
  compensationDetails: text('compensation_details').notNull().default(''),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const collaborationRequests = pgTable(
  'collaboration_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ideaId: uuid('idea_id')
      .references(() => ideas.id, { onDelete: 'cascade' })
      .notNull(),
    requesterId: uuid('requester_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    roleApplied: text('role_applied').notNull().default(''),
    note: text('note').notNull(),
    status: text('status').notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => profiles.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('collaboration_requests_idea_requester_idx').on(
      table.ideaId,
      table.requesterId,
    ),
  ],
);

export const projectMembers = pgTable(
  'project_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ideaId: uuid('idea_id')
      .references(() => ideas.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    memberRole: text('member_role').notNull().default('collaborator'),
    roleLabel: text('role_label').notNull().default(''),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('project_members_idea_user_idx').on(table.ideaId, table.userId)],
);

export const messages = pgTable('messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  ideaId: uuid('idea_id')
    .references(() => ideas.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: uuid('sender_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const projectMilestones = pgTable('project_milestones', {
  id: uuid('id').defaultRandom().primaryKey(),
  ideaId: uuid('idea_id')
    .references(() => ideas.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('todo'),
  dueDate: date('due_date'),
  assigneeId: uuid('assignee_id').references(() => profiles.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const projectLinks = pgTable('project_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  ideaId: uuid('idea_id')
    .references(() => ideas.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  url: text('url').notNull(),
  category: text('category').notNull().default('resource'),
  addedBy: uuid('added_by')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const publications = pgTable('publications', {
  id: uuid('id').defaultRandom().primaryKey(),
  ideaId: uuid('idea_id')
    .references(() => ideas.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  abstract: text('abstract').notNull(),
  repoUrl: text('repo_url').notNull().default(''),
  demoUrl: text('demo_url').notNull().default(''),
  paperUrl: text('paper_url').notNull().default(''),
  status: text('status').notNull().default('draft'),
  revisionHash: text('revision_hash').notNull().default(''),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const publicationApprovals = pgTable(
  'publication_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    publicationId: uuid('publication_id')
      .references(() => publications.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    approved: boolean('approved').notNull().default(false),
    revisionHash: text('revision_hash').notNull().default(''),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('publication_approvals_pub_user_idx').on(
      table.publicationId,
      table.userId,
    ),
  ],
);

export const userBlocks = pgTable(
  'user_blocks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    blockerId: uuid('blocker_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    blockedId: uuid('blocked_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_blocks_blocker_blocked_idx').on(table.blockerId, table.blockedId),
  ],
);

export const reports = pgTable('reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  reporterId: uuid('reporter_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('open'),
  reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
  resolutionNote: text('resolution_note').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
});

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  windowStart: timestamp('window_start', { withTimezone: true }).defaultNow().notNull(),
});

export const profilesRelations = relations(profiles, ({ many }) => ({
  ideas: many(ideas),
  requests: many(collaborationRequests),
  memberships: many(projectMembers),
}));

export const ideasRelations = relations(ideas, ({ one, many }) => ({
  owner: one(profiles, {
    fields: [ideas.ownerId],
    references: [profiles.id],
  }),
  requests: many(collaborationRequests),
  members: many(projectMembers),
  milestones: many(projectMilestones),
  links: many(projectLinks),
  messages: many(messages),
  publication: one(publications),
}));
