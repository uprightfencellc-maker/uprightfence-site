/**
 * Cloudflare Pages Edge Middleware — Internal Repository Source Protection.
 *
 * Because Cloudflare Pages publishes from repo root (`.`) and `_redirects`
 * cannot force-override existing static files, this middleware ensures internal
 * backend/source/config/test/doc files always return HTTP 404 while allowing
 * all public pages, static assets, `/admin/`, and `/api/*` Functions through.
 *
 * Strictly Web Platform APIs only (zero node:* imports).
 */

const BLOCKED_TOP_LEVEL_PREFIXES = new Set([
  'src',
  'lib',
  'server',
  'scripts',
  'tests',
  'netlify',
  'functions',
  'node_modules',
]);

const BLOCKED_EXACT_ROOT_FILES = new Set([
  'package.json',
  'package-lock.json',
  'vercel.json',
  'netlify.toml',
  'wrangler.toml',
  'readme.md',
  'customization.md',
  'launch.md',
  '_headers',
  '_redirects',
]);

const ALLOWED_API_ROUTES = new Set([
  '/api/quote',
  '/api/quote-photo',
  '/api/cms-auth',
  '/api/cms-callback',
]);

/**
 * Determine whether a URL pathname targets an internal repo/source path that
 * should never be served publicly.
 * @param {string} rawPathname
 * @returns {boolean}
 */
export function isBlockedPublicPath(rawPathname) {
  if (typeof rawPathname !== 'string' || !rawPathname.startsWith('/')) {
    return true;
  }

  let decoded = rawPathname;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return true;
  }

  // Normalize repeated slashes & check traversal
  const normalized = decoded.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  const lower = normalized.toLowerCase();
  const segments = lower.split('/').filter(Boolean);

  if (segments.length === 0) {
    return false;
  }

  // Block path traversal segments and any dotfiles / dot-directories (.env, .git, .github, etc.)
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.startsWith('.')) {
      return true;
    }
  }

  const first = segments[0];

  // Block internal top-level directories
  if (BLOCKED_TOP_LEVEL_PREFIXES.has(first)) {
    return true;
  }

  // Block raw unoptimized owner source inbox (contains unstripped phone EXIF/GPS)
  if (first === 'assets' && segments[1] === 'source') {
    return true;
  }

  // Block root repo/config/doc files
  if (segments.length === 1 && BLOCKED_EXACT_ROOT_FILES.has(first)) {
    return true;
  }

  // Under /api/, only allow documented API function routes (block /api/quote.js static source file)
  if (first === 'api') {
    const cleanPath = lower.endsWith('/') && lower.length > 1 ? lower.slice(0, -1) : lower;
    if (!ALLOWED_API_ROUTES.has(cleanPath)) {
      return true;
    }
  }

  return false;
}

/**
 * Cloudflare Pages Middleware entrypoint.
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);

  if (isBlockedPublicPath(url.pathname)) {
    const headers = new Headers({
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
    });

    if (context.env && context.env.ASSETS && typeof context.env.ASSETS.fetch === 'function') {
      try {
        const notFoundUrl = new URL('/404.html', url.origin);
        const assetRes = await context.env.ASSETS.fetch(new Request(notFoundUrl.toString(), { method: 'GET' }));
        if (assetRes && assetRes.ok) {
          const body = context.request.method === 'HEAD' ? null : await assetRes.text();
          return new Response(body, { status: 404, headers });
        }
      } catch {
        // Fall back to minimal 404 body below
      }
    }

    const fallbackHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>404 Not Found</title></head><body><h1>404 — Page Not Found</h1></body></html>';
    return new Response(context.request.method === 'HEAD' ? null : fallbackHtml, {
      status: 404,
      headers,
    });
  }

  return context.next();
}
