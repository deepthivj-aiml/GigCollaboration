import { GoogleGenAI } from '@google/genai';
import { sanitizeExtractedFields } from './profile-import.ts';
import { normalizeTagList } from './profile-validation.ts';
import {
  COMMITMENT_OPTIONS,
  COMPENSATION_TYPES,
  IDEA_FIELDS,
  LINK_CATEGORIES,
  REPORT_REASONS,
  validateSafeHttpUrl,
} from './domain-validation.ts';

export const AGENT_FORM_TYPES = [
  'profile',
  'idea',
  'publish',
  'request',
  'workspace',
  'report',
  'explore',
  'assistant',
] as const;

export type AgentFormType = (typeof AGENT_FORM_TYPES)[number];

export const AGENT_ACTION_TYPES = [
  'none',
  'save_profile',
  'create_idea',
  'update_idea',
  'send_request',
  'decide_request',
  'add_milestone',
  'cycle_milestone',
  'add_link',
  'send_message',
  'save_publish_draft',
  'approve_publication',
  'finalize_publication',
  'submit_report',
  'apply_filters',
  'navigate',
] as const;

export type AgentActionType = (typeof AGENT_ACTION_TYPES)[number];

export interface AgentAction {
  type: AgentActionType;
  label: string;
  executeNow: boolean;
  targetId?: string;
  targetRoute?: string;
  decision?: 'accepted' | 'declined';
  payload?: Record<string, unknown>;
}

export interface AgentNeededChoice {
  fieldKey: string;
  question: string;
  options: string[];
}

export const MAX_VOICE_AUDIO_BYTES = 6 * 1024 * 1024; // 6 MB

const AUDIO_MIME_ALIASES: Record<string, string> = {
  'audio/webm': 'audio/webm',
  'audio/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/ogg': 'audio/ogg',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/aac': 'audio/aac',
  'audio/flac': 'audio/flac',
};

export function normalizeAudioMimeType(raw: string): string | null {
  const base = raw.split(';')[0]?.trim().toLowerCase() ?? '';
  return AUDIO_MIME_ALIASES[base] ?? null;
}

export interface AgentTurn {
  role: 'agent' | 'user';
  text: string;
}

export interface ValidatedFormAgentInput {
  formType: AgentFormType;
  currentValues: Record<string, unknown>;
  history: AgentTurn[];
  textAnswer: string;
  audio: { mimeType: string; base64Data: string } | null;
  contextHint: string;
}

export function validateFormAgentPayload(raw: unknown):
  | { ok: true; data: ValidatedFormAgentInput }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid form agent payload.' };
  }
  const b = raw as Record<string, unknown>;

  const formType = b.formType;
  if (
    typeof formType !== 'string' ||
    !AGENT_FORM_TYPES.includes(formType as AgentFormType)
  ) {
    return { ok: false, error: 'Unsupported page form type.' };
  }

  const currentValues =
    b.currentValues && typeof b.currentValues === 'object' && !Array.isArray(b.currentValues)
      ? (b.currentValues as Record<string, unknown>)
      : {};

  const history: AgentTurn[] = Array.isArray(b.history)
    ? b.history
        .filter(
          (item): item is { role: unknown; text: unknown } =>
            Boolean(item && typeof item === 'object'),
        )
        .slice(-10)
        .map((item) => ({
          role: item.role === 'agent' ? ('agent' as const) : ('user' as const),
          text: typeof item.text === 'string' ? item.text.trim().slice(0, 1200) : '',
        }))
        .filter((item) => Boolean(item.text))
    : [];

  const textAnswer =
    typeof b.textAnswer === 'string' ? b.textAnswer.trim().slice(0, 4000) : '';

  let audio: { mimeType: string; base64Data: string } | null = null;
  if (typeof b.audioBase64 === 'string' && b.audioBase64.trim()) {
    const rawMime = typeof b.mimeType === 'string' ? b.mimeType : '';
    const mimeType = normalizeAudioMimeType(rawMime);
    if (!mimeType) {
      return {
        ok: false,
        error: 'Unsupported audio format. Please record using Chrome, Safari, Edge, or Firefox.',
      };
    }
    const cleanBase64 = b.audioBase64.trim().replace(/^data:[^;]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      return { ok: false, error: 'Recorded audio encoding is invalid.' };
    }
    const decoded = Buffer.from(cleanBase64, 'base64');
    if (decoded.byteLength < 100 || decoded.byteLength > MAX_VOICE_AUDIO_BYTES) {
      return { ok: false, error: 'Audio recording must be between 100 bytes and 6 MB.' };
    }
    audio = { mimeType, base64Data: cleanBase64 };
  }

  if (!textAnswer && !audio) {
    return { ok: false, error: 'Provide a spoken recording or typed answer.' };
  }

  const contextHint =
    typeof b.contextHint === 'string' ? b.contextHint.trim().slice(0, 2500) : '';

  return {
    ok: true,
    data: {
      formType: formType as AgentFormType,
      currentValues,
      history,
      textAnswer,
      audio,
      contextHint,
    },
  };
}

