/**
 * Vercel Serverless Function entrypoint for /api/quote (and optional /api/health GET rewrite).
 */

import { getConfiguredProviders, handleQuoteRequest } from '../lib/quote-handler.mjs';

const MAX_BODY_BYTES = 65_536;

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

function sendJson(res, status, body, env, extraHeaders = {}) {
  const headers = buildHeaders(env, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

function sendEmpty(res, status, env, extraHeaders = {}) {
  const headers = buildHeaders(env, extraHeaders);
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.statusCode = status;
  res.end();
}

async function readStreamLimited(req, maxBytes) {
  const contentLengthHeader = req?.headers?.['content-length'];
  if (contentLengthHeader !== undefined) {
    const parsedLen = Number(contentLengthHeader);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      req.resume?.();
      return { tooLarge: true, text: '' };
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(result);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        req.resume?.();
        finish(null, { tooLarge: true, text: '' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      finish(null, { tooLarge: false, text: Buffer.concat(chunks).toString('utf8') });
    });

    req.on('error', (err) => {
      finish(err);
    });
  });
}

async function parsePostBody(req) {
  let rawBody;
  try {
    rawBody = req?.body;
  } catch {
    return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
  }

  if (typeof rawBody === 'string') {
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return { errorStatus: 413, errorBody: { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' } };
    }
    if (!rawBody.trim()) {
      return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
    }
    try {
      return { payload: JSON.parse(rawBody) };
    } catch {
      return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
    }
  }

  if (Buffer.isBuffer(rawBody) || rawBody instanceof Uint8Array) {
    const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody);
    if (buf.length > MAX_BODY_BYTES) {
      return { errorStatus: 413, errorBody: { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' } };
    }
    const text = buf.toString('utf8');
    if (!text.trim()) {
      return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
    }
    try {
      return { payload: JSON.parse(text) };
    } catch {
      return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
    }
  }

  if (rawBody !== undefined) {
    try {
      const serialized = JSON.stringify(rawBody);
      if (typeof serialized === 'string' && Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
        return { errorStatus: 413, errorBody: { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' } };
      }
    } catch {
      return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
    }
    return { payload: rawBody };
  }

  if (typeof req?.on !== 'function') {
    return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
  }

  let streamResult;
  try {
    streamResult = await readStreamLimited(req, MAX_BODY_BYTES);
  } catch {
    return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
  }
  const { tooLarge, text } = streamResult;
  if (tooLarge) {
    return { errorStatus: 413, errorBody: { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' } };
  }
  if (!text.trim()) {
    return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
  }
  try {
    return { payload: JSON.parse(text) };
  } catch {
    return { errorStatus: 400, errorBody: { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
  }
}

export async function handler(req, res) {
  const env = req?.env || process.env;
  const method = String(req?.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return sendEmpty(res, 204, env);
  }

  if (method === 'GET') {
    return sendJson(
      res,
      200,
      {
        ok: true,
        service: 'uprightfence-quote-api',
        configuredProviders: getConfiguredProviders(env),
      },
      env,
    );
  }

  if (method !== 'POST') {
    return sendJson(
      res,
      405,
      { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
      env,
      { Allow: 'GET, POST, OPTIONS' },
    );
  }

  const parsed = await parsePostBody(req);
  if (parsed.errorStatus) {
    return sendJson(res, parsed.errorStatus, parsed.errorBody, env);
  }

  const rawForwarded = String(req?.headers?.['x-forwarded-for'] || '');
  const clientIp =
    String(req?.headers?.['x-real-ip'] || rawForwarded.split(',')[0] || req?.socket?.remoteAddress || '').trim() ||
    undefined;
  const result = await handleQuoteRequest(parsed.payload, env, { clientIp });
  return sendJson(res, result.status, result.body, env, result.headers || {});
}

export default handler;
