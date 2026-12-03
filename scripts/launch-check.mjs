#!/usr/bin/env node
/**
 * Upright Fence LLC — Production Launch & Owner Content Readiness Check
 *
 * Zero-dependency Node.js 22 verification CLI for Cloudflare Pages go-live QA.
 *
 * Usage:
 *   # Audit local src/data/*.json owner content readiness only:
 *   node scripts/launch-check.mjs --local-only
 *
 *   # Smoke-test a live deployment (Cloudflare Pages, preview URL, or local dev):
 *   node scripts/launch-check.mjs --url https://uprightfence.com
 *
 *   # Fail with exit code 1 if production CRM providers or redirects aren't live:
 *   node scripts/launch-check.mjs --url https://uprightfence.com --strict-launch
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const KEY_LIVE_ROUTES = [
  '/',
  '/residential/',
  '/commercial/',
  '/gallery/',
  '/financing/',
  '/about/',
  '/contact/',
  '/tools/fence-estimator/',
  '/tools/permit-checker/',
  '/service-areas/',
  '/service-areas/dayton-oh/',
  '/service-areas/miamisburg-oh/',
  '/service-areas/troy-oh/',
];

const BLOCKED_INTERNAL_PATHS = [
  '/package.json',
  '/src/data/business.json',
  '/lib/quote-handler.mjs',
  '/.env.example',
  '/assets/source/projects/README.md',
];

const LEGACY_REDIRECT_SPOT_CHECKS = [
  { from: '/residential.html', to: '/residential/' },
  { from: '/quote', to: '/contact/' },
  { from: '/wood-fence', to: '/fences/wood-cedar/' },
  { from: '/estimate', to: '/tools/fence-estimator/' },
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * Inspect src/data/*.json and report which owner content / launch items are
 * populated vs still awaiting real Dayton owner assets/settings.
 */
