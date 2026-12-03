/**
 * Local full-stack static + CRM API development and test server (Node 22, zero dependencies).
 * Serves static site assets with 6-layer path traversal & secret protection plus /api/health and /api/quote.
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfiguredProviders, handleQuoteRequest } from '../lib/quote-handler.mjs';
import { handleCmsAuthStart, handleCmsAuthCallback } from '../lib/cms-oauth.mjs';
import { handlePhotoOptions, handlePhotoUpload, MAX_PHOTO_BYTES } from '../lib/photo-upload.mjs';

const DEFAULT_MAX_BODY_BYTES = 65_536;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
});

const BLOCKED_TOP_LEVEL = new Set([
  'lib',
  'server',
  'scripts',
  'src',
  'tests',
  'api',
  'netlify',
  'functions',
  'package.json',
  'package-lock.json',
  'node_modules',
]);

function getCorsOrigin(env) {
  return typeof env?.CORS_ALLOWED_ORIGIN === 'string' && env.CORS_ALLOWED_ORIGIN.trim()
    ? env.CORS_ALLOWED_ORIGIN.trim()
    : '*';
}

function sendJson(res, status, body, env, extraHeaders = {}, isHead = false) {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.length),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': getCorsOrigin(env),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    ...extraHeaders,
  });
  res.end(isHead ? undefined : payload);
}

function sendEmpty(res, status, env, extraHeaders = {}) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': getCorsOrigin(env),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    ...extraHeaders,
  });
  res.end();
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}, isHead = false) {
  const payload = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': String(payload.length),
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(isHead ? undefined : payload);
}

function readJsonBody(req, maxBytes) {
  const contentLength = req.headers['content-length'];
  if (contentLength !== undefined) {
    const parsedLen = Number(contentLength);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      req.resume();
      return Promise.resolve({ tooLarge: true, rawText: '' });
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
        req.resume();
        finish(null, { tooLarge: true, rawText: '' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      finish(null, { tooLarge: false, rawText: Buffer.concat(chunks).toString('utf8') });
    });

    req.on('error', (err) => {
      finish(err);
    });
  });
}

function parseRawRequestTarget(rawUrl) {
  const input = typeof rawUrl === 'string' && rawUrl.length > 0 ? rawUrl : '/';
  const hashIdx = input.indexOf('#');
  const withoutHash = hashIdx === -1 ? input : input.slice(0, hashIdx);
  const queryIdx = withoutHash.indexOf('?');
  const rawPathname = queryIdx === -1 ? withoutHash : withoutHash.slice(0, queryIdx);
  const rawQuery = queryIdx === -1 ? '' : withoutHash.slice(queryIdx);
  return { rawPathname, rawQuery };
}

/**
 * Validate raw and decoded path BEFORE any URL normalization.
 * Returns { ok: true, decodedPath } or { ok: false, status, message }.
 */
function inspectRequestPath(rawPathname, rawQuery = '') {
  // Layer 1: Must be an origin-form path and free of raw null bytes or control chars
  if (!rawPathname.startsWith('/')) {
    return { ok: false, status: 400, message: 'Bad Request' };
  }
  if (
    rawPathname.includes('\0') ||
    /%00/i.test(rawPathname) ||
    /[\u0000-\u001F\u007F]/.test(rawPathname) ||
    /[\u0000-\u001F\u007F]/.test(rawQuery)
  ) {
    return { ok: false, status: 400, message: 'Bad Request' };
  }

  // Layer 2: Reject raw or percent-encoded traversal sequences & backslashes before URL normalization
  if (
    rawPathname.includes('\\') ||
    /%2e/i.test(rawPathname) ||
    /%2f/i.test(rawPathname) ||
    /%5c/i.test(rawPathname)
  ) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }
  const rawSegments = rawPathname.split('/');
  if (rawSegments.some((seg) => seg === '..' || seg === '.')) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  // Layer 3: Strict percent-decoding
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPathname);
  } catch {
    return { ok: false, status: 400, message: 'Bad Request' };
  }

  // Layer 4: Re-check decoded path for null bytes, backslashes, traversal, or double-encoded traversal
  if (decodedPath.includes('\0') || /[\u0000-\u001F\u007F]/.test(decodedPath)) {
    return { ok: false, status: 400, message: 'Bad Request' };
  }
  if (
    decodedPath.includes('\\') ||
    /%2e|%2f|%5c|%00/i.test(decodedPath) ||
    decodedPath.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  return { ok: true, decodedPath };
}

