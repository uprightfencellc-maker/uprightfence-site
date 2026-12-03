/**
 * Phase 3 Test Suite:
 * - Satellite map haversine footage math & path calculation
 * - Cloudflare R2 yard photo upload handler (magic-byte validation, size limits, 503 unconfigured, 201 upload)
 * - Quote handler sanitization & Resend rendering for estimator.mapSummary & photos
 * - Live Playwright browser E2E: map draw -> estimator -> quote form -> R2 photo upload -> booking CTA
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  haversineFeet,
  calculatePathFeet,
  buildGoogleSatelliteLink,
} from '../assets/js/map-estimator.js';
import {
  detectImageFormat,
  handlePhotoUpload,
  MAX_PHOTO_BYTES,
} from '../lib/photo-upload.mjs';
import {
  onRequestPost as cfPhotoPost,
  onRequestOptions as cfPhotoOptions,
  onRequest as cfPhotoFallback,
} from '../functions/api/quote-photo.js';
import { validateLeadPayload, handleQuoteRequest } from '../lib/quote-handler.mjs';
import { createServer } from '../server/dev-server.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('P3-01: Satellite map haversine geometry accurately calculates open runs and closed yard loops in feet', () => {
  // 0.001 degrees of latitude in Dayton, OH is ~364.2 ft
  const northSouth = haversineFeet(39.7589, -84.1916, 39.7599, -84.1916);
  assert.ok(northSouth > 360 && northSouth < 369, `Expected ~364 ft, got ${northSouth}`);

  // Rectangular ~100 ft x 60 ft backyard
  const pts = [
    { lat: 39.7589, lng: -84.1916 },
    { lat: 39.7589, lng: -84.19125 }, // ~98 ft east
    { lat: 39.759065, lng: -84.19125 }, // ~60 ft north
    { lat: 39.759065, lng: -84.1916 }, // ~98 ft west
  ];
  const openCalc = calculatePathFeet(pts, false);
  assert.equal(openCalc.segmentCount, 3);
  assert.ok(openCalc.totalFeet >= 250 && openCalc.totalFeet <= 265, `Unexpected open feet: ${openCalc.totalFeet}`);

  const loopCalc = calculatePathFeet(pts, true);
  assert.equal(loopCalc.segmentCount, 4);
  assert.ok(loopCalc.totalFeet >= 310 && loopCalc.totalFeet <= 325, `Unexpected closed loop feet: ${loopCalc.totalFeet}`);

  const link = buildGoogleSatelliteLink(loopCalc.centerLat, loopCalc.centerLng);
  assert.match(link, /^https:\/\/www\.google\.com\/maps\/@39\.75\d+,-84\.19\d+,19z\/data=!3m1!1e3$/);
});

test('P3-02: Photo upload handler uses strictly Web Platform APIs, validates magic bytes, enforces 1 MB cap, and writes to R2', async () => {
  for (const rel of ['lib/photo-upload.mjs', 'functions/api/quote-photo.js']) {
    const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/\bnode:[a-z]+/.test(code), false, `${rel} must not import node:*`);
    assert.equal(/\bBuffer\b/.test(code), false, `${rel} must not use Buffer`);
    assert.equal(/\bprocess\./.test(code), false, `${rel} must not access process.*`);
  }

  // Magic-byte verification
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const fakeWebp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const svgSpoof = new TextEncoder().encode('<svg onload="alert(1)"></svg>');

  assert.deepEqual(detectImageFormat(fakeJpeg), { ext: 'jpg', mime: 'image/jpeg' });
  assert.deepEqual(detectImageFormat(fakePng), { ext: 'png', mime: 'image/png' });
  assert.deepEqual(detectImageFormat(fakeWebp), { ext: 'webp', mime: 'image/webp' });
  assert.equal(detectImageFormat(svgSpoof), null);

  // OPTIONS & 405
  assert.equal((await cfPhotoOptions({ env: {} })).status, 204);
  assert.equal((await cfPhotoFallback()).status, 405);

  // 503 when R2 binding not configured
  const uncfg = await cfPhotoPost({
    request: new Request('https://uprightfence.com/api/quote-photo', { method: 'POST', body: fakeJpeg }),
    env: {},
  });
  assert.equal(uncfg.status, 503);

  // Mock R2 bucket
  const storedObjects = new Map();
  const mockBucket = {
    async put(key, bytes, opts) {
      storedObjects.set(key, { bytes, opts });
    },
  };
  const r2Env = {
    QUOTE_PHOTOS_BUCKET: mockBucket,
    QUOTE_PHOTOS_PUBLIC_BASE_URL: 'https://photos.uprightfence.com',
  };

  // Reject spoofed SVG with 415
  const spoofRes = await handlePhotoUpload(
    new Request('https://uprightfence.com/api/quote-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: svgSpoof,
    }),
    r2Env,
  );
  assert.equal(spoofRes.status, 415);

  // Reject oversized >1 MB payload with 413
  const bigBytes = new Uint8Array(MAX_PHOTO_BYTES + 10);
  bigBytes.set(fakeJpeg, 0);
  const bigRes = await handlePhotoUpload(
    new Request('https://uprightfence.com/api/quote-photo', { method: 'POST', body: bigBytes }),
    r2Env,
  );
  assert.equal(bigRes.status, 413);

  // Accept valid JPEG -> 201 + R2 key + public URL
  const okRes = await handlePhotoUpload(
    new Request('https://uprightfence.com/api/quote-photo', { method: 'POST', body: fakeJpeg }),
    r2Env,
    { now: new Date('2026-05-15T12:00:00Z') },
  );
  assert.equal(okRes.status, 201);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);
  assert.match(okJson.key, /^leads\/2026-05-15\/[a-f0-9]{24}\.jpg$/);
  assert.equal(okJson.url, `https://photos.uprightfence.com/${okJson.key}`);
  assert.equal(storedObjects.has(okJson.key), true);
});

test('P3-03: quote-handler sanitizes mapSummary & photos (blocking javascript: URLs) and Resend renders both safely', async () => {
  const val = validateLeadPayload({
    leadType: 'residential',
    name: 'Sam Rivera',
    phone: '(937) 555-0199',
    email: 'sam@example.com',
    city: 'Kettering',
    material: 'cedar',
    estimator: {
      feet: 215,
      height: 6,
      walkGates: 1,
      driveGates: 0,
      tearOut: false,
      range: '$7,300 – $9,900',
      mapSummary: {
        measuredFeet: 215,
        segments: 4,
        centerLat: 39.6895,
        centerLng: -84.1688,
        closedLoop: true,
        mapUrl: 'javascript:alert(1)',
      },
    },
    photos: [
      { filename: 'backyard.jpg', key: 'leads/2026-05-15/abc.jpg', url: 'https://photos.uprightfence.com/leads/2026-05-15/abc.jpg', sizeKb: 142, uploaded: true },
      { filename: 'bad.jpg', url: 'javascript:alert(2)', sizeKb: 50, uploaded: false },
      { filename: 'p3.jpg', sizeKb: 80, uploaded: false },
      { filename: 'p4-overflow-ignored.jpg', sizeKb: 90, uploaded: false },
    ],
  });

  assert.equal(val.ok, true);
  assert.equal(val.value.estimator.mapSummary.measuredFeet, 215);
  // javascript: mapUrl replaced with safe generated Google Maps link
  assert.ok(val.value.estimator.mapSummary.mapUrl.startsWith('https://www.google.com/maps/@39.6895,-84.1688,19z'));
  // Max 3 photos, javascript: URL stripped
  assert.equal(val.value.photos.length, 3);
  assert.equal(val.value.photos[1].url, undefined);

  // Verify Resend email includes satellite view link & photo links
  let sentBody = null;
  const res = await handleQuoteRequest(
    {
      leadType: 'residential',
      name: 'Sam Rivera',
      phone: '(937) 555-0199',
      email: 'sam@example.com',
      city: 'Kettering',
      material: 'cedar',
      estimator: val.value.estimator,
      photos: val.value.photos,
    },
    { CRM_PROVIDER: 'resend', RESEND_API_KEY: 're_test_key_00000001' },
    {
      fetch: async (_url, init) => {
        sentBody = JSON.parse(init.body);
        return new Response(JSON.stringify({ id: 'em_map_1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
  );
  assert.equal(res.status, 200);
  assert.ok(sentBody.html.includes('Satellite Map Measure'));
  assert.ok(sentBody.html.includes('Open Satellite View'));
  assert.ok(sentBody.html.includes('Yard / Survey Photos'));
  assert.ok(sentBody.html.includes('https://photos.uprightfence.com/leads/2026-05-15/abc.jpg'));
  assert.ok(sentBody.text.includes('Satellite Map Measure:'));
});

test('P3-04: Browser — Satellite map measure -> estimator -> quote form -> R2 photo upload -> post-quote booking CTA', async () => {
  const receivedLeads = [];
  const uploadedR2 = new Map();

  const webhookServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      receivedLeads.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
  const whPort = webhookServer.address().port;

  const devServer = createServer({
    rootDir: ROOT,
    env: {
      CRM_PROVIDER: 'webhook',
      CRM_WEBHOOK_URL: `http://127.0.0.1:${whPort}/lead`,
      QUOTE_PHOTOS_BUCKET: {
        async put(key, bytes, opts) {
          uploadedR2.set(key, { size: bytes.byteLength, opts });
        },
      },
      QUOTE_PHOTOS_PUBLIC_BASE_URL: 'https://photos.uprightfence.com',
    },
  });
  await new Promise((resolve) => devServer.listen(0, '127.0.0.1', resolve));
  const devPort = devServer.address().port;

  // Create a tiny real JPEG file on disk for Playwright set_input_files
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uf-p3-photo-'));
  const samplePhotoPath = path.join(tmpDir, 'backyard-slope.jpg');
  fs.copyFileSync(path.join(ROOT, 'assets', 'img', 'hero-cedar-fence.jpg'), samplePhotoPath);

  try {
    const pyScript = `
import sys
from playwright.sync_api import sync_playwright

base_url = sys.argv[1]
photo_path = sys.argv[2]

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    # Keep browser offline for external CDNs (Google Fonts / Leaflet tiles)
    page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
    page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
    page.route("https://unpkg.com/**", lambda r: r.abort())

    # Inject a bookingUrl into site-data.js response so we also test the post-quote booking CTA live!
    def patch_site_data(route):
        resp = route.fetch()
        body = resp.text().replace('"bookingUrl": ""', '"bookingUrl": "https://cal.com/uprightfence/free-measure"')
        route.fulfill(status=200, content_type="application/javascript; charset=utf-8", body=body)
    page.route("**/assets/js/site-data.js", patch_site_data)

    page.goto(f"{base_url}/", wait_until="load")

    # 1. Open Satellite Map Yard-Drawing drawer
    page.click("#est-open-map-btn")
    assert not page.locator("#est-map-drawer").is_hidden(), "Map drawer should open"

    # Place 4 yard corners via map API (simulating clicks on satellite imagery)
    page.evaluate("""() => {
      const m = window.__UPRIGHT_MAP_ESTIMATOR__;
      m.addPoint(39.7589, -84.1916);
      m.addPoint(39.7589, -84.19125);
      m.addPoint(39.759065, -84.19125);
      m.addPoint(39.759065, -84.1916);
      m.setClosedLoop(true);
    }""")

    readout = page.locator("#est-map-readout").inner_text()
    assert "Measured:" in readout and "4 segments" in readout, f"Unexpected map readout: {readout}"

    # Apply measured footage to estimator
    page.click("#est-map-apply-btn")
    feet_text = page.locator("#est-feet-value").inner_text()
    assert "31" in feet_text or "32" in feet_text, f"Expected ~316 linear ft in estimator, got: {feet_text}"

    # Send estimator specs (including mapSummary) to inline quote form
    page.click("#send-est-to-quote")
    notes_val = page.locator("#quote-notes").input_value()
    assert "satellite map measured" in notes_val, f"Expected satellite map note, got: {notes_val}"

    # 2. Attach real yard photo & verify thumbnail preview chip renders
    page.set_input_files("#quote-photos", photo_path)
    page.wait_for_selector(".photo-preview-chip", timeout=5000)
    chip_text = page.locator(".photo-preview-chip").first.inner_text()
    assert "backyard-slope.jpg" in chip_text, f"Expected preview chip, got: {chip_text}"

    # 3. Fill & submit quote form
    page.fill("#quote-name", "Casey Miller")
    page.fill("#quote-phone", "(937) 555-0177")
    page.fill("#quote-email", "casey.miller@example.com")
    page.fill("#quote-city", "Springboro")
    page.click("#quote-submit-btn")

    page.wait_for_selector("#quote-success.is-visible", timeout=8000)

    # 4. Verify post-quote booking CTA is visible & pre-filled with name, email, and Ref #UF-...
    booking_btn = page.locator("#quote-booking-cta")
    assert not booking_btn.is_hidden(), "Booking CTA should be visible when bookingUrl is configured"
    booking_href = booking_btn.get_attribute("href") or ""
    assert booking_href.startswith("https://cal.com/uprightfence/free-measure?"), f"Unexpected booking href: {booking_href}"
    assert "name=Casey+Miller" in booking_href and "email=casey.miller%40example.com" in booking_href, f"Missing prefill params: {booking_href}"
    assert "UF-" in booking_href, f"Missing Lead ID reference in booking href: {booking_href}"

    browser.close()