export function auditOwnerContentReadiness(rootDir = ROOT) {
  const business = readJson(path.join(rootDir, 'src/data/business.json'));
  const projects = readJson(path.join(rootDir, 'src/data/projects.json'));
  const reviews = readJson(path.join(rootDir, 'src/data/reviews.json'));
  const crm = readJson(path.join(rootDir, 'src/data/crm.json'));

  const realPhotos = projects.filter((p) => p.imageWebp && !p.isStarterPhoto);
  const starterPhotos = projects.filter((p) => p.imageWebp && p.isStarterPhoto);
  const svgOnlyProjects = projects.filter((p) => !p.imageWebp);

  const socialProfiles = Object.entries(business.social || {}).filter(
    ([, val]) => typeof val === 'string' && /^https:\/\//i.test(val.trim()),
  );

  const analyticsConfigured = Boolean(
    crm.analytics &&
      (crm.analytics.plausibleDomain ||
        crm.analytics.cloudflareBeaconToken ||
        crm.analytics.ga4MeasurementId),
  );

  const items = [
    {
      id: 'gallery-real-photos',
      label: 'Real Dayton job photos in gallery',
      ready: realPhotos.length >= 4,
      detail: `${realPhotos.length} real, ${starterPhotos.length} starter, ${svgOnlyProjects.length} SVG fallback (${projects.length} total)`,
    },
    {
      id: 'google-place-id',
      label: 'Google Business Profile Place ID & direct review link',
      ready: Boolean(reviews.googlePlaceId && /g\.page|google\.com\/maps/i.test(reviews.links?.leaveGoogleReview || '')),
      detail: reviews.googlePlaceId
        ? `Place ID set (${reviews.googlePlaceId})`
        : 'googlePlaceId blank in src/data/reviews.json',
    },
    {
      id: 'verified-reviews',
      label: 'Verified customer reviews (beyond initial Angi quote)',
      ready: (reviews.verifiedReviews || []).length >= 3,
      detail: `${(reviews.verifiedReviews || []).length} verified review(s) in src/data/reviews.json`,
    },
    {
      id: 'social-profiles',
      label: 'Social profiles (Facebook / Instagram / Houzz)',
      ready: socialProfiles.length >= 1,
      detail: socialProfiles.length > 0 ? socialProfiles.map(([k]) => k).join(', ') : 'None configured yet in src/data/business.json',
    },
    {
      id: 'turnstile-site-key',
      label: 'Cloudflare Turnstile public site key',
      ready: Boolean(crm.turnstileSiteKey && crm.turnstileSiteKey.trim()),
      detail: crm.turnstileSiteKey ? 'Configured in src/data/crm.json' : 'Blank (optional spam defense)',
    },
    {
      id: 'analytics',
      label: 'Privacy-first web analytics (Cloudflare / Plausible / GA4)',
      ready: analyticsConfigured,
      detail: analyticsConfigured ? 'Configured in src/data/crm.json' : 'Blank (zero scripts loaded until configured)',
    },
    {
      id: 'booking-url',
      label: 'Post-quote on-site measure booking link',
      ready: Boolean(crm.bookingUrl && /^https:\/\//i.test(crm.bookingUrl)),
      detail: crm.bookingUrl ? crm.bookingUrl : 'Blank (optional Cal.com / Jobber booking link)',
    },
    {
      id: 'financing-lender',
      label: 'Active financing lender enabled',
      ready: Boolean(business.financing?.enabled && business.financing?.providerName),
      detail: business.financing?.enabled
        ? `${business.financing.providerName || 'Enabled'} (${business.financing.defaultTermMonths} mo)`
        : 'Informational mode (/financing/ live with illustrative planner)',
    },
  ];

  const readyCount = items.filter((i) => i.ready).length;
  return { items, readyCount, totalCount: items.length };
}

/**
 * Smoke-test a live deployment URL (Cloudflare Pages, preview, or dev-server).
 */
export async function runLiveChecks(baseUrl, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const strictLaunch = Boolean(options.strictLaunch);
  const origin = baseUrl.replace(/\/+$/, '');
  const isLocalhost = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);

  const checks = [];
  const record = (name, ok, detail, critical = true) => {
    checks.push({ name, ok, detail, critical });
  };

  // 1. Key HTML routes + security headers on /
  for (const route of KEY_LIVE_ROUTES) {
    try {
      const res = await fetchImpl(`${origin}${route}`, { redirect: 'manual' });
      const body = await res.text();
      const statusOk = res.status === 200;
      const hasMain = body.includes('<main id="main-content">');
      record(`GET ${route}`, statusOk && hasMain, `HTTP ${res.status}`, true);

      if (route === '/') {
        const xcto = (res.headers.get('x-content-type-options') || '').toLowerCase();
        const xfo = (res.headers.get('x-frame-options') || '').toUpperCase();
        const rp = (res.headers.get('referrer-policy') || '').toLowerCase();
        record('Security header: X-Content-Type-Options', xcto === 'nosniff', xcto || '(missing)', true);
        record('Security header: X-Frame-Options', xfo === 'SAMEORIGIN' || xfo === 'DENY', xfo || '(missing)', true);
        record('Security header: Referrer-Policy', rp.includes('strict-origin'), rp || '(missing)', true);
      }
    } catch (err) {
      record(`GET ${route}`, false, err instanceof Error ? err.message : String(err), true);
    }
  }

  // 2. sitemap.xml & robots.txt & /admin/ noindex
  try {
    const smRes = await fetchImpl(`${origin}/sitemap.xml`);
    const smText = await smRes.text();
    const urlCount = (smText.match(/<loc>/g) || []).length;
    record('GET /sitemap.xml', smRes.status === 200 && urlCount === 41, `HTTP ${smRes.status}, ${urlCount} URLs`, true);
  } catch (err) {
    record('GET /sitemap.xml', false, err instanceof Error ? err.message : String(err), true);
  }

  try {
    const robRes = await fetchImpl(`${origin}/robots.txt`);
    const robText = await robRes.text();
    const ok = robRes.status === 200 && robText.includes('Disallow: /admin/') && robText.includes('sitemap.xml');
    record('GET /robots.txt', ok, `HTTP ${robRes.status}`, true);
  } catch (err) {
    record('GET /robots.txt', false, err instanceof Error ? err.message : String(err), true);
  }

  try {
    const adminRes = await fetchImpl(`${origin}/admin/`);
    const adminHtml = await adminRes.text();
    const hasNoIndex = /noindex,\s*nofollow/i.test(adminHtml);
    record('GET /admin/ (noindex enforced)', adminRes.status === 200 && hasNoIndex, `HTTP ${adminRes.status}`, true);
  } catch (err) {
    record('GET /admin/ (noindex enforced)', false, err instanceof Error ? err.message : String(err), true);
  }

  // 3. Internal source-file exposure protection (must return 403 or 404, never 200)
  for (const blockedPath of BLOCKED_INTERNAL_PATHS) {
    try {
      const res = await fetchImpl(`${origin}${blockedPath}`, { redirect: 'manual' });
      const blockedOk = res.status === 404 || res.status === 403;
      record(`Source protection: ${blockedPath}`, blockedOk, `HTTP ${res.status}`, true);
    } catch (err) {
      record(`Source protection: ${blockedPath}`, false, err instanceof Error ? err.message : String(err), true);
    }
  }

  // 4. Legacy GoDaddy 301 redirects (checked on deployed hosts; informational on local dev-server)
  if (!isLocalhost || strictLaunch) {
    for (const rule of LEGACY_REDIRECT_SPOT_CHECKS) {
      try {
        const res = await fetchImpl(`${origin}${rule.from}`, { redirect: 'manual' });
        const loc = res.headers.get('location') || '';
        const ok = (res.status === 301 || res.status === 308) && loc.endsWith(rule.to);
        record(`Legacy 301: ${rule.from} -> ${rule.to}`, ok, `HTTP ${res.status} -> ${loc || '(none)'}`, true);
      } catch (err) {
        record(`Legacy 301: ${rule.from} -> ${rule.to}`, false, err instanceof Error ? err.message : String(err), true);
      }
    }
  }

  // 5. CRM API Health Endpoint (GET /api/quote on CF/Vercel/Netlify, fallback to GET /api/health on dev-server)
  let healthJson = null;
  let healthEndpoint = '/api/quote';
  try {
    let res = await fetchImpl(`${origin}/api/quote`, { method: 'GET' });
    if (res.status === 405 && isLocalhost) {
      healthEndpoint = '/api/health';
      res = await fetchImpl(`${origin}/api/health`, { method: 'GET' });
    }
    healthJson = await res.json();
    const ok = res.status === 200 && healthJson && healthJson.ok === true;
    const providers = Array.isArray(healthJson?.configuredProviders) ? healthJson.configuredProviders : [];
    record(
      `API Health (${healthEndpoint})`,
      ok,
      `HTTP ${res.status}, providers=[${providers.join(', ') || 'none'}]`,
      true,
    );
    if (strictLaunch) {
      record(
        'Production CRM provider configured',
        providers.length > 0,
        providers.length > 0 ? providers.join(', ') : 'No CRM provider env vars configured on host',
        true,
      );
    }
  } catch (err) {
    record(`API Health (${healthEndpoint})`, false, err instanceof Error ? err.message : String(err), true);
  }

  const failedCritical = checks.filter((c) => c.critical && !c.ok);
  return {
    origin,
    checks,
    health: healthJson,
    passed: failedCritical.length === 0,
    failedCount: failedCritical.length,
  };
}