function isAllowedResolvedPath(realTarget, realRoot, realRootWithSep, allowRoot = false) {
  if (allowRoot && realTarget === realRoot) {
    return true;
  }
  if (!realTarget.startsWith(realRootWithSep)) {
    return false;
  }
  const relSegments = path.relative(realRoot, realTarget).split(path.sep).filter(Boolean);
  if (relSegments.some((seg) => seg.startsWith('.'))) {
    return false;
  }
  if (relSegments.length > 0 && BLOCKED_TOP_LEVEL.has(relSegments[0].toLowerCase())) {
    return false;
  }
  if (relSegments.length >= 2 && relSegments[0].toLowerCase() === 'assets' && relSegments[1].toLowerCase() === 'source') {
    return false;
  }
  return true;
}

export function parsePort(rawPort, fallback = DEFAULT_PORT) {
  if (typeof rawPort !== 'string' || rawPort.trim() === '') {
    return fallback;
  }
  const parsed = Number(rawPort.trim());
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : fallback;
}

async function serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead) {
  const custom404 = path.join(resolvedRoot, '404.html');
  try {
    const stat = await fs.stat(custom404);
    if (stat.isFile()) {
      const real404 = await fs.realpath(custom404);
      if (isAllowedResolvedPath(real404, realRoot, realRootWithSep, false)) {
        const content = await fs.readFile(real404);
        res.writeHead(404, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': String(content.length),
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(isHead ? undefined : content);
        return;
      }
    }
  } catch {
    // Fall back to clean HTML 404 when 404.html does not exist yet
  }

  const fallbackHtml =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>404 Not Found</title></head><body><h1>404 Not Found</h1><p>The requested page could not be found.</p></body></html>';
  sendText(res, 404, fallbackHtml, 'text/html; charset=utf-8', {}, isHead);
}

/**
 * Create an unbound HTTP server serving static assets and /api/health + /api/quote.
 * @param {{
 *   rootDir?: string,
 *   env?: Record<string, string | undefined>,
 *   maxBodyBytes?: number,
 *   timeoutMs?: number,
 *   fetch?: typeof fetch,
 * }} [options]
 */
export function createServer(options = {}) {
  const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const resolvedRoot = path.resolve(options.rootDir || defaultRoot);
  const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  const env = options.env || process.env;
  const maxBodyBytes =
    typeof options.maxBodyBytes === 'number' && options.maxBodyBytes > 0
      ? options.maxBodyBytes
      : DEFAULT_MAX_BODY_BYTES;
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetch;

  let cachedRealRootInfo = null;
  async function getRealRootInfo() {
    if (cachedRealRootInfo) return cachedRealRootInfo;
    const realRoot = await fs.realpath(resolvedRoot);
    const realRootWithSep = realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`;
    cachedRealRootInfo = { realRoot, realRootWithSep };
    return cachedRealRootInfo;
  }

  async function handleApiRoute(req, res, decodedPath) {
    const method = String(req.method || 'GET').toUpperCase();

    if (decodedPath === '/api/health') {
      if (method === 'OPTIONS') {
        return sendEmpty(res, 204, env, { 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' });
      }
      if (method === 'GET' || method === 'HEAD') {
        return sendJson(
          res,
          200,
          {
            ok: true,
            service: 'uprightfence-quote-api',
            configuredProviders: getConfiguredProviders(env),
          },
          env,
          {},
          method === 'HEAD',
        );
      }
      return sendJson(
        res,
        405,
        { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
        env,
        { Allow: 'GET, HEAD, OPTIONS' },
      );
    }

    if (decodedPath === '/api/quote') {
      if (method === 'OPTIONS') {
        return sendEmpty(res, 204, env, { 'Access-Control-Allow-Methods': 'POST, OPTIONS' });
      }
      if (method !== 'POST') {
        return sendJson(
          res,
          405,
          { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST /api/quote to submit a quote request.' },
          env,
          { Allow: 'POST, OPTIONS' },
        );
      }

      const { tooLarge, rawText } = await readJsonBody(req, maxBodyBytes);
      if (tooLarge) {
        return sendJson(
          res,
          413,
          { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' },
          env,
        );
      }

      if (!rawText.trim()) {
        return sendJson(
          res,
          400,
          { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
          env,
        );
      }

      let payload;
      try {
        payload = JSON.parse(rawText);
      } catch {
        return sendJson(
          res,
          400,
          { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
          env,
        );
      }

      const rawForwarded = String(req.headers['x-forwarded-for'] || '');
      const clientIp =
        String(req.headers['cf-connecting-ip'] || rawForwarded.split(',')[0] || req.socket?.remoteAddress || '').trim() ||
        undefined;
      const result = await handleQuoteRequest(payload, env, { timeoutMs, fetch: fetchImpl, clientIp });
      return sendJson(res, result.status, result.body, env, result.headers || {});
    }

    if (decodedPath === '/api/quote-photo') {
      if (method === 'OPTIONS') {
        const optRes = handlePhotoOptions(env);
        const outHeaders = {};
        for (const [k, v] of optRes.headers.entries()) outHeaders[k] = v;
        res.writeHead(optRes.status, outHeaders);
        res.end();
        return;
      }
      if (method !== 'POST') {
        return sendJson(
          res,
          405,
          { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST /api/quote-photo to upload a photo.' },
          env,
          { Allow: 'POST, OPTIONS' },
        );
      }

      const chunks = [];
      let total = 0;
      let tooLarge = false;
      const cap = MAX_PHOTO_BYTES + 65_536;
      await new Promise((resolve, reject) => {
        req.on('data', (chunk) => {
          total += chunk.length;
          if (total > cap) {
            tooLarge = true;
            req.resume();
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', resolve);
        req.on('error', reject);
      });
      if (tooLarge) {
        return sendJson(
          res,
          413,
          { ok: false, code: 'PHOTO_TOO_LARGE', message: 'Photo exceeds the 1 MB maximum size.' },
          env,
        );
      }

      const host = req.headers.host || `${DEFAULT_HOST}:${DEFAULT_PORT}`;
      const webReq = new Request(`http://${host}${req.url || decodedPath}`, {
        method: 'POST',
        headers: req.headers,
        body: Buffer.concat(chunks),
      });
      const webRes = await handlePhotoUpload(webReq, env);
      const outHeaders = {};
      for (const [k, v] of webRes.headers.entries()) outHeaders[k] = v;
      const bodyBuf = Buffer.from(await webRes.arrayBuffer());
      res.writeHead(webRes.status, outHeaders);
      res.end(bodyBuf);
      return;
    }

    if (decodedPath === '/api/cms-auth' || decodedPath === '/api/cms-callback') {
      if (method !== 'GET') {
        return sendJson(
          res,
          405,
          { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
          env,
          { Allow: 'GET' },
        );
      }
      const host = req.headers.host || `${DEFAULT_HOST}:${DEFAULT_PORT}`;
      const webReq = new Request(`http://${host}${req.url || decodedPath}`, {
        method: 'GET',
        headers: req.headers,
      });
      const webRes =
        decodedPath === '/api/cms-auth'
          ? await handleCmsAuthStart(webReq, env)
          : await handleCmsAuthCallback(webReq, env, { timeoutMs, fetchImpl });

      const outHeaders = {};
      for (const [k, v] of webRes.headers.entries()) {
        outHeaders[k] = v;
      }
      const bodyBuf = Buffer.from(await webRes.arrayBuffer());
      res.writeHead(webRes.status, outHeaders);
      res.end(bodyBuf);
      return;
    }

    return sendJson(
      res,
      404,
      { ok: false, code: 'NOT_FOUND', message: 'API endpoint not found.' },
      env,
    );
  }

  async function handleStaticRequest(req, res, decodedPath, rawQuery) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return sendText(res, 405, 'Method Not Allowed', 'text/plain; charset=utf-8', { Allow: 'GET, HEAD' });
    }
    const isHead = method === 'HEAD';

    // Layer 5: Block dotfiles (.env, .git, etc.) and non-public server directories/files
    const segments = decodedPath.split('/').filter(Boolean);
    if (segments.some((seg) => seg.startsWith('.'))) {
      return sendText(res, 403, 'Forbidden', 'text/plain; charset=utf-8', {}, isHead);
    }
    if (segments.length > 0 && BLOCKED_TOP_LEVEL.has(segments[0].toLowerCase())) {
      return sendText(res, 403, 'Forbidden', 'text/plain; charset=utf-8', {}, isHead);
    }

    // Layer 6a: Resolve within rootDir boundary (with trailing path.sep)
    const relativeTarget = segments.length === 0 ? '' : path.join(...segments);
    const candidate = path.resolve(resolvedRoot, relativeTarget);
    if (candidate !== resolvedRoot && !candidate.startsWith(rootWithSep)) {
      return sendText(res, 403, 'Forbidden', 'text/plain; charset=utf-8', {}, isHead);
    }

    const { realRoot, realRootWithSep } = await getRealRootInfo();

    let stat = null;
    try {
      stat = await fs.stat(candidate);
    } catch {
      return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
    }

    // Layer 6b: Resolve symlink BEFORE statting index.html or emitting any 301 redirect,
    // enforcing both root containment and dotfile / BLOCKED_TOP_LEVEL rules on resolved segments.
    let realCandidate;
    try {
      realCandidate = await fs.realpath(candidate);
    } catch {
      return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
    }
    if (!isAllowedResolvedPath(realCandidate, realRoot, realRootWithSep, true)) {
      return sendText(res, 403, 'Forbidden', 'text/plain; charset=utf-8', {}, isHead);
    }

    let fileToServe = candidate;
    if (stat.isDirectory()) {
      const indexFile = path.join(candidate, 'index.html');
      let indexStat = null;
      try {
        indexStat = await fs.stat(indexFile);
      } catch {
        return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
      }
      if (!indexStat.isFile()) {
        return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
      }

      // Verify index.html realpath before emitting a 301 redirect or serving the file
      let realIndexFile;
      try {
        realIndexFile = await fs.realpath(indexFile);
      } catch {
        return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
      }
      if (!isAllowedResolvedPath(realIndexFile, realRoot, realRootWithSep, false)) {
        return sendText(res, 403, 'Forbidden', 'text/plain; charset=utf-8', {}, isHead);
      }

      // Clean directory URL redirect: ensure trailing slash so relative basePath links resolve cleanly
      if (candidate !== resolvedRoot && !decodedPath.endsWith('/')) {
        const relPosix = path.relative(resolvedRoot, candidate).split(path.sep).join('/');
        const encodedPosix = relPosix.split('/').map(encodeURIComponent).join('/');
        const safeLocation = `/${encodedPosix}/${rawQuery}`;
        res.writeHead(301, {
          Location: safeLocation,
          'Content-Length': '0',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end();
        return;
      }

      fileToServe = indexFile;
    } else if (!stat.isFile()) {
      return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
    }

    // Final symlink containment & secret-segment re-check on the actual file to serve
    let realFile;
    try {
      realFile = await fs.realpath(fileToServe);
    } catch {
      return serveNotFound(res, resolvedRoot, realRoot, realRootWithSep, isHead);
    }
    if (!isAllowedResolvedPath(realFile, realRoot, realRootWithSep, false)) {
      return sendText(res, 403, 'Forbidden', 'text/plain; charset=utf-8', {}, isHead);
    }

    const ext = path.extname(realFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(realFile);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': String(content.length),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    res.end(isHead ? undefined : content);
  }

  return http.createServer(async (req, res) => {
    try {
      const { rawPathname, rawQuery } = parseRawRequestTarget(req.url);
      const inspection = inspectRequestPath(rawPathname, rawQuery);
      if (!inspection.ok) {
        sendText(res, inspection.status, inspection.message);
        return;
      }

      const { decodedPath } = inspection;
      if (decodedPath === '/api/health' || decodedPath === '/api/quote' || decodedPath.startsWith('/api/')) {
        await handleApiRoute(req, res, decodedPath);
        return;
      }

      await handleStaticRequest(req, res, decodedPath, rawQuery);
    } catch {
      if (!res.headersSent) {
        sendJson(
          res,
          500,
          { ok: false, code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' },
          env,
        );
      } else {
        res.end();
      }
    }
  });
}

// Direct CLI execution guard (does NOT auto-listen when imported programmatically)
const isDirectRun = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isDirectRun) {
  const host = process.env.HOST && process.env.HOST.trim() ? process.env.HOST.trim() : DEFAULT_HOST;
  const port = parsePort(process.env.PORT, DEFAULT_PORT);

  const server = createServer({ env: process.env });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(port, host, () => {
    const addr = server.address();
    const boundHost = typeof addr === 'object' && addr ? addr.address : host;
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    process.stdout.write(`Upright Fence dev server listening on http://${boundHost}:${boundPort}\n`);
  });
}
