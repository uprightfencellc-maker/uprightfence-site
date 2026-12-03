/**
 * Phase 4 Test Suite:
 * - 21-City Local SEO expansion (all 10 promoted secondary cities built with unique schemas, map pins & FAQs)
 * - Dedicated /financing/ page & interactive illustrative monthly payment calculator
 * - Gallery Before/After comparison slider, Challenge/Solution case study & linked verified quote
 * - Google Places API (New) reviews sync script (deduplication, Ryan R. preservation, graceful skip when unconfigured)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { mergeGoogleReviews, syncGoogleReviews } from '../scripts/sync-google-reviews.mjs';
import { createServer } from '../server/dev-server.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('P4-01: All 10 promoted Miami Valley cities render dedicated SEO pages with valid LocalBusiness + Service + FAQPage schemas', () => {
  const newCitySlugs = [
    'miamisburg-oh',
    'west-carrollton-oh',
    'trotwood-oh',
    'brookville-oh',
    'clayton-oh',
    'tipp-city-oh',
    'troy-oh',
    'fairborn-oh',
    'xenia-oh',
    'new-carlisle-oh',
  ];

  for (const slug of newCitySlugs) {
    const htmlPath = path.join(ROOT, 'service-areas', slug, 'index.html');
    assert.ok(fs.existsSync(htmlPath), `Missing generated city page: ${htmlPath}`);
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.match(html, /<h1\b/i);
    assert.ok(html.includes(`https://uprightfence.com/service-areas/${slug}/`));
    assert.ok(html.includes('"FAQPage"'));
    assert.ok(html.includes('"HomeAndConstructionBusiness"'));
  }

  // Dedicated /financing/ page exists with FAQ schema & compliance disclaimer
  const finPath = path.join(ROOT, 'financing', 'index.html');
  assert.ok(fs.existsSync(finPath), 'Missing financing/index.html');
  const finHtml = fs.readFileSync(finPath, 'utf8');
  assert.ok(finHtml.includes('data-financing-calc'));
  assert.ok(finHtml.includes('illustrative only'));
  assert.ok(finHtml.includes('"FAQPage"'));
});

test('P4-02: scripts/sync-google-reviews.mjs merges new 5-star reviews, preserves Ryan R., deduplicates, and skips cleanly when unconfigured', async () => {
  const existing = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'reviews.json'), 'utf8'));

  // 1) Skips cleanly with exit ok when unconfigured
  const skipped = await syncGoogleReviews({ rootDir: ROOT, env: {}, silent: true });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.skipped, true);

  // 2) Pure merge filters out <5-star reviews, deduplicates, preserves Ryan R., and updates counts/URI
  const mockPlace = {
    rating: 5.0,
    userRatingCount: 68,
    googleMapsUri: 'https://maps.google.com/?cid=123456789',
    reviews: [
      {
        name: 'places/ChIJ123/reviews/rev-alice-1',
        rating: 5,
        publishTime: '2026-05-01T14:22:00Z',
        authorAttribution: { displayName: 'Alice W.' },
        text: { text: 'Mathew and his crew built an incredible 6-foot cedar privacy fence in Beavercreek. Plumb lines and spotless cleanup.' },
      },
      {
        name: 'places/ChIJ123/reviews/rev-low-2',
        rating: 3,
        publishTime: '2026-05-02T10:00:00Z',
        authorAttribution: { displayName: 'Filtered Out' },
        text: { text: 'Below minimum rating threshold so it should not be imported.' },
      },
      {
        // Duplicate of Ryan R. by author/text fingerprint
        name: 'places/ChIJ123/reviews/rev-ryan-dup',
        rating: 5,
        publishTime: '2026-04-01T00:00:00Z',
        authorAttribution: { displayName: 'Ryan R.' },
        text: { text: 'Hard to find a business these days that can marry stellar quality with great customer service. Then factor in very reasonable pricing — you get an experience worth bragging about. Upright Fence earned that.' },
      },
    ],
  };

  const { data: merged, addedCount, changed } = mergeGoogleReviews(existing, mockPlace);
  assert.equal(changed, true);
  assert.equal(addedCount, 1);
  assert.equal(merged.summary.googleCount, 68);
  assert.equal(merged.summary.googleCountDisplay, '68+');
  assert.equal(merged.links.googleReviews, 'https://maps.google.com/?cid=123456789');
  assert.ok(merged.verifiedReviews.some((r) => r.author === 'Ryan R.'), 'Must preserve Ryan R.');
  assert.ok(merged.verifiedReviews.some((r) => r.author === 'Alice W.' && r.date === '2026-05-01'));

  // Second merge with identical payload must add 0 duplicates
  const second = mergeGoogleReviews(merged, mockPlace);
  assert.equal(second.addedCount, 0);
  assert.equal(second.changed, false);

  // 3) End-to-end syncGoogleReviews in isolated temp dir updates both reviews.json and business.json
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'uf-p4-reviews-'));
  try {
    fs.cpSync(path.join(ROOT, 'src', 'data'), path.join(tmpRoot, 'src', 'data'), { recursive: true });
    const res = await syncGoogleReviews({
      rootDir: tmpRoot,
      env: { GOOGLE_PLACES_API_KEY: 'test-places-key', GOOGLE_PLACE_ID: 'ChIJTestPlace' },
      silent: true,
      fetchImpl: async (url, init) => {
        assert.ok(String(url).includes('ChIJTestPlace'));
        assert.equal(init.headers['X-Goog-Api-Key'], 'test-places-key');
        return new Response(JSON.stringify(mockPlace), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.addedCount, 1);

    const updatedBiz = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'src', 'data', 'business.json'), 'utf8'));
    assert.equal(updatedBiz.ratings.googleCount, 68);
    assert.equal(updatedBiz.ratings.googleCountDisplay, '68+');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('P4-03: Browser — /financing/ interactive monthly planner + gallery Before/After slider & linked review lightbox', async () => {
  const devServer = createServer({ rootDir: ROOT, env: {} });
  await new Promise((resolve) => devServer.listen(0, '127.0.0.1', resolve));
  const devPort = devServer.address().port;

  try {
    const pyScript = `
import sys
from playwright.sync_api import sync_playwright

base_url = sys.argv[1]
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
    page.route("https://fonts.gstatic.com/**", lambda r: r.abort())

    # 1. Test /financing/ interactive monthly planner
    page.goto(f"{base_url}/financing/", wait_until="load")
    before_mo = page.locator("#fin-monthly").inner_text()
    page.click('[data-fin-term="60"]')
    after_mo = page.locator("#fin-monthly").inner_text()
    assert before_mo != after_mo, f"Expected monthly payment to update on term change ({before_mo} vs {after_mo})"
    assert "60 months" in page.locator("#fin-meta").inner_text()

    # 2. Test gallery Before/After slider, Challenge/Solution case study, and linked Ryan R. quote
    def patch_gallery_data(route):
        resp = route.fetch()
        body = resp.text().replace(
            '"id": "kettering-horizontal-cedar",',
            '"id": "kettering-horizontal-cedar", "beforeImageJpg": "assets/img/commercial-auto-gate.jpg", "challenge": "Sloped clay backyard with rotting posts.", "solution": "Set concealed steel posts 36 inches deep in concrete.", "reviewId": "ryan-r-angi",',
            1
        )
        route.fulfill(status=200, content_type="application/javascript; charset=utf-8", body=body)
    page.route("**/assets/js/site-data.js", patch_gallery_data)

    page.goto(f"{base_url}/gallery/", wait_until="load")
    page.locator('[data-project-open="kettering-horizontal-cedar"]').click()
    page.wait_for_selector("#project-lightbox:not([hidden])", timeout=5000)

    # Verify Before/After slider rendered and updates --ba-pos on input
    ba_range = page.locator(".ba-slider .ba-range")
    assert ba_range.count() == 1, "Expected Before/After slider in lightbox"
    ba_range.fill("75")
    ba_range.dispatch_event("input")
    pos = page.locator(".ba-slider").evaluate("el => el.style.getPropertyValue('--ba-pos')")
    assert pos == "75%", f"Expected --ba-pos 75%, got {pos}"

    # Verify Challenge/Solution & linked Ryan R. review rendered
    cs_text = page.locator("[data-lb-case-study]").inner_text()
    assert "Sloped clay backyard" in cs_text and "concealed steel posts" in cs_text, f"Missing case study: {cs_text}"
    rev_text = page.locator("[data-lb-review]").inner_text()
    assert "Ryan R." in rev_text and "marry stellar quality" in rev_text, f"Missing linked review: {rev_text}"

    browser.close()
print("PLAYWRIGHT_P4_OK")
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyScript, `http://127.0.0.1:${devPort}`], {
      encoding: 'utf8',
    });
    assert.ok(stdout.includes('PLAYWRIGHT_P4_OK'));
  } finally {
    await new Promise((resolve) => devServer.close(() => resolve()));
  }
});
