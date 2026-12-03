/**
 * Phase 1 Test Suite: Batch Gallery Photo Pipeline, Owner Data Sync,
 * Sveltia Owner CMS (/admin/), Cloudflare Pages GitHub OAuth, and CMS Media Sync CI.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  syncServicesPricing,
  syncBusinessRatings,
  normalizeProjects,
  syncAllData,
} from '../scripts/sync-data.mjs';
import { validateAdminCms, isValidWebpBuffer, readJpegDimensions } from '../scripts/verify.mjs';
import {
  isCmsOAuthConfigured,
  handleCmsAuthStart,
  handleCmsAuthCallback,
} from '../lib/cms-oauth.mjs';
import {
  onRequestGet as cfCmsAuthGet,
  onRequest as cfCmsAuthFallback,
} from '../functions/api/cms-auth.js';
import {
  onRequestGet as cfCmsCallbackGet,
  onRequest as cfCmsCallbackFallback,
} from '../functions/api/cms-callback.js';
import { createServer } from '../server/dev-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseYamlStrict(absPath) {
  try {
    const stdout = execFileSync(
      'ruby',
      ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.safe_load(File.read(ARGV[0]), aliases: true))', absPath],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return JSON.parse(stdout);
  } catch {
    const pyCode = 'import sys, yaml, json; print(json.dumps(yaml.safe_load(open(sys.argv[1], "r", encoding="utf-8"))))';
    const stdout = execFileSync('python3', ['-c', pyCode, absPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return JSON.parse(stdout);
  }
}

test('P1-01: CMS OAuth backend modules use strictly Web Platform APIs (zero node:*, Buffer, or bare process)', () => {
  const files = [
    'lib/cms-oauth.mjs',
    'functions/api/cms-auth.js',
    'functions/api/cms-callback.js',
  ];
  for (const rel of files) {
    const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/\bnode:[a-z]+/.test(code), false, `${rel} must not import node:* modules`);
    assert.equal(/\bBuffer\b/.test(code), false, `${rel} must not use Node Buffer`);
    assert.equal(/\bprocess\./.test(code), false, `${rel} must not access process.*`);
  }
});

test('P1-02: scripts/optimize-assets.py batch-optimizes assets/source/projects/, strips EXIF/GPS, respects <150 KB, and syncs projects.json', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'uf-p1-media-'));
  try {
    const srcDir = path.join(tmpRoot, 'assets', 'source', 'projects');
    const dataDir = path.join(tmpRoot, 'src', 'data');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    // Create two synthetic owner photos:
    // 1) A rotated (EXIF Orientation=6) noisy JPEG with fake GPS/EXIF metadata (matched by project id)
    // 2) A landscape PNG (matched by CMS sourceImage with leading '/')
    const pyGen = `
import sys
from pathlib import Path
from PIL import Image, ImageDraw

src_dir = Path(sys.argv[1])

# Photo 1: 1200x1600 raw portrait stored with Orientation=6 (90 deg CW -> 1600x1200 landscape after transpose)
img1 = Image.new("RGB", (1200, 1600), (60, 100, 140))
d1 = ImageDraw.Draw(img1)
for y in range(0, 1600, 16):
    d1.line([(0, y), (1200, y)], fill=(182, 102, 50), width=4)
exif = img1.getexif()
exif[274] = 6  # Orientation=6
exif[271] = "TestPhoneMake"
exif[305] = "PrivateGPSMarker"
img1.save(src_dir / "centerville-vinyl-pool.jpg", format="JPEG", quality=92, exif=exif.tobytes())

# Photo 2: 1400x900 PNG
img2 = Image.new("RGBA", (1400, 900), (45, 75, 55, 255))
d2 = ImageDraw.Draw(img2)
d2.rectangle([100, 100, 1300, 800], outline=(240, 240, 240, 255), width=12)
img2.save(src_dir / "Oakwood Custom Cedar.png", format="PNG")
`;
    execFileSync('python3', ['-c', pyGen, srcDir], { stdio: 'pipe' });

    const projectsJsonPath = path.join(dataDir, 'projects.json');
    fs.writeFileSync(
      projectsJsonPath,
      JSON.stringify(
        [
          {
            id: 'centerville-vinyl-pool',
            title: 'Centerville Vinyl',
            imageWebp: '',
            imageWebpSm: '',
            imageJpg: '',
            width: 400,
            heightPx: 240,
            isStarterPhoto: true,
          },
          {
            id: 'oakwood-board-on-board',
            title: 'Oakwood Cedar',
            sourceImage: '/assets/source/projects/Oakwood Custom Cedar.png',
            imageWebp: '',
            imageWebpSm: '',
            imageJpg: '',
            width: 400,
            heightPx: 240,
            isStarterPhoto: true,
          },
        ],
        null,
        2,
      ),
    );

    const out = execFileSync(
      'python3',
      [
        path.join(ROOT, 'scripts', 'optimize-assets.py'),
        '--root',
        tmpRoot,
        '--skip-core',
        '--sync-projects',
        '--json',
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const summary = JSON.parse(out);
    assert.equal(summary.ok, true);
    assert.equal(summary.projectPhotosProcessed, 2);
    assert.deepEqual(summary.projectsSynced, ['centerville-vinyl-pool', 'oakwood-board-on-board']);

    const updatedProjects = JSON.parse(fs.readFileSync(projectsJsonPath, 'utf8'));

    // Verify Photo 1 (EXIF Orientation=6 normalized to landscape 960x720, zero EXIF leaked)
    const p1 = updatedProjects[0];
    assert.equal(p1.imageWebp, 'assets/img/projects/centerville-vinyl-pool.webp');
    assert.equal(p1.imageWebpSm, 'assets/img/projects/centerville-vinyl-pool-800.webp');
    assert.equal(p1.imageJpg, 'assets/img/projects/centerville-vinyl-pool.jpg');
    assert.equal(p1.isStarterPhoto, false);
    assert.equal(p1.width, 960);
    assert.equal(p1.heightPx, 720);

    for (const rel of [p1.imageWebp, p1.imageWebpSm, p1.imageJpg]) {
      const full = path.join(tmpRoot, rel);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length > 0 && buf.length <= 150_000, `${rel} out of byte budget: ${buf.length}`);
      assert.equal(buf.includes(Buffer.from('TestPhoneMake')), false, `${rel} leaked EXIF make tag`);
      assert.equal(buf.includes(Buffer.from('PrivateGPSMarker')), false, `${rel} leaked EXIF software/GPS marker`);
      if (rel.endsWith('.webp')) {
        assert.equal(isValidWebpBuffer(buf), true, `${rel} invalid WebP header`);
      }
      if (rel.endsWith('.jpg')) {
        const dims = readJpegDimensions(buf);
        assert.deepEqual(dims, { width: 960, height: 720 });
      }
    }

    // Verify Photo 2 (matched via CMS sourceImage with spaces & leading '/')
    const p2 = updatedProjects[1];
    assert.equal(p2.imageWebp, 'assets/img/projects/oakwood-custom-cedar.webp');
    assert.equal(p2.imageWebpSm, 'assets/img/projects/oakwood-custom-cedar-800.webp');
    assert.equal(p2.imageJpg, 'assets/img/projects/oakwood-custom-cedar.jpg');
    assert.equal(p2.isStarterPhoto, false);
    assert.equal(p2.width, 960);
    assert.equal(p2.heightPx, 617);

    // Duplicate slug collision should fail cleanly
    fs.copyFileSync(
      path.join(srcDir, 'centerville-vinyl-pool.jpg'),
      path.join(srcDir, 'Centerville_Vinyl_Pool.webp'),
    );
    assert.throws(
      () =>
        execFileSync(
          'python3',
          [path.join(ROOT, 'scripts', 'optimize-assets.py'), '--root', tmpRoot, '--skip-core'],
          { stdio: 'pipe' },
        ),
      /Duplicate project photo slug/,
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('P1-03: scripts/sync-data.mjs syncs pricing, ratings, and normalized CMS paths cleanly', () => {
  const services = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'services.json'), 'utf8'));
  services.estimatorSystems.cedar.lowPerFt = 35;
  services.estimatorSystems.cedar.highPerFt = 49;
  services.estimatorSystems.cedar.walkGateCost = 475;
  services.estimatorSystems.cedar.driveGateCost = 1150;
  services.estimatorSystems.commercial.lowPerFt = 46;
  services.estimatorSystems.commercial.highPerFt = 72;

  const { data: syncedSvc, syncedSlugs } = syncServicesPricing(services);
  assert.ok(syncedSlugs.includes('wood-cedar'));
  assert.ok(syncedSlugs.includes('dumpster-enclosures'));

  const wood = syncedSvc.services.find((s) => s.slug === 'wood-cedar');
  assert.equal(wood.lowPerFt, 35);
  assert.equal(wood.highPerFt, 49);
  assert.equal(wood.walkGateCost, 475);
  assert.equal(wood.driveGateCost, 1150);
  assert.equal(wood.priceDisplay, '~$35–$49 / ft');

  const dumpster = syncedSvc.services.find((s) => s.slug === 'dumpster-enclosures');
  assert.equal(dumpster.lowPerFt, 46);
  assert.equal(dumpster.highPerFt, 72);
  assert.equal(dumpster.driveGateCost, 2800, 'commercial dumpster manual driveGateCost must be preserved');
  assert.equal(dumpster.priceDisplay, 'Custom Bid', 'commercial priceDisplay label must be preserved');

  // Ratings sync
  const business = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'business.json'), 'utf8'));
  const reviews = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'reviews.json'), 'utf8'));
  reviews.summary.googleCount = 67;
  reviews.summary.googleCountDisplay = '67+';
  reviews.links.leaveGoogleReview = 'https://g.page/r/uprightfence/review';

  const { data: syncedBiz, changed } = syncBusinessRatings(business, reviews);
  assert.equal(changed, true);
  assert.equal(syncedBiz.ratings.googleCount, 67);
  assert.equal(syncedBiz.ratings.googleCountDisplay, '67+');
  assert.equal(syncedBiz.ratings.leaveReviewUrl, 'https://g.page/r/uprightfence/review');

  // Project path normalization
  const { data: normProj, changed: projChanged } = normalizeProjects([
    {
      id: 'sample',
      sourceImage: '/assets/source/projects/sample.jpg',
      imageWebp: '/assets/img/projects/sample.webp',
    },
  ]);
  assert.equal(projChanged, true);
  assert.equal(normProj[0].sourceImage, 'assets/source/projects/sample.jpg');
  assert.equal(normProj[0].imageWebp, 'assets/img/projects/sample.webp');

  // Running syncAllData on current repo should be a clean no-op
  const res = syncAllData({ rootDir: ROOT, silent: true });
  assert.equal(res.ok, true);
});

test('P1-04: Cloudflare Pages GitHub OAuth handler enforces CSRF state, 503 unconfigured, strict origin & XSS escaping', async () => {
  assert.equal(isCmsOAuthConfigured({}), false);
  assert.equal(
    isCmsOAuthConfigured({ GITHUB_OAUTH_CLIENT_ID: 'cid', GITHUB_OAUTH_CLIENT_SECRET: 'csec' }),
    true,
  );

  // 1) 503 when unconfigured
  const uncfgRes = await cfCmsAuthGet({
    request: new Request('https://uprightfence.com/api/cms-auth?provider=github'),
    env: {},
  });
  assert.equal(uncfgRes.status, 503);
  const uncfgJson = await uncfgRes.json();
  assert.equal(uncfgJson.code, 'CMS_OAUTH_NOT_CONFIGURED');

  // 2) 405 on non-GET fallback
  assert.equal((await cfCmsAuthFallback()).status, 405);
  assert.equal((await cfCmsCallbackFallback()).status, 405);

  const env = {
    GITHUB_OAUTH_CLIENT_ID: 'gh-client-123',
    GITHUB_OAUTH_CLIENT_SECRET: 'gh-secret-456',
    CMS_ALLOWED_ORIGIN: 'https://uprightfence.com',
  };

  // 3) Start OAuth flow -> 302 redirect + HttpOnly Secure CSRF state cookie
  const startRes = await handleCmsAuthStart(
    new Request('https://uprightfence.com/api/cms-auth?provider=github&scope=repo'),
    env,
  );
  assert.equal(startRes.status, 302);
  const location = startRes.headers.get('location');
  const setCookie = startRes.headers.get('set-cookie');
  assert.ok(location && location.startsWith('https://github.com/login/oauth/authorize?'));
  assert.match(setCookie, /uf_cms_oauth_state=[a-f0-9]{64}/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /Secure/);

  const authUrl = new URL(location);
  const state = authUrl.searchParams.get('state');
  assert.equal(authUrl.searchParams.get('client_id'), 'gh-client-123');
  assert.equal(authUrl.searchParams.get('redirect_uri'), 'https://uprightfence.com/api/cms-callback');
  assert.equal(authUrl.searchParams.get('scope'), 'repo');
  assert.ok(state && state.length === 64);

  // 4) Callback with mismatched CSRF state -> 400 + zero upstream fetch calls
  let fetchCalled = false;
  const badStateRes = await handleCmsAuthCallback(
    new Request(`https://uprightfence.com/api/cms-callback?code=abc&state=wrongstate`, {
      headers: { cookie: `uf_cms_oauth_state=${state}` },
    }),
    env,
    {
      fetchImpl: async () => {
        fetchCalled = true;
        throw new Error('Should not be called');
      },
    },
  );
  assert.equal(badStateRes.status, 400);
  assert.equal(fetchCalled, false);
  assert.match(badStateRes.headers.get('set-cookie') || '', /Max-Age=0/);

  // 5) Callback with valid state + mock token containing </script> XSS probe -> 200 safely escaped
  const okRes = await handleCmsAuthCallback(
    new Request(`https://uprightfence.com/api/cms-callback?code=goodcode&state=${state}`, {
      headers: { cookie: `uf_cms_oauth_state=${state}` },
    }),
    env,
    {
      fetchImpl: async (url, init) => {
        assert.equal(url, 'https://github.com/login/oauth/access_token');
        const body = JSON.parse(init.body);
        assert.equal(body.code, 'goodcode');
        assert.equal(body.client_id, 'gh-client-123');
        assert.equal(body.client_secret, 'gh-secret-456');
        return new Response(JSON.stringify({ access_token: 'tok_</script><img/onerror=1>' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
  );
  assert.equal(okRes.status, 200);
  const html = await okRes.text();
  assert.equal(html.includes('tok_</script>'), false, 'Raw </script> must be escaped as \\u003c');
  assert.ok(html.includes('\\u003c/script\\u003e'), 'Expected unicode-escaped script tag in inline JSON');
  assert.ok(html.includes('https://uprightfence.com'), 'Must target strict allowedOrigin');
  assert.match(okRes.headers.get('set-cookie') || '', /Max-Age=0/);

  // Direct Cloudflare callback wrapper check when unconfigured
  const cfUnconfiguredCb = await cfCmsCallbackGet({
    request: new Request('https://uprightfence.com/api/cms-callback?code=x&state=y'),
    env: {},
  });
  assert.equal(cfUnconfiguredCb.status, 503);
});

test('P1-05: /admin/ CMS files, robots.txt Disallow, cms-media-sync.yml workflow, and dev-server integration', async () => {
  // 1) Admin CMS validator passes on repo
  assert.deepEqual(validateAdminCms(ROOT), []);

  // 2) admin/config.yml parses as valid YAML & references real existing src/data/*.json files
  const cmsCfg = parseYamlStrict(path.join(ROOT, 'admin', 'config.yml'));
  assert.equal(cmsCfg.backend?.name, 'github');
  assert.equal(cmsCfg.backend?.repo, 'uprightfencellc-maker/uprightfence-site');
  assert.equal(cmsCfg.backend?.auth_endpoint, 'api/cms-auth');
  assert.equal(cmsCfg.media_folder, 'assets/source/projects');

  const files = cmsCfg.collections?.[0]?.files || [];
  assert.equal(files.length, 5);
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(ROOT, f.file)), `CMS config points to missing file: ${f.file}`);
  }

  // 3) cms-media-sync.yml parses cleanly & has loop guard
  const syncWf = parseYamlStrict(path.join(ROOT, '.github', 'workflows', 'cms-media-sync.yml'));
  const wfRaw = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'cms-media-sync.yml'), 'utf8');
  assert.equal(syncWf.permissions?.contents, 'write');
  assert.ok(wfRaw.includes('[skip-cms-sync]'), 'Workflow must guard against commit loops');
  assert.ok(wfRaw.includes('npm run optimize-media'));
  assert.ok(wfRaw.includes('npm run sync-data'));

  // 4) validateAdminCms catches missing noindex & secret leaks in temp dir
  const tmpBad = fs.mkdtempSync(path.join(os.tmpdir(), 'uf-p1-badadmin-'));
  try {
    fs.mkdirSync(path.join(tmpBad, 'admin'), { recursive: true });
    fs.writeFileSync(path.join(tmpBad, 'admin', 'index.html'), '<html><body>Oops</body></html>');
    fs.writeFileSync(path.join(tmpBad, 'admin', 'config.yml'), 'secret_key: re_1234567890abcdef');
    const errs = validateAdminCms(tmpBad);
    assert.ok(errs.some((e) => e.includes('noindex, nofollow')));
    assert.ok(errs.some((e) => e.includes('secret-like')));
  } finally {
    fs.rmSync(tmpBad, { recursive: true, force: true });
  }

  // 5) dev-server serves /admin/config.yml as text/yaml and /api/cms-auth cleanly
  const server = createServer({ rootDir: ROOT, env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const ymlRes = await fetch(`http://127.0.0.1:${port}/admin/config.yml`);
    assert.equal(ymlRes.status, 200);
    assert.match(ymlRes.headers.get('content-type') || '', /text\/yaml/);

    const authRes = await fetch(`http://127.0.0.1:${port}/api/cms-auth`);
    assert.equal(authRes.status, 503);
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
  }
});