function getFormSpecification(formType: AgentFormType, contextHint: string) {
  const todayIso = new Date().toISOString().slice(0, 10);

  switch (formType) {
    case 'profile':
      return {
        columnsDescription:
          'displayName (string), headline (string <=140 chars), bio (2-4 sentence prose), skills (string[]), interests (string[]), githubUrl (https://github.com/username), portfolioUrl (https://...), orcidId (0000-0000-0000-0000), weeklyHours (integer 0-80)',
        updatesSchema: {
          type: 'object',
          properties: {
            displayName: { type: 'string' },
            headline: { type: 'string' },
            bio: { type: 'string' },
            skills: { type: 'array', items: { type: 'string' } },
            interests: { type: 'array', items: { type: 'string' } },
            githubUrl: { type: 'string' },
            portfolioUrl: { type: 'string' },
            orcidId: { type: 'string' },
            weeklyHours: { type: 'integer' },
          },
        },
        extraRule:
          'Predict headline, bio, skills, and interests thoughtfully from what the speaker describes. NEVER invent URLs, ORCID iDs, or weeklyHours if not spoken—instead ASK for missing weeklyHours (with options like 5, 10, 15, 20 hrs/week) in `neededChoices`. Only set action.type="save_profile", executeNow=true when user asks to save AND weeklyHours is confirmed.',
      };

    case 'idea':
      return {
        columnsDescription: `title (4-140 chars), field (exact match from: ${IDEA_FIELDS.join(', ')}), summary (public overview >=20 chars), goal (target outcome >=10 chars), rolesNeeded (string[]), skillsNeeded (string[]), commitment (exact match from: ${COMMITMENT_OPTIONS.join(', ')}), compensationType (exact match from: ${COMPENSATION_TYPES.join(', ')}), compensationDetails (string), isDetailsPrivate (boolean), privateDetails (string >=10 chars if private)`,
        updatesSchema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            field: { type: 'string' },
            summary: { type: 'string' },
            goal: { type: 'string' },
            rolesNeeded: { type: 'array', items: { type: 'string' } },
            skillsNeeded: { type: 'array', items: { type: 'string' } },
            commitment: { type: 'string' },
            compensationType: { type: 'string' },
            compensationDetails: { type: 'string' },
            isDetailsPrivate: { type: 'boolean' },
            privateDetails: { type: 'string' },
          },
        },
        extraRule:
          'From what the speaker says, PREDICT and fill title, field, summary, goal, rolesNeeded, and skillsNeeded cleanly. DO NOT guess `commitment` (hours per week) or `compensationType` (paid/unpaid/stipend/equity) if the speaker did not state them or they are still empty/unconfirmed! Instead, omit unmentioned commitment/compensationType from `updates`, ask the speaker specifically for those missing inputs (e.g. "How many hours per week is expected, and is this paid, unpaid, stipend, or equity?"), populate `neededChoices` for them, and wait to set action.executeNow=true until both commitment and compensationType are provided (unless they explicitly say "use defaults").',
      };

    case 'publish':
      return {
        columnsDescription:
          'abstract (public summary >=30 chars), repoUrl (https://...), demoUrl (https://...), paperUrl (https://...)',
        updatesSchema: {
          type: 'object',
          properties: {
            abstract: { type: 'string' },
            repoUrl: { type: 'string' },
            demoUrl: { type: 'string' },
            paperUrl: { type: 'string' },
          },
        },
        extraRule:
          'Only include URLs that the user actually provided. Ask if any artifact links (repo, demo, paper) should be included. Use action.type="save_publish_draft", "approve_publication", or "finalize_publication" with executeNow=true when asked.',
      };

    case 'request':
      return {
        columnsDescription: `roleApplied (string${contextHint ? `; context: ${contextHint}` : ''}), note (clear first-person introduction >=10 chars)`,
        updatesSchema: {
          type: 'object',
          properties: {
            roleApplied: { type: 'string' },
            note: { type: 'string' },
          },
        },
        extraRule:
          'Predict the best matching `roleApplied` from the project roles and draft an authentic first-person `note` from what the speaker says + their profile context. If roleApplied is ambiguous across multiple project roles, ask which role using `neededChoices`. When asked to send/request ("request this project for me"), set action.type="send_request" and executeNow=true.',
      };

    case 'workspace':
      return {
        columnsDescription: `milestoneTitle (string), milestoneDueDate (YYYY-MM-DD relative to today ${todayIso}), linkLabel (string), linkUrl (https://...), linkCategory (one of: ${LINK_CATEGORIES.join(', ')}), messageBody (string)`,
        updatesSchema: {
          type: 'object',
          properties: {
            milestoneTitle: { type: 'string' },
            milestoneDueDate: { type: 'string' },
            linkLabel: { type: 'string' },
            linkUrl: { type: 'string' },
            linkCategory: { type: 'string' },
            messageBody: { type: 'string' },
          },
        },
        extraRule:
          'Predict milestone, shared link, or message fields from speech. Ask for due date if missing when adding a milestone, or execute immediately (`add_milestone`, `add_link`, `send_message`, `cycle_milestone`) when user gives complete details or confirms.',
      };

    case 'report':
      return {
        columnsDescription: `reason (exact match from: ${REPORT_REASONS.join(', ')}), details (string)`,
        updatesSchema: {
          type: 'object',
          properties: {
            reason: { type: 'string' },
            details: { type: 'string' },
          },
        },
        extraRule:
          'Predict the matching `reason` and summarize moderator `details` from what the user said. Set action.type="submit_report", executeNow=true if user explicitly says to submit.',
      };

    case 'explore':
      return {
        columnsDescription: `q (search keyword), field (exact match from: ${IDEA_FIELDS.join(', ')}), skill (single skill keyword), commitment (exact match from: ${COMMITMENT_OPTIONS.join(', ')}), compensationType (exact match from: ${COMPENSATION_TYPES.join(', ')})`,
        updatesSchema: {
          type: 'object',
          properties: {
            q: { type: 'string' },
            field: { type: 'string' },
            skill: { type: 'string' },
            commitment: { type: 'string' },
            compensationType: { type: 'string' },
          },
        },
        extraRule:
          'If searching/filtering, populate `updates` and set action.type="apply_filters". If the speaker wants to CREATE a project ("create a project about..."), predict title, field, summary, goal, rolesNeeded, skillsNeeded inside `action.ideaDraft`, and if they did NOT specify hours/commitment or paid/unpaid compensation, ASK them for `commitment` and `compensationType` using `neededChoices` and set `action.executeNow=false` until they answer (or set `executeNow=true` once both commitment & compensationType are given!). If they want to REQUEST a visible project from context, set action.type="send_request", action.targetId=<ideaId>, action.requestDraft={roleApplied, note}, executeNow=true.',
      };

    case 'assistant':
      return {
        columnsDescription:
          'Global Colloquium Voice Assistant: can create projects (create_idea), send collaboration requests (send_request), accept/decline requests (decide_request), or navigate across pages (navigate).',
        updatesSchema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
          },
        },
        extraRule:
          'When creating a project, predict title/field/summary/goal/roles/skills from speech, and ASK for hours/commitment and paid/unpaid compensation via `neededChoices` if not mentioned before executing `create_idea` (`executeNow=false` until answered, then `executeNow=true`!). For accepting/declining requests, use `decide_request`. For navigation, use `navigate`.',
      };
  }
}

