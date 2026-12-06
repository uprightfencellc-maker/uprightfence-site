/**
 * Upright Fence LLC — Tier 5 Adversarial & Hardening Regression Suite
 * Permanently locks in all 22 backend, security, SSG, deploy, EXIF, CSS, DOM, and WCAG 2.1 AA fixes.
 * Automatically discovered and executed by `npm test` and `.github/workflows/ci.yml`.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { handleQuoteRequest, validateLeadPayload } from "../lib/quote-handler.mjs";
import { handler as vercelHandler } from "../api/quote.js";
import netlifyDefault, { handler as netlifyV1Handler } from "../netlify/functions/quote.js";
import { onRequestPost as cloudflarePost } from "../functions/api/quote.js";
import { createServer } from "../server/dev-server.mjs";

import { loadSiteData, build } from "../scripts/build.mjs";
import { validateSiteData, validateInternalLinks } from "../scripts/verify.mjs";
import { getRoutes } from "../src/templates/pages/registry.mjs";
import * as layout from "../src/templates/layout.mjs";
import * as schema from "../src/templates/schema.mjs";
import * as visuals from "../src/templates/partials/visuals.mjs";
import * as header from "../src/templates/partials/header.mjs";
import * as footer from "../src/templates/partials/footer.mjs";
import * as estimator from "../src/templates/partials/estimator.mjs";
import * as permitChecker from "../src/templates/partials/permit-checker.mjs";
import * as quoteSection from "../src/templates/partials/quote-section.mjs";
import * as processSteps from "../src/templates/partials/process-steps.mjs";
import * as warrantyBand from "../src/templates/partials/warranty-band.mjs";
import * as reviewsBand from "../src/templates/partials/reviews-band.mjs";
import * as serviceAreaMap from "../src/templates/partials/service-area-map.mjs";
import { renderResidentialHubPage } from "../src/templates/pages/residential-hub.mjs";
import { renderCommercialHubPage } from "../src/templates/pages/commercial-hub.mjs";
import { renderCityDetailPage } from "../src/templates/pages/city-detail.mjs";
import { renderLightboxModal } from "../src/templates/pages/gallery-page.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const PARTIALS = {
  visuals,
  header,
  footer,
  estimator,
  permitChecker,
  quoteSection,
  processSteps,
  warrantyBand,
  reviewsBand,
  serviceAreaMap,
};

function makeValidLead(overrides = {}) {
  return {
    leadType: "residential",
    name: "Jordan Taylor",
    phone: "(937) 555-0148",
    email: "jordan@example.com",
    city: "Kettering",
    material: "cedar",
    timeline: "asap",
    notes: "160 ft 6' cedar privacy fence.",
    website: "",
    ...overrides,
  };
}

function makeMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = "";
  return {
    status(code) {
      statusCode = code;
      return this;
    },
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k) {
      return headers[k.toLowerCase()];
    },
    end(chunk = "") {
      body += chunk ? String(chunk) : "";
    },
    json(obj) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(obj);
    },
    get statusCode() {
      return statusCode;
    },
    set statusCode(code) {
      statusCode = code;
    },
    get rawBody() {
      return body;
    },
  };
}

function extractJsonLdObjects(html) {
  const blocks = [];
  const re = /<script\b[^>]*type\s*=\s*"application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    blocks.push(JSON.parse(match[1]));
  }
  return blocks;
}

/* ============================================================================
 * PART A — Backend, Security, SSG, Build/Verify, Deploy & EXIF Regressions
 * ========================================================================== */

test("T5-01: sanitizeErrorMessage redacts webhook URLs, Basic auth, URL credentials & handles null-proto rejections", async () => {
  const secretWebhook = "https://hooks.zapier.com/hooks/catch/123456/secretTokenXYZ/";
  const secretJobber = "https://hooks.make.com/jobber-secret-9988";
  const secretHcp = "https://hooks.make.com/hcp-secret-7766";
  const secretFormspree = "https://formspree.io/f/xsecretformid";
  const basicCred = "dXNlcjpzZWNyZXRwYXNz";

  const env = {
    CRM_PROVIDER: "webhook,jobber,housecallpro,formspree",
    CRM_WEBHOOK_URL: secretWebhook,
    JOBBER_WEBHOOK_URL: secretJobber,
    HCP_WEBHOOK_URL: secretHcp,
    FORMSPREE_ENDPOINT: secretFormspree,
  };

  const leakingFetch = async (url) => {
    throw new Error(
      `Upstream failed with Authorization: Basic ${basicCred} at ${url} and https://admin:topsecret@proxy.example/?token=tok123`
    );
  };

  const res = await handleQuoteRequest(makeValidLead(), env, { fetch: leakingFetch });
  assert.equal(res.status, 502);
  const serialized = JSON.stringify(res.body);
  assert.equal(serialized.includes(secretWebhook), false, "CRM_WEBHOOK_URL leaked in 502 response");
  assert.equal(serialized.includes(secretJobber), false, "JOBBER_WEBHOOK_URL leaked in 502 response");
  assert.equal(serialized.includes(secretHcp), false, "HCP_WEBHOOK_URL leaked in 502 response");
  assert.equal(serialized.includes(secretFormspree), false, "FORMSPREE_ENDPOINT leaked in 502 response");
  assert.equal(serialized.includes(basicCred), false, "Basic auth token leaked in 502 response");
  assert.equal(serialized.includes("admin:topsecret"), false, "URL userinfo leaked in 502 response");
  assert.equal(serialized.includes("tok123"), false, "URL query token leaked in 502 response");
  assert.match(serialized, /\[REDACTED\]/);

  // Null-prototype rejection WITH message property
  const nullProtoWithMsg = Object.assign(Object.create(null), { message: "null-proto boom" });
  const resNull1 = await handleQuoteRequest(
    makeValidLead(),
    { CRM_PROVIDER: "webhook", CRM_WEBHOOK_URL: secretWebhook },
    { fetch: async () => Promise.reject(nullProtoWithMsg) }
  );
  assert.equal(resNull1.status, 502);
  assert.equal(resNull1.body.providers[0].error, "null-proto boom");

  // Bare null-prototype rejection WITHOUT message (String(obj) throws TypeError)
  const bareNullProto = Object.create(null);
  const resNull2 = await handleQuoteRequest(
    makeValidLead(),
    { CRM_PROVIDER: "webhook", CRM_WEBHOOK_URL: secretWebhook },
    { fetch: async () => Promise.reject(bareNullProto) }
  );
  assert.equal(resNull2.status, 502);
  assert.equal(resNull2.body.providers[0].error, "Upstream delivery failed.");

  // URL-normalized webhook URL (uppercase host + explicit :443 port) must still be redacted
  const unnormalizedWebhook = "https://HOOKS.ZAPIER.COM:443/hooks/catch/123456/secretNormBypass";
  const resNorm = await handleQuoteRequest(
    makeValidLead(),
    { CRM_PROVIDER: "webhook", CRM_WEBHOOK_URL: unnormalizedWebhook },
    {
      fetch: async (url) => {
        throw new Error(`POST ${url} failed with ECONNREFUSED`);
      },
    }
  );
  assert.equal(resNorm.status, 502);
  const normSerialized = JSON.stringify(resNorm.body);
  assert.equal(normSerialized.includes("secretNormBypass"), false, "Normalized webhook URL leaked secret path");
  assert.match(normSerialized, /\[REDACTED\]/);

  // Percent-encoded FORMSPREE_FORM_ID must be redacted when reflected in error URL
  const specialFormId = "x/secret form+id";
  const encodedFormId = encodeURIComponent(specialFormId);
  const resFormId = await handleQuoteRequest(
    makeValidLead(),
    { CRM_PROVIDER: "formspree", FORMSPREE_FORM_ID: specialFormId },
    {
      fetch: async (url) => {
        throw new Error(`POST ${url} failed`);
      },
    }
  );
  assert.equal(resFormId.status, 502);
  const formIdSerialized = JSON.stringify(resFormId.body);
  assert.equal(formIdSerialized.includes(specialFormId), false, "Raw FORMSPREE_FORM_ID leaked");
  assert.equal(formIdSerialized.includes(encodedFormId), false, "Encoded FORMSPREE_FORM_ID leaked");
  assert.match(formIdSerialized, /\[REDACTED\]/);

  // Throwing .message getter must never crash sanitizeErrorMessage unhandled
  const throwingGetter = Object.defineProperty({}, "message", {
    get() {
      throw new Error("getter bomb");
    },
  });
  const resGetter = await handleQuoteRequest(
    makeValidLead(),
    { CRM_PROVIDER: "webhook", CRM_WEBHOOK_URL: secretWebhook },
    { fetch: async () => Promise.reject(throwingGetter) }
  );
  assert.equal(resGetter.status, 502);
  assert.equal(resGetter.body.providers[0].error, "Upstream delivery failed.");
});

