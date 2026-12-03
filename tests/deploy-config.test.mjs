import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CANONICAL_30_ROUTES = new Set([
  '/',
  '/residential/',
  '/commercial/',
  '/gallery/',
  '/about/',
  '/contact/',
  '/privacy-policy/',
  '/fences/wood-cedar/',
  '/fences/vinyl/',
  '/fences/aluminum-pool/',
  '/fences/chain-link/',
  '/commercial/automatic-gates/',
  '/commercial/security-perimeter/',
  '/commercial/dumpster-enclosures/',
  '/tools/fence-estimator/',
  '/tools/permit-checker/',
  '/tools/dayton-fence-cost-guide/',
  '/tools/faq-material-comparison/',
  '/service-areas/',
  '/service-areas/dayton-oh/',
  '/service-areas/kettering-oh/',
  '/service-areas/beavercreek-oh/',
  '/service-areas/centerville-oh/',
  '/service-areas/oakwood-oh/',
  '/service-areas/huber-heights-oh/',
  '/service-areas/vandalia-oh/',
  '/service-areas/englewood-oh/',
  '/service-areas/bellbrook-oh/',
  '/service-areas/springboro-oh/',
  '/service-areas/springfield-oh/',
]);

const ALLOWED_VERCEL_TOP_LEVEL_KEYS = new Set([
  '$schema',
  'framework',
  'buildCommand',
  'outputDirectory',
  'installCommand',
  'devCommand',
  'cleanUrls',
  'trailingSlash',
  'functions',
  'rewrites',
  'redirects',
  'headers',
  'regions',
  'crons',
  'images',
  'github',
  'git',
  'ignoreCommand',
  'public',
  'routes',
]);

const M4_FILES = [
  'vercel.json',
  'netlify.toml',
  '_redirects',
  '.github/workflows/ci.yml',
  '.github/workflows/deploy-pages.yml',
  'README.md',
  'CUSTOMIZATION.md',
  'tests/deploy-config.test.mjs',
];

// Lazy cache populated ONLY inside it(...) blocks so syntax/IO errors never
// abort a describe() callback silently (Node v22 exits 0 on describe() throws).
const _parseCache = new Map();

function cachedLoad(key, loader) {
  if (!_parseCache.has(key)) {
    const value = loader();
    _parseCache.set(key, value);
  }
  return _parseCache.get(key);
}

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function parseTomlViaPython(relPath) {
  const absPath = path.join(ROOT, relPath);
  const pyCode = 'import sys, tomllib, json; print(json.dumps(tomllib.load(open(sys.argv[1], "rb"))))';
  const stdout = execFileSync('python3', ['-c', pyCode, absPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(stdout);
}

function parseYamlStrict(relPath) {
  const absPath = path.join(ROOT, relPath);
  try {
    const stdout = execFileSync(
      'ruby',
      ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.safe_load(File.read(ARGV[0]), aliases: true))', absPath],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return JSON.parse(stdout);
  } catch (rubyErr) {
    for (const pyBin of ['/usr/bin/python3', 'python3']) {
      try {
        const pyCode = 'import sys, yaml, json; print(json.dumps(yaml.safe_load(open(sys.argv[1], "r", encoding="utf-8"))))';
        const stdout = execFileSync(pyBin, ['-c', pyCode, absPath], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return JSON.parse(stdout);
      } catch {
        // Try next parser
      }
    }
    throw new Error(`Failed to parse YAML ${relPath} with ruby or python3: ${rubyErr.message}`);
  }
}

function loadVercelConfig() {
  return cachedLoad('vercel.json', () => JSON.parse(readRepoFile('vercel.json')));
}

function loadNetlifyConfig() {
  return cachedLoad('netlify.toml', () => parseTomlViaPython('netlify.toml'));
}

function loadRedirectsRules() {
  return cachedLoad('_redirects', () => {
    const raw = readRepoFile('_redirects');
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));
    return lines.map((line) => {
      const tokens = line.split(/\s+/);
      return { line, tokens };
    });
  });
}

function loadCiWorkflow() {
  return cachedLoad('ci.yml', () => parseYamlStrict('.github/workflows/ci.yml'));
}

function loadDeployPagesWorkflow() {
  return cachedLoad('deploy-pages.yml', () => parseYamlStrict('.github/workflows/deploy-pages.yml'));
}

function loadReadme() {
  return cachedLoad('README.md', () => readRepoFile('README.md'));
}

function loadCustomization() {
  return cachedLoad('CUSTOMIZATION.md', () => readRepoFile('CUSTOMIZATION.md'));
}

function loadPackageJson() {
  return cachedLoad('package.json', () => JSON.parse(readRepoFile('package.json')));
}

function extractEnvExampleVars() {
  const raw = readRepoFile('.env.example');
  const vars = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([A-Z][A-Z0-9_]*)=/);
    if (match) vars.push(match[1]);
  }
  return vars;
}

