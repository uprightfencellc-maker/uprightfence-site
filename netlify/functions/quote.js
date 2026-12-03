/**
 * Netlify Functions entrypoint supporting BOTH:
 * - v2 Web Fetch API (`export default async function netlifyQuote(request, context)`)
 * - v1 Lambda Event API (`export async function handler(event, context)`)
 */

import { getConfiguredProviders, handleQuoteRequest } from '../../lib/quote-handler.mjs';

const MAX_BODY_BYTES = 65_536;
const textEncoder = new TextEncoder();

function buildHeaders(env, extra = {}) {
  const origin = typeof env?.CORS_ALLOWED_ORIGIN === 'string' && env.CORS_ALLOWED_ORIGIN.trim()
    ? env.CORS_ALLOWED_ORIGIN.trim()
    : '*';
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    ...extra,
  };
}

function buildHealthBody(env) {
  return {
    ok: true,
    service: 'uprightfence-quote-api',
    configuredProviders: getConfiguredProviders(env),
  };
}

function parseRawJson(rawText) {
  if (typeof rawText !== 'string') {
    return {
      errorStatus: 400,
      errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    };
  }
  if (textEncoder.encode(rawText).byteLength > MAX_BODY_BYTES) {
    return {
      errorStatus: 413,
      errorBody: { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' },
    };
  }
  if (!rawText.trim()) {
    return {
      errorStatus: 400,
      errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    };
  }
  try {
    return { payload: JSON.parse(rawText) };
  } catch {
    return {
      errorStatus: 400,
      errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    };
  }
}

/**
 * Netlify Functions v2 (Web Request -> Web Response).
 * @param {Request} request
 * @param {Record<string, any>} [context]
 */
export default async function netlifyQuote(request, context = {}) {
  const env = context?.env || globalThis.Netlify?.env?.toObject?.() || globalThis.process?.env || {};
  const method = String(request?.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildHeaders(env) });
  }

  if (method === 'GET') {
    return new Response(JSON.stringify(buildHealthBody(env)), {
      status: 200,
      headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
    });
  }

  if (method !== 'POST') {
    return new Response(
      JSON.stringify({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' }),
      {
        status: 405,
        headers: buildHeaders(env, {
          'Content-Type': 'application/json; charset=utf-8',
          Allow: 'GET, POST, OPTIONS',
        }),
      },
    );
  }

  const contentLength = request.headers?.get?.('content-length');
  if (contentLength !== null && contentLength !== undefined) {
    const parsedLen = Number(contentLength);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' }),
        {
          status: 413,
          headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
        },
      );
    }
  }

  let rawText;
  try {
    rawText = await request.text();
  } catch {
    return new Response(
      JSON.stringify({ ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' }),
      {
        status: 400,
        headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
      },
    );
  }
  const parsed = parseRawJson(rawText);
  if (parsed.errorStatus) {
    return new Response(JSON.stringify(parsed.errorBody), {
      status: parsed.errorStatus,
      headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
    });
  }

  const rawForwarded = request.headers?.get?.('x-forwarded-for') || '';
  const clientIp =
    (request.headers?.get?.('x-nf-client-connection-ip') || rawForwarded.split(',')[0] || '').trim() || undefined;
  const result = await handleQuoteRequest(parsed.payload, env, { clientIp });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8', ...(result.headers || {}) }),
  });
}

/**
 * Netlify Functions v1 (Lambda event/context -> { statusCode, headers, body }).
 * @param {Record<string, any>} event
 * @param {Record<string, any>} [context]
 */
export async function handler(event, context = {}) {
  const env = context?.env || globalThis.process?.env || {};
  const method = String(event?.httpMethod || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: buildHeaders(env),
      body: '',
    };
  }

  if (method === 'GET') {
    return {
      statusCode: 200,
      headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
      body: JSON.stringify(buildHealthBody(env)),
    };
  }

  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers: buildHeaders(env, {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'GET, POST, OPTIONS',
      }),
      body: JSON.stringify({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' }),
    };
  }

  let rawBody = '';
  if (typeof event?.body === 'string') {
    if (event.isBase64Encoded) {
      const decoded = Buffer.from(event.body, 'base64');
      if (decoded.length > MAX_BODY_BYTES) {
        return {
          statusCode: 413,
          headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
          body: JSON.stringify({ ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' }),
        };
      }
      rawBody = decoded.toString('utf8');
    } else {
      rawBody = event.body;
    }
  }

  const parsed = parseRawJson(rawBody);
  if (parsed.errorStatus) {
    return {
      statusCode: parsed.errorStatus,
      headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8' }),
      body: JSON.stringify(parsed.errorBody),
    };
  }

  const eventHeaders = event?.headers || {};
  const rawV1Fwd = String(eventHeaders['x-forwarded-for'] || eventHeaders['X-Forwarded-For'] || '');
  const clientIp =
    String(
      eventHeaders['x-nf-client-connection-ip'] ||
        eventHeaders['X-Nf-Client-Connection-Ip'] ||
        rawV1Fwd.split(',')[0] ||
        '',
    ).trim() || undefined;
  const result = await handleQuoteRequest(parsed.payload, env, { clientIp });
  return {
    statusCode: result.status,
    headers: buildHeaders(env, { 'Content-Type': 'application/json; charset=utf-8', ...(result.headers || {}) }),
    body: JSON.stringify(result.body),
  };
}