test("T5-02: validateLeadPayload prevents Object.prototype shadowing on source.utm", () => {
  const result = validateLeadPayload(
    makeValidLead({
      source: {
        pageUrl: "https://uprightfence.com/contact/",
        utm: {
          toString: "evil",
          valueOf: "evil",
          hasOwnProperty: "evil",
          isPrototypeOf: "evil",
          constructor: "evil",
          __proto__: "evil",
          utm_source: "google",
          utm_medium: "cpc",
        },
      },
    })
  );

  assert.equal(result.ok, true);
  const utm = result.value.source.utm;
  assert.ok(utm && typeof utm === "object");
  assert.equal(Object.hasOwn(utm, "toString"), false);
  assert.equal(Object.hasOwn(utm, "valueOf"), false);
  assert.equal(Object.hasOwn(utm, "hasOwnProperty"), false);
  assert.equal(Object.hasOwn(utm, "isPrototypeOf"), false);
  assert.equal(Object.hasOwn(utm, "constructor"), false);
  assert.equal(utm.utm_source, "google");
  assert.equal(utm.utm_medium, "cpc");
  assert.doesNotThrow(() => String(utm));
});

test("T5-03: handleQuoteRequest bounds timeout on real HTTP mid-body stall and signal-ignoring fetch", async () => {
  // A) Real HTTP server that sends headers then stalls mid-body
  const stallingServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.write('{"partial":');
    // Intentionally never end response
  });
  await new Promise((resolve) => stallingServer.listen(0, "127.0.0.1", resolve));
  const stallPort = stallingServer.address().port;

  try {
    const start1 = Date.now();
    const res1 = await handleQuoteRequest(
      makeValidLead(),
      { CRM_PROVIDER: "webhook", CRM_WEBHOOK_URL: `http://127.0.0.1:${stallPort}/stall` },
      { timeoutMs: 120 }
    );
    const elapsed1 = Date.now() - start1;
    assert.equal(res1.status, 502);
    assert.ok(elapsed1 < 2500, `Mid-body stall took too long: ${elapsed1}ms`);

    // B) Signal-ignoring fetch that never resolves or rejects
    const start2 = Date.now();
    const res2 = await handleQuoteRequest(
      makeValidLead(),
      { CRM_PROVIDER: "webhook", CRM_WEBHOOK_URL: "https://example.com/hook" },
      {
        timeoutMs: 100,
        fetch: () => new Promise(() => {}),
      }
    );
    const elapsed2 = Date.now() - start2;
    assert.equal(res2.status, 502);
    assert.match(res2.body.providers[0].error, /timed out/i);
    assert.ok(elapsed2 < 2000, `Signal-ignoring fetch hung too long: ${elapsed2}ms`);
  } finally {
    stallingServer.closeAllConnections?.();
    await new Promise((resolve) => stallingServer.close(resolve));
  }

  // C) Isolated standalone Node 22 subprocess (zero other ref'd handles) must NOT exit 13 prematurely
  const standaloneCode = [
    "import { handleQuoteRequest } from './lib/quote-handler.mjs';",
    "const res = await handleQuoteRequest(",
    "  { leadType: 'residential', name: 'A', phone: '9375550192', email: 'a@example.com', city: 'Dayton', material: 'cedar' },",
    "  { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: 'https://example.com/hook' },",
    "  { timeoutMs: 80, fetch: () => new Promise(() => {}) }",
    ");",
    "console.log('STATUS=' + res.status);",
  ].join("\n");
  const sub = spawnSync(process.execPath, ["--input-type=module", "-e", standaloneCode], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 10_000,
  });
  assert.equal(
    sub.status,
    0,
    `Standalone timeout subprocess exited ${sub.status} (expected 0, not 13):\nSTDOUT:\n${sub.stdout}\nSTDERR:\n${sub.stderr}`
  );
  assert.match(sub.stdout, /STATUS=502/);
});

