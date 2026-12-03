/**
 * Phase 5 Launch Readiness & Cloudflare Pages Hardening Tests
 * Verifies:
 *   P5-01: Cloudflare Pages _headers security, immutable image cache, API no-store & /admin/ noindex
 *   P5-02: functions/_middleware.js strict Web Platform APIs & internal source/EXIF-inbox 404 protection
 *   P5-03: wrangler.toml valid TOML & LAUNCH.md secret hygiene / Cloudflare Go-Live documentation parity
 *   P5-04: scripts/launch-check.mjs live smoke-test against local dev-server & owner content readiness audit
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { isBlockedPublicPath, onRequest } from '../functions/_middleware.js';
import { auditOwnerContentReadiness, runLaunchCheck } from '../scripts/launch-check.mjs';
import { createServer } from '../server/dev-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function stripJsComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function parseCloudflareHeaders(raw) {
  const sections = new Map();
  let currentPath = null;
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(rawLine)) {
      currentPath = trimmed;
      if (!sections.has(currentPath)) sections.set(currentPath, {});
    } else if (currentPath) {
      const colonIdx = trimmed.indexOf(':');
      assert.ok(colonIdx > 0, `Invalid _headers line: ${rawLine}`);
      const key = trimmed.slice(0, colonIdx).trim();
      const val = trimmed.slice(colonIdx + 1).trim();
      sections.get(currentPath)[key] = val;
    }
  }
  return sections;
}

test('P5-01: Cloudflare Pages _headers enforces security headers, immutable image caching, API no-store & /admin/ noindex', () => {
  const raw = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  const sections = parseCloudflareHeaders(raw);

  const globalHeaders = sections.get('/*');
  assert.ok(globalHeaders, '_headers must define a /* section');
  assert.equal(globalHeaders['X-Content-Type-Options'], 'nosniff');
  assert.equal(globalHeaders['X-Frame-Options'], 'SAMEORIGIN');
  assert.equal(globalHeaders['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.ok(globalHeaders['Permissions-Policy'].includes('geolocation=()'));
  assert.match(globalHeaders['Strict-Transport-Security'], /max-age=\d+/);

  const imgHeaders = sections.get('/assets/img/*');
  assert.ok(imgHeaders, '_headers must define /assets/img/*');
  assert.match(imgHeaders['Cache-Control'], /immutable/);
  assert.match(imgHeaders['Cache-Control'], /max-age=31536000/);

  const apiHeaders = sections.get('/api/*');
  assert.ok(apiHeaders, '_headers must define /api/*');
  assert.equal(apiHeaders['Cache-Control'], 'no-store');
  assert.match(apiHeaders['X-Robots-Tag'], /noindex/i);

  const adminHeaders = sections.get('/admin/*');
  assert.ok(adminHeaders, '_headers must define /admin/*');
  assert.match(adminHeaders['X-Robots-Tag'], /noindex,\s*nofollow/i);
  assert.equal(adminHeaders['Cache-Control'], 'no-store');
});

test('P5-02: functions/_middleware.js uses Web Platform APIs only and blocks internal source/EXIF paths while allowing public & API routes', async () => {
  const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'functions/_middleware.js'), 'utf8'));
  assert.doesNotMatch(src, /from\s+['"]node:/, 'functions/_middleware.js must not import node:*');
  assert.doesNotMatch(src, /\bBuffer\b/, 'functions/_middleware.js must not use Node Buffer');
  assert.doesNotMatch(src, /\bprocess\./, 'functions/_middleware.js must not access process.*');

  const mustBlock = [
    '/src/data/business.json',
    '/SRC/data/crm.json',
    '/lib/quote-handler.mjs',
    '/server/dev-server.mjs',
    '/scripts/build.mjs',
    '/tests/foundation.test.mjs',
    '/functions/api/quote.js',
    '/netlify/functions/quote.js',
    '/api/quote.js',
    '/api/unknown-file.txt',
    '/assets/source/projects/README.md',
    '/assets/source/projects/raw-phone.jpg',
    '/package.json',
    '/package-lock.json',
    '/vercel.json',
    '/netlify.toml',
    '/wrangler.toml',
    '/README.md',
    '/CUSTOMIZATION.md',
    '/LAUNCH.md',
    '/_headers',
    '/_redirects',
    '/.env',
    '/.env.example',
    '/.git/config',
    '/.github/workflows/ci.yml',
    '/assets/%2e%2e/package.json',
    '/%E0%A4%A',
  ];

  for (const p of mustBlock) {
    assert.equal(isBlockedPublicPath(p), true, `Expected middleware to block ${p}`);
  }

  const mustAllow = [
    '/',
    '/residential/',
    '/financing/',
    '/service-areas/miamisburg-oh/',
    '/admin/',
    '/admin/config.yml',
    '/assets/img/hero-cedar-fence.webp',
    '/assets/css/styles.css',
    '/assets/js/site-data.js',
    '/sitemap.xml',
    '/robots.txt',
    '/api/quote',
    '/api/quote-photo',
    '/api/cms-auth',
    '/api/cms-callback',
  ];

  for (const p of mustAllow) {
    assert.equal(isBlockedPublicPath(p), false, `Expected middleware to allow ${p}`);
  }

  // Verify live onRequest behavior: blocked path serves 404 with branded /404.html & noindex
  let nextCalled = false;
  const blockedRes = await onRequest({
    request: new Request('https://uprightfence.com/package.json', { method: 'GET' }),
    env: {
      ASSETS: {
        fetch: async (req) => {
          assert.equal(new URL(req.url).pathname, '/404.html');
          return new Response('<html><body>Branded 404</body></html>', { status: 200 });
        },
      },
    },
    next: async () => {
      nextCalled = true;
      return new Response('SHOULD NOT REACH', { status: 200 });
    },
  });
  assert.equal(nextCalled, false);
  assert.equal(blockedRes.status, 404);
  assert.equal(blockedRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(blockedRes.headers.get('cache-control'), 'no-store');
  assert.match(await blockedRes.text(), /Branded 404/);

  // Verify allowed route delegates straight to context.next()
  const allowedRes = await onRequest({
    request: new Request('https://uprightfence.com/api/quote', { method: 'GET' }),
    env: {},
    next: async () => new Response('{"ok":true}', { status: 200 }),
  });
  assert.equal(allowedRes.status, 200);
  assert.equal(await allowedRes.text(), '{"ok":true}');
});

test('P5-03: wrangler.toml is valid TOML and LAUNCH.md passes secret hygiene & Cloudflare stack accuracy checks', () => {
  const wranglerPath = path.join(ROOT, 'wrangler.toml');
  const parsed = JSON.parse(
    execFileSync(
      'python3',
      ['-c', 'import sys, tomllib, json; print(json.dumps(tomllib.load(open(sys.argv[1], "rb"))))', wranglerPath],
      { encoding: 'utf8' },
    ),
  );
  assert.equal(parsed.name, 'uprightfence-site');
  assert.equal(parsed.pages_build_output_dir, '.');
  assert.match(parsed.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);

  const launchMd = fs.readFileSync(path.join(ROOT, 'LAUNCH.md'), 'utf8');
  for (const requiredRef of [
    'Cloudflare Pages',
    'npm run build && npm run verify',
    'Cloudflare Email Routing',
    'estimates@uprightfence.com',
    'SPF',
    'DKIM',
    'DMARC',
    'RESEND_API_KEY',
    'RESEND_SEND_CUSTOMER_RECEIPT',
    'CORS_ALLOWED_ORIGIN',
    'QUOTE_PHOTOS_BUCKET',
    'GITHUB_OAUTH_CLIENT_ID',
    'GITHUB_OAUTH_CLIENT_SECRET',
    '/api/cms-callback',
    'TURNSTILE_SECRET_KEY',
    'GOOGLE_PLACES_API_KEY',
    'scripts/launch-check.mjs',
    'https://uprightfence.com/sitemap.xml',
  ]) {
    assert.ok(launchMd.includes(requiredRef), `LAUNCH.md missing required launch step reference: ${requiredRef}`);
  }

  // Secret hygiene check on LAUNCH.md, _headers, wrangler.toml, functions/_middleware.js, scripts/launch-check.mjs
  const secretPatterns = [
    /\bre_[A-Za-z0-9]{16,}\b/,
    /\bghp_[A-Za-z0-9]{20,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    /\bsk_live_[A-Za-z0-9]{16,}\b/,
    /\bAIza[0-9A-Za-z\-_]{35}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  ];
  for (const rel of ['LAUNCH.md', '_headers', 'wrangler.toml', 'functions/_middleware.js', 'scripts/launch-check.mjs']) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const rx of secretPatterns) {
      assert.equal(rx.test(content), false, `Potential real secret matched ${rx} in ${rel}`);
    }
  }
});

test('P5-04: scripts/launch-check.mjs verifies live local dev-server routes, security headers, source blocks, API health & content readiness', async () => {
  const readiness = auditOwnerContentReadiness(ROOT);
  assert.equal(readiness.totalCount, 8);
  assert.ok(readiness.items.some((i) => i.id === 'gallery-real-photos'));
  assert.ok(readiness.items.some((i) => i.id === 'google-place-id'));

  const server = createServer({
    rootDir: ROOT,
    env: {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_test_mock_key',
      RESEND_FROM_EMAIL: 'Upright Fence <estimates@uprightfence.com>',
      RESEND_TO_EMAIL: 'estimates@uprightfence.com',
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const result = await runLaunchCheck({
      rootDir: ROOT,
      url: `http://127.0.0.1:${port}`,
      strictLaunch: false,
    });

    assert.equal(
      result.ok,
      true,
      `Launch check failed: ${JSON.stringify(result.live?.checks.filter((c) => !c.ok), null, 2)}`,
    );
    assert.ok(result.live.checks.length >= 20, 'Expected >= 20 live verification checks');
    assert.equal(result.live.health?.ok, true);
    assert.deepEqual(result.live.health?.configuredProviders, ['resend']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