export function sanitizeAgentUpdates(
  formType: AgentFormType,
  rawUpdates: Record<string, unknown>,
): Record<string, unknown> {
  switch (formType) {
    case 'profile': {
      return sanitizeExtractedFields(rawUpdates) as Record<string, unknown>;
    }

    case 'idea': {
      const out: Record<string, unknown> = {};
      if (typeof rawUpdates.title === 'string' && rawUpdates.title.trim()) {
        out.title = rawUpdates.title.trim().replace(/\s+/g, ' ').slice(0, 140);
      }
      if (typeof rawUpdates.field === 'string' && rawUpdates.field.trim()) {
        const lower = rawUpdates.field.trim().toLowerCase();
        const match =
          IDEA_FIELDS.find((f) => f.toLowerCase() === lower) ??
          IDEA_FIELDS.find((f) => lower.includes(f.toLowerCase().split(' ')[0]));
        if (match) out.field = match;
      }
      if (typeof rawUpdates.summary === 'string' && rawUpdates.summary.trim()) {
        out.summary = rawUpdates.summary.trim().slice(0, 1200);
      }
      if (typeof rawUpdates.goal === 'string' && rawUpdates.goal.trim()) {
        out.goal = rawUpdates.goal.trim().slice(0, 800);
      }
      const roles = normalizeTagList(rawUpdates.rolesNeeded, 12);
      if (roles.length > 0) out.rolesNeeded = roles;

      const skills = normalizeTagList(rawUpdates.skillsNeeded, 20);
      if (skills.length > 0) out.skillsNeeded = skills;

      if (typeof rawUpdates.commitment === 'string') {
        const match = COMMITMENT_OPTIONS.find(
          (opt) =>
            opt.toLowerCase() === rawUpdates.commitment!.toString().trim().toLowerCase(),
        );
        if (match) out.commitment = match;
      }
      if (typeof rawUpdates.compensationType === 'string') {
        const comp = rawUpdates.compensationType.trim().toLowerCase();
        if (COMPENSATION_TYPES.includes(comp as (typeof COMPENSATION_TYPES)[number])) {
          out.compensationType = comp;
        }
      }
      if (
        typeof rawUpdates.compensationDetails === 'string' &&
        rawUpdates.compensationDetails.trim()
      ) {
        out.compensationDetails = rawUpdates.compensationDetails.trim().slice(0, 300);
      }
      if (
        typeof rawUpdates.privateDetails === 'string' &&
        rawUpdates.privateDetails.trim()
      ) {
        out.privateDetails = rawUpdates.privateDetails.trim().slice(0, 5000);
        out.isDetailsPrivate = true;
      } else if (typeof rawUpdates.isDetailsPrivate === 'boolean') {
        out.isDetailsPrivate = rawUpdates.isDetailsPrivate;
      }
      return out;
    }

    case 'publish': {
      const out: Record<string, unknown> = {};
      if (typeof rawUpdates.abstract === 'string' && rawUpdates.abstract.trim()) {
        out.abstract = rawUpdates.abstract.trim().slice(0, 4000);
      }
      for (const key of ['repoUrl', 'demoUrl', 'paperUrl'] as const) {
        if (typeof rawUpdates[key] === 'string' && rawUpdates[key].trim()) {
          const valid = validateSafeHttpUrl(rawUpdates[key]);
          if (valid) out[key] = valid;
        }
      }
      return out;
    }

    case 'request': {
      const out: Record<string, unknown> = {};
      if (typeof rawUpdates.roleApplied === 'string' && rawUpdates.roleApplied.trim()) {
        out.roleApplied = rawUpdates.roleApplied.trim().slice(0, 80);
      }
      if (typeof rawUpdates.note === 'string' && rawUpdates.note.trim()) {
        out.note = rawUpdates.note.trim().slice(0, 1000);
      }
      return out;
    }

    case 'workspace': {
      const out: Record<string, unknown> = {};
      if (
        typeof rawUpdates.milestoneTitle === 'string' &&
        rawUpdates.milestoneTitle.trim()
      ) {
        out.milestoneTitle = rawUpdates.milestoneTitle.trim().slice(0, 140);
      }
      if (
        typeof rawUpdates.milestoneDueDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawUpdates.milestoneDueDate.trim())
      ) {
        out.milestoneDueDate = rawUpdates.milestoneDueDate.trim();
      }
      if (typeof rawUpdates.linkLabel === 'string' && rawUpdates.linkLabel.trim()) {
        out.linkLabel = rawUpdates.linkLabel.trim().slice(0, 80);
      }
      if (typeof rawUpdates.linkUrl === 'string' && rawUpdates.linkUrl.trim()) {
        const valid = validateSafeHttpUrl(rawUpdates.linkUrl);
        if (valid) out.linkUrl = valid;
      }
      if (typeof rawUpdates.linkCategory === 'string') {
        const cat = rawUpdates.linkCategory.trim().toLowerCase();
        if (LINK_CATEGORIES.includes(cat as (typeof LINK_CATEGORIES)[number])) {
          out.linkCategory = cat;
        }
      }
      if (typeof rawUpdates.messageBody === 'string' && rawUpdates.messageBody.trim()) {
        out.messageBody = rawUpdates.messageBody.trim().slice(0, 2000);
      }
      return out;
    }

    case 'report': {
      const out: Record<string, unknown> = {};
      if (typeof rawUpdates.reason === 'string') {
        const reason = rawUpdates.reason.trim().toLowerCase();
        if (REPORT_REASONS.includes(reason as (typeof REPORT_REASONS)[number])) {
          out.reason = reason;
        }
      }
      if (typeof rawUpdates.details === 'string' && rawUpdates.details.trim()) {
        out.details = rawUpdates.details.trim().slice(0, 1000);
      }
      return out;
    }

    case 'explore': {
      const out: Record<string, unknown> = {};
      if (typeof rawUpdates.q === 'string' && rawUpdates.q.trim()) {
        out.q = rawUpdates.q.trim().slice(0, 100);
      }
      if (typeof rawUpdates.field === 'string' && rawUpdates.field.trim()) {
        const lower = rawUpdates.field.trim().toLowerCase();
        const match =
          IDEA_FIELDS.find((f) => f.toLowerCase() === lower) ??
          IDEA_FIELDS.find((f) => lower.includes(f.toLowerCase().split(' ')[0]));
        if (match) out.field = match;
      }
      if (typeof rawUpdates.skill === 'string' && rawUpdates.skill.trim()) {
        out.skill = rawUpdates.skill.trim().slice(0, 40);
      }
      if (typeof rawUpdates.commitment === 'string') {
        const match = COMMITMENT_OPTIONS.find(
          (opt) =>
            opt.toLowerCase() === rawUpdates.commitment!.toString().trim().toLowerCase(),
        );
        if (match) out.commitment = match;
      }
      if (typeof rawUpdates.compensationType === 'string') {
        const comp = rawUpdates.compensationType.trim().toLowerCase();
        if (COMPENSATION_TYPES.includes(comp as (typeof COMPENSATION_TYPES)[number])) {
          out.compensationType = comp;
        }
      }
      return out;
    }

    case 'assistant':
      return {};
  }
}

