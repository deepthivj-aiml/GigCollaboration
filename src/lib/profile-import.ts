import dns from 'dns/promises';
import net from 'net';
import { GoogleGenAI } from '@google/genai';
import {
  isDisallowedHost,
  normalizeAndValidateOrcid,
  normalizeTagList,
  validateGithubUrl,
  validatePortfolioUrl,
  validateResumePayload,
} from './profile-validation.ts';

export interface ProfileSuggestedFields {
  displayName?: string;
  headline?: string;
  bio?: string;
  skills?: string[];
  interests?: string[];
  githubUrl?: string;
  portfolioUrl?: string;
  orcidId?: string;
  weeklyHours?: number;
}

export interface ProfileAutofillResult {
  ok: true;
  source: 'portfolio' | 'resume';
  suggested: ProfileSuggestedFields;
  message: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTextFromHtml(html: string): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

  const metaTags = html.match(/<meta\s+[^>]*>/gi) ?? [];
  const metaLines: string[] = [];
  for (const tag of metaTags) {
    const nameMatch = tag.match(/(?:name|property)=["']([^"']+)["']/i);
    const contentMatch = tag.match(/content=["']([^"']*)["']/i);
    if (!nameMatch || !contentMatch) continue;
    const key = nameMatch[1].toLowerCase();
    const val = decodeHtmlEntities(contentMatch[1]);
    if (
      val &&
      (key === 'description' ||
        key === 'og:title' ||
        key === 'og:description' ||
        key === 'author')
    ) {
      metaLines.push(`${key}: ${val}`);
    }
  }

  // Preserve outbound links (GitHub, ORCID, portfolio/social) before stripping tags
  const hrefMatches = html.matchAll(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi);
  const discoveredLinks = new Set<string>();
  for (const match of hrefMatches) {
    const href = decodeHtmlEntities(match[1]);
    if (/^https?:\/\//i.test(href)) {
      const label = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ')).slice(0, 60);
      discoveredLinks.add(label ? `${label}: ${href}` : href);
      if (discoveredLinks.size >= 25) break;
    }
  }

