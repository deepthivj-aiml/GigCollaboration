import { describe, expect, it } from 'vitest';
import {
  computePublicationRevisionHash,
  serializeIdeaForViewer,
  validateCollaborationRequestPayload,
  validateIdeaPayload,
  validateMessagePayload,
  validateMilestonePayload,
  validateProjectLinkPayload,
  validatePublicationPayload,
  validateReportPayload,
} from './domain-validation.ts';

describe('Domain validation & privacy serialization', () => {
  it('requires privateDetails when isDetailsPrivate is true', () => {
    const res = validateIdeaPayload({
      title: 'Private Genomics Assay Benchmark',
      summary: 'A public summary describing our multi-site genomics benchmark.',
      field: 'Biotech & Health',
      goal: 'Publish an open benchmark dataset and validation pipeline.',
      rolesNeeded: ['Bioinformatician'],
      skillsNeeded: ['Python'],
      commitment: '5-10 hrs/wk',
      compensationType: 'unpaid',
      isDetailsPrivate: true,
      privateDetails: 'too short',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.privateDetails).toBeDefined();
    }
  });

  it('validates complete idea payload and masks privateDetails for unauthorized viewers', () => {
    const res = validateIdeaPayload({
      title: 'Private Genomics Assay Benchmark',
      summary: 'A public summary describing our multi-site genomics benchmark.',
      field: 'Biotech & Health',
      goal: 'Publish an open benchmark dataset and validation pipeline.',
      rolesNeeded: ['Bioinformatician', 'Python Engineer'],
      skillsNeeded: ['Python', 'Nextflow'],
      commitment: '5-10 hrs/wk',
      compensationType: 'stipend',
      compensationDetails: 'Micro-grant covered',
      isDetailsPrivate: true,
      privateDetails: 'Confidential partner assay matrix protocol and cohort thresholds.',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const fakeOwner = {
      id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      displayName: 'Dr. Elena Rostova',
      headline: 'Comp Bio',
      bio: '',
      avatarUrl: '',
      skills: ['Python'],
      interests: ['Genomics'],
      githubUrl: '',
      portfolioUrl: '',
      orcidId: '',
      resumeFileName: '',
      weeklyHours: 10,
      role: 'member',
      onboardingCompleted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const fakeRow = {
      id: '4f2504e0-4f89-41d3-9a0c-0305e82c3302',
      ownerId: fakeOwner.id,
      ...res.data,
      status: 'open',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const lockedView = serializeIdeaForViewer(fakeRow, fakeOwner, false, 1);
    expect(lockedView.detailsLocked).toBe(true);
    expect(lockedView.privateDetails).toBeNull();
    expect(lockedView.owner).not.toHaveProperty('email');

    const unlockedView = serializeIdeaForViewer(fakeRow, fakeOwner, true, 2);
    expect(unlockedView.detailsLocked).toBe(false);
    expect(unlockedView.privateDetails).toContain('Confidential partner');
    expect(unlockedView.memberCount).toBe(2);
  });

  it('validates requests, messages, milestones, links, and reports', () => {
    expect(validateCollaborationRequestPayload({ note: 'short' }).ok).toBe(false);
    expect(
      validateCollaborationRequestPayload({
        roleApplied: 'ML Engineer',
        note: 'Built clinical NLP models in PyTorch and want to help.',
      }).ok,
    ).toBe(true);

    expect(validateMessagePayload({ body: '   ' }).ok).toBe(false);
    expect(validateMessagePayload({ body: 'Hello team!' }).ok).toBe(true);

    expect(
      validateMilestonePayload({
        title: 'Run baseline',
        status: 'in_progress',
        dueDate: '2027-01-15',
      }).ok,
    ).toBe(true);

    expect(
      validateProjectLinkPayload({
        label: 'Repo',
        url: 'javascript:alert(1)',
        category: 'repo',
      }).ok,
    ).toBe(false);

    expect(
      validateProjectLinkPayload({
        label: 'Repo',
        url: 'github.com/org/repo',
        category: 'repo',
      }).ok,
    ).toBe(true);

    expect(
      validateReportPayload({
        targetType: 'idea',
        targetId: 'abc',
        reason: 'spam',
        details: 'Promotional spam link.',
      }).ok,
    ).toBe(true);
  });

  it('computes deterministic publication revisionHash that changes on draft edit', () => {
    const pub1 = validatePublicationPayload({
      abstract: 'We evaluate reproducible edge models across 12 rural clinic datasets.',
      repoUrl: 'https://github.com/org/bench',
      demoUrl: '',
      paperUrl: '',
    });
    expect(pub1.ok).toBe(true);

    const hashA = computePublicationRevisionHash({
      abstract: 'We evaluate reproducible edge models across 12 rural clinic datasets.',
      repoUrl: 'https://github.com/org/bench',
      demoUrl: '',
      paperUrl: '',
    });
    const hashB = computePublicationRevisionHash({
      abstract: 'Updated abstract with additional ablation tables across 12 datasets.',
      repoUrl: 'https://github.com/org/bench',
      demoUrl: '',
      paperUrl: '',
    });
    expect(hashA).not.toBe(hashB);
  });
});
