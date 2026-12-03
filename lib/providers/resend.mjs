/**
 * Resend transactional email delivery adapter.
 * Zero external dependencies — Web Platform APIs only (Node 22 & Cloudflare Workers compatible).
 */

const DEFAULT_BASE_URL = 'https://api.resend.com';
const DEFAULT_FROM_EMAIL = 'Upright Fence Website <estimates@uprightfence.com>';
const DEFAULT_TO_EMAIL = 'estimates@uprightfence.com';

const HTML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

/**
 * Strictly escape HTML special characters (&, <, >, ", ').
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

function hasValue(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function assertHttpUrl(urlString, label) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error(`Invalid ${label} URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol for ${label} URL.`);
  }
  return parsed.toString();
}

async function readJsonSafe(response) {
  const rawText = await response.text();
  if (!rawText) return { rawText: '', json: null };
  try {
    return { rawText, json: JSON.parse(rawText) };
  } catch {
    return { rawText, json: null };
  }
}

function formatEstimatorSummary(estimator) {
  if (!estimator || typeof estimator !== 'object') return '';
  const parts = [];
  if (typeof estimator.feet === 'number') parts.push(`${estimator.feet} linear ft`);
  if (typeof estimator.height === 'number') parts.push(`${estimator.height}' height`);
  if (typeof estimator.walkGates === 'number') {
    parts.push(`${estimator.walkGates} walk gate${estimator.walkGates === 1 ? '' : 's'}`);
  }
  if (typeof estimator.driveGates === 'number') {
    parts.push(`${estimator.driveGates} drive gate${estimator.driveGates === 1 ? '' : 's'}`);
  }
  if (typeof estimator.tearOut === 'boolean') {
    parts.push(`tear-out: ${estimator.tearOut ? 'Yes' : 'No'}`);
  }
  if (typeof estimator.range === 'string' && estimator.range) {
    parts.push(`ballpark: ${estimator.range}`);
  }
  return parts.join(', ');
}

function parseRecipients(raw) {
  const list = String(raw || DEFAULT_TO_EMAIL)
    .split(',')
    .map((addr) => addr.trim())
    .filter(Boolean);
  if (list.length === 0) return DEFAULT_TO_EMAIL;
  return list.length === 1 ? list[0] : list;
}

function buildHtmlEmail({ leadId, submittedAt, lead, estimatorSummary }) {
  const rows = [
    ['Lead ID', escapeHtml(leadId)],
    ['Submitted', escapeHtml(submittedAt)],
    ['Inquiry Type', escapeHtml(lead.leadType)],
    ['Name', escapeHtml(lead.name)],
    ['Phone', escapeHtml(lead.phone)],
    ['Email', escapeHtml(lead.email)],
    ['City / Area', escapeHtml(lead.city)],
    ...(lead.company ? [['Company', escapeHtml(lead.company)]] : []),
    ['Fence Material', escapeHtml(lead.material)],
    ['Timeline', escapeHtml(lead.timeline)],
    ...(estimatorSummary ? [['Estimator Summary', escapeHtml(estimatorSummary)]] : []),
    ...(lead.notes ? [['Notes', escapeHtml(lead.notes).replace(/\n/g, '<br>')]] : []),
    ...(lead.source?.pageUrl ? [['Source Page', escapeHtml(lead.source.pageUrl)]] : []),
    ...(lead.source?.referrer ? [['Referrer', escapeHtml(lead.source.referrer)]] : []),
  ];

  const rowsHtml = rows
    .map(
      ([label, val]) =>
        `<tr><th align="left" style="padding:8px 12px;border-bottom:1px solid #e2e8f0;background:#f8fafc;color:#1e293b;width:180px;vertical-align:top;">${label}</th><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${val}</td></tr>`,
    )
    .join('');

  return [
    '<!doctype html>',
    '<html lang="en"><body style="font-family:Inter,Arial,sans-serif;color:#0f172a;margin:0;padding:24px;background:#f1f5f9;">',
    '<div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">',
    '<div style="background:#1e293b;color:#ffffff;padding:18px 24px;">',
    `<h1 style="margin:0;font-size:18px;">New Upright Fence ${lead.leadType === 'commercial' ? 'Commercial Bid' : 'Estimate'} Request</h1>`,
    `<p style="margin:4px 0 0;font-size:13px;color:#cbd5e1;">Lead ID: ${escapeHtml(leadId)}</p>`,
    '</div>',
    '<div style="padding:16px 24px;">',
    `<table style="width:100%;border-collapse:collapse;font-size:14px;">${rowsHtml}</table>`,
    '</div>',
    '</div>',
    '</body></html>',
  ].join('');
}

function buildTextEmail({ leadId, submittedAt, lead, estimatorSummary }) {
  const lines = [
    `New Upright Fence ${lead.leadType === 'commercial' ? 'Commercial Bid' : 'Estimate'} Request`,
    '============================================================',
    `Lead ID: ${leadId}`,
    `Submitted: ${submittedAt}`,
    `Inquiry Type: ${lead.leadType}`,
    `Name: ${lead.name}`,
    `Phone: ${lead.phone}`,
    `Email: ${lead.email}`,
    `City / Area: ${lead.city}`,
  ];
  if (lead.company) lines.push(`Company: ${lead.company}`);
  lines.push(`Fence Material: ${lead.material}`);
  lines.push(`Timeline: ${lead.timeline}`);
  if (estimatorSummary) lines.push(`Estimator Summary: ${estimatorSummary}`);
  if (lead.notes) {
    lines.push('');
    lines.push('Notes:');
    lines.push(lead.notes);
  }
  if (lead.source?.pageUrl) {
    lines.push('');
    lines.push(`Source Page: ${lead.source.pageUrl}`);
  }
  return lines.join('\n');
}

/**
 * Send a validated lead via Resend Emails API.
 * @param {{ leadId: string, submittedAt: string, lead: Record<string, any> }} context
 * @param {Record<string, string | undefined>} env
 * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch }} [options]
 */
