import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj').toString('base64');

const mockSampleProfile = {
  id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  displayName: 'Ada Lovelace',
  headline: 'Numerical Computing',
  bio: 'Building open scientific computation tools.',
  avatarUrl: '',
  skills: ['Python', 'TypeScript'],
  interests: ['Scientific Computing'],
  githubUrl: 'https://github.com/adalovelace',
  portfolioUrl: 'https://adalovelace.org/',
  orcidId: '0000-0002-1825-0097',
  hasResume: true,
  resumeFileName: 'Ada_CV.pdf',
  weeklyHours: 15,
  role: 'member',
  onboardingCompleted: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

vi.mock('../src/lib/firebase-admin.ts', () => ({
  adminAuth: {
    verifyIdToken: vi.fn(async (token: string) => {
      if (token === 'valid-token') {
        return {
          uid: 'uid-ada',
          email: 'ada.secret@example.org',
          name: 'Ada Lovelace',
        };
      }
      throw new Error('Invalid token');
    }),
  },
}));

vi.mock('../src/lib/profile-import.ts', () => ({
  autofillFromPortfolioUrl: vi.fn(async (portfolioUrl: string) => ({
    ok: true,
    source: 'portfolio',
    suggested: {
      displayName: 'Ada Lovelace',
      headline: 'Analytical Engine Researcher',
      bio: 'Designing mathematical algorithms.',
      skills: ['Mathematics', 'Python'],
      interests: ['Symbolic Computation'],
      portfolioUrl,
    },
    message: 'Autofilled editable fields from your portfolio link.',
  })),
  autofillFromResumeFile: vi.fn(async () => ({
    ok: true,
    source: 'resume',
    suggested: {
      displayName: 'Ada Lovelace',
      headline: 'Lead Scientific Engineer',
      bio: 'Researcher in symbolic computation.',
      skills: ['Python', 'C++'],
      interests: ['Numerical Methods'],
    },
    message: 'Autofilled editable fields from your resume.',
  })),
}));

vi.mock('../src/db/profiles.ts', () => ({
  getOrCreateProfileFromAuth: vi.fn(async () => ({
    ...mockSampleProfile,
    email: 'ada.secret@example.org',
    isSuspended: false,
  })),
  updateProfileByAuthUid: vi.fn(async (_uid: string, data: Record<string, unknown>) => ({
    ...mockSampleProfile,
    displayName: data.displayName,
    headline: data.headline,
    bio: data.bio,
    skills: data.skills,
    interests: data.interests,
    githubUrl: data.githubUrl,
    portfolioUrl: data.portfolioUrl,
    orcidId: data.orcidId,
    weeklyHours: data.weeklyHours,
    email: 'ada.secret@example.org',
    isSuspended: false,
  })),
  listPublicProfiles: vi.fn(async (q?: string) => {
    const all = [mockSampleProfile];
    if (!q) return all;
    return all.filter((p) =>
      `${p.displayName} ${p.skills.join(' ')}`.toLowerCase().includes(q.toLowerCase()),
    );
  }),
  getPublicProfileById: vi.fn(async (id: string) => {
    if (id === mockSampleProfile.id) return mockSampleProfile;
    return null;
  }),
  getProfileResumeById: vi.fn(async (id: string) => {
    if (id === mockSampleProfile.id) {
      return {
        fileName: 'Ada_CV.pdf',
        mimeType: 'application/pdf',
        base64Data: validPdfBase64,
      };
    }
    return null;
  }),
  listAdminAccounts: vi.fn(async () => ({ configuredEmails: [], admins: [] })),
  setAdminRoleByEmail: vi.fn(),
}));

import { createApiApp } from '../server.ts';

describe('Feature 1 Profile API routes', () => {
  let baseUrl = '';
  let server: ReturnType<ReturnType<typeof createApiApp>['listen']>;

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns health check', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('rejects unauthenticated requests to /api/me and /api/profile/autofill', async () => {
    const getRes = await fetch(`${baseUrl}/api/me`);
    expect(getRes.status).toBe(401);

    const putRes = await fetch(`${baseUrl}/api/me`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Ada' }),
    });
    expect(putRes.status).toBe(401);

    const autofillRes = await fetch(`${baseUrl}/api/profile/autofill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'portfolio', portfolioUrl: 'https://ada.org' }),
    });
    expect(autofillRes.status).toBe(401);
  });

  it('loads and updates authenticated user profile with portfolio and resume validation', async () => {
    const meRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(meRes.status).toBe(200);
    const meData = await meRes.json();
    expect(meData.profile.email).toBe('ada.secret@example.org');

    const badPut = await fetch(`${baseUrl}/api/me`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: 'Ada Lovelace',
        githubUrl: 'javascript:alert(1)',
        portfolioUrl: 'http://127.0.0.1:3000',
        orcidId: 'bad',
        weeklyHours: 99,
      }),
    });
    expect(badPut.status).toBe(400);
    const badBody = await badPut.json();
    expect(badBody.errors.githubUrl).toBeDefined();
    expect(badBody.errors.portfolioUrl).toBeDefined();
    expect(badBody.errors.orcidId).toBeDefined();
    expect(badBody.errors.weeklyHours).toBeDefined();

    const goodPut = await fetch(`${baseUrl}/api/me`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: 'Ada Lovelace',
        headline: 'Analytical Engine Lead',
        bio: 'Designing symbolic algorithms.',
        skills: ['Mathematics', 'Python'],
        interests: ['Algorithms'],
        githubUrl: 'https://github.com/adalovelace',
        portfolioUrl: 'https://adalovelace.org/',
        orcidId: '0000-0002-1825-0097',
        weeklyHours: 20,
        resume: {
          fileName: 'Ada_CV.pdf',
          mimeType: 'application/pdf',
          base64Data: validPdfBase64,
        },
      }),
    });
    expect(goodPut.status).toBe(200);
    const goodBody = await goodPut.json();
    expect(goodBody.profile.weeklyHours).toBe(20);
    expect(goodBody.profile.portfolioUrl).toBe('https://adalovelace.org/');
  });

  it('handles portfolio and resume autofill requests with SSRF and input checks', async () => {
    const badPortfolio = await fetch(`${baseUrl}/api/profile/autofill`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode: 'portfolio', portfolioUrl: 'http://127.0.0.1/secret' }),
    });
    expect(badPortfolio.status).toBe(400);

    const goodPortfolio = await fetch(`${baseUrl}/api/profile/autofill`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode: 'portfolio', portfolioUrl: 'adalovelace.org' }),
    });
    expect(goodPortfolio.status).toBe(200);
    const portfolioBody = await goodPortfolio.json();
    expect(portfolioBody.source).toBe('portfolio');
    expect(portfolioBody.suggested.displayName).toBe('Ada Lovelace');

    const goodResume = await fetch(`${baseUrl}/api/profile/autofill`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        mode: 'resume',
        fileName: 'Ada_CV.pdf',
        mimeType: 'application/pdf',
        base64Data: validPdfBase64,
      }),
    });
    expect(goodResume.status).toBe(200);
    const resumeBody = await goodResume.json();
    expect(resumeBody.source).toBe('resume');
    expect(resumeBody.suggested.skills).toContain('Python');
  });

  it('serves attached resumes safely and never exposes email addresses publicly', async () => {
    const listRes = await fetch(`${baseUrl}/api/profiles`);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.profiles).toHaveLength(1);
    expect(listBody.profiles[0]).not.toHaveProperty('email');
    expect(listBody.profiles[0]).not.toHaveProperty('resumeData');
    expect(listBody.profiles[0].hasResume).toBe(true);

    const detailRes = await fetch(`${baseUrl}/api/profiles/${mockSampleProfile.id}`);
    expect(detailRes.status).toBe(200);
    const detailBody = await detailRes.json();
    expect(detailBody.profile.displayName).toBe('Ada Lovelace');
    expect(detailBody.profile).not.toHaveProperty('email');

    const resumeRes = await fetch(
      `${baseUrl}/api/profiles/${mockSampleProfile.id}/resume`,
    );
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.headers.get('content-disposition')).toContain('attachment');
    expect(resumeRes.headers.get('x-content-type-options')).toBe('nosniff');

    const missingRes = await fetch(`${baseUrl}/api/profiles/not-a-uuid`);
    expect(missingRes.status).toBe(404);
  });
});
