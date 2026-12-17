import { describe, expect, it } from 'vitest';
import {
  isValidUuid,
  normalizeAndValidateOrcid,
  normalizeTagList,
  toOwnProfile,
  toPublicProfile,
  validateGithubUrl,
  validatePortfolioUrl,
  validateProfilePayload,
  validateResumePayload,
  type ProfileRecord,
} from './profile-validation.ts';
import { extractTextFromHtml, sanitizeExtractedFields } from './profile-import.ts';

describe('profile-validation', () => {
  it('validates and normalizes valid GitHub URLs and rejects unsafe schemes', () => {
    expect(validateGithubUrl('https://github.com/torvalds')).toBe(
      'https://github.com/torvalds',
    );
    expect(validateGithubUrl('github.com/octocat')).toBe('https://github.com/octocat');
    expect(validateGithubUrl('')).toBe('');
    expect(validateGithubUrl('javascript:alert(1)')).toBeNull();
    expect(validateGithubUrl('http://github.com/octocat')).toBeNull();
    expect(validateGithubUrl('https://example.com/octocat')).toBeNull();
  });

  it('validates portfolio URLs and blocks private/loopback/unsafe URLs', () => {
    expect(validatePortfolioUrl('https://mayalin.org/research')).toBe(
      'https://mayalin.org/research',
    );
    expect(validatePortfolioUrl('mayalin.org')).toBe('https://mayalin.org/');
    expect(validatePortfolioUrl('')).toBe('');
    expect(validatePortfolioUrl('javascript:alert(1)')).toBeNull();
    expect(validatePortfolioUrl('http://127.0.0.1:8080')).toBeNull();
    expect(validatePortfolioUrl('https://localhost/admin')).toBeNull();
    expect(validatePortfolioUrl('http://169.254.169.254/latest/meta-data')).toBeNull();
    expect(validatePortfolioUrl('https://192.168.1.10/')).toBeNull();
  });

  it('validates resume attachments and rejects spoofed PDFs or disallowed MIME types', () => {
    const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj').toString(
      'base64',
    );
    const okPdf = validateResumePayload({
      fileName: '../cv/Maya_Lin_CV.pdf',
      mimeType: 'application/pdf',
      base64Data: validPdfBase64,
    });
    expect(okPdf.ok).toBe(true);
    if (okPdf.ok) {
      expect(okPdf.data.action).toBe('replace');
      expect(okPdf.data.fileName).toBe('Maya_Lin_CV.pdf');
    }

    const spoofedPdf = validateResumePayload({
      fileName: 'evil.pdf',
      mimeType: 'application/pdf',
      base64Data: Buffer.from('<html><script>alert(1)</script></html>').toString(
        'base64',
      ),
    });
    expect(spoofedPdf.ok).toBe(false);

    const badMime = validateResumePayload({
      fileName: 'resume.html',
      mimeType: 'text/html',
      base64Data: Buffer.from('<p>hi</p>').toString('base64'),
    });
    expect(badMime.ok).toBe(false);

    const clearRes = validateResumePayload({ clear: true });
    expect(clearRes.ok).toBe(true);
    if (clearRes.ok) {
      expect(clearRes.data.action).toBe('clear');
    }
  });

  it('extracts readable text and preserves GitHub/ORCID anchor links from portfolio HTML', () => {
    const html = `
      <html>
        <head>
          <title>Dr. Maya Lin — Portfolio</title>
          <meta name="description" content="Climate machine learning researcher" />
          <script>window.__secret = "ignore";</script>
        </head>
        <body>
          <h1>Maya Lin</h1>
          <p>Open science and PyTorch.</p>
          <a href="https://github.com/mayalin">GitHub</a>
          <a href="https://orcid.org/0000-0002-1825-0097">ORCID</a>
        </body>
      </html>
    `;
    const text = extractTextFromHtml(html);
    expect(text).toContain('Dr. Maya Lin — Portfolio');
    expect(text).toContain('Climate machine learning researcher');
    expect(text).toContain('Open science and PyTorch.');
    expect(text).toContain('https://github.com/mayalin');
    expect(text).toContain('https://orcid.org/0000-0002-1825-0097');
    expect(text).not.toContain('__secret');
  });

  it('sanitizes all extracted profile columns including weeklyHours and external links', () => {
    const cleaned = sanitizeExtractedFields(
      {
        displayName: 'Dr. Maya Lin',
        headline: 'Climate ML Researcher',
        bio: 'Working on open atmospheric models.',
        skills: ['Python', 'PyTorch', 'python'],
        interests: ['Climate Science'],
        githubUrl: 'github.com/mayalin',
        portfolioUrl: 'http://127.0.0.1/evil',
        orcidId: 'https://orcid.org/0000-0002-1825-0097',
        weeklyHours: 14,
      },
      'https://mayalin.org/',
    );
    expect(cleaned.displayName).toBe('Dr. Maya Lin');
    expect(cleaned.githubUrl).toBe('https://github.com/mayalin');
    expect(cleaned.portfolioUrl).toBe('https://mayalin.org/');
    expect(cleaned.orcidId).toBe('0000-0002-1825-0097');
    expect(cleaned.weeklyHours).toBe(14);
    expect(cleaned.skills).toEqual(['Python', 'PyTorch']);
  });

  it('normalizes and validates ORCID iDs', () => {
    expect(normalizeAndValidateOrcid('0000-0002-1825-0097')).toBe('0000-0002-1825-0097');
    expect(normalizeAndValidateOrcid('https://orcid.org/0000-0002-1825-009x')).toBe(
      '0000-0002-1825-009X',
    );
    expect(normalizeAndValidateOrcid('')).toBe('');
    expect(normalizeAndValidateOrcid('1234-5678')).toBeNull();
    expect(normalizeAndValidateOrcid('https://evil.org/0000-0002-1825-0097')).toBeNull();
  });

  it('deduplicates and trims skills and interests case-insensitively', () => {
    expect(
      normalizeTagList(['  TypeScript ', 'typescript', 'PyTorch', '', 'Rust'], 25),
    ).toEqual(['TypeScript', 'PyTorch', 'Rust']);
  });

  it('validates full profile payloads and returns field errors on bad input', () => {
    const good = validateProfilePayload({
      displayName: 'Dr. Maya Lin',
      headline: 'Computational Biologist',
      bio: 'Working on open protein benchmarks.',
      skills: ['Python', 'PyTorch', 'python'],
      interests: ['Protein Folding', 'Open Science'],
      githubUrl: 'https://github.com/mayalin',
      portfolioUrl: 'mayalin.dev',
      orcidId: 'https://orcid.org/0000-0002-1825-0097',
      weeklyHours: 12,
    });
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.data.skills).toEqual(['Python', 'PyTorch']);
      expect(good.data.portfolioUrl).toBe('https://mayalin.dev/');
      expect(good.data.orcidId).toBe('0000-0002-1825-0097');
      expect(good.data.weeklyHours).toBe(12);
    }

    const bad = validateProfilePayload({
      displayName: 'A',
      githubUrl: 'https://gitlab.com/maya',
      portfolioUrl: 'http://127.0.0.1/secret',
      orcidId: 'invalid-orcid',
      weeklyHours: 120,
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.displayName).toBeDefined();
      expect(bad.errors.githubUrl).toBeDefined();
      expect(bad.errors.portfolioUrl).toBeDefined();
      expect(bad.errors.orcidId).toBeDefined();
      expect(bad.errors.weeklyHours).toBeDefined();
    }
  });

  it('strips private email, authUid, and raw resumeData from public profiles', () => {
    const record: ProfileRecord = {
      id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
      authUid: 'firebase-secret-uid',
      email: 'private.researcher@university.edu',
      displayName: 'Dr. Maya Lin',
      headline: 'Biotech Researcher',
      bio: 'Open lab tools.',
      avatarUrl: '',
      skills: ['Python'],
      interests: ['Genomics'],
      githubUrl: 'https://github.com/mayalin',
      portfolioUrl: 'https://mayalin.dev/',
      orcidId: '0000-0002-1825-0097',
      resumeFileName: 'Maya_Lin_CV.pdf',
      resumeMimeType: 'application/pdf',
      resumeData: 'JVBERi0xLjQK',
      weeklyHours: 10,
      role: 'member',
      isSuspended: false,
      onboardingCompleted: true,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
    };

    const pub = toPublicProfile(record);
    expect(pub).not.toHaveProperty('email');
    expect(pub).not.toHaveProperty('authUid');
    expect(pub).not.toHaveProperty('resumeData');
    expect(pub.displayName).toBe('Dr. Maya Lin');
    expect(pub.portfolioUrl).toBe('https://mayalin.dev/');
    expect(pub.hasResume).toBe(true);
    expect(pub.resumeFileName).toBe('Maya_Lin_CV.pdf');

    const own = toOwnProfile(record);
    expect(own.email).toBe('private.researcher@university.edu');
  });

  it('checks UUID formatting cleanly', () => {
    expect(isValidUuid('3f2504e0-4f89-41d3-9a0c-0305e82c3301')).toBe(true);
    expect(isValidUuid('not-a-uuid')).toBe(false);
  });
});
