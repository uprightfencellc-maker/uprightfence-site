/**
 * Upright Fence LLC — Cloudflare Pages GitHub OAuth Handler for Sveltia Owner CMS.
 * Strictly Web Platform APIs only (ZERO node:* imports, ZERO Buffer, ZERO bare process).
 */

const DEFAULT_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const DEFAULT_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const STATE_COOKIE_NAME = 'uf_cms_oauth_state';
const ALLOWED_SCOPES = new Set(['repo', 'public_repo']);
const DEFAULT_TIMEOUT_MS = 10_000;

function hasValue(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function assertHttpUrl(raw, label) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid ${label} URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol for ${label} URL.`);
  }
  return parsed;
}

function resolveAllowedOrigin(requestUrl, env) {
  if (hasValue(env?.CMS_ALLOWED_ORIGIN)) {
    return assertHttpUrl(env.CMS_ALLOWED_ORIGIN.trim(), 'CMS_ALLOWED_ORIGIN').origin;
  }
  return assertHttpUrl(requestUrl, 'request').origin;
}

function generateStateHex(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const encoder = new TextEncoder();
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ab.length !== bb.length || ab.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function readCookie(cookieHeader, name) {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return part.slice(eqIdx + 1).trim();
    }
  }
  return '';
}

function buildStateCookie(value, isHttps, maxAgeSeconds = 600) {
  const parts = [
    `${STATE_COOKIE_NAME}=${value}`,
    'Path=/api/cms-callback',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function safeJsonForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function baseSecurityHeaders(extra = {}) {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: baseSecurityHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    }),
  });
}

function buildPopupCallbackHtml({ status, payload, targetOrigin, fallbackMessage }) {
  const messageString = `authorization:github:${status}:${JSON.stringify(payload)}`;
  const serializedMessage = safeJsonForInlineScript(messageString);
  const serializedOrigin = safeJsonForInlineScript(targetOrigin);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Upright Fence CMS Sign-In</title>
</head>
<body>
  <p>${escapeHtml(fallbackMessage)}</p>
  <script>
    (function () {
      var targetOrigin = ${serializedOrigin};
      var authMessage = ${serializedMessage};
      function deliver(origin) {
        if (!window.opener) return;
        window.opener.postMessage(authMessage, origin);
        window.close();
      }
      if (!window.opener) return;
      function onMessage(event) {
        if (event.origin !== targetOrigin) return;
        window.removeEventListener('message', onMessage, false);
        deliver(event.origin);
      }
      window.addEventListener('message', onMessage, false);
      window.opener.postMessage('authorizing:github', targetOrigin);
    })();
  </script>
</body>
</html>
`;
}

export function isCmsOAuthConfigured(env = {}) {
  return hasValue(env?.GITHUB_OAUTH_CLIENT_ID) && hasValue(env?.GITHUB_OAUTH_CLIENT_SECRET);
}

/**
 * Step 1: GET /api/cms-auth
 * Validates OAuth env configuration, sets HttpOnly CSRF state cookie, and redirects to GitHub.
 */
export async function handleCmsAuthStart(request, env = {}) {
  if (!isCmsOAuthConfigured(env)) {
    return jsonResponse(503, {
      ok: false,
      code: 'CMS_OAUTH_NOT_CONFIGURED',
      message:
        'Owner CMS GitHub OAuth is not configured. Set GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET in Cloudflare Pages environment variables.',
    });
  }

  let reqUrl;
  let allowedOrigin;
  let authorizeUrl;
  try {
    reqUrl = assertHttpUrl(request.url, 'request');
    allowedOrigin = resolveAllowedOrigin(request.url, env);
    authorizeUrl = assertHttpUrl(
      hasValue(env.GITHUB_OAUTH_AUTHORIZE_URL) ? env.GITHUB_OAUTH_AUTHORIZE_URL.trim() : DEFAULT_AUTHORIZE_URL,
      'GITHUB_OAUTH_AUTHORIZE_URL',
    );
  } catch {
    return jsonResponse(500, {
      ok: false,
      code: 'CMS_OAUTH_MISCONFIGURED',
      message: 'Invalid CMS OAuth URL configuration.',
    });
  }

  const rawScope = (reqUrl.searchParams.get('scope') || 'repo').trim();
  const scope = ALLOWED_SCOPES.has(rawScope) ? rawScope : 'repo';
  const state = generateStateHex(32);
  const redirectUri = `${allowedOrigin}/api/cms-callback`;

  authorizeUrl.searchParams.set('client_id', env.GITHUB_OAUTH_CLIENT_ID.trim());
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('scope', scope);
  authorizeUrl.searchParams.set('state', state);

  const isHttps = reqUrl.protocol === 'https:';
  return new Response(null, {
    status: 302,
    headers: baseSecurityHeaders({
      Location: authorizeUrl.toString(),
      'Set-Cookie': buildStateCookie(state, isHttps, 600),
    }),
  });
}