export async function runLaunchCheck(options = {}) {
  const rootDir = options.rootDir || ROOT;
  const content = auditOwnerContentReadiness(rootDir);
  let live = null;

  if (options.url) {
    live = await runLiveChecks(options.url, {
      strictLaunch: options.strictLaunch,
      fetchImpl: options.fetchImpl,
    });
  }

  return {
    content,
    live,
    ok: live ? live.passed : true,
  };
}

function parseCliArgs(argv) {
  const args = { url: '', localOnly: false, strictLaunch: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--url' && argv[i + 1]) {
      args.url = argv[i + 1];
      i += 1;
    } else if (tok.startsWith('--url=')) {
      args.url = tok.slice('--url='.length);
    } else if (tok === '--local-only') {
      args.localOnly = true;
    } else if (tok === '--strict-launch') {
      args.strictLaunch = true;
    } else if (tok === '--json') {
      args.json = true;
    }
  }
  return args;
}

const isDirectRun = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isDirectRun) {
  const args = parseCliArgs(process.argv.slice(2));
  const result = await runLaunchCheck({
    url: args.localOnly ? '' : args.url,
    strictLaunch: args.strictLaunch,
  });

  if (args.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    console.log('\n=== Upright Fence LLC — Launch Readiness Audit ===\n');
    console.log(`Owner Content Readiness (${result.content.readyCount}/${result.content.totalCount} populated):`);
    for (const item of result.content.items) {
      const icon = item.ready ? '[READY]' : '[TODO] ';
      console.log(`  ${icon} ${item.label}: ${item.detail}`);
    }

    if (result.live) {
      console.log(`\nLive Deployment Checks (${result.live.origin}):`);
      for (const check of result.live.checks) {
        const icon = check.ok ? '[PASS]' : '[FAIL]';
        console.log(`  ${icon} ${check.name} — ${check.detail}`);
      }
      console.log(
        `\nLive Result: ${result.live.passed ? 'ALL CRITICAL CHECKS PASSED' : `${result.live.failedCount} CRITICAL CHECK(S) FAILED`}\n`,
      );
    } else {
      console.log('\nTip: Pass --url https://uprightfence.com after Cloudflare Pages deploy to verify live headers, redirects, source blocks, and /api/quote health.\n');
    }
  }

  process.exit(result.ok ? 0 : 1);
}
