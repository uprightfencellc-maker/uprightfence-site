/**
 * Jobber CRM adapter supporting both Direct GraphQL API and Webhook Bridge mode.
 * Zero external dependencies — Web Platform APIs only (Node 22 & Cloudflare Workers compatible).
 */

const DEFAULT_GRAPHQL_URL = 'https://api.getjobber.com/api/graphql';
export const JOBBER_GRAPHQL_VERSION = '2025-04-16';

const CLIENT_CREATE_MUTATION = `
mutation ClientCreate($input: ClientCreateInput!) {
  clientCreate(input: $input) {
    client {
      id
    }
    userErrors {
      message
      path
    }
  }
}
`.trim();

const REQUEST_CREATE_MUTATION = `
mutation RequestCreate($input: RequestCreateInput!) {
  requestCreate(input: $input) {
    request {
      id
    }
    userErrors {
      message
      path
    }
  }
}
`.trim();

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

function buildRequestDetails(leadId, lead) {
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

async function executeGraphql({ endpoint, token, query, variables, signal, fetchImpl }) {
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-JOBBER-GRAPHQL-VERSION': JOBBER_GRAPHQL_VERSION,
    },
    body: JSON.stringify({ query, variables }),
    signal,
  });

  const { json } = await readJsonSafe(response);
  if (!response.ok) {
    const err = new Error(json?.errors?.[0]?.message || json?.message || `Jobber GraphQL HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }

  if (Array.isArray(json?.errors) && json.errors.length > 0) {
    const message = json.errors.map((e) => e?.message || 'GraphQL error').join('; ');
    const err = new Error(`Jobber GraphQL error: ${message}`);
    err.status = response.status;
    throw err;
  }

  return { response, json };
}

async function sendDirectGraphql(context, env, { signal, fetchImpl }) {
  const { leadId, lead } = context;
  const endpoint = assertHttpUrl(
    hasValue(env.JOBBER_GRAPHQL_URL) ? env.JOBBER_GRAPHQL_URL.trim() : DEFAULT_GRAPHQL_URL,
    'Jobber GraphQL',
  );
  const token = env.JOBBER_ACCESS_TOKEN.trim();
  const { firstName, lastName } = splitName(lead.name);

  // Step 1: Create Client
  const clientInput = {
    firstName,
    lastName,
    ...(lead.company ? { companyName: lead.company } : {}),
    emails: [{ description: 'MAIN', primary: true, address: lead.email }],
    phones: [{ description: 'MAIN', primary: true, number: lead.phone }],
  };

  const step1 = await executeGraphql({
    endpoint,
    token,
    query: CLIENT_CREATE_MUTATION,
    variables: { input: clientInput },
    signal,
    fetchImpl,
  });

  const clientPayload = step1.json?.data?.clientCreate;
  if (Array.isArray(clientPayload?.userErrors) && clientPayload.userErrors.length > 0) {
    const msg = clientPayload.userErrors.map((e) => e?.message || 'User error').join('; ');
    const err = new Error(`Jobber clientCreate userError: ${msg}`);
    err.status = 422;
    throw err;
  }

  const clientId = clientPayload?.client?.id;
  if (!clientId) {
    const err = new Error('Jobber clientCreate did not return a client id.');
    err.status = 502;
    throw err;
  }

  // Step 2: Create Request linked to the new Client
  const title = `Fence Estimate — ${lead.material} (${lead.city}) [${leadId}]`;
  const details = buildRequestDetails(leadId, lead);

  const step2 = await executeGraphql({
    endpoint,
    token,
    query: REQUEST_CREATE_MUTATION,
    variables: {
      input: {
        clientId: String(clientId),
        title,
        details,
      },
    },
    signal,
    fetchImpl,
  });

  const requestPayload = step2.json?.data?.requestCreate;
  if (Array.isArray(requestPayload?.userErrors) && requestPayload.userErrors.length > 0) {
    const msg = requestPayload.userErrors.map((e) => e?.message || 'User error').join('; ');
    const err = new Error(`Jobber requestCreate userError: ${msg}`);
    err.status = 422;
    throw err;
  }

  const requestId = requestPayload?.request?.id;
  if (!requestId) {
    const err = new Error('Jobber requestCreate did not return a request id.');
    err.status = 502;
    throw err;
  }

  return {
    ok: true,
    status: step2.response.status,
    mode: 'graphql',
    externalId: String(requestId),
  };
}

async function sendWebhookBridge(context, env, { signal, fetchImpl }) {
  const { leadId, submittedAt, lead } = context;
  const endpoint = assertHttpUrl(env.JOBBER_WEBHOOK_URL.trim(), 'Jobber webhook');
  const { firstName, lastName } = splitName(lead.name);

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (hasValue(env.JOBBER_WEBHOOK_SECRET)) {
    headers['X-Webhook-Secret'] = env.JOBBER_WEBHOOK_SECRET.trim();
  }

  const title = `Fence Estimate — ${lead.material} (${lead.city}) [${leadId}]`;
  const details = buildRequestDetails(leadId, lead);

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event: 'jobber.request.created',
      provider: 'jobber',
      leadId,
      submittedAt,
      client: {
        name: lead.name,
        firstName,
        lastName,
        companyName: lead.company,
        email: lead.email,
        phone: lead.phone,
        city: lead.city,
      },
      request: {
        title,
        details,
        material: lead.material,
        timeline: lead.timeline,
        leadType: lead.leadType,
        estimator: lead.estimator,
      },
      source: lead.source,
    }),
    signal,
  });

  const { json } = await readJsonSafe(response);
  if (!response.ok) {
    const err = new Error(json?.message || json?.error || `Jobber webhook HTTP ${response.status}`);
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
 * Send a validated lead to Jobber (GraphQL takes precedence over webhook bridge).
 * @param {{ leadId: string, submittedAt: string, lead: Record<string, any> }} context
 * @param {Record<string, string | undefined>} env
 * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch }} [options]
 */
export async function send(context, env = {}, options = {}) {
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  if (hasValue(env?.JOBBER_ACCESS_TOKEN)) {
    return sendDirectGraphql(context, env, { signal: options.signal, fetchImpl });
  }
  if (hasValue(env?.JOBBER_WEBHOOK_URL)) {
    return sendWebhookBridge(context, env, { signal: options.signal, fetchImpl });
  }
  throw new Error('Jobber is not configured (missing JOBBER_ACCESS_TOKEN or JOBBER_WEBHOOK_URL).');
}
