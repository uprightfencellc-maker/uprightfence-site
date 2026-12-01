/**
 * Generic CRM / Zapier / Make HTTP webhook adapter.
 * Zero external dependencies — Web Platform APIs only (Node 22 & Cloudflare Workers compatible).
 */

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

/**
 * Send a validated lead as a structured JSON event to a generic webhook endpoint.
 * @param {{ leadId: string, submittedAt: string, lead: Record<string, any> }} context
 * @param {Record<string, string | undefined>} env
 * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch }} [options]
 */
export async function send(context, env = {}, options = {}) {
  if (!hasValue(env?.CRM_WEBHOOK_URL)) {
    throw new Error('Webhook provider is not configured (missing CRM_WEBHOOK_URL).');
  }

  const { leadId, submittedAt, lead } = context;
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  const endpoint = assertHttpUrl(env.CRM_WEBHOOK_URL.trim(), 'CRM webhook');

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (hasValue(env?.CRM_WEBHOOK_SECRET)) {
    headers['X-Webhook-Secret'] = env.CRM_WEBHOOK_SECRET.trim();
  }

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event: 'lead.created',
      leadId,
      submittedAt,
      business: 'Upright Fence LLC',
      lead,
    }),
    signal: options.signal,
  });

  const { json } = await readJsonSafe(response);
  if (!response.ok) {
    const err = new Error(json?.error || json?.message || `Webhook HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }

  return {
    ok: true,
    status: response.status,
  };
}
