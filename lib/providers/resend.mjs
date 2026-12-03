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

function formatMapSummaryRow(mapSummary) {
  if (!mapSummary || typeof mapSummary !== 'object') return null;
  const parts = [];
  if (typeof mapSummary.measuredFeet === 'number') parts.push(`${mapSummary.measuredFeet} linear ft drawn`);
  if (typeof mapSummary.segments === 'number') {
    parts.push(`${mapSummary.segments} segment${mapSummary.segments === 1 ? '' : 's'}`);
  }
  if (mapSummary.closedLoop) parts.push('closed loop');
  const label = parts.join(', ') || 'Satellite pin';
  if (typeof mapSummary.mapUrl === 'string' && mapSummary.mapUrl) {
    return {
      html: `${escapeHtml(label)} — <a href="${escapeHtml(mapSummary.mapUrl)}" style="color:#B66632;">Open Satellite View</a>`,
      text: `${label} (${mapSummary.mapUrl})`,
    };
  }
  return { html: escapeHtml(label), text: label };
}

function formatPhotosRow(photos) {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  const htmlItems = photos.map((p, idx) => {
    const label = escapeHtml(p.filename || `Photo ${idx + 1}`);
    const size = typeof p.sizeKb === 'number' ? ` (${p.sizeKb} KB)` : '';
    if (p.url) {
      return `<a href="${escapeHtml(p.url)}" style="color:#B66632;">${label}</a>${size}`;
    }
    if (p.key) {
      return `${label}${size} [R2: ${escapeHtml(p.key)}]`;
    }
    return `${label}${size} (customer has photo ready)`;
  });
  const textItems = photos.map((p, idx) => {
    const label = p.filename || `Photo ${idx + 1}`;
    const target = p.url || p.key || 'customer has photo ready';
    return `${label}: ${target}`;
  });
  return {
    html: htmlItems.join('<br>'),
    text: textItems.join('; '),
  };
}