print("PLAYWRIGHT_P3_OK")
`;

    const { stdout } = await execFileAsync('python3', ['-c', pyScript, `http://127.0.0.1:${devPort}`, samplePhotoPath], {
      encoding: 'utf8',
    });
    assert.ok(stdout.includes('PLAYWRIGHT_P3_OK'));

    // Verify photo actually landed in mock R2 bucket AND lead webhook received both mapSummary & photo URL!
    assert.equal(uploadedR2.size, 1, 'Expected 1 compressed yard photo uploaded to R2');
    assert.equal(receivedLeads.length, 1);

    const lead = receivedLeads[0].lead;
    assert.ok(lead.estimator?.mapSummary?.measuredFeet >= 310, `Missing mapSummary in lead: ${JSON.stringify(lead.estimator)}`);
    assert.equal(lead.estimator?.mapSummary?.segments, 4);
    assert.ok(lead.estimator?.mapSummary?.mapUrl?.startsWith('https://www.google.com/maps/@'));

    assert.equal(Array.isArray(lead.photos) && lead.photos.length, 1);
    assert.equal(lead.photos[0].uploaded, true);
    assert.ok(lead.photos[0].url.startsWith('https://photos.uprightfence.com/leads/'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => devServer.close(() => resolve()));
    await new Promise((resolve) => webhookServer.close(() => resolve()));
  }
});
