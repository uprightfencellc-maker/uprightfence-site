/**
 * Housecall Pro CRM adapter supporting both Direct REST API (NO /v1 prefix) and Webhook Bridge mode.
 * Zero external dependencies — Web Platform APIs only (Node 22 & Cloudflare Workers compatible).
 */

const DEFAULT_BASE_URL = 'https://api.housecallpro.com';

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

function splitName(fullName) {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: 'Customer', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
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

function buildLeadNote(leadId, lead) {
  const lines = [
    `Lead ID: ${leadId}`,
    `Inquiry Type: ${lead.leadType}`,
    `Material: ${lead.material}`,
    `Timeline: ${lead.timeline}`,
    `City: ${lead.city}`,
  ];
  if (lead.company) lines.push(`Company: ${lead.company}`);
  const est = formatEstimatorSummary(lead.estimator);
  if (est) lines.push(`Estimator: ${est}`);
  if (lead.notes) lines.push(`Notes: ${lead.notes}`);
  if (lead.source?.pageUrl) lines.push(`Source Page: ${lead.source.pageUrl}`);
  return lines.join('\n');
}

async function sendDirectRest(context, env, { signal, fetchImpl }) {
  const { leadId, lead } = context;
  const rawBaseUrl = hasValue(env.HCP_BASE_URL) ? env.HCP_BASE_URL.trim() : DEFAULT_BASE_URL;
  const baseUrl = assertHttpUrl(rawBaseUrl, 'Housecall Pro base').replace(/\/+$/, '');
  const customersUrl = assertHttpUrl(`${baseUrl}/customers`, 'Housecall Pro customers');
  const leadsUrl = assertHttpUrl(`${baseUrl}/leads`, 'Housecall Pro leads');

  const { firstName, lastName } = splitName(lead.name);
  const headers = {
    Authorization: `Token ${env.HCP_API_KEY.trim()}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const tags = ['website-lead', lead.leadType, lead.material];

  // Step 1: POST /customers (NO /v1 prefix per Housecall Pro API)
  const customerBody = {
    first_name: firstName,
    last_name: lastName,
    email: lead.email,
    mobile_number: lead.phone,
    ...(lead.company ? { company: lead.company } : {}),
    lead_source: 'uprightfence.com',
    addresses: [{ city: lead.city, state: 'OH' }],
    tags,
  };

  const res1 = await fetchImpl(customersUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(customerBody),
    signal,
  });

  const { json: json1 } = await readJsonSafe(res1);
  if (!res1.ok) {
    const err = new Error(json1?.error || json1?.message || `Housecall Pro customers HTTP ${res1.status}`);
    err.status = res1.status;
    throw err;
  }

  const customerId = json1?.id || json1?.customer?.id;
  if (!customerId) {
    const err = new Error('Housecall Pro did not return a customer id.');
    err.status = 502;
    throw err;
  }

  // Step 2: POST /leads (NO /v1 prefix per Housecall Pro API)
  const leadBody = {
    customer_id: String(customerId),
    lead_source: 'uprightfence.com',
    note: buildLeadNote(leadId, lead),
    tags,
    address: { city: lead.city, state: 'OH' },
  };

  const res2 = await fetchImpl(leadsUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(leadBody),
    signal,
  });

  const { rawText: rawText2, json: json2 } = await readJsonSafe(res2);
  if (!res2.ok) {
    const err = new Error(json2?.error || json2?.message || `Housecall Pro leads HTTP ${res2.status}`);
    err.status = res2.status;
    throw err;
  }
  if (res2.status !== 204 && rawText2.trim().length > 0 && (!json2 || typeof json2 !== 'object' || Array.isArray(json2))) {
    const err = new Error('Housecall Pro leads returned a non-JSON response.');
    err.status = 502;
    throw err;
  }

  return {
    ok: true,
    status: res2.status,
    mode: 'rest',
    externalId: String(json2?.id || json2?.lead?.id || customerId),
  };
}

async function sendWebhookBridge(context, env, { signal, fetchImpl }) {
  const { leadId, submittedAt, lead } = context;
  const endpoint = assertHttpUrl(env.HCP_WEBHOOK_URL.trim(), 'Housecall Pro webhook');
  const { firstName, lastName } = splitName(lead.name);

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (hasValue(env.HCP_WEBHOOK_SECRET)) {
    headers['X-Webhook-Secret'] = env.HCP_WEBHOOK_SECRET.trim();
  }

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event: 'housecallpro.lead.created',
      provider: 'housecallpro',
      leadId,
      submittedAt,
      customer: {
        name: lead.name,
        first_name: firstName,
        last_name: lastName,
        email: lead.email,
        mobile_number: lead.phone,
        company: lead.company,
        city: lead.city,
      },
      lead: {
        lead_source: 'uprightfence.com',
        material: lead.material,
        timeline: lead.timeline,
        leadType: lead.leadType,
        note: buildLeadNote(leadId, lead),
        estimator: lead.estimator,
      },
      source: lead.source,
    }),
    signal,
  });

  const { json } = await readJsonSafe(response);
  if (!response.ok) {
    const err = new Error(json?.error || json?.message || `Housecall Pro webhook HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }

  return {
    ok: true,
    status: response.status,
    mode: 'webhook',
  };
}

/**
 * Send a validated lead to Housecall Pro (Direct REST takes precedence over webhook bridge).
 * @param {{ leadId: string, submittedAt: string, lead: Record<string, any> }} context
 * @param {Record<string, string | undefined>} env
 * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch }} [options]
 */
export async function send(context, env = {}, options = {}) {
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  if (hasValue(env?.HCP_API_KEY)) {
    return sendDirectRest(context, env, { signal: options.signal, fetchImpl });
  }
  if (hasValue(env?.HCP_WEBHOOK_URL)) {
    return sendWebhookBridge(context, env, { signal: options.signal, fetchImpl });
  }
  throw new Error('Housecall Pro is not configured (missing HCP_API_KEY or HCP_WEBHOOK_URL).');
}