export async function send(context, env = {}, options = {}) {
  if (!hasValue(env?.RESEND_API_KEY)) {
    throw new Error('Resend is not configured (missing RESEND_API_KEY).');
  }

  const { leadId, submittedAt, lead } = context;
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  const rawBaseUrl = hasValue(env?.RESEND_BASE_URL) ? env.RESEND_BASE_URL.trim() : DEFAULT_BASE_URL;
  const baseUrl = assertHttpUrl(rawBaseUrl, 'Resend base').replace(/\/+$/, '');
  const endpoint = assertHttpUrl(`${baseUrl}/emails`, 'Resend');
  const estimatorSummary = formatEstimatorSummary(lead.estimator);

  const from = hasValue(env?.RESEND_FROM_EMAIL) ? env.RESEND_FROM_EMAIL.trim() : DEFAULT_FROM_EMAIL;
  const to = parseRecipients(hasValue(env?.RESEND_TO_EMAIL) ? env.RESEND_TO_EMAIL.trim() : DEFAULT_TO_EMAIL);
  const label = lead.leadType === 'commercial' ? 'Commercial Bid' : 'Estimate';
  const subject = `[Upright Fence ${label}] ${lead.name} — ${lead.city} (${leadId})`;

  const payload = {
    from,
    to,
    reply_to: lead.email,
    subject,
    html: buildHtmlEmail({ leadId, submittedAt, lead, estimatorSummary }),
    text: buildTextEmail({ leadId, submittedAt, lead, estimatorSummary }),
  };

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal: options.signal,
  });

  const { rawText, json } = await readJsonSafe(response);
  if (!response.ok) {
    const details = json?.message || json?.error?.message || json?.name || `Resend HTTP ${response.status}`;
    const err = new Error(details);
    err.status = response.status;
    throw err;
  }
  if (response.status !== 204 && rawText.trim().length > 0 && (!json || typeof json !== 'object' || Array.isArray(json))) {
    const err = new Error('Resend returned a non-JSON response.');
    err.status = 502;
    throw err;
  }

  return {
    ok: true,
    status: response.status,
    ...(json?.id ? { externalId: String(json.id) } : {}),
  };
}