function extractBadgeLinkDestination(markdown, altText) {
  const line = markdown
    .split(/\r?\n/)
    .find((l) => l.includes(`[![${altText}]`));
  assert.ok(line, `README.md is missing Markdown deploy badge for "${altText}"`);
  const match = line.match(/^\[\!\[[^\]]+\]\([^)]+\)\]\((.+)\)\s*$/);
  assert.ok(match, `Malformed Markdown badge link syntax on line for "${altText}": ${line}`);
  return match[1];
}

function assertLoopFreeRedirects(pairs, label) {
  assert.ok(pairs.length >= 25, `${label}: expected comprehensive legacy/alias redirects, got ${pairs.length}`);
  const sources = new Set();
  for (const { source, destination } of pairs) {
    assert.ok(source.startsWith('/'), `${label}: source must start with /: ${source}`);
    assert.ok(destination.startsWith('/'), `${label}: destination must start with /: ${destination}`);
    assert.equal(
      /[*():?[\]]/.test(source),
      false,
      `${label}: legacy redirect source must not contain wildcard/regex/param metacharacters: ${source}`,
    );
    assert.notEqual(source, destination, `${label}: self-loop on ${source}`);
    assert.ok(!sources.has(source), `${label}: duplicate redirect source ${source}`);
    sources.add(source);

    assert.ok(
      CANONICAL_30_ROUTES.has(destination),
      `${label}: destination ${destination} (from ${source}) is not one of the 30 canonical routes`,
    );
    assert.ok(
      !source.startsWith('/api/'),
      `${label}: redirect source ${source} must not conflict with /api/*`,
    );
    assert.notEqual(source, '/404.html', `${label}: redirect must not shadow /404.html`);
    assert.ok(
      !CANONICAL_30_ROUTES.has(source),
      `${label}: redirect source ${source} shadows a canonical route`,
    );
  }
  // Ensure max redirect depth is 1 (no redirect chains)
  for (const { source, destination } of pairs) {
    assert.ok(
      !sources.has(destination),
      `${label}: redirect chain detected (${source} -> ${destination} -> ...)`,
    );
  }
}

