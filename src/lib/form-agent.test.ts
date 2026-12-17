import { describe, expect, it } from 'vitest';
import {
  normalizeAudioMimeType,
  sanitizeAgentAction,
  sanitizeAgentUpdates,
  sanitizeNeededChoices,
  validateFormAgentPayload,
} from './form-agent.ts';

describe('normalizeAudioMimeType', () => {
  it('strips codec parameters and normalizes browser audio MIME types', () => {
    expect(normalizeAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(normalizeAudioMimeType('AUDIO/OGG; codecs=opus')).toBe('audio/ogg');
    expect(normalizeAudioMimeType('audio/mp4')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('audio/wav')).toBe('audio/wav');
    expect(normalizeAudioMimeType('audio/mp3')).toBe('audio/mpeg');
  });

  it('rejects unsupported non-audio MIME types', () => {
    expect(normalizeAudioMimeType('video/mp4')).toBeNull();
    expect(normalizeAudioMimeType('text/plain')).toBeNull();
    expect(normalizeAudioMimeType('')).toBeNull();
  });
});

describe('validateFormAgentPayload', () => {
  it('accepts valid typed Q&A answers with bounded history', () => {
    const history = Array.from({ length: 14 }, (_, i) => ({
      role: i % 2 === 0 ? 'agent' : 'user',
      text: `Turn ${i + 1}`,
    }));

    const res = validateFormAgentPayload({
      formType: 'idea',
      currentValues: { title: '' },
      history,
      textAnswer: 'I want to build an open clinical benchmark.',
      contextHint: 'ML Engineer',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.formType).toBe('idea');
      expect(res.data.history).toHaveLength(10);
      expect(res.data.history[0].text).toBe('Turn 5');
      expect(res.data.textAnswer).toBe('I want to build an open clinical benchmark.');
      expect(res.data.audio).toBeNull();
    }
  });

  it('accepts valid recorded audio clips and strips data URL prefix', () => {
    const fakeWav = Buffer.alloc(256, 7).toString('base64');
    const res = validateFormAgentPayload({
      formType: 'profile',
      currentValues: {},
      history: [],
      mimeType: 'audio/webm;codecs=opus',
      audioBase64: `data:audio/webm;base64,${fakeWav}`,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.audio?.mimeType).toBe('audio/webm');
      expect(res.data.audio?.base64Data).toBe(fakeWav);
    }
  });

  it('rejects unsupported formType, empty answers, tiny audio, and bad mimeType', () => {
    expect(validateFormAgentPayload({ formType: 'unknown', textAnswer: 'hi' }).ok).toBe(false);
    expect(validateFormAgentPayload({ formType: 'profile' }).ok).toBe(false);

    const tinyAudio = Buffer.alloc(20, 1).toString('base64');
    expect(
      validateFormAgentPayload({
        formType: 'profile',
        mimeType: 'audio/webm',
        audioBase64: tinyAudio,
      }).ok,
    ).toBe(false);

    const goodSizeAudio = Buffer.alloc(256, 1).toString('base64');
    expect(
      validateFormAgentPayload({
        formType: 'profile',
        mimeType: 'application/pdf',
        audioBase64: goodSizeAudio,
      }).ok,
    ).toBe(false);
  });
});

describe('sanitizeAgentUpdates', () => {
  it('sanitizes profile fields and drops invalid URLs or ORCIDs', () => {
    const sanitized = sanitizeAgentUpdates('profile', {
      displayName: '  Dr. Elena Vance  ',
      headline: 'Computational Biologist',
      skills: ['Python', 'python', 'Bioinformatics'],
      interests: ['Genomics'],
      githubUrl: 'https://github.com/elenavance',
      portfolioUrl: 'javascript:alert(1)',
      orcidId: 'not-an-orcid',
      weeklyHours: 14,
    });

    expect(sanitized.displayName).toBe('Dr. Elena Vance');
    expect(sanitized.skills).toEqual(['Python', 'Bioinformatics']);
    expect(sanitized.githubUrl).toBe('https://github.com/elenavance');
    expect(sanitized.portfolioUrl).toBeUndefined();
    expect(sanitized.orcidId).toBeUndefined();
    expect(sanitized.weeklyHours).toBe(14);
  });

  it('snaps idea enums and enables isDetailsPrivate when privateDetails is present', () => {
    const sanitized = sanitizeAgentUpdates('idea', {
      title: '  Open Seismic Early Warning Mesh  ',
      field: 'Climate & Energy',
      summary: 'Distributed low-cost sensor network and ML inference pipeline.',
      goal: 'Deploy 50 testbed nodes and release open dataset.',
      rolesNeeded: ['Embedded Engineer', 'ML Researcher'],
      skillsNeeded: ['Rust', 'PyTorch'],
      commitment: '10-20 hrs/wk',
      compensationType: 'STIPEND',
      privateDetails: 'Proprietary station calibration coefficients.',
    });

    expect(sanitized.field).toBe('Climate & Energy');
    expect(sanitized.commitment).toBe('10-20 hrs/wk');
    expect(sanitized.compensationType).toBe('stipend');
    expect(sanitized.isDetailsPrivate).toBe(true);
    expect(sanitized.privateDetails).toBe('Proprietary station calibration coefficients.');
  });

  it('validates publish, request, workspace, report, and explore updates', () => {
    const pub = sanitizeAgentUpdates('publish', {
      abstract: 'We evaluated quantized inference across 12 medical triage benchmarks.',
      repoUrl: 'github.com/org/repo',
      demoUrl: 'javascript:void(0)',
      paperUrl: 'https://arxiv.org/abs/2501.00001',
    });
    expect(pub.repoUrl).toBe('https://github.com/org/repo');
    expect(pub.demoUrl).toBeUndefined();
    expect(pub.paperUrl).toBe('https://arxiv.org/abs/2501.00001');

    const req = sanitizeAgentUpdates('request', {
      roleApplied: 'ML Engineer',
      note: 'I have 4 years building PyTorch evaluation harnesses.',
    });
    expect(req.roleApplied).toBe('ML Engineer');

    const ws = sanitizeAgentUpdates('workspace', {
      milestoneTitle: 'Finalize benchmark dataset',
      milestoneDueDate: '2026-12-31',
      linkLabel: 'Dataset Sheet',
      linkUrl: 'https://example.org/data',
      linkCategory: 'DATASET',
      messageBody: 'Ready for review on Friday.',
    });
    expect(ws.milestoneDueDate).toBe('2026-12-31');
    expect(ws.linkCategory).toBe('dataset');

    const rep = sanitizeAgentUpdates('report', {
      reason: 'SPAM',
      details: 'Repeated unsolicited promotional links.',
    });
    expect(rep.reason).toBe('spam');

    const exp = sanitizeAgentUpdates('explore', {
      q: 'protein folding',
      field: 'Biotech & Health',
      skill: 'Python',
      commitment: '5-10 hrs/wk',
      compensationType: 'equity',
    });
    expect(exp.field).toBe('Biotech & Health');
    expect(exp.compensationType).toBe('equity');
  });
});

describe('sanitizeAgentAction', () => {
  it('sanitizes autonomous create_idea action drafts from any page', () => {
    const action = sanitizeAgentAction(
      {
        type: 'create_idea',
        label: 'Create Open Telemetry Project',
        executeNow: true,
        ideaDraft: {
          title: '  Ocean Acoustics Sensor Mesh  ',
          field: 'Climate & Energy',
          summary: 'Open-source hydrophone array and classifier for marine conservation.',
          goal: 'Deploy 12 coastal buoys and publish benchmark audio dataset.',
          rolesNeeded: ['Embedded Engineer', 'ML Researcher'],
          skillsNeeded: ['Rust', 'PyTorch'],
          commitment: '10-20 hrs/wk',
          compensationType: 'stipend',
        },
      },
      'explore',
      {},
    );

    expect(action).toBeDefined();
    expect(action?.type).toBe('create_idea');
    expect(action?.executeNow).toBe(true);
    expect(action?.payload?.title).toBe('Ocean Acoustics Sensor Mesh');
    expect(action?.payload?.field).toBe('Climate & Energy');
  });

  it('sanitizes send_request, decide_request, and blocks unsafe navigate routes', () => {
    const reqAction = sanitizeAgentAction(
      {
        type: 'send_request',
        label: 'Send request',
        executeNow: true,
        targetId: 'idea-123',
        requestDraft: {
          roleApplied: 'ML Engineer',
          note: 'I can help build and evaluate the dataset pipeline.',
        },
      },
      'explore',
      {},
    );
    expect(reqAction?.targetId).toBe('idea-123');
    expect(reqAction?.payload?.roleApplied).toBe('ML Engineer');

    const unsafeNav = sanitizeAgentAction(
      {
        type: 'navigate',
        label: 'Go',
        executeNow: true,
        targetRoute: 'javascript:alert(1)',
      },
      'assistant',
      {},
    );
    expect(unsafeNav?.targetRoute).toBeUndefined();

    const safeNav = sanitizeAgentAction(
      {
        type: 'navigate',
        label: 'Open Requests',
        executeNow: true,
        targetRoute: '#/requests',
      },
      'assistant',
      {},
    );
    expect(safeNav?.targetRoute).toBe('#/requests');
  });
});

describe('sanitizeNeededChoices', () => {
  it('keeps up to 3 valid choice groups with up to 5 trimmed options each', () => {
    const raw = [
      {
        fieldKey: '  commitment ',
        question: 'How many hours per week is expected?',
        options: ['1-5 hrs/wk', '5-10 hrs/wk', '10-20 hrs/wk', '20+ hrs/wk', 'flexible', 'extra'],
      },
      {
        fieldKey: 'compensationType',
        question: 'Is this paid or unpaid?',
        options: ['unpaid', 'paid', 'stipend', 'equity'],
      },
      { fieldKey: '', question: 'Invalid missing key', options: ['a'] },
      { fieldKey: 'roleApplied', question: 'Which role?', options: ['ML Engineer'] },
      { fieldKey: 'ignoredFourth', question: 'Too many', options: ['x'] },
    ];

    const sanitized = sanitizeNeededChoices(raw);
    expect(sanitized).toHaveLength(3);
    expect(sanitized[0]).toEqual({
      fieldKey: 'commitment',
      question: 'How many hours per week is expected?',
      options: ['1-5 hrs/wk', '5-10 hrs/wk', '10-20 hrs/wk', '20+ hrs/wk', 'flexible'],
    });
    expect(sanitized[1].fieldKey).toBe('compensationType');
    expect(sanitized[2].fieldKey).toBe('roleApplied');
  });
});

