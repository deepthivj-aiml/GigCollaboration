import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mockProfile = {
  id: '3f2504e0-4f89-41d3-9a0c-0305e82c3399',
  displayName: 'Ada Lovelace',
  headline: 'Numerical Computing',
  bio: 'Building scientific tools.',
  avatarUrl: '',
  skills: ['Python'],
  interests: ['Scientific Computing'],
  githubUrl: '',
  portfolioUrl: '',
  orcidId: '',
  hasResume: false,
  resumeFileName: '',
  weeklyHours: 10,
  role: 'member' as const,
  onboardingCompleted: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  email: 'ada@example.org',
  isSuspended: false,
};

vi.mock('../src/lib/firebase-admin.ts', () => ({
  adminAuth: {
    verifyIdToken: vi.fn(async (token: string) => {
      if (token === 'valid-token') {
        return { uid: 'uid-ada', email: 'ada@example.org', name: 'Ada Lovelace' };
      }
      throw new Error('Invalid token');
    }),
  },
}));

vi.mock('../src/db/profiles.ts', () => ({
  getOrCreateProfileFromAuth: vi.fn(async () => mockProfile),
  updateProfileByAuthUid: vi.fn(),
  listPublicProfiles: vi.fn(async () => []),
  getPublicProfileById: vi.fn(async () => null),
  getProfileResumeById: vi.fn(async () => null),
  listAdminAccounts: vi.fn(async () => ({ configuredEmails: [], admins: [] })),
  setAdminRoleByEmail: vi.fn(),
}));

vi.mock('../src/db/rate-limit.ts', () => ({
  checkRateLimit: vi.fn(async () => true),
}));

vi.mock('../src/lib/form-agent.ts', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/form-agent.ts')>(
    '../src/lib/form-agent.ts',
  );
  return {
    ...actual,
    runFormAgentTurn: vi.fn(async (input) => ({
      ok: true as const,
      transcript: input.audio
        ? 'I am Dr. Ada Lovelace working on symbolic compilers with Rust and Python.'
        : input.textAnswer,
      assistantReply:
        'Got it—I filled your name, headline, and skills. How many hours per week can you commit?',
      updates: actual.sanitizeAgentUpdates(input.formType, {
        displayName: 'Dr. Ada Lovelace',
        headline: 'Symbolic Compiler Researcher',
        skills: ['Rust', 'Python'],
      }),
      neededChoices: [
        {
          fieldKey: 'weeklyHours',
          question: 'How many hours per week can you commit?',
          options: ['5 hrs/wk', '10 hrs/wk', '20 hrs/wk'],
        },
      ],
      completed: false,
    })),
  };
});

import { createApiApp } from '../server.ts';

describe('POST /api/ai/form-agent', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        closeServer = () => new Promise<void>((res) => server.close(() => res()));
        resolve();
      });
    });
  });

  afterAll(async () => {
    await closeServer();
  });

  it('rejects unauthenticated callers with 401', async () => {
    const res = await fetch(`${baseUrl}/api/ai/form-agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formType: 'profile', textAnswer: 'My name is Ada.' }),
    });
    expect(res.status).toBe(401);
  });

  it('returns 400 when answer payload is invalid', async () => {
    const res = await fetch(`${baseUrl}/api/ai/form-agent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({ formType: 'profile', currentValues: {} }),
    });
    expect(res.status).toBe(400);
  });

  it('processes voice audio Q&A answers and returns sanitized updates', async () => {
    const audioBytes = Buffer.alloc(300, 3).toString('base64');
    const res = await fetch(`${baseUrl}/api/ai/form-agent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({
        formType: 'profile',
        currentValues: { displayName: '', headline: '' },
        history: [{ role: 'agent', text: 'What is your name and headline?' }],
        mimeType: 'audio/webm;codecs=opus',
        audioBase64: audioBytes,
      }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.transcript).toContain('Ada Lovelace');
    expect(data.updates.displayName).toBe('Dr. Ada Lovelace');
    expect(data.updates.skills).toEqual(['Rust', 'Python']);
    expect(Array.isArray(data.neededChoices)).toBe(true);
    expect(data.neededChoices[0]?.fieldKey).toBe('weeklyHours');
    expect(data.completed).toBe(false);
  });
});