describe('vercel.json deployment configuration', () => {
  it('parses vercel.json as valid JSON with only allowed official top-level schema keys', () => {
    const vercel = loadVercelConfig();
    assert.ok(vercel && typeof vercel === 'object' && !Array.isArray(vercel), 'vercel.json must parse to a JSON object');
    for (const key of Object.keys(vercel)) {
      assert.ok(
        ALLOWED_VERCEL_TOP_LEVEL_KEYS.has(key),
        `vercel.json contains unknown/unsupported top-level key: "${key}"`,
      );
    }
  });

  it('uses valid Vercel schema, Node 22 compatible settings, and omits trailingSlash', () => {
    const vercel = loadVercelConfig();
    assert.equal(vercel.$schema, 'https://openapi.vercel.sh/vercel.json');
    assert.equal(vercel.framework, null);
    assert.equal(vercel.cleanUrls, true);
    assert.equal(
      Object.hasOwn(vercel, 'trailingSlash'),
      false,
      'trailingSlash must be omitted so POST /api/quote and OPTIONS preflight are never 308-redirected and canonical trailing slashes remain intact',
    );
    assert.match(vercel.buildCommand, /npm run build/);
    assert.match(vercel.buildCommand, /npm run verify/);
  });

  it('configures api/quote.js function bundling without invalid runtime field', () => {
    const vercel = loadVercelConfig();
    assert.ok(vercel.functions && vercel.functions['api/quote.js'], 'functions["api/quote.js"] must be defined');
    const fnCfg = vercel.functions['api/quote.js'];
    assert.equal(typeof fnCfg.maxDuration, 'number');
    assert.ok(fnCfg.maxDuration >= 10 && fnCfg.maxDuration <= 60, `unexpected maxDuration: ${fnCfg.maxDuration}`);
    assert.equal(fnCfg.includeFiles, 'lib/**');
    assert.equal(
      Object.hasOwn(fnCfg, 'runtime'),
      false,
      'functions["api/quote.js"] must not set invalid "runtime": "nodejs22.x" (Vercel reads Node 22 from package.json engines.node)',
    );
  });

  it('rewrites /api/health to /api/quote', () => {
    const vercel = loadVercelConfig();
    assert.ok(Array.isArray(vercel.rewrites));
    const healthRewrite = vercel.rewrites.find((r) => r.source === '/api/health');
    assert.ok(healthRewrite, 'Missing /api/health rewrite');
    assert.equal(healthRewrite.destination, '/api/quote');
  });

  it('defines required security and caching headers', () => {
    const vercel = loadVercelConfig();
    assert.ok(Array.isArray(vercel.headers));
    const headerMap = (source) => {
      const block = vercel.headers.find((h) => h.source === source);
      assert.ok(block, `Missing headers block for ${source}`);
      return Object.fromEntries(block.headers.map((kv) => [kv.key, kv.value]));
    };

    const globalHeaders = headerMap('/(.*)');
    assert.equal(globalHeaders['X-Content-Type-Options'], 'nosniff');
    assert.equal(globalHeaders['X-Frame-Options'], 'SAMEORIGIN');
    assert.equal(globalHeaders['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.match(globalHeaders['Permissions-Policy'], /camera=\(\)/);
    assert.match(globalHeaders['Permissions-Policy'], /microphone=\(\)/);
    assert.match(globalHeaders['Permissions-Policy'], /geolocation=\(\)/);

    const imgHeaders = headerMap('/assets/img/(.*)');
    assert.match(imgHeaders['Cache-Control'], /immutable/);
    assert.match(imgHeaders['Cache-Control'], /max-age=31536000/);

    const apiHeaders = headerMap('/api/(.*)');
    assert.equal(apiHeaders['Cache-Control'], 'no-store');
  });

  it('defines loop-free, conflict-free permanent legacy redirects without mutually exclusive statusCode', () => {
    const vercel = loadVercelConfig();
    assert.ok(Array.isArray(vercel.redirects));
    for (const r of vercel.redirects) {
      assert.equal(
        Object.hasOwn(r, 'permanent') && Object.hasOwn(r, 'statusCode'),
        false,
        `vercel.json redirect ${r.source} must not set both permanent and statusCode (mutually exclusive in Vercel schema)`,
      );
      assert.equal(r.permanent, true, `Expected permanent: true on ${r.source}`);
    }
    assertLoopFreeRedirects(
      vercel.redirects.map((r) => ({ source: r.source, destination: r.destination })),
      'vercel.json',
    );
    assert.ok(vercel.redirects.some((r) => r.source === '/index.html' && r.destination === '/'));
    assert.ok(vercel.redirects.some((r) => r.source === '/residential.html' && r.destination === '/residential/'));
  });
});

describe('netlify.toml deployment configuration', () => {
  it('parses netlify.toml as valid TOML and configures build, Node 22 environment, and esbuild functions directory', () => {
    const netlify = loadNetlifyConfig();
    assert.equal(netlify.build?.publish, '.');
    assert.match(netlify.build?.command ?? '', /npm run build/);
    assert.match(netlify.build?.command ?? '', /npm run verify/);
    assert.equal(String(netlify.build?.environment?.NODE_VERSION), '22');
    assert.equal(netlify.functions?.directory, 'netlify/functions');
    assert.equal(netlify.functions?.node_bundler, 'esbuild');
  });

  it('orders redirects strictly (API rewrites < source protections < legacy 301s < catch-all 404) with valid standalone splats', () => {
    const netlify = loadNetlifyConfig();
    const redirects = netlify.redirects;
    assert.ok(Array.isArray(redirects) && redirects.length > 45);

    // Every wildcard in netlify.toml [[redirects]] MUST be a valid standalone "/*" splat segment
    // (Netlify rejects/ignores partial-segment wildcards such as "/.env*" or "/*.html")
    for (const r of redirects) {
      if (r.from.includes('*')) {
        const starCount = (r.from.match(/\*/g) ?? []).length;
        const isStandaloneSplat =
          (r.from === '/*' || (r.from.endsWith('/*') && starCount === 1)) && !r.from.includes('//');
        assert.ok(
          isStandaloneSplat,
          `netlify.toml redirect "${r.from}" uses invalid partial-segment wildcard (Netlify only supports standalone "/*" splats)`,
        );
      }
    }

    const quoteIdx = redirects.findIndex((r) => r.from === '/api/quote');
    const healthIdx = redirects.findIndex((r) => r.from === '/api/health');
    assert.ok(quoteIdx >= 0 && quoteIdx < 2, '/api/quote must be at the very top of [[redirects]]');
    assert.ok(healthIdx >= 0 && healthIdx < 2, '/api/health must be at the very top of [[redirects]]');
    const maxApiIdx = Math.max(quoteIdx, healthIdx);

    for (const idx of [quoteIdx, healthIdx]) {
      assert.equal(redirects[idx].to, '/.netlify/functions/quote');
      assert.equal(redirects[idx].status, 200);
      assert.equal(redirects[idx].force, true);
    }

    // Internal source & root non-site file protections (exact paths + valid standalone /* splats)
    const requiredProtected = [
      '/src/*',
      '/lib/*',
      '/server/*',
      '/scripts/*',
      '/tests/*',
      '/functions/*',
      '/netlify/*',
      '/api/quote.js',
      '/package.json',
      '/package-lock.json',
      '/.env',
      '/.env.example',
      '/.env.local',
      '/.env.production',
      '/.github/*',
      '/.gitignore',
      '/vercel.json',
      '/netlify.toml',
    ];
    const protectionIndices = [];
    for (const pattern of requiredProtected) {
      const idx = redirects.findIndex((r) => r.from === pattern);
      assert.ok(idx > maxApiIdx, `Protection rule ${pattern} must appear after API rewrites`);
      assert.equal(redirects[idx].to, '/404.html');
      assert.equal(redirects[idx].status, 404);
      assert.equal(redirects[idx].force, true);
      protectionIndices.push(idx);
    }

    // Never block /.netlify/functions/* or /api/* wildcard
    for (const r of redirects) {
      assert.ok(!r.from.startsWith('/.netlify/'), `Must never block ${r.from}`);
      assert.notEqual(r.from, '/api/*', 'Must never wildcard-block /api/*');
    }

    // Catch-all 404 must be strictly LAST and unique
    const catchAllIdx = redirects.length - 1;
    const catchAllRules = redirects.filter((r) => r.from === '/*');
    assert.equal(catchAllRules.length, 1, 'Expected exactly one catch-all "/*" redirect rule');
    const last = redirects[catchAllIdx];
    assert.equal(last.from, '/*');
    assert.equal(last.to, '/404.html');
    assert.equal(last.status, 404);
    assert.equal(last.force, false);

    // Strict section ordering: apiRewrites < sourceProtections < legacy301s < catchAll404
    const allProtectionIndices = redirects
      .map((r, i) => (r.status === 404 && r.force === true ? i : -1))
      .filter((i) => i >= 0);
    const legacy301Indices = redirects
      .map((r, i) => (r.status === 301 ? i : -1))
      .filter((i) => i >= 0);
    assert.ok(allProtectionIndices.length >= requiredProtected.length);
    assert.ok(legacy301Indices.length >= 25);

    const minProtectionIdx = Math.min(...allProtectionIndices);
    const maxProtectionIdx = Math.max(...allProtectionIndices);
    const minLegacy301Idx = Math.min(...legacy301Indices);
    const maxLegacy301Idx = Math.max(...legacy301Indices);

    assert.ok(maxApiIdx < minProtectionIdx, 'All API rewrites must precede all source protections');
    assert.ok(maxProtectionIdx < minLegacy301Idx, 'All source protections must precede all legacy 301 redirects');
    assert.ok(maxLegacy301Idx < catchAllIdx, 'All legacy 301 redirects must precede catch-all 404');

    // Legacy 301s must be loop-free and conflict-free
    const legacy301s = redirects.filter((r) => r.status === 301);
    for (const r of legacy301s) {
      assert.equal(r.force, true, `Expected force = true on 301 redirect ${r.from}`);
    }
    assertLoopFreeRedirects(
      legacy301s.map((r) => ({ source: r.from, destination: r.to })),
      'netlify.toml',
    );
  });

  it('defines required security and caching headers', () => {
    const netlify = loadNetlifyConfig();
    const headers = netlify.headers;
    assert.ok(Array.isArray(headers));

    const findHeaders = (target) => {
      const entry = headers.find((h) => h.for === target);
      assert.ok(entry && entry.values, `Missing [[headers]] for ${target}`);
      return entry.values;
    };

    const globalVals = findHeaders('/*');
    assert.equal(globalVals['X-Content-Type-Options'], 'nosniff');
    assert.equal(globalVals['X-Frame-Options'], 'SAMEORIGIN');
    assert.equal(globalVals['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.match(globalVals['Permissions-Policy'], /camera=\(\)/);

    const imgVals = findHeaders('/assets/img/*');
    assert.match(imgVals['Cache-Control'], /immutable/);
    assert.match(imgVals['Cache-Control'], /max-age=31536000/);

    const apiVals = findHeaders('/api/*');
    assert.equal(apiVals['Cache-Control'], 'no-store');
  });
});

describe('_redirects (Cloudflare Pages & Netlify compatible) & cross-platform parity', () => {
  it('uses strictly valid Cloudflare Pages redirect syntax without ! flags, 404s, /api/*, or CF loop traps', () => {
    const entries = loadRedirectsRules();
    const allowedStatuses = new Set(['301', '302', '303', '307', '308']);
    const parsed = [];

    for (const { line, tokens } of entries) {
      assert.equal(tokens.length, 3, `Invalid _redirects line (expected 3 tokens): ${line}`);
      const [source, destination, status] = tokens;
      assert.ok(!status.includes('!'), `Cloudflare Pages disallows ! flag in _redirects: ${line}`);
      assert.notEqual(status, '404', `Cloudflare Pages disallows 404 lines in _redirects: ${line}`);
      assert.ok(allowedStatuses.has(status), `Unexpected redirect status ${status} in: ${line}`);
      assert.notEqual(source, '/index.html', 'Must omit /index.html in _redirects to avoid Cloudflare infinite-loop warning');
      assert.notEqual(`${source}/`, destination, `Must omit directory-slash rule ${source} -> ${destination} in _redirects`);
      parsed.push({ source, destination, status });
    }

    assert.equal(parsed.length, 30, `Expected 30 legacy/alias rules in _redirects, got ${parsed.length}`);
    assertLoopFreeRedirects(parsed, '_redirects');
  });

  it('keeps _redirects in exact destination parity with netlify.toml 301 rules and vercel.json redirects', () => {
    const entries = loadRedirectsRules();
    const netlify = loadNetlifyConfig();
    const vercel = loadVercelConfig();

    const netlify301Map = new Map(
      netlify.redirects.filter((r) => r.status === 301).map((r) => [r.from, r.to]),
    );
    const vercelMap = new Map(vercel.redirects.map((r) => [r.source, r.destination]));

    for (const { tokens } of entries) {
      const [source, destination] = tokens;
      assert.equal(
        netlify301Map.get(source),
        destination,
        `_redirects rule ${source} -> ${destination} drifts from netlify.toml (${netlify301Map.get(source)})`,
      );
      assert.equal(
        vercelMap.get(source),
        destination,
        `_redirects rule ${source} -> ${destination} drifts from vercel.json (${vercelMap.get(source)})`,
      );
    }

    // Also verify vercel.json and netlify.toml 301 redirects have 1:1 parity
    assert.equal(
      vercelMap.size,
      netlify301Map.size,
      `vercel.json (${vercelMap.size}) and netlify.toml 301 (${netlify301Map.size}) redirect counts must match`,
    );
    for (const [source, destination] of vercelMap.entries()) {
      assert.equal(
        netlify301Map.get(source),
        destination,
        `vercel.json rule ${source} -> ${destination} drifts from netlify.toml (${netlify301Map.get(source)})`,
      );
    }
  });
});

describe('GitHub Actions workflows (.github/workflows/ci.yml & deploy-pages.yml)', () => {
  function collectUses(workflow) {
    const uses = [];
    for (const job of Object.values(workflow.jobs ?? {})) {
      for (const step of job.steps ?? []) {
        if (step.uses) uses.push(step.uses);
      }
    }
    return uses;
  }

  it('parses ci.yml and validates triggers, least-privilege permissions, pinned actions, and build/test + e2e jobs', () => {
    const ci = loadCiWorkflow();
    const triggers = ci.on ?? ci.true;
    assert.ok(triggers, 'ci.yml missing trigger block');
    assert.ok(triggers.push?.branches?.includes('main'), 'ci.yml must trigger on push to main');
    assert.ok(Object.hasOwn(triggers, 'pull_request'), 'ci.yml must trigger on pull_request');

    assert.deepEqual(ci.permissions, { contents: 'read' });
    assert.equal(ci.concurrency?.['cancel-in-progress'], true);

    const uses = collectUses(ci);
    assert.ok(uses.includes('actions/checkout@v4'));
    assert.ok(uses.includes('actions/setup-node@v4'));
    assert.ok(uses.includes('actions/setup-python@v5'));
    for (const u of uses) {
      assert.match(u, /@v\d+$/, `Action must be pinned to a major version tag: ${u}`);
    }

    const buildJob = ci.jobs?.['build-and-test'];
    assert.ok(buildJob, 'ci.yml must define build-and-test job');
    const buildRuns = buildJob.steps.map((s) => s.run ?? '').join('\n');
    assert.match(buildRuns, /npm run build/);
    assert.match(buildRuns, /npm run verify/);
    assert.match(buildRuns, /npm test/);

    const nodeStep = buildJob.steps.find((s) => s.uses === 'actions/setup-node@v4');
    assert.equal(String(nodeStep?.with?.['node-version']), '22');
    const pyStep = buildJob.steps.find((s) => s.uses === 'actions/setup-python@v5');
    assert.equal(String(pyStep?.with?.['python-version']), '3.12');

    const e2eJob = ci.jobs?.e2e;
    assert.ok(e2eJob, 'ci.yml must define e2e job');
    const needs = Array.isArray(e2eJob.needs) ? e2eJob.needs : [e2eJob.needs];
    assert.ok(needs.includes('build-and-test'), 'e2e job must depend on build-and-test');
    const e2eRuns = e2eJob.steps.map((s) => s.run ?? '').join('\n');
    assert.match(e2eRuns, /pillow/i);
    assert.match(e2eRuns, /playwright/i);
    assert.match(e2eRuns, /playwright install --with-deps chromium/);
    assert.match(e2eRuns, /npm run build/);
    assert.match(e2eRuns, /npm run test:e2e/);
  });

  it('parses deploy-pages.yml and validates permissions, concurrency, pinned actions, separate staging & verify steps, and deploy step id', () => {
    const pages = loadDeployPagesWorkflow();
    const triggers = pages.on ?? pages.true;
    assert.ok(triggers, 'deploy-pages.yml missing trigger block');
    assert.ok(triggers.push?.branches?.includes('main'), 'deploy-pages.yml must trigger on push to main');
    assert.ok(Object.hasOwn(triggers, 'workflow_dispatch'), 'deploy-pages.yml must support workflow_dispatch');

    assert.deepEqual(pages.permissions, {
      contents: 'read',
      pages: 'write',
      'id-token': 'write',
    });
    assert.equal(pages.concurrency?.group, 'pages');
    assert.equal(pages.concurrency?.['cancel-in-progress'], false);

    const uses = collectUses(pages);
    for (const req of [
      'actions/checkout@v4',
      'actions/setup-node@v4',
      'actions/configure-pages@v5',
      'actions/upload-pages-artifact@v3',
      'actions/deploy-pages@v4',
    ]) {
      assert.ok(uses.includes(req), `deploy-pages.yml missing pinned action ${req}`);
    }

    const buildJob = pages.jobs?.build;
    assert.ok(buildJob, 'deploy-pages.yml must define build job');
    const buildSteps = buildJob.steps ?? [];
    const buildRunStep = buildSteps.find((s) => (s.run ?? '').includes('npm run build'));
    assert.ok(buildRunStep, 'deploy-pages.yml missing build & verify step');
    assert.match(buildRunStep.run, /npm run build/);
    assert.match(buildRunStep.run, /npm run verify/);

    // Inspect staging step SEPARATELY from verification step
    const stageStep = buildSteps.find((s) => s.name === 'Stage clean static publish directory');
    assert.ok(stageStep && typeof stageStep.run === 'string', 'deploy-pages.yml missing staging step');
    assert.match(stageStep.run, /runner\.temp\s*\}\}\/gh-pages-site/);
    assert.match(stageStep.run, /\.nojekyll/);
    assert.match(stageStep.run, /index\.html/);
    assert.match(stageStep.run, /404\.html/);
    assert.match(stageStep.run, /sitemap\.xml/);
    assert.match(stageStep.run, /robots\.txt/);

    for (const dir of [
      'residential',
      'commercial',
      'fences',
      'tools',
      'service-areas',
      'gallery',
      'about',
      'contact',
      'privacy-policy',
    ]) {
      assert.match(stageStep.run, new RegExp(`\\b${dir}\\b`), `Staging step must copy ${dir}/`);
    }

    // Staging step must explicitly copy assets/{css,js,img} individually and NEVER copy bare assets/
    assert.match(stageStep.run, /cp\s+-[^\s]*[rRa][^\s]*\s+assets\/css\b/);
    assert.match(stageStep.run, /cp\s+-[^\s]*[rRa][^\s]*\s+assets\/js\b/);
    assert.match(stageStep.run, /cp\s+-[^\s]*[rRa][^\s]*\s+assets\/img\b/);
    assert.equal(
      /cp\s+-[^\s]*[rRa][^\s]*\s+["']?assets\/?["']?(?:\s|$)/.test(stageStep.run),
      false,
      'Staging step must NOT copy bare assets/ directory (would leak raw unoptimized starter JPEGs)',
    );

    // Inspect verification step SEPARATELY from staging step
    const verifyStep = buildSteps.find(
      (s) => s.name === 'Verify staged artifact contains only static web files',
    );
    assert.ok(verifyStep && typeof verifyStep.run === 'string', 'deploy-pages.yml missing staged artifact verification step');
    assert.match(verifyStep.run, /assets\/hero-cedar-fence\.jpg/);
    assert.match(verifyStep.run, /assets\/commercial-auto-gate\.jpg/);
    for (const forbidden of ['src', 'scripts', 'lib', 'api', 'netlify', 'functions', 'server', 'tests', 'package.json', '.env']) {
      assert.ok(verifyStep.run.includes(forbidden), `Verification step must assert ${forbidden} is excluded`);
    }
    assert.match(
      verifyStep.run,
      /find\s+["']?\$STAGE["']?[^\n]*-name\s+['"]\.env\*['"]/,
      'Verification step must include a find check rejecting any .env* file in $STAGE',
    );

    const uploadStep = buildSteps.find((s) => s.uses === 'actions/upload-pages-artifact@v3');
    assert.equal(uploadStep?.with?.path, '${{ runner.temp }}/gh-pages-site');

    const deployJob = pages.jobs?.deploy;
    assert.ok(deployJob, 'deploy-pages.yml must define deploy job');
    const deployNeeds = Array.isArray(deployJob.needs) ? deployJob.needs : [deployJob.needs];
    assert.ok(deployNeeds.includes('build'));
    assert.equal(deployJob.environment?.name, 'github-pages');
    assert.equal(deployJob.environment?.url, '${{ steps.deployment.outputs.page_url }}');

    const deployStep = (deployJob.steps ?? []).find((s) => s.uses === 'actions/deploy-pages@v4');
    assert.ok(deployStep, 'deploy-pages.yml deploy job must run actions/deploy-pages@v4');
    assert.equal(
      deployStep.id,
      'deployment',
      'actions/deploy-pages@v4 step must set id: deployment so steps.deployment.outputs.page_url resolves',
    );
  });
});

describe('README.md & CUSTOMIZATION.md documentation accuracy and parity', () => {
  it('includes valid, parenthesis-free one-click Vercel and Netlify deploy URLs for uprightfencellc-maker/uprightfence-site plus CF & GH Pages guides', () => {
    const readme = loadReadme();

    const vercelUrlRaw = extractBadgeLinkDestination(readme, 'Deploy with Vercel');
    const netlifyUrlRaw = extractBadgeLinkDestination(readme, 'Deploy to Netlify');

    assert.equal(
      /[()]/.test(vercelUrlRaw),
      false,
      `Vercel deploy URL must not contain literal "(" or ")" characters: ${vercelUrlRaw}`,
    );
    assert.equal(
      /[()]/.test(netlifyUrlRaw),
      false,
      `Netlify deploy URL must not contain literal "(" or ")" characters: ${netlifyUrlRaw}`,
    );

    const vercelUrl = new URL(vercelUrlRaw);
    assert.equal(`${vercelUrl.origin}${vercelUrl.pathname}`, 'https://vercel.com/new/clone');
    assert.equal(
      vercelUrl.searchParams.get('repository-url'),
      'https://github.com/uprightfencellc-maker/uprightfence-site',
    );
    assert.equal(vercelUrl.searchParams.get('project-name'), 'uprightfence-site');
    assert.equal(vercelUrl.searchParams.get('repository-name'), 'uprightfence-site');
    assert.equal(vercelUrl.searchParams.get('env'), 'CRM_PROVIDER');
    const envDescription = vercelUrl.searchParams.get('envDescription') ?? '';
    assert.ok(envDescription.trim().length > 10, 'Vercel deploy URL must include non-empty envDescription');
    const envLink = vercelUrl.searchParams.get('envLink');
    assert.equal(
      envLink,
      'https://github.com/uprightfencellc-maker/uprightfence-site/blob/main/.env.example',
    );
    assert.doesNotThrow(() => new URL(envLink), 'Vercel deploy URL envLink must be a valid URL');

    const netlifyUrl = new URL(netlifyUrlRaw);
    assert.equal(`${netlifyUrl.origin}${netlifyUrl.pathname}`, 'https://app.netlify.com/start/deploy');
    assert.equal(
      netlifyUrl.searchParams.get('repository'),
      'https://github.com/uprightfencellc-maker/uprightfence-site',
    );

    assert.match(readme, /Cloudflare Pages/i);
    assert.match(readme, /GET \/api\/quote/);
    assert.match(readme, /GitHub Pages/i);
    assert.match(readme, /uprightfence\.com/);
    assert.match(readme, /CNAME/);
    assert.match(readme, /CUSTOMIZATION\.md/);
  });

  it('documents all 5 CRM providers with accurate technical caveats', () => {
    const readme = loadReadme();
    assert.match(readme, /Formspree/i);
    assert.match(readme, /Resend/i);
    assert.match(readme, /Jobber/i);
    assert.match(readme, /X-JOBBER-GRAPHQL-VERSION:\s*2025-04-16/);
    assert.match(readme, /60\s*minutes/i);
    assert.match(readme, /JOBBER_WEBHOOK_URL/);
    assert.match(readme, /Housecall Pro/i);
    assert.match(readme, /Authorization:\s*Token/);
    assert.match(readme, /no\s+`\/v1`/i);
    assert.match(readme, /HCP_WEBHOOK_URL/);
    assert.match(readme, /Generic Webhook/i);
  });

  it('maintains 100% parity with all 22 variables in .env.example plus 4 optional code-supported vars', () => {
    const readme = loadReadme();
    const envVars = extractEnvExampleVars();
    assert.equal(envVars.length, 22, `Expected 22 variables in .env.example, found ${envVars.length}`);
    for (const v of envVars) {
      assert.ok(readme.includes(v), `README.md is missing .env.example variable: ${v}`);
    }
    for (const optionalVar of ['JOBBER_WEBHOOK_SECRET', 'HCP_WEBHOOK_SECRET', 'CORS_ALLOWED_ORIGIN', 'HOST']) {
      assert.ok(readme.includes(optionalVar), `README.md is missing optional code-supported variable: ${optionalVar}`);
    }
  });

  it('maintains 100% parity with all 8 package.json scripts', () => {
    const readme = loadReadme();
    const pkg = loadPackageJson();
    const scriptNames = Object.keys(pkg.scripts);
    assert.equal(scriptNames.length, 8);
    for (const name of scriptNames) {
      const cmd = name === 'test' ? 'npm test' : `npm run ${name}`;
      assert.ok(readme.includes(cmd), `README.md is missing package.json command: ${cmd}`);
    }
    assert.match(readme, /127\.0\.0\.1:4173/);
    assert.match(readme, /--env-file=\.env/);
  });

  it('covers all 6 owner customization topics in CUSTOMIZATION.md with real existing src/data/*.json files and verified field names', () => {
    const customization = loadCustomization();
    const referencedDataFiles = [
      'src/data/business.json',
      'src/data/services.json',
      'src/data/cities.json',
      'src/data/projects.json',
      'src/data/reviews.json',
      'src/data/crm.json',
    ];
    for (const rel of referencedDataFiles) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Referenced data file missing on disk: ${rel}`);
      assert.ok(customization.includes(rel), `CUSTOMIZATION.md should reference ${rel}`);
    }

    const requiredTerms = [
      'Mathew J. Gregg',
      'warranty',
      'durationLabel',
      'warranty.disclaimer',
      'estimatorSystems',
      'services[]',
      'priceDisplay',
      'lowPerFt',
      'highPerFt',
      'walkGateCost',
      'driveGateCost',
      'tearOutPerFt',
      'financing',
      'defaultTermMonths',
      'assets/hero-cedar-fence.jpg',
      'assets/commercial-auto-gate.jpg',
      'assets/img/projects/',
      'imageWebp',
      'imageJpg',
      'heightPx',
      'isStarterPhoto',
      'citySlug',
      'verifiedReviews',
      'Ryan R.',
      'googlePlaceId',
      'widgetEmbedProvider',
      'hours.schema',
      'BBB Dayton',
      'Google Business Profile',
      'estimates@uprightfence.com',
      'SPF',
      'DKIM',
      'DMARC',
      'directFormspreeId',
      'FORMSPREE_FORM_ID',
      'RESEND_API_KEY',
      'JOBBER_WEBHOOK_URL',
      'JOBBER_ACCESS_TOKEN',
      'HCP_API_KEY',
      'CRM_WEBHOOK_URL',
      'npm run build',
      'npm run verify',
      'npm test',
    ];
    for (const term of requiredTerms) {
      assert.ok(customization.includes(term), `CUSTOMIZATION.md is missing required term: ${term}`);
    }

    // Accuracy check: explicitly clarifies optimize-assets.py does NOT scan assets/img/projects/
    assert.match(customization, /does\s+\*\*not\*\*\s+automatically\s+scan\s+`assets\/img\/projects\/`/i);
  });

  it('passes secret hygiene check across all 8 M4 deliverable files', () => {
    const secretPatterns = [
      /\bre_[A-Za-z0-9]{16,}\b/,
      /\bghp_[A-Za-z0-9]{20,}\b/,
      /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
      /\bsk_live_[A-Za-z0-9]{16,}\b/,
      /\bAIza[0-9A-Za-z\-_]{35}\b/,
      /\bAKIA[0-9A-Z]{16}\b/,
      /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    ];
    for (const rel of M4_FILES) {
      const content = readRepoFile(rel);
      for (const rx of secretPatterns) {
        assert.equal(rx.test(content), false, `Potential real secret matched ${rx} in ${rel}`);
      }
    }
  });
});
