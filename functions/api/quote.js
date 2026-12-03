/**
 * Cloudflare Pages Functions entrypoint for /api/quote.
 * Uses ONLY standard Web Platform APIs — ZERO node:* imports and ZERO Buffer usage.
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

function jsonResponse(status, body, env, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildHeaders(env, {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    }),
  });
}

export async function onRequestOptions(context) {
  const env = context?.env || {};
  return new Response(null, {
    status: 204,
    headers: buildHeaders(env),
  });
}

export async function onRequestGet(context) {
  const env = context?.env || {};
  return jsonResponse(
    200,
    {
      ok: true,
      service: 'uprightfence-quote-api',
      configuredProviders: getConfiguredProviders(env),
    },
    env,
  );
}

export async function onRequestPost(context) {
  const env = context?.env || {};
  const request = context?.request;

  const contentLength = request?.headers?.get?.('content-length');
  if (contentLength !== null && contentLength !== undefined) {
    const parsedLen = Number(contentLength);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_BODY_BYTES) {
      return jsonResponse(
        413,
        { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' },
        env,
      );
    }
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse(
      400,
      { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      env,
    );
  }

  if (textEncoder.encode(rawText).byteLength > MAX_BODY_BYTES) {
    return jsonResponse(
      413,
      { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' },
      env,
    );
  }

  if (!rawText.trim()) {
    return jsonResponse(
      400,
      { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      env,
    );
  }

  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return jsonResponse(
      400,
      { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      env,
    );
  }

  const rawForwarded = request?.headers?.get?.('x-forwarded-for') || '';
  const clientIp =
    (request?.headers?.get?.('cf-connecting-ip') || rawForwarded.split(',')[0] || '').trim() || undefined;
  const result = await handleQuoteRequest(payload, env, { clientIp });
  return jsonResponse(result.status, result.body, env, result.headers || {});
}

export async function onRequest(context) {
  const env = context?.env || {};
  return jsonResponse(
    405,
    { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
    env,
    { Allow: 'GET, POST, OPTIONS' },
  );
}
