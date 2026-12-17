import type { PublicProfile } from './profile-validation.ts';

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
  { value: 'spam', label: 'Spam or solicitation' },
  { value: 'harassment', label: 'Harassment or abusive conduct' },
  { value: 'ip_theft', label: 'Plagiarism or IP concern' },
  { value: 'inappropriate', label: 'Inappropriate or off-topic content' },
  { value: 'other', label: 'Other safety concern' },
] as const;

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

export interface IdeaDetailPayload {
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
