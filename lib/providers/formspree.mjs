/**
 * Formspree HTTP lead delivery adapter.
 * Zero external dependencies — Web Platform APIs only (Node 22 & Cloudflare Workers compatible).
 */

const DEFAULT_BASE_URL = 'https://formspree.io';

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

function resolveEndpoint(env) {
  if (hasValue(env?.FORMSPREE_ENDPOINT)) {
    return assertHttpUrl(env.FORMSPREE_ENDPOINT.trim(), 'Formspree endpoint');
  }
  if (!hasValue(env?.FORMSPREE_FORM_ID)) {
    throw new Error('Formspree is not configured (missing FORMSPREE_ENDPOINT or FORMSPREE_FORM_ID).');
  }
  const rawBaseUrl = hasValue(env?.FORMSPREE_BASE_URL) ? env.FORMSPREE_BASE_URL.trim() : DEFAULT_BASE_URL;
  const baseUrl = assertHttpUrl(rawBaseUrl, 'Formspree base').replace(/\/+$/, '');
  const formId = encodeURIComponent(env.FORMSPREE_FORM_ID.trim());
  return assertHttpUrl(`${baseUrl}/f/${formId}`, 'Formspree');
}

/**
 * Send a validated lead to Formspree.
 * @param {{ leadId: string, submittedAt: string, lead: Record<string, any> }} context
 * @param {Record<string, string | undefined>} env
 * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch }} [options]
 */
export async function send(context, env = {}, options = {}) {
  const { leadId, submittedAt, lead } = context;
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  const endpoint = resolveEndpoint(env);
  const estimatorSummary = formatEstimatorSummary(lead.estimator);

  const label = lead.leadType === 'commercial' ? 'Commercial Bid' : 'Residential';
  const body = {
    _subject: `[Upright Fence ${label}] ${lead.material} — ${lead.city} (${leadId})`,
    _replyto: lead.email,
    leadId,
    submittedAt,
    leadType: lead.leadType,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    city: lead.city,
    company: lead.company,
    material: lead.material,
    timeline: lead.timeline,
    notes: lead.notes,
    estimatorSummary,
    estimator: lead.estimator,
    source: lead.source,
  };

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  const { rawText, json } = await readJsonSafe(response);
  if (!response.ok) {
    const details = Array.isArray(json?.errors)
      ? json.errors.map((item) => item?.message || String(item)).filter(Boolean).join('; ')
      : json?.error || `Formspree HTTP ${response.status}`;
    const err = new Error(details || `Formspree HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  if (response.status !== 204 && rawText.trim().length > 0 && (!json || typeof json !== 'object' || Array.isArray(json))) {
    const err = new Error('Formspree returned a non-JSON response.');
    err.status = 502;
    throw err;
  }

  return {
    ok: true,
    status: response.status,
  };
}