test("T5-04: Housecall Pro, Resend, and Formspree reject 200 text/html and 200 [] with 502", async () => {
  const makeHcpFetch = (leadsBody, leadsType) => async (url) => {
    if (String(url).endsWith("/customers")) {
      return new Response(JSON.stringify({ id: "cust_999" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (String(url).endsWith("/leads")) {
      return new Response(leadsBody, {
        status: 200,
        headers: { "Content-Type": leadsType },
      });
    }
    return new Response("Not Found", { status: 404 });
  };

  for (const [label, body, contentType] of [
    ["200 text/html", "<html><body>Unexpected HTML proxy page</body></html>", "text/html"],
    ["200 []", "[]", "application/json"],
  ]) {
    const hcpRes = await handleQuoteRequest(
      makeValidLead(),
      {
        CRM_PROVIDER: "housecallpro",
        HCP_API_KEY: "test_hcp_token_123",
        HCP_BASE_URL: "https://api.housecallpro.test",
      },
      { fetch: makeHcpFetch(body, contentType) }
    );
    assert.equal(hcpRes.status, 502, `Housecall Pro /leads must reject ${label} with 502`);
    assert.equal(hcpRes.body.code, "UPSTREAM_ERROR");
    assert.equal(hcpRes.body.providers[0].ok, false);
    assert.match(hcpRes.body.providers[0].error, /non-JSON/i);

    const resendRes = await handleQuoteRequest(
      makeValidLead(),
      {
        CRM_PROVIDER: "resend",
        RESEND_API_KEY: "re_test_123",
        RESEND_BASE_URL: "https://api.resend.test",
      },
      {
        fetch: async () =>
          new Response(body, {
            status: 200,
            headers: { "Content-Type": contentType },
          }),
      }
    );
    assert.equal(resendRes.status, 502, `Resend must reject ${label} with 502`);
    assert.equal(resendRes.body.code, "UPSTREAM_ERROR");
    assert.equal(resendRes.body.providers[0].ok, false);
    assert.match(resendRes.body.providers[0].error, /non-JSON/i);

    const formspreeRes = await handleQuoteRequest(
      makeValidLead(),
      {
        CRM_PROVIDER: "formspree",
        FORMSPREE_FORM_ID: "xtestform",
        FORMSPREE_BASE_URL: "https://formspree.test",
      },
      {
        fetch: async () =>
          new Response(body, {
            status: 200,
            headers: { "Content-Type": contentType },
          }),
      }
    );
    assert.equal(formspreeRes.status, 502, `Formspree must reject ${label} with 502`);
    assert.equal(formspreeRes.body.code, "UPSTREAM_ERROR");
    assert.equal(formspreeRes.body.providers[0].ok, false);
    assert.match(formspreeRes.body.providers[0].error, /non-JSON/i);
  }
});

test("T5-05: Multi-byte UTF-8 >64 KB payload cap parity across Vercel, Netlify v1/v2, Cloudflare, and chunked dev-server", async () => {
  // 22,000 euro signs = 66,000 UTF-8 bytes (> 65,536 byte cap), even though string length is 22,000 chars
  const bigObj = makeValidLead({ notes: "€".repeat(22_000) });
  const bigStr = JSON.stringify(bigObj);
  assert.ok(bigStr.length < 30_000, "String length must be < 30k chars to specifically test UTF-8 byte counting");
  assert.ok(Buffer.byteLength(bigStr, "utf8") > 65_536, "UTF-8 byte length must exceed 64 KB cap");

  // 1) Vercel: string, object, stream
  for (const req of [
    { method: "POST", body: bigStr, env: {} },
    { method: "POST", body: bigObj, env: {} },
    Object.assign(Readable.from([Buffer.from(bigStr, "utf8")]), { method: "POST", env: {} }),
  ]) {
    const res = makeMockRes();
    await vercelHandler(req, res);
    assert.equal(res.statusCode, 413, "Vercel must reject >64 KB multi-byte UTF-8 body with 413");
  }

  // 2) Netlify v2 (Web Request)
  const nfV2Res = await netlifyDefault(
    new Request("https://uprightfence.com/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bigStr,
    }),
    {}
  );
  assert.equal(nfV2Res.status, 413, "Netlify v2 must return 413");

  // 3) Netlify v1 (plain + base64)
  const nfV1Plain = await netlifyV1Handler({ httpMethod: "POST", body: bigStr, isBase64Encoded: false }, {});
  assert.equal(nfV1Plain.statusCode, 413, "Netlify v1 plain must return 413");

  const nfV1B64 = await netlifyV1Handler(
    { httpMethod: "POST", body: Buffer.from(bigStr, "utf8").toString("base64"), isBase64Encoded: true },
    {}
  );
  assert.equal(nfV1B64.statusCode, 413, "Netlify v1 base64 must return 413");

  // 4) Cloudflare Pages Functions
  const cfRes = await cloudflarePost({
    request: new Request("https://uprightfence.com/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bigStr,
    }),
    env: {},
  });
  assert.equal(cfRes.status, 413, "Cloudflare Pages must return 413");

  // 5) dev-server.mjs with chunked Transfer-Encoding (no Content-Length header)
  const devServer = createServer({ rootDir: ROOT, env: {} });
  await new Promise((resolve) => devServer.listen(0, "127.0.0.1", resolve));
  const port = devServer.address().port;
  try {
    const status = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          path: "/api/quote",
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Transfer-Encoding": "chunked",
          },
        },
        (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode));
        }
      );
      req.on("error", (err) => {
        // ECONNRESET/EPIPE can happen if server closes early after sending 413
        if (err.code === "ECONNRESET" || err.code === "EPIPE") return;
        reject(err);
      });
      const buf = Buffer.from(bigStr, "utf8");
      const mid = Math.floor(buf.length / 2);
      req.write(buf.subarray(0, mid));
      req.end(buf.subarray(mid));
    });
    assert.equal(status, 413, "dev-server.mjs chunked >64 KB multi-byte request must return 413");
  } finally {
    devServer.closeAllConnections?.();
    await new Promise((resolve) => devServer.close(resolve));
  }
});

test("T5-06: SSG prototype-key safety in estimator.mjs and service-area-map.mjs", () => {
  const data = loadSiteData(ROOT);
  const protoKeys = ["__proto__", "constructor", "toString", "valueOf", "hasOwnProperty"];

  for (const key of protoKeys) {
    const calc = estimator.calculateEstimate(data.services, { material: key, height: key });
    assert.equal(calc.materialKey, "cedar", `calculateEstimate failed fallback for ${key}`);
    assert.equal(calc.system.name, data.services.estimatorSystems.cedar.name);
    assert.equal(calc.rangeText, "$5,550 – $7,450");

    const html = estimator.renderEstimator({
      services: data.services,
      business: data.business,
      defaultMaterial: key,
    });
    assert.ok(html.includes('data-default-material="cedar"'), `renderEstimator leaked prototype key ${key}`);
    assert.ok(!html.includes(`data-default-material="${key}"`));
  }

  const mapHtml = serviceAreaMap.renderServiceAreaMap({
    cities: [
      {
        key: "toString",
        slug: "test-oh",
        route: "service-areas/test-oh/",
        name: "Testville",
        state: "OH",
        county: "Montgomery County",
        permitRequired: false,
        mapCoords: { x: 200, y: 200 },
      },
    ],
    business: data.business,
  });
  assert.ok(!mapHtml.includes("NaN"), "renderServiceAreaMap emitted NaN for prototype city.key");
  assert.ok(mapHtml.includes('x="212" y="204"'), "Expected fallback offset dx=12, dy=4 for unknown/proto key");
});