function sanitizeTargetRoute(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const safeStaticRoutes = new Set([
    '#/',
    '#/collaborators',
    '#/ideas/new',
    '#/requests',
    '#/projects',
    '#/published',
    '#/profile',
  ]);
  if (safeStaticRoutes.has(trimmed)) return trimmed;
  if (/^#\/(ideas|projects|published|u)\/[A-Za-z0-9_-]+(\/edit|\/publish)?$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function sanitizeAgentAction(
  rawAction: unknown,
  formType: AgentFormType,
  sanitizedUpdates: Record<string, unknown>,
): AgentAction | undefined {
  if (!rawAction || typeof rawAction !== 'object' || Array.isArray(rawAction)) {
    return undefined;
  }
  const a = rawAction as Record<string, unknown>;
  const rawType = typeof a.type === 'string' ? a.type.trim() : 'none';
  if (!AGENT_ACTION_TYPES.includes(rawType as AgentActionType) || rawType === 'none') {
    return undefined;
  }

  const actionType = rawType as AgentActionType;
  const label =
    typeof a.label === 'string' && a.label.trim()
      ? a.label.trim().slice(0, 60)
      : actionType.replace(/_/g, ' ');
  const executeNow = Boolean(a.executeNow);
  const targetId =
    typeof a.targetId === 'string' && a.targetId.trim()
      ? a.targetId.trim().slice(0, 80)
      : undefined;
  const targetRoute = sanitizeTargetRoute(a.targetRoute);
  const decision =
    a.decision === 'accepted' || a.decision === 'declined' ? a.decision : undefined;

  let payload: Record<string, unknown> | undefined;
  if (actionType === 'create_idea' || actionType === 'update_idea') {
    const rawDraft =
      a.ideaDraft && typeof a.ideaDraft === 'object' && !Array.isArray(a.ideaDraft)
        ? (a.ideaDraft as Record<string, unknown>)
        : {};
    const merged = formType === 'idea' ? { ...sanitizedUpdates, ...rawDraft } : rawDraft;
    payload = sanitizeAgentUpdates('idea', merged);
  } else if (actionType === 'send_request') {
    const rawReq =
      a.requestDraft && typeof a.requestDraft === 'object' && !Array.isArray(a.requestDraft)
        ? (a.requestDraft as Record<string, unknown>)
        : {};
    const merged = formType === 'request' ? { ...sanitizedUpdates, ...rawReq } : rawReq;
    payload = sanitizeAgentUpdates('request', merged);
  } else if (Object.keys(sanitizedUpdates).length > 0) {
    payload = sanitizedUpdates;
  }

  return {
    type: actionType,
    label,
    executeNow,
    targetId,
    targetRoute,
    decision,
    payload,
  };
}

export function sanitizeNeededChoices(raw: unknown): AgentNeededChoice[] {
  if (!Array.isArray(raw)) return [];
  const out: AgentNeededChoice[] = [];
  for (const item of raw) {
    if (out.length >= 3) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const fieldKey = typeof obj.fieldKey === 'string' ? obj.fieldKey.trim().slice(0, 40) : '';
    const question = typeof obj.question === 'string' ? obj.question.trim().slice(0, 120) : '';
    const options = Array.isArray(obj.options)
      ? obj.options
          .filter((opt): opt is string => typeof opt === 'string' && Boolean(opt.trim()))
          .map((opt) => opt.trim().slice(0, 40))
          .slice(0, 5)
      : [];
    if (fieldKey && question && options.length > 0) {
      out.push({ fieldKey, question, options });
    }
  }
  return out;
}

export async function runFormAgentTurn(input: ValidatedFormAgentInput): Promise<{
  ok: true;
  transcript: string;
  assistantReply: string;
  updates: Record<string, unknown>;
  neededChoices: AgentNeededChoice[];
  completed: boolean;
  action?: AgentAction;
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const spec = getFormSpecification(input.formType, input.contextHint);
  const recentHistory = input.history
    .map((turn) => `${turn.role === 'agent' ? 'Agent' : 'User'}: ${turn.text}`)
    .join('\n');

  const promptText = [
    `Page context / form type: ${input.formType}`,
    `Columns on this page: ${spec.columnsDescription}`,
    `Current live values already in the form: ${JSON.stringify(input.currentValues)}`,
    input.contextHint ? `Live page context: ${input.contextHint}` : '',
    recentHistory ? `Recent conversation:\n${recentHistory}` : '',
    input.textAnswer
      ? `User's input: "${input.textAnswer}"`
      : 'The user spoke via the attached audio clip. First transcribe it verbatim into `transcript`.',
    `Voice Agent Instructions:
1. ANALYZE & PREDICT: From what the person said, fill every directly stated OR confidently predictable column in \`updates\` (e.g. derive clean title, field category, polished summary, goal, rolesNeeded, skillsNeeded, or profile headline/bio/skills). ${spec.extraRule}
2. ASK FOR MISSING USER DECISIONS: Do NOT guess subjective inputs the user did not mention—specifically weekly hours (\`weeklyHours\` or \`commitment\`), compensation (\`compensationType\`: paid/unpaid/stipend/equity), private details, or explicit URLs/ORCIDs. Return those missing questions cleanly in \`neededChoices\` (with tappable options) and ask about them concisely in \`assistantReply\`.
3. ACTIONS: If the user asked to perform an action (create_idea, send_request, save_profile, add_milestone, add_link, send_message, decide_request, publish, navigate) AND no essential decision (like commitment hours / compensationType on a new project) is missing, set \`action.type\`, \`action.label\`, and \`action.executeNow = true\`. If a critical input is still missing, keep \`action.executeNow = false\` and ask first!
4. Keep \`assistantReply\` natural for voice playback (1-2 crisp spoken sentences).`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const modelInput = input.audio
    ? [
        {
          type: 'audio' as const,
          mime_type: input.audio.mimeType,
          data: input.audio.base64Data,
        },
        {
          type: 'text' as const,
          text: promptText,
        },
      ]
    : promptText;

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: modelInput,
    system_instruction:
      'You are the Colloquium Voice Agent. Listen to what users say, predict and structure matching form columns accurately, ask crisp follow-up questions for critical inputs you cannot know (such as hours of work, paid/unpaid compensation, or personal links), and execute real actions when everything needed is ready.',
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          transcript: {
            type: 'string',
            description: 'Verbatim transcription if audio was attached, else empty string.',
          },
          assistantReply: {
            type: 'string',
            description:
              'Short spoken-style confirmation of predicted columns plus targeted question for missing inputs.',
          },
          updates: spec.updatesSchema,
          neededChoices: {
            type: 'array',
            description:
              'Up to 3 targeted clarifying questions for missing inputs like hours of work or paid/unpaid.',
            items: {
              type: 'object',
              properties: {
                fieldKey: { type: 'string' },
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
              },
              required: ['fieldKey', 'question', 'options'],
            },
          },
          action: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                description: `One of: ${AGENT_ACTION_TYPES.join(', ')}`,
              },
              label: { type: 'string' },
              executeNow: { type: 'boolean' },
              targetId: { type: 'string' },
              targetRoute: { type: 'string' },
              decision: { type: 'string' },
              ideaDraft: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  field: { type: 'string' },
                  summary: { type: 'string' },
                  goal: { type: 'string' },
                  rolesNeeded: { type: 'array', items: { type: 'string' } },
                  skillsNeeded: { type: 'array', items: { type: 'string' } },
                  commitment: { type: 'string' },
                  compensationType: { type: 'string' },
                  compensationDetails: { type: 'string' },
                  isDetailsPrivate: { type: 'boolean' },
                  privateDetails: { type: 'string' },
                },
              },
              requestDraft: {
                type: 'object',
                properties: {
                  roleApplied: { type: 'string' },
                  note: { type: 'string' },
                },
              },
            },
            required: ['type', 'label', 'executeNow'],
          },
          completed: {
            type: 'boolean',
            description: 'True when all essential & decision columns are filled or the action completed.',
          },
        },
        required: [
          'transcript',
          'assistantReply',
          'updates',
          'neededChoices',
          'action',
          'completed',
        ],
      },
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('Voice agent did not return a structured response.');
  }

  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const rawUpdates =
    parsed.updates && typeof parsed.updates === 'object' && !Array.isArray(parsed.updates)
      ? (parsed.updates as Record<string, unknown>)
      : {};

  const updates = sanitizeAgentUpdates(input.formType, rawUpdates);
  const neededChoices = sanitizeNeededChoices(parsed.neededChoices);
  const action = sanitizeAgentAction(parsed.action, input.formType, updates);

  const transcript =
    typeof parsed.transcript === 'string' && parsed.transcript.trim()
      ? parsed.transcript.trim()
      : input.textAnswer;
  const assistantReply =
    typeof parsed.assistantReply === 'string' && parsed.assistantReply.trim()
      ? parsed.assistantReply.trim()
      : Object.keys(updates).length > 0
        ? `Got it—I predicted ${Object.keys(updates).join(', ')}. Could you confirm any remaining details?`
        : 'Tell me what you have in mind and I will fill out the matching columns.';

  return {
    ok: true,
    transcript,
    assistantReply,
    updates,
    neededChoices,
    completed: Boolean(parsed.completed),
    ...(action ? { action } : {}),
  };
}