  const bodyText = decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );

  return [
    title ? `Page title: ${title}` : '',
    metaLines.length > 0 ? metaLines.join('\n') : '',
    discoveredLinks.size > 0
      ? `Links found on page:\n${Array.from(discoveredLinks).join('\n')}`
      : '',
    bodyText ? `Page text:\n${bodyText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 10000);
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return isDisallowedHost(ip);
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.')
    );
  }
  return true;
}

async function assertPublicDnsResolution(hostname: string): Promise<void> {
  if (isDisallowedHost(hostname)) {
    throw new Error('Portfolio URL must point to a public website.');
  }
  const records = await dns.lookup(hostname, { all: true });
  if (records.length === 0) {
    throw new Error('Could not resolve portfolio hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrLoopbackIp(rec.address)) {
      throw new Error('Portfolio URL cannot target a private or local network address.');
    }
  }
}

export async function fetchSafePortfolioText(portfolioUrl: string): Promise<{
  finalUrl: string;
  text: string;
}> {
  const verified = validatePortfolioUrl(portfolioUrl);
  if (!verified) {
    throw new Error('Enter a valid public https:// portfolio or website URL.');
  }

  let currentUrl = verified;
  for (let hop = 0; hop < 3; hop++) {
    const parsed = new URL(currentUrl);
    await assertPublicDnsResolution(parsed.hostname);

    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'ColloquiumProfileAutofill/1.0',
        Accept: 'text/html, text/plain, application/xhtml+xml',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('Portfolio link redirected without a destination.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const verifiedNext = validatePortfolioUrl(nextUrl);
      if (!verifiedNext) {
        throw new Error('Portfolio redirect target is not a valid public URL.');
      }
      currentUrl = verifiedNext;
      continue;
    }

    if (!res.ok) {
      throw new Error(`Portfolio page returned status ${res.status}.`);
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const rawBody = (await res.text()).slice(0, 150000);
    const text = contentType.includes('text/plain')
      ? rawBody.slice(0, 8000)
      : extractTextFromHtml(rawBody).slice(0, 8000);

    if (!text.trim()) {
      throw new Error('Could not find readable text on that portfolio page.');
    }

    return { finalUrl: currentUrl, text };
  }

  throw new Error('Portfolio URL redirected too many times.');
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    displayName: {
      type: 'string',
      description: 'Full name of the person.',
    },
    headline: {
      type: 'string',
      description: 'Concise role or title summary under 140 characters.',
    },
    bio: {
      type: 'string',
      description: '2-4 sentence summary of background, projects, and research experience.',
    },
    skills: {
      type: 'array',
      items: { type: 'string' },
      description: 'Technical, engineering, research, or laboratory skills.',
    },
    interests: {
      type: 'array',
      items: { type: 'string' },
      description: 'Research topics, domains, and project areas derived from their work.',
    },
    githubUrl: {
      type: 'string',
      description: 'GitHub profile URL (https://github.com/username) if present, else empty string.',
    },
    portfolioUrl: {
      type: 'string',
      description: 'Personal website or portfolio URL if present, else empty string.',
    },
    orcidId: {
      type: 'string',
      description: 'ORCID iD in 0000-0000-0000-0000 format if present, else empty string.',
    },
    weeklyHours: {
      type: 'integer',
      description: 'Estimated weekly collaboration availability in hours (0-40). Use stated hours if given, otherwise estimate sensibly (e.g. 10) based on workload cues.',
    },
  },
  required: [
    'displayName',
    'headline',
    'bio',
    'skills',
    'interests',
    'githubUrl',
    'portfolioUrl',
    'orcidId',
    'weeklyHours',
  ],
};

export function sanitizeExtractedFields(
  parsed: Record<string, unknown>,
  fallbackPortfolioUrl?: string,
): ProfileSuggestedFields {
  const displayName =
    typeof parsed.displayName === 'string'
      ? parsed.displayName.trim().slice(0, 80)
      : undefined;
  const headline =
    typeof parsed.headline === 'string' ? parsed.headline.trim().slice(0, 140) : undefined;
  const bio = typeof parsed.bio === 'string' ? parsed.bio.trim().slice(0, 1500) : undefined;
  const skills = normalizeTagList(parsed.skills, 18);
  const interests = normalizeTagList(parsed.interests, 18);

  const githubUrl =
    typeof parsed.githubUrl === 'string'
      ? validateGithubUrl(parsed.githubUrl) || undefined
      : undefined;
  const portfolioUrl =
    typeof parsed.portfolioUrl === 'string'
      ? validatePortfolioUrl(parsed.portfolioUrl) || fallbackPortfolioUrl
      : fallbackPortfolioUrl;
  const orcidId =
    typeof parsed.orcidId === 'string'
      ? normalizeAndValidateOrcid(parsed.orcidId) || undefined
      : undefined;

  let weeklyHours: number | undefined;
  if (typeof parsed.weeklyHours === 'number' && Number.isFinite(parsed.weeklyHours)) {
    const rounded = Math.round(parsed.weeklyHours);
    if (rounded >= 0 && rounded <= 80) {
      weeklyHours = rounded;
    }
  }

  return {
    ...(displayName ? { displayName } : {}),
    ...(headline ? { headline } : {}),
    ...(bio ? { bio } : {}),
    ...(skills.length > 0 ? { skills } : {}),
    ...(interests.length > 0 ? { interests } : {}),
    ...(githubUrl ? { githubUrl } : {}),
    ...(portfolioUrl ? { portfolioUrl } : {}),
    ...(orcidId ? { orcidId } : {}),
    ...(weeklyHours !== undefined ? { weeklyHours } : {}),
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function autofillFromPortfolioUrl(
  portfolioUrl: string,
): Promise<ProfileAutofillResult> {
  const { finalUrl, text } = await fetchSafePortfolioText(portfolioUrl);
  const ai = getGeminiClient();

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: `Populate all profile fields (displayName, headline, bio, skills, interests, githubUrl, portfolioUrl, orcidId, weeklyHours) from this personal portfolio page (${finalUrl}). Synthesize a concise headline and 2-4 sentence bio from the content, list specific skills and research/project interests, extract any GitHub/ORCID/website links present (leave URL/ORCID empty if none appear), and estimate realistic weeklyHours (e.g. 10 if unspecified).\n\n${text}`,
    system_instruction:
      'You populate researcher and builder profile forms from a portfolio webpage. Extract factual details, infer relevant skills and research interests directly from their projects/experience, and never fabricate GitHub URLs or ORCID iDs.',
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: EXTRACTION_SCHEMA,
    },
  });

  const jsonStr = interaction.output_text?.trim();
  if (!jsonStr) {
    throw new Error('Unable to extract profile details from portfolio page.');
  }

  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  const suggested = sanitizeExtractedFields(parsed, finalUrl);

  return {
    ok: true,
    source: 'portfolio',
    suggested,
    message: 'Autofilled profile fields from your portfolio link. Review or edit anything below.',
  };
}

export async function autofillFromResumeFile(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<ProfileAutofillResult> {
  const check = validateResumePayload(params);
  if (!check.ok || check.data.action !== 'replace') {
    throw new Error(check.ok ? 'Invalid resume file.' : check.error);
  }

  const ai = getGeminiClient();
  const { mimeType, base64Data } = check.data;

  const instruction =
    'Populate all profile fields (displayName, headline, bio, skills, interests, githubUrl, portfolioUrl, orcidId, weeklyHours) from this resume/CV. Synthesize a concise headline and 2-4 sentence bio from the resume, list specific skills and research/project interests, extract any GitHub/portfolio/ORCID links present (leave URL/ORCID empty if none appear), and estimate realistic weeklyHours (e.g. 10 if unspecified).';

  const input =
    mimeType === 'application/pdf'
      ? [
          {
            type: 'document' as const,
            mime_type: 'application/pdf' as const,
            data: base64Data,
          },
          {
            type: 'text' as const,
            text: instruction,
          },
        ]
      : `${instruction}\n\n${Buffer.from(base64Data, 'base64').toString('utf8').slice(0, 8000)}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input,
    system_instruction:
      'You populate researcher and builder profile forms from an uploaded resume/CV. Extract factual details, infer relevant skills and research interests directly from their projects/experience, and never fabricate GitHub URLs or ORCID iDs.',
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: EXTRACTION_SCHEMA,
    },
  });

  const jsonStr = interaction.output_text?.trim();
  if (!jsonStr) {
    throw new Error('Unable to extract profile details from the uploaded resume.');
  }

  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  const suggested = sanitizeExtractedFields(parsed);

  return {
    ok: true,
    source: 'resume',
    suggested,
    message: 'Autofilled profile fields from your resume. Review or edit anything below before saving.',
  };
}