/**
 * Step 2: GET /api/cms-callback
 * Verifies CSRF state cookie, exchanges GitHub authorization code for access token,
 * and sends the postMessage handshake strictly to the allowed CMS origin.
 */
export async function handleCmsAuthCallback(request, env = {}, options = {}) {
  const fetchImpl = options?.fetchImpl || globalThis.fetch;
  const timeoutMs = Number.isFinite(options?.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;

  if (!isCmsOAuthConfigured(env)) {
    return jsonResponse(503, {
      ok: false,
      code: 'CMS_OAUTH_NOT_CONFIGURED',
      message: 'Owner CMS GitHub OAuth is not configured.',
    });
  }

  let reqUrl;
  let allowedOrigin;
  let tokenUrl;
  try {
    reqUrl = assertHttpUrl(request.url, 'request');
    allowedOrigin = resolveAllowedOrigin(request.url, env);
    tokenUrl = assertHttpUrl(
      hasValue(env.GITHUB_OAUTH_TOKEN_URL) ? env.GITHUB_OAUTH_TOKEN_URL.trim() : DEFAULT_TOKEN_URL,
      'GITHUB_OAUTH_TOKEN_URL',
    );
  } catch {
    return jsonResponse(500, {
      ok: false,
      code: 'CMS_OAUTH_MISCONFIGURED',
      message: 'Invalid CMS OAuth URL configuration.',
    });
  }

  const isHttps = reqUrl.protocol === 'https:';
  const clearCookie = buildStateCookie('', isHttps, 0);

  const htmlError = (statusCode, errorCode, message) =>
    new Response(
      buildPopupCallbackHtml({
        status: 'error',
        payload: { error: errorCode, message },
        targetOrigin: allowedOrigin,
        fallbackMessage: message,
      }),
      {
        status: statusCode,
        headers: baseSecurityHeaders({
          'Content-Type': 'text/html; charset=utf-8',
          'Set-Cookie': clearCookie,
        }),
      },
    );

  const oauthError = reqUrl.searchParams.get('error');
  if (oauthError) {
    return htmlError(400, 'oauth_denied', 'GitHub sign-in was cancelled or denied.');
  }

  const code = (reqUrl.searchParams.get('code') || '').trim();
  const returnedState = (reqUrl.searchParams.get('state') || '').trim();
  const cookieState = readCookie(request.headers?.get?.('cookie') || '', STATE_COOKIE_NAME);

  if (!code || !returnedState || !cookieState || !timingSafeEqualString(returnedState, cookieState)) {
    return htmlError(400, 'invalid_state', 'Invalid or expired sign-in state. Please close this window and try again.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let tokenResp;
  let tokenData;
  try {
    tokenResp = await fetchImpl(tokenUrl.toString(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: env.GITHUB_OAUTH_CLIENT_ID.trim(),
        client_secret: env.GITHUB_OAUTH_CLIENT_SECRET.trim(),
        code,
        redirect_uri: `${allowedOrigin}/api/cms-callback`,
      }),
      signal: controller.signal,
    });
    const rawText = await tokenResp.text();
    tokenData = rawText ? JSON.parse(rawText) : null;
  } catch {
    return htmlError(502, 'token_exchange_failed', 'Unable to reach GitHub OAuth service. Please try again.');
  } finally {
    clearTimeout(timer);
  }

  if (!tokenResp.ok || !tokenData || typeof tokenData !== 'object' || !hasValue(tokenData.access_token)) {
    return htmlError(502, 'token_rejected', 'GitHub rejected the sign-in token exchange. Please try again.');
  }

  const html = buildPopupCallbackHtml({
    status: 'success',
    payload: {
      token: tokenData.access_token,
      provider: 'github',
    },
    targetOrigin: allowedOrigin,
    fallbackMessage: 'Sign-in complete. Returning to Upright Fence Owner CMS...',
  });

  return new Response(html, {
    status: 200,
    headers: baseSecurityHeaders({
      'Content-Type': 'text/html; charset=utf-8',
      'Set-Cookie': clearCookie,
    }),
  });
}