function buildHtmlEmail({ leadId, submittedAt, lead, estimatorSummary }) {
  const mapRow = formatMapSummaryRow(lead.estimator?.mapSummary);
  const photosRow = formatPhotosRow(lead.photos);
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
    ...(mapRow ? [['Satellite Map Measure', mapRow.html]] : []),
    ...(photosRow ? [['Yard / Survey Photos', photosRow.html]] : []),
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
  const mapRow = formatMapSummaryRow(lead.estimator?.mapSummary);
  const photosRow = formatPhotosRow(lead.photos);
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
  if (mapRow) lines.push(`Satellite Map Measure: ${mapRow.text}`);
  if (photosRow) lines.push(`Yard / Survey Photos: ${photosRow.text}`);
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

const MATERIAL_LABELS = Object.freeze({
  cedar: 'Wood / Western Red Cedar',
  vinyl: 'Vinyl Privacy Fence',
  aluminum: 'Ornamental Aluminum / Pool Fence',
  chainlink: 'Chain-Link Fence',
  commercial: 'Commercial Perimeter / Automatic Gate',
});

const TIMELINE_LABELS = Object.freeze({
  asap: 'As soon as possible',
  '30days': 'Within 30 days',
  '60days': '1–3 months (planning / HOA)',
  bid: 'Commercial bid / spec review',
});

function isTruthyFlag(value) {
  if (typeof value !== 'string') return false;
  const norm = value.trim().toLowerCase();
  return norm === 'true' || norm === '1' || norm === 'yes' || norm === 'on';
}

function formatMaterialLabel(key) {
  return Object.hasOwn(MATERIAL_LABELS, key) ? MATERIAL_LABELS[key] : String(key || 'Fence System');
}

function formatTimelineLabel(key) {
  return Object.hasOwn(TIMELINE_LABELS, key) ? TIMELINE_LABELS[key] : String(key || '');
}

function buildCustomerReceiptHtml({ leadId, lead, estimatorSummary }) {
  const projectLabel = lead.leadType === 'commercial' ? 'Commercial Bid / Site Walk' : 'Free On-Site Fence Estimate';
  const rows = [
    ['Reference ID', escapeHtml(leadId)],
    ['Request Type', escapeHtml(projectLabel)],
    ['City / Area', escapeHtml(lead.city)],
    ['Fence System', escapeHtml(formatMaterialLabel(lead.material))],
    ['Target Timeframe', escapeHtml(formatTimelineLabel(lead.timeline))],
    ...(estimatorSummary ? [['Estimator Specs', escapeHtml(estimatorSummary)]] : []),
  ];

  const rowsHtml = rows
    .map(
      ([label, val]) =>
        `<tr><th align="left" style="padding:8px 12px;border-bottom:1px solid #e2e8f0;background:#f8fafc;color:#1e293b;width:165px;vertical-align:top;">${label}</th><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${val}</td></tr>`,
    )
    .join('');

  return [
    '<!doctype html>',
    '<html lang="en"><body style="font-family:Inter,Arial,sans-serif;color:#0f172a;margin:0;padding:24px;background:#f1f5f9;">',
    '<div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">',
    '<div style="background:#1A2329;color:#ffffff;padding:20px 24px;border-bottom:4px solid #B66632;">',
    '<h1 style="margin:0;font-size:19px;">We Received Your Upright Fence Request</h1>',
    `<p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Reference ID: ${escapeHtml(leadId)}</p>`,
    '</div>',
    '<div style="padding:20px 24px;font-size:14px;line-height:1.6;">',
    `<p style="margin:0 0 12px;">Hi ${escapeHtml(lead.name)},</p>`,
    '<p style="margin:0 0 16px;">Thank you for contacting <strong>Upright Fence LLC</strong> in Dayton, Ohio. Our local team has received your project details and will reach out within <strong>1 business day</strong> to confirm your free on-site measurement.</p>',
    `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:0 0 18px;">${rowsHtml}</table>`,
    '<p style="margin:0 0 8px;"><strong>Need to add gate specs, a lot survey, or call us right away?</strong></p>',
    '<p style="margin:0;color:#334155;">Reply directly to this email or call/text <strong>(937) 802-4080</strong>.<br>Upright Fence LLC · 4231 Old Troy Pike, Dayton, OH 45404 · uprightfence.com</p>',
    '</div>',
    '</div>',
    '</body></html>',
  ].join('');
}

function buildCustomerReceiptText({ leadId, lead, estimatorSummary }) {
  const projectLabel = lead.leadType === 'commercial' ? 'Commercial Bid / Site Walk' : 'Free On-Site Fence Estimate';
  const lines = [
    `Hi ${lead.name},`,
    '',
    'Thank you for contacting Upright Fence LLC in Dayton, Ohio.',
    'We received your project details and our local team will reach out within 1 business day to schedule your free on-site measurement.',
    '',
    `Reference ID: ${leadId}`,
    `Request Type: ${projectLabel}`,
    `City / Area: ${lead.city}`,
    `Fence System: ${formatMaterialLabel(lead.material)}`,
    `Target Timeframe: ${formatTimelineLabel(lead.timeline)}`,
  ];
  if (estimatorSummary) lines.push(`Estimator Specs: ${estimatorSummary}`);
  lines.push(
    '',
    'Need immediate help or want to share yard photos / a survey?',
    'Reply directly to this email or call/text (937) 802-4080.',
    'Upright Fence LLC · 4231 Old Troy Pike, Dayton, OH 45404 · https://uprightfence.com',
  );
  return lines.join('\n');
}

/**
 * Send a validated lead via Resend Emails API (plus optional customer confirmation receipt).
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

  const authHeaders = {
    Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: authHeaders,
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

  let customerReceipt;
  if (isTruthyFlag(env?.RESEND_SEND_CUSTOMER_RECEIPT) && hasValue(lead.email)) {
    const replyToOwner = Array.isArray(to) ? to[0] : to;
    const receiptPayload = {
      from,
      to: lead.email,
      reply_to: replyToOwner,
      subject: `We received your Upright Fence estimate request (${leadId})`,
      html: buildCustomerReceiptHtml({ leadId, lead, estimatorSummary }),
      text: buildCustomerReceiptText({ leadId, lead, estimatorSummary }),
    };
    try {
      const receiptRes = await fetchImpl(endpoint, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(receiptPayload),
        signal: options.signal,
      });
      const receiptParsed = await readJsonSafe(receiptRes);
      customerReceipt = receiptRes.ok
        ? {
            sent: true,
            ...(receiptParsed.json?.id ? { externalId: String(receiptParsed.json.id) } : {}),
          }
        : { sent: false };
    } catch {
      customerReceipt = { sent: false };
    }
  }

  return {
    ok: true,
    status: response.status,
    ...(json?.id ? { externalId: String(json.id) } : {}),
    ...(customerReceipt ? { customerReceipt } : {}),
  };
}