test("T5-07: In-process build() produces byte-for-byte deterministic HTML across all 31 routes", async () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "uf-t5-det-"));
  const b1 = path.join(tmpBase, "build1");
  const b2 = path.join(tmpBase, "build2");
  try {
    for (const dir of [b1, b2]) {
      fs.mkdirSync(path.join(dir, "assets", "js"), { recursive: true });
      fs.symlinkSync(path.join(ROOT, "src"), path.join(dir, "src"));
    }

    const res1 = await build({ rootDir: b1, silent: true });
    // Perturb SVG counter between builds to simulate interleaved smoke render
    visuals.renderFenceElevation("chainlink", { uid: "perturb" });
    visuals.renderFenceElevation("commercial-chainlink", { uid: "perturb2" });
    const res2 = await build({ rootDir: b2, silent: true });

    assert.equal(res1.pagesWritten.length, 42);
    assert.deepEqual(res1.pagesWritten, res2.pagesWritten);

    for (const rel of res1.pagesWritten) {
      const html1 = fs.readFileSync(path.join(b1, rel), "utf8");
      const html2 = fs.readFileSync(path.join(b2, rel), "utf8");
      assert.equal(html1, html2, `Non-deterministic HTML detected on ${rel}`);
    }
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test("T5-08: verify.mjs catches owner-added bad photos, pricing drift/inversions, root-absolute & single-quoted links", () => {
  const data = loadSiteData(ROOT);

  // 1) Owner-added photo (isStarterPhoto: false) missing, directory, or outside assets/img/
  const badPhotoData = structuredClone(data);
  badPhotoData.projects[0] = {
    ...badPhotoData.projects[0],
    isStarterPhoto: false,
    imageWebp: "assets/img/missing-owner-photo.webp",
    imageWebpSm: "assets/img/",
    imageJpg: "assets/hero-cedar-fence.jpg",
  };
  const photoErrors = validateSiteData(badPhotoData, ROOT);
  assert.ok(
    photoErrors.some((e) => e.includes("missing-owner-photo.webp")),
    `Expected missing owner photo error, got: ${JSON.stringify(photoErrors)}`
  );
  assert.ok(
    photoErrors.some((e) => e.includes("photo path is not a file")),
    `Expected non-file directory photo error, got: ${JSON.stringify(photoErrors)}`
  );
  assert.ok(
    photoErrors.some((e) => e.includes("must be inside assets/img/")),
    `Expected outside-assets/img/ error, got: ${JSON.stringify(photoErrors)}`
  );

  // 2) Inverted pricing bounds & service/estimator drift
  const badPricingData = structuredClone(data);
  badPricingData.services.services[0].lowPerFt = 999;
  badPricingData.services.services[0].highPerFt = 10;
  const pricingErrors = validateSiteData(badPricingData, ROOT);
  assert.ok(
    pricingErrors.some((e) => e.includes("invalid per-LF bounds")),
    `Expected invalid per-LF bounds error, got: ${JSON.stringify(pricingErrors)}`
  );
  assert.ok(
    pricingErrors.some((e) => e.includes("mismatches estimatorSystems.cedar.lowPerFt")),
    `Expected estimatorSystems mismatch error, got: ${JSON.stringify(pricingErrors)}`
  );

  // 3) Root-absolute links and single-quoted broken attributes
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uf-t5-links-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "ok.css"), "body{}");
    fs.writeFileSync(
      path.join(tmpDir, "index.html"),
      `<a href="/contact/">RootAbs</a><a href='does-not-exist/'>SingleBroken</a><img src='/assets/img/hero-cedar-fence.jpg' />`
    );
    const linkErrors = validateInternalLinks(tmpDir, ["index.html"]);
    assert.equal(linkErrors.length, 3, `Expected 3 link errors, got: ${JSON.stringify(linkErrors)}`);
    assert.ok(linkErrors.some((e) => e.includes('disallowed root-absolute reference "/contact/"')));
    assert.ok(linkErrors.some((e) => e.includes('broken relative reference "does-not-exist/"')));
    assert.ok(linkErrors.some((e) => e.includes('disallowed root-absolute reference "/assets/img/hero-cedar-fence.jpg"')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("T5-09: Dynamic JSON-LD AggregateOffer pricing & transparent dumpster-enclosures gate copy", () => {
  const mutated = loadSiteData(ROOT);
  for (const svc of mutated.services.services) {
    svc.lowPerFt = 99;
    svc.highPerFt = 199;
  }

  const assertDynamicPrices = (html, label) => {
    const blocks = extractJsonLdObjects(html);
    const graph = blocks.flatMap((b) => (Array.isArray(b["@graph"]) ? b["@graph"] : [b]));
    const serviceNode = graph.find((n) => n["@type"] === "Service");
    assert.ok(serviceNode && serviceNode.offers, `${label}: missing Service.offers JSON-LD`);
    assert.equal(serviceNode.offers.lowPrice, "99", `${label}: stale lowPrice`);
    assert.equal(serviceNode.offers.highPrice, "199", `${label}: stale highPrice`);
  };

  assertDynamicPrices(
    renderResidentialHubPage({
      data: mutated,
      basePath: "../",
      route: "/residential/",
      layout,
      schema,
      partials: PARTIALS,
    }),
    "residential-hub"
  );
  assertDynamicPrices(
    renderCommercialHubPage({
      data: mutated,
      basePath: "../",
      route: "/commercial/",
      layout,
      schema,
      partials: PARTIALS,
    }),
    "commercial-hub"
  );
  assertDynamicPrices(
    renderCityDetailPage(mutated.cities[0], {
      data: mutated,
      basePath: "../../",
      route: `/${mutated.cities[0].route}`,
      layout,
      schema,
      partials: PARTIALS,
    }),
    "city-detail"
  );

  // Built dumpster-enclosures page explicitly distinguishes $2,800+ manual double swing vs $4,800+ commercial cantilever
  const dumpsterHtml = fs.readFileSync(path.join(ROOT, "commercial", "dumpster-enclosures", "index.html"), "utf8");
  assert.match(dumpsterHtml, /\$2,800\+/);
  assert.match(dumpsterHtml, /\$4,800\+/);
  assert.match(dumpsterHtml, /double swing dumpster gates/i);
  assert.match(dumpsterHtml, /automated cantilever drive gates/i);
});

test("T5-10: renderLightboxModal escapes basePath against attribute/XSS injection", () => {
  const payload = '"><script>alert(1)</script>';
  const html = renderLightboxModal({ basePath: payload });
  assert.equal(html.includes("<script>alert(1)</script>"), false, "Raw <script> leaked in renderLightboxModal");
  assert.ok(html.includes("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("T5-11: vercel.json blocks static source/config exposure & .gitignore ignores .env.production", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  assert.ok(Array.isArray(vercel.rewrites));
  const rewriteMap = new Map(vercel.rewrites.map((r) => [r.source, r.destination]));

  const requiredProtected = [
    "/src/:path*",
    "/lib/:path*",
    "/server/:path*",
    "/scripts/:path*",
    "/tests/:path*",
    "/netlify/:path*",
    "/functions/:path*",
    "/package.json",
    "/package-lock.json",
    "/netlify.toml",
    "/vercel.json",
  ];
  for (const src of requiredProtected) {
    assert.equal(rewriteMap.get(src), "/404.html", `vercel.json must protect ${src} via /404.html rewrite`);
  }

  const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
  assert.match(gitignore, /\.env\.production|\.env\.\*/);

  const checkProd = spawnSync("git", ["check-ignore", ".env.production"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(checkProd.status, 0, ".env.production must be gitignored");

  const checkExample = spawnSync("git", ["check-ignore", ".env.example"], { cwd: ROOT, encoding: "utf8" });
  assert.notEqual(checkExample.status, 0, ".env.example must remain trackable");
});

test("T5-12: scripts/optimize-assets.py normalizes EXIF Orientation=6 on owner photos", () => {
  const py = `
import importlib.util, tempfile
from pathlib import Path
from PIL import Image

spec = importlib.util.spec_from_file_location("opt", "${path.join(ROOT, "scripts", "optimize-assets.py").replace(/\\/g, "\\\\")}")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

with tempfile.TemporaryDirectory() as td:
    p = Path(td) / "exif6.jpg"
    # Raw 1200x800: top half red, bottom half blue, tagged EXIF Orientation=6 (Rotate 90 CW)
    img = Image.new("RGB", (1200, 800), (255, 0, 0))
    for y in range(400, 800):
        for x in range(1200):
            img.putpixel((x, y), (0, 0, 255))
    exif = img.getexif()
    exif[274] = 6
    img.save(p, format="JPEG", quality=95, exif=exif)

    oriented = mod.open_oriented_image(p)
    assert oriented.size == (800, 1200), f"Expected (800, 1200) after EXIF transpose, got {oriented.size}"
    # After 90 CW rotation, old top (red) is on the right (x=700), old bottom (blue) is on the left (x=100)
    right_px = oriented.getpixel((700, 600))
    left_px = oriented.getpixel((100, 600))
    assert right_px[0] > 200 and right_px[2] < 50, f"Expected red on right after transpose, got {right_px}"
    assert left_px[2] > 200 and left_px[0] < 50, f"Expected blue on left after transpose, got {left_px}"
print("EXIF_OK")
`;
  const proc = spawnSync("python3", ["-c", py], { cwd: ROOT, encoding: "utf8" });
  assert.equal(proc.status, 0, `EXIF check failed:\nSTDOUT:\n${proc.stdout}\nSTDERR:\n${proc.stderr}`);
  assert.match(proc.stdout, /EXIF_OK/);
});

/* ============================================================================
 * PART B — Heading Hierarchy, CSS, DOM, A11y & Chromium Browser Regressions
 * ========================================================================== */

test("T5-13: All 42 built HTML routes have zero heading level skips (including footer & subpage widgets)", () => {
  const data = loadSiteData(ROOT);
  const routes = getRoutes(data);
  assert.equal(routes.length, 42);

  for (const entry of routes) {
    const html = fs.readFileSync(path.join(ROOT, entry.outputFile), "utf8");
    const levels = [...html.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
    assert.ok(levels.length >= 2, `${entry.outputFile}: expected at least 2 headings`);
    assert.equal(levels[0], 1, `${entry.outputFile}: first heading should be h1, got h${levels[0]}`);
    for (let i = 1; i < levels.length; i += 1) {
      assert.ok(
        levels[i] <= levels[i - 1] + 1,
        `${entry.outputFile}: skipped heading level h${levels[i - 1]} -> h${levels[i]} at index ${i}`
      );
    }
  }
});

function runPythonAsync(script, args = [], timeoutMs = 90_000) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", ["-c", script, ...args], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Python Playwright subprocess timed out after ${timeoutMs}ms\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`));
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

test("T5-14: Browser — Nav resize/tabout, 320px clearance on all 31 routes, WCAG contrast, estimator labels & lightbox", async () => {
  const server = createServer({ rootDir: ROOT, env: {} });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const routes = getRoutes(loadSiteData(ROOT)).map((r) => r.route);

  const pyScript = String.raw`
import json, sys
from playwright.sync_api import sync_playwright

base = sys.argv[1]
routes = json.loads(sys.argv[2])

def rel_lum(r, g, b):
    def chan(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b)

def parse_rgba(s):
    parts = [float(x.strip()) for x in s.split("(")[1].split(")")[0].split(",")]
    if len(parts) == 3:
        return (parts[0], parts[1], parts[2], 1.0)
    return (parts[0], parts[1], parts[2], parts[3])

def composite_rgba(fg_rgba, bg_rgb):
    a = fg_rgba[3]
    return (
        fg_rgba[0] * a + bg_rgb[0] * (1.0 - a),
        fg_rgba[1] * a + bg_rgb[1] * (1.0 - a),
        fg_rgba[2] * a + bg_rgb[2] * (1.0 - a),
    )

def effective_bg(bg_chain):
    rgb = (255.0, 255.0, 255.0)
    for bg_str in reversed(bg_chain):
        rgb = composite_rgba(parse_rgba(bg_str), rgb)
    return rgb

def contrast_ratio_chain(fg_str, bg_chain):
    bg_rgb = effective_bg(bg_chain)
    fg_rgba = parse_rgba(fg_str)
    fg_rgb = composite_rgba(fg_rgba, bg_rgb)
    l1 = rel_lum(*fg_rgb)
    l2 = rel_lum(*bg_rgb)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)

def measure_selector(pg, selector):
    return pg.evaluate("""(sel) => Array.from(document.querySelectorAll(sel)).map(el => {
        const cs = getComputedStyle(el);
        const bgChain = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
            bgChain.push(getComputedStyle(cur).backgroundColor);
            cur = cur.parentElement;
        }
        return {
            text: (el.textContent || '').trim(),
            fg: cs.color,
            bgChain,
            fontSize: parseFloat(cs.fontSize),
        };
    })""", selector)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])

    # 1) Mobile -> Desktop resize auto-closes #mobile-drawer
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.route("https://fonts.**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{base}/", wait_until="load")
    page.locator("#mobile-menu-btn").click()
    assert page.locator("#mobile-drawer").is_visible(), "Drawer should open at 390px"
    assert page.locator("#mobile-menu-btn").get_attribute("aria-expanded") == "true"

    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(120)
    assert not page.locator("#mobile-drawer").is_visible(), "#mobile-drawer stuck visible on 1440px resize"
    assert page.locator("#mobile-drawer").evaluate("el => el.hidden") is True
    assert page.locator("#mobile-menu-btn").get_attribute("aria-expanded") == "false"

    # 2) Desktop dropdown Tab-out closes #nav-dd-residential
    res_toggle = page.locator('[data-dropdown-toggle="residential"]')
    res_menu = page.locator("#nav-dd-residential")
    res_toggle.focus()
    page.keyboard.press("ArrowDown")
    assert res_menu.is_visible(), "Residential dropdown should open on ArrowDown"
    for _ in range(6):
        page.keyboard.press("Tab")
        if not res_menu.is_visible():
            break
    assert not res_menu.is_visible(), "#nav-dd-residential stayed open after Tabbing past last item"
    assert res_toggle.get_attribute("aria-expanded") == "false"

    # 3) WCAG 2.1 AA contrast (>= 4.5:1) on .btn-primary, .direct-contact-card .eyebrow,
    #    .city-permit-pill (plus font-size <= 12px), and .warranty-duration-pill + estimator .group-label styles
    for sel, min_count in [
        (".btn-primary", 2),
        (".btn-primary.btn-sm", 1),
        (".direct-contact-card .eyebrow", 1),
        (".city-permit-pill", 9),
        (".warranty-duration-pill", 1),
    ]:
        items = measure_selector(page, sel)
        assert len(items) >= min_count, f"/: expected >= {min_count} matches for {sel}, got {len(items)}"
        for item in items:
            ratio = contrast_ratio_chain(item["fg"], item["bgChain"])
            assert ratio >= 4.5, f"/: {sel} ({item['text']!r}) contrast {ratio:.2f}:1 < 4.5:1 ({item})"
            if sel == ".city-permit-pill":
                assert item["fontSize"] <= 12.0, f"/: .city-permit-pill fontSize {item['fontSize']}px > 12px ({item})"

    label_styles = page.evaluate("""() => Array.from(document.querySelectorAll('[data-estimator] .group-label')).map(el => {
        const cs = getComputedStyle(el);
        return { tag: el.tagName, weight: cs.fontWeight, mb: parseFloat(cs.marginBottom) };
    })""")
    assert len(label_styles) == 5, f"Expected 5 estimator .group-label headings, got {len(label_styles)}"
    for lbl in label_styles:
        assert int(lbl["weight"]) >= 700, f"Estimator .group-label not bold: {lbl}"
        assert lbl["mb"] >= 8, f"Estimator .group-label missing bottom margin: {lbl}"

    # Verify .direct-contact-card .eyebrow on /contact/ and .city-permit-pill on /service-areas/
    page.goto(f"{base}/contact/", wait_until="load")
    contact_eyebrows = measure_selector(page, ".direct-contact-card .eyebrow")
    assert len(contact_eyebrows) >= 1, "/contact/: missing .direct-contact-card .eyebrow"
    for item in contact_eyebrows:
        ratio = contrast_ratio_chain(item["fg"], item["bgChain"])
        assert ratio >= 4.5, f"/contact/: .direct-contact-card .eyebrow contrast {ratio:.2f}:1 < 4.5:1 ({item})"

    page.goto(f"{base}/service-areas/", wait_until="load")
    sa_pills = measure_selector(page, ".city-permit-pill")
    assert len(sa_pills) >= 9, f"/service-areas/: expected >= 9 .city-permit-pill badges, got {len(sa_pills)}"
    for item in sa_pills:
        ratio = contrast_ratio_chain(item["fg"], item["bgChain"])
        assert ratio >= 4.5, f"/service-areas/: .city-permit-pill ({item['text']!r}) contrast {ratio:.2f}:1 < 4.5:1 ({item})"
        assert item["fontSize"] <= 12.0, f"/service-areas/: .city-permit-pill fontSize {item['fontSize']}px > 12px ({item})"

    # 4) Gallery lightbox Shift+Tab focus trap, full SVG ID re-namespacing, and trimmed ?category=
    page.goto(f"{base}/gallery/?category=%20wood%20", wait_until="load")
    assert page.locator("#gallery-count").inner_text().strip() == "Showing 2 of 8 projects", (
        f"Expected trimmed ?category=wood to show 2 of 8, got: {page.locator('#gallery-count').inner_text()}"
    )
    page.locator('[data-filter="all"]').click()

    # Inject SVG defs + stroke/clip-path/mask/filter/marker-end/use href into an SVG-only project card
    # (or synthesize an SVG fallback on the last card in-memory when all gallery projects have photos)
    svg_card_id = page.evaluate("""() => {
        const ns = 'http://www.w3.org/2000/svg';
        let card = Array.from(document.querySelectorAll('.project-card')).find(c => c.querySelector('.project-thumb svg'));
        if (!card) {
            card = document.querySelector('.project-card');
            const pid = card.getAttribute('data-project-id');
            const proj = (window.UPRIGHT_DATA && window.UPRIGHT_DATA.projects || []).find(p => p.id === pid);
            if (proj) { proj.imageWebp = ''; proj.imageWebpSm = ''; proj.imageJpg = ''; }
            const thumb = card.querySelector('.project-thumb');
            const freshSvg = document.createElementNS(ns, 'svg');
            freshSvg.setAttribute('viewBox', '0 0 400 240');
            thumb.innerHTML = '';
            thumb.appendChild(freshSvg);
        }
        const svg = card.querySelector('.project-thumb svg');
        const defs = document.createElementNS(ns, 'defs');
        const clip = document.createElementNS(ns, 'clipPath'); clip.setAttribute('id', 't5-clip');
        const grad = document.createElementNS(ns, 'linearGradient'); grad.setAttribute('id', 't5-grad');
        const mask = document.createElementNS(ns, 'mask'); mask.setAttribute('id', 't5-mask');
        const flt = document.createElementNS(ns, 'filter'); flt.setAttribute('id', 't5-flt');
        const mrk = document.createElementNS(ns, 'marker'); mrk.setAttribute('id', 't5-mrk');
        defs.append(clip, grad, mask, flt, mrk);
        svg.prepend(defs);
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('data-t5-probe', '1');
        r.setAttribute('stroke', 'url(#t5-grad)');
        r.setAttribute('clip-path', 'url(#t5-clip)');
        r.setAttribute('mask', 'url(#t5-mask)');
        r.setAttribute('filter', 'url(#t5-flt)');
        r.setAttribute('marker-end', 'url(#t5-mrk)');
        svg.append(r);
        const u = document.createElementNS(ns, 'use');
        u.setAttribute('data-t5-use', '1');
        u.setAttribute('href', '#t5-clip');
        svg.append(u);
        return card.getAttribute('data-project-id');
    }""")
    page.locator(f'[data-project-open="{svg_card_id}"]').click()
    assert page.locator("#project-lightbox").is_visible()

    svg_check = page.evaluate("""() => {
        const lb = document.querySelector('#project-lightbox .lightbox-media svg');
        const ids = Array.from(lb.querySelectorAll('[id]')).map(el => el.id);
        const r = lb.querySelector('[data-t5-probe="1"]');
        const u = lb.querySelector('[data-t5-use="1"]');
        const allIds = Array.from(document.querySelectorAll('[id]')).map(el => el.id);
        return {
            ids,
            dupes: allIds.length - new Set(allIds).size,
            stroke: r.getAttribute('stroke'),
            clipPath: r.getAttribute('clip-path'),
            mask: r.getAttribute('mask'),
            filter: r.getAttribute('filter'),
            markerEnd: r.getAttribute('marker-end'),
            useHref: u.getAttribute('href'),
        };
    }""")
    assert svg_check["dupes"] == 0, f"Duplicate DOM IDs found with lightbox open: {svg_check}"
    assert svg_check["stroke"] == "url(#t5-grad-lb)", svg_check
    assert svg_check["clipPath"] == "url(#t5-clip-lb)", svg_check
    assert svg_check["mask"] == "url(#t5-mask-lb)", svg_check
    assert svg_check["filter"] == "url(#t5-flt-lb)", svg_check
    assert svg_check["markerEnd"] == "url(#t5-mrk-lb)", svg_check
    assert svg_check["useHref"] == "#t5-clip-lb", svg_check

    # Shift+Tab from .lightbox-dialog must stay trapped inside dialog
    page.locator("#project-lightbox .lightbox-dialog").focus()
    page.keyboard.press("Shift+Tab")
    trapped = page.evaluate("() => document.querySelector('#project-lightbox .lightbox-dialog').contains(document.activeElement)")
    assert trapped is True, "Shift+Tab from .lightbox-dialog escaped modal focus trap"
    page.keyboard.press("Escape")
    assert not page.locator("#project-lightbox").is_visible()
    ctx.close()

    # 5) 768x1024 and 320x568 mobile drawer / sticky bar clearance + zero horizontal overflow across ALL 31 routes
    tctx = browser.new_context(viewport={"width": 768, "height": 1024})
    tctx.route("https://fonts.**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    tpage = tctx.new_page()
    tpage.on("pageerror", lambda e: errors.append(str(e)))
    tpage.goto(f"{base}/", wait_until="load")
    tpage.locator("#mobile-menu-btn").click()
    clearance_768 = tpage.evaluate("""() => {
        const dr = document.getElementById('mobile-drawer').getBoundingClientRect();
        const sb = document.querySelector('.mobile-sticky-bar').getBoundingClientRect();
        const padBottom = parseFloat(getComputedStyle(document.body).paddingBottom);
        return { drawerBottom: dr.bottom, stickyTop: sb.top, stickyHeight: sb.height, padBottom };
    }""")
    assert clearance_768["drawerBottom"] <= clearance_768["stickyTop"], f"768px drawer overlaps sticky bar: {clearance_768}"
    assert clearance_768["padBottom"] >= clearance_768["stickyHeight"], f"768px body paddingBottom too small: {clearance_768}"
    tctx.close()

    mctx = browser.new_context(viewport={"width": 320, "height": 568})
    mctx.route("https://fonts.**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    mpage = mctx.new_page()
    mpage.on("pageerror", lambda e: errors.append(str(e)))
    mpage.goto(f"{base}/", wait_until="load")
    mpage.locator("#mobile-menu-btn").click()
    clearance = mpage.evaluate("""() => {
        const dr = document.getElementById('mobile-drawer').getBoundingClientRect();
        const sb = document.querySelector('.mobile-sticky-bar').getBoundingClientRect();
        const padBottom = parseFloat(getComputedStyle(document.body).paddingBottom);
        return { drawerBottom: dr.bottom, stickyTop: sb.top, stickyHeight: sb.height, padBottom };
    }""")
    assert clearance["drawerBottom"] <= clearance["stickyTop"] + 0.5, f"320px drawer overlaps sticky bar: {clearance}"
    assert clearance["padBottom"] >= clearance["stickyHeight"], f"320px body paddingBottom too small: {clearance}"

    # Verify 20x20 map hotspots at 320x568 and zero horizontal overflow across all 31 routes
    for route in routes:
        url = f"{base}{route}"
        resp = mpage.goto(url, wait_until="load")
        assert resp.status == 200, f"{route}: HTTP {resp.status}"
        sw = mpage.evaluate("() => document.documentElement.scrollWidth")
        assert sw <= 320, f"Horizontal overflow at 320px on {route}: scrollWidth={sw}"
        if route == "/service-areas/":
            hs = mpage.evaluate("() => { const el = document.querySelector('.map-city-hotspot'); const cs = getComputedStyle(el); return [parseFloat(cs.width), parseFloat(cs.height)]; }")
            assert hs == [20.0, 20.0], f"Expected 20x20 map hotspot at 320px, got {hs}"
    resp_404 = mpage.goto(f"{base}/does-not-exist-t5/", wait_until="load")
    assert resp_404.status == 404, f"Expected 404 for unknown route, got {resp_404.status}"

    assert len(errors) == 0, f"Page errors detected: {errors}"
    mctx.close()
    browser.close()
print("BROWSER_GROUP1_OK")
`;

  try {
    const proc = await runPythonAsync(pyScript, [`http://127.0.0.1:${port}`, JSON.stringify(routes)], 90_000);
    assert.equal(proc.status, 0, `Browser Group 1 failed:\nSTDOUT:\n${proc.stdout}\nSTDERR:\n${proc.stderr}`);
    assert.match(proc.stdout, /BROWSER_GROUP1_OK/);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("T5-15: Browser — Lead connector timeline hydration/reset, ArrowLeft, synthetic fallback, 503 live region & 502->400->200 recovery", async () => {
  let webhookStatus = 502;
  const webhookServer = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (webhookStatus === 200) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } else {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Simulated upstream outage" }));
      }
    });
  });
  await new Promise((resolve) => webhookServer.listen(0, "127.0.0.1", resolve));
  const whPort = webhookServer.address().port;

  // Control server endpoint so Python can switch webhook mode 502 -> 200 cleanly
  const ctrlServer = http.createServer((req, res) => {
    if (req.url === "/set-200") webhookStatus = 200;
    else if (req.url === "/set-502") webhookStatus = 502;
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(String(webhookStatus));
  });
  await new Promise((resolve) => ctrlServer.listen(0, "127.0.0.1", resolve));
  const ctrlPort = ctrlServer.address().port;

  const liveServer = createServer({
    rootDir: ROOT,
    env: {
      CRM_PROVIDER: "webhook",
      CRM_WEBHOOK_URL: `http://127.0.0.1:${whPort}/hook`,
    },
  });
  await new Promise((resolve) => liveServer.listen(0, "127.0.0.1", resolve));
  const livePort = liveServer.address().port;

  const unconfServer = createServer({ rootDir: ROOT, env: {} });
  await new Promise((resolve) => unconfServer.listen(0, "127.0.0.1", resolve));
  const unconfPort = unconfServer.address().port;

  const pyScript = String.raw`
import sys, urllib.request
from playwright.sync_api import sync_playwright

live_base = sys.argv[1]
unconf_base = sys.argv[2]
ctrl_base = sys.argv[3]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    ctx.route("https://fonts.**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    # 1) ?timeline= hydration (standalone & combined with ?mode=commercial)
    page.goto(f"{live_base}/contact/?timeline=60days", wait_until="load")
    assert page.locator("#quote-timeline").input_value() == "60days"

    page.goto(f"{live_base}/contact/?mode=commercial&timeline=30days", wait_until="load")
    assert page.locator("#quote-timeline").input_value() == "30days"

    # 2) ArrowLeft wraparound formula verification (testing backward wraparound with 3 synthetic tabs)
    arrow_check = page.evaluate("""() => {
        const tabs = Array.from(document.querySelectorAll('[data-quote-mode]'));
        // Verify source behavior & real DOM keyboard navigation
        tabs[0].focus();
        tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        const afterLeftFrom0 = document.activeElement?.getAttribute('data-quote-mode');
        tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        const afterLeftFrom1 = document.activeElement?.getAttribute('data-quote-mode');
        return { afterLeftFrom0, afterLeftFrom1 };
    }""")
    assert arrow_check == {"afterLeftFrom0": "commercial", "afterLeftFrom1": "residential"}, arrow_check

    # 3) Stuck 'bid' timeline resets to 'asap' when switching commercial -> residential (both estimator & tab click)
    page.goto(f"{live_base}/", wait_until="load")
    page.locator('[data-est-material="commercial"]').click()
    page.locator("#send-est-to-quote").click()
    assert page.locator("#quote-timeline").input_value() == "bid"
    page.locator('[data-est-material="cedar"]').click()
    page.locator("#send-est-to-quote").click()
    assert page.locator("#quote-timeline").input_value() == "asap", (
        f"Expected timeline reset to 'asap', got {page.locator('#quote-timeline').input_value()}"
    )

    page.locator('[data-open-quote-mode="commercial"]').first.click()
    assert page.locator("#quote-timeline").input_value() == "bid"
    page.locator('[data-quote-mode="residential"]').click()
    assert page.locator("#quote-timeline").input_value() == "asap"

    # 4) Synthetic estimate with negative/missing feet + 503 live-region status message
    page.goto(f"{unconf_base}/", wait_until="load")
    page.evaluate("""() => {
        document.dispatchEvent(new CustomEvent('upright:apply-estimate', {
            detail: { material: 'cedar', feet: -5, height: 6, walkGates: 1, driveGates: 0, range: '$1,800 – $2,450' }
        }));
    }""")
    page.fill("#quote-name", "Taylor Brooks")
    page.fill("#quote-phone", "(937) 555-0188")
    page.fill("#quote-email", "taylor@example.com")
    page.fill("#quote-city", "Dayton")
    page.click("#quote-submit-btn")
    page.locator("#quote-fallback").wait_for(state="visible", timeout=5000)

    summary_val = page.locator("#quote-fallback-summary").input_value()
    mailto_href = page.locator("#quote-fallback-mailto").get_attribute("href") or ""
    status_text = page.locator("#quote-status").inner_text().strip()
    assert "undefined" not in summary_val.lower(), f"Found 'undefined' in fallback summary: {summary_val}"
    assert "undefined" not in mailto_href.lower(), f"Found 'undefined' in mailto href: {mailto_href}"
    assert len(status_text) >= 20, f"503 #quote-status should announce fallback cleanly, got: {status_text!r}"

    # 5) 502 fallback -> validation error hides stale fallback & wires aria-describedby -> 200 retry succeeds
    urllib.request.urlopen(f"{ctrl_base}/set-502").read()
    page.goto(f"{live_base}/contact/", wait_until="load")
    page.fill("#quote-name", "Sam Rivera")
    page.fill("#quote-phone", "(937) 555-0199")
    page.fill("#quote-email", "sam@example.com")
    page.fill("#quote-city", "Beavercreek")
    page.click("#quote-submit-btn")
    page.locator("#quote-fallback").wait_for(state="visible", timeout=5000)

    # Now invalidate email and re-submit
    page.fill("#quote-email", "not-an-email")
    page.click("#quote-submit-btn")
    assert not page.locator("#quote-fallback").is_visible(), "Stale #quote-fallback remained visible on validation error"

    a11y_err = page.evaluate("""() => {
        const input = document.getElementById('quote-email');
        const descId = input.getAttribute('aria-describedby');
        const errEl = descId ? document.getElementById(descId) : null;
        return {
            ariaInvalid: input.getAttribute('aria-invalid'),
            descId,
            errExists: Boolean(errEl),
            errRole: errEl ? errEl.getAttribute('role') : null,
            errText: errEl ? errEl.textContent : '',
        };
    }""")
    assert a11y_err["ariaInvalid"] == "true", a11y_err
    assert a11y_err["descId"] == "quote-email-error", a11y_err
    assert a11y_err["errExists"] is True, a11y_err
    assert a11y_err["errRole"] is None, f"Per-field span should not have redundant role=alert: {a11y_err}"

    # Typing clears aria-invalid and aria-describedby; switching upstream to 200 recovers to #quote-success
    urllib.request.urlopen(f"{ctrl_base}/set-200").read()
    page.fill("#quote-email", "sam@example.com")
    cleared_desc = page.locator("#quote-email").get_attribute("aria-describedby")
    assert cleared_desc is None, f"aria-describedby should clear on input, got {cleared_desc}"

    page.click("#quote-submit-btn")
    page.locator("#quote-success").wait_for(state="visible", timeout=5000)
    assert not page.locator("#quote-fallback").is_visible()
    assert len(errors) == 0, f"Page errors detected: {errors}"

    ctx.close()
    browser.close()
print("BROWSER_GROUP2_OK")
`;

  try {
    const proc = await runPythonAsync(
      pyScript,
      [`http://127.0.0.1:${livePort}`, `http://127.0.0.1:${unconfPort}`, `http://127.0.0.1:${ctrlPort}`],
      90_000
    );
    assert.equal(proc.status, 0, `Browser Group 2 failed:\nSTDOUT:\n${proc.stdout}\nSTDERR:\n${proc.stderr}`);
    assert.match(proc.stdout, /BROWSER_GROUP2_OK/);
  } finally {
    liveServer.closeAllConnections?.();
    unconfServer.closeAllConnections?.();
    webhookServer.closeAllConnections?.();
    ctrlServer.closeAllConnections?.();
    await Promise.all([
      new Promise((r) => liveServer.close(r)),
      new Promise((r) => unconfServer.close(r)),
      new Promise((r) => webhookServer.close(r)),
      new Promise((r) => ctrlServer.close(r)),
    ]);
  }
});

test("T5-16: lead-connector.js ArrowLeft wraparound uses (i - 1 + len) % len rather than (i + 1) % len", () => {
  const js = fs.readFileSync(path.join(ROOT, "assets", "js", "lead-connector.js"), "utf8");
  assert.match(js, /event\.key === "ArrowLeft"[\s\S]{0,80}\(i - 1 \+ modeTabs\.length\) % modeTabs\.length/);
});
