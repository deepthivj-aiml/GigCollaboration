import { Resend } from 'resend';

export interface EmailSendResult {
  sent: boolean;
  skipped?: boolean;
  error?: string;
}

function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || 'Colloquium <onboarding@resend.dev>';
  const appUrl = process.env.APP_URL?.trim() || 'http://localhost:3000';
  return { apiKey, fromEmail, appUrl };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendEmailSafely(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const { apiKey, fromEmail } = getResendConfig();
  if (!apiKey || !params.to || params.to.endsWith('.invalid')) {
    return { sent: false, skipped: true };
  }

  try {
    const resend = new Resend(apiKey);
    const result = await resend.emails.send({
      from: fromEmail,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    if (result.error) {
      console.error('Resend returned error:', result.error);
      return { sent: false, error: result.error.message };
    }
    return { sent: true };
  } catch (err) {
    console.error('Resend send failed:', err);
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Email delivery failed.',
    };
  }
}

export async function sendInterestRequestEmail(params: {
  ownerEmail: string;
  ownerName: string;
  requesterName: string;
  ideaTitle: string;
  ideaId: string;
  roleApplied: string;
  note: string;
}): Promise<EmailSendResult> {
  const { appUrl } = getResendConfig();
  const link = `${appUrl}/#/requests`;
  const subject = `New collaboration request for "${params.ideaTitle}"`;
  const text = [
    `Hi ${params.ownerName},`,
    '',
    `${params.requesterName} requested to collaborate on "${params.ideaTitle}"${params.roleApplied ? ` (Role: ${params.roleApplied})` : ''}.`,
    '',
    `Note: "${params.note}"`,
    '',
    `Review and accept or decline in Colloquium: ${link}`,
    '(Emails are kept private; messaging unlocks in-app once accepted.)',
  ].join('\n');

  const html = `
    <div style="font-family: sans-serif; line-height: 1.6; color: #1c1917;">
      <p>Hi ${escapeHtml(params.ownerName)},</p>
      <p><strong>${escapeHtml(params.requesterName)}</strong> requested to collaborate on <strong>${escapeHtml(params.ideaTitle)}</strong>${params.roleApplied ? ` (${escapeHtml(params.roleApplied)})` : ''}.</p>
      <blockquote style="border-left: 2px solid #d6d3d1; padding-left: 12px; color: #44403c;">${escapeHtml(params.note)}</blockquote>
      <p><a href="${escapeHtml(link)}">Review request in Colloquium</a></p>
      <p style="font-size: 12px; color: #78716c;">Your email address is never shared with requesters.</p>
    </div>
  `;

  return sendEmailSafely({ to: params.ownerEmail, subject, html, text });
}

export async function sendRequestDecisionEmail(params: {
  requesterEmail: string;
  requesterName: string;
  ideaTitle: string;
  ideaId: string;
  decision: 'accepted' | 'declined';
}): Promise<EmailSendResult> {
  const { appUrl } = getResendConfig();
  const link =
    params.decision === 'accepted'
      ? `${appUrl}/#/projects/${params.ideaId}`
      : `${appUrl}/#/`;

  const subject =
    params.decision === 'accepted'
      ? `You were accepted to collaborate on "${params.ideaTitle}"`
      : `Update on your request for "${params.ideaTitle}"`;

  const text =
    params.decision === 'accepted'
      ? `Hi ${params.requesterName},\n\nGreat news—your collaboration request for "${params.ideaTitle}" was accepted! In-app messaging, private details, and the project workspace are now unlocked: ${link}`
      : `Hi ${params.requesterName},\n\nYour collaboration request for "${params.ideaTitle}" was declined this time. Explore other open projects on Colloquium: ${link}`;

  const html =
    params.decision === 'accepted'
      ? `<div style="font-family: sans-serif; line-height: 1.6; color: #1c1917;"><p>Hi ${escapeHtml(params.requesterName)},</p><p>Your collaboration request for <strong>${escapeHtml(params.ideaTitle)}</strong> was <strong>accepted</strong>.</p><p>Private idea details, in-app messaging, and the project workspace are now unlocked.</p><p><a href="${escapeHtml(link)}">Open project workspace</a></p></div>`
      : `<div style="font-family: sans-serif; line-height: 1.6; color: #1c1917;"><p>Hi ${escapeHtml(params.requesterName)},</p><p>Thank you for reaching out about <strong>${escapeHtml(params.ideaTitle)}</strong>. The project lead declined this request.</p><p><a href="${escapeHtml(link)}">Browse other open ideas</a></p></div>`;

  return sendEmailSafely({ to: params.requesterEmail, subject, html, text });
}
