import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

import { loadSiteData } from "../scripts/build.mjs";
import { getRoutes } from "../src/templates/pages/registry.mjs";
import { createServer } from "../server/dev-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const EXPECTED_42_ROUTES = [
  "/",
  "/residential/",
  "/commercial/",
  "/gallery/",
  "/about/",
  "/contact/",
  "/financing/",
  "/privacy-policy/",
  "/fences/wood-cedar/",
  "/fences/vinyl/",
  "/fences/aluminum-pool/",
  "/fences/chain-link/",
  "/commercial/automatic-gates/",
  "/commercial/security-perimeter/",
  "/commercial/dumpster-enclosures/",
  "/tools/fence-estimator/",
  "/tools/permit-checker/",
  "/tools/dayton-fence-cost-guide/",
  "/tools/faq-material-comparison/",
  "/service-areas/",
  "/service-areas/dayton-oh/",
  "/service-areas/kettering-oh/",
  "/service-areas/beavercreek-oh/",
  "/service-areas/centerville-oh/",
  "/service-areas/oakwood-oh/",
  "/service-areas/huber-heights-oh/",
  "/service-areas/vandalia-oh/",
  "/service-areas/englewood-oh/",
  "/service-areas/bellbrook-oh/",
  "/service-areas/springboro-oh/",
  "/service-areas/springfield-oh/",
  "/service-areas/miamisburg-oh/",
  "/service-areas/west-carrollton-oh/",
  "/service-areas/trotwood-oh/",
  "/service-areas/brookville-oh/",
  "/service-areas/clayton-oh/",
  "/service-areas/tipp-city-oh/",
  "/service-areas/troy-oh/",
  "/service-areas/fairborn-oh/",
  "/service-areas/xenia-oh/",
  "/service-areas/new-carlisle-oh/",
  "/404.html",
];

function extractJsonLdBlocks(html) {
  const blocks = [];
  const re = /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    blocks.push(JSON.parse(match[1]));
  }
  return blocks;
}

function getSchemaTypes(blocks) {
  const types = new Set();
  for (const block of blocks) {
    if (Array.isArray(block["@graph"])) {
      for (const node of block["@graph"]) {
        if (node && node["@type"]) {
          const t = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
          t.forEach((x) => types.add(x));
        }
      }
    } else if (block["@type"]) {
      const t = Array.isArray(block["@type"]) ? block["@type"] : [block["@type"]];
      t.forEach((x) => types.add(x));
    }
  }
  return types;
}

test("1. Registry defines exact 42 canonical routes and all 42 built HTML files exist", () => {
  const data = loadSiteData(ROOT);
  const routes = getRoutes(data);

  assert.equal(routes.length, 42, "Expected exactly 42 routes");
  assert.deepEqual(
    routes.map((r) => r.route),
    EXPECTED_42_ROUTES,
    "Routes must match canonical 42-route site map"
  );

  for (const entry of routes) {
    assert.ok(!entry.route.includes("#"), `Route must not contain #: ${entry.route}`);
    const outPath = path.join(ROOT, entry.outputFile);
    assert.ok(fs.existsSync(outPath), `Built HTML file missing: ${entry.outputFile}`);
  }

  // Legacy cleanup verified while keeping raw source JPEGs
  assert.equal(fs.existsSync(path.join(ROOT, "styles.css")), false, "Obsolete root styles.css must be removed");
  assert.equal(fs.existsSync(path.join(ROOT, "app.js")), false, "Obsolete root app.js must be removed");
  assert.equal(fs.existsSync(path.join(ROOT, "assets/hero-cedar-fence.jpg")), true, "Starter hero JPEG must be kept");
  assert.equal(
    fs.existsSync(path.join(ROOT, "assets/commercial-auto-gate.jpg")),
    true,
    "Starter commercial JPEG must be kept"
  );
});

test("2. sitemap.xml has exact 41 indexable URLs (zero hashes, no 404) and robots.txt references it", () => {
  const sitemapPath = path.join(ROOT, "sitemap.xml");
  const robotsPath = path.join(ROOT, "robots.txt");
  assert.ok(fs.existsSync(sitemapPath));
  assert.ok(fs.existsSync(robotsPath));

  const sitemap = fs.readFileSync(sitemapPath, "utf8");
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  assert.equal(locs.length, 41, "sitemap.xml must contain exactly 41 URLs");
  assert.equal(new Set(locs).size, 41, "sitemap.xml URLs must be unique");
  for (const loc of locs) {
    assert.ok(loc.startsWith("https://uprightfence.com/"), `Invalid sitemap URL: ${loc}`);
    assert.ok(!loc.includes("#"), `Sitemap URL must not contain hash fragment: ${loc}`);
    assert.ok(!loc.includes("404.html"), `Sitemap URL must exclude 404.html: ${loc}`);
  }

  const robots = fs.readFileSync(robotsPath, "utf8");
  assert.match(robots, /Sitemap:\s*https:\/\/uprightfence\.com\/sitemap\.xml/);
});

test("3. Relative basePath is exact across depths 0, 1, and 2", () => {
  const depthChecks = [
    { file: "index.html", expected: "./" },
    { file: "404.html", expected: "./" },
    { file: "residential/index.html", expected: "../" },
    { file: "commercial/index.html", expected: "../" },
    { file: "gallery/index.html", expected: "../" },
    { file: "about/index.html", expected: "../" },
    { file: "contact/index.html", expected: "../" },
    { file: "privacy-policy/index.html", expected: "../" },
    { file: "service-areas/index.html", expected: "../" },
    { file: "fences/wood-cedar/index.html", expected: "../../" },
    { file: "commercial/automatic-gates/index.html", expected: "../../" },
    { file: "tools/fence-estimator/index.html", expected: "../../" },
    { file: "service-areas/dayton-oh/index.html", expected: "../../" },
    { file: "service-areas/springboro-oh/index.html", expected: "../../" },
  ];

  for (const { file, expected } of depthChecks) {
    const html = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.ok(
      html.includes(`href="${expected}assets/css/styles.css"`),
      `${file} should reference ${expected}assets/css/styles.css`
    );
    assert.ok(
      html.includes(`src="${expected}assets/js/site-data.js"`),
      `${file} should reference ${expected}assets/js/site-data.js`
    );
    assert.ok(
      html.includes(`src="${expected}assets/js/main.js"`),
      `${file} should reference ${expected}assets/js/main.js`
    );
  }
});

test("4. All 31 pages have exact 1 H1, valid JSON-LD, zero placeholders, sequential Privacy sections 1-8, and Chain-Link zoning notice", () => {
  const data = loadSiteData(ROOT);
  const routes = getRoutes(data);

  for (const entry of routes) {
    const html = fs.readFileSync(path.join(ROOT, entry.outputFile), "utf8");

    const h1Matches = html.match(/<h1\b/gi) || [];
    assert.equal(h1Matches.length, 1, `${entry.outputFile} must have exactly 1 <h1>, found ${h1Matches.length}`);

    assert.equal(
      /(Homeowner Testimonial Slot|Facility Manager Slot|Testimonial Slot)/i.test(html),
      false,
      `${entry.outputFile} must not contain placeholder testimonial slots`
    );

    const blocks = extractJsonLdBlocks(html);
    assert.ok(blocks.length >= 1, `${entry.outputFile} must contain at least 1 JSON-LD script`);
    const types = getSchemaTypes(blocks);
    assert.ok(types.has("HomeAndConstructionBusiness"), `${entry.outputFile} missing LocalBusiness schema`);

    if (entry.route.startsWith("/fences/") || entry.route.startsWith("/commercial/")) {
      if (entry.route !== "/commercial/") {
        assert.ok(types.has("Service"), `${entry.outputFile} missing Service schema`);
        assert.ok(types.has("BreadcrumbList"), `${entry.outputFile} missing BreadcrumbList schema`);
        assert.ok(types.has("FAQPage"), `${entry.outputFile} missing FAQPage schema`);
      }
    }

    if (entry.route.startsWith("/service-areas/") && entry.route !== "/service-areas/") {
      assert.ok(types.has("Service"), `${entry.outputFile} missing Service schema`);
      assert.ok(types.has("BreadcrumbList"), `${entry.outputFile} missing BreadcrumbList schema`);
      assert.ok(types.has("FAQPage"), `${entry.outputFile} missing FAQPage schema`);
    }
  }

  // Privacy Policy sequential sections 1..8 (fixing old GoDaddy missing Section 5 jump)
  const privacyHtml = fs.readFileSync(path.join(ROOT, "privacy-policy/index.html"), "utf8");
  const sectionNums = [...privacyHtml.matchAll(/<h2>(\d+)\.\s+[^<]+<\/h2>/g)].map((m) => Number(m[1]));
  assert.deepEqual(sectionNums, [1, 2, 3, 4, 5, 6, 7, 8], "Privacy Policy must have sequential Sections 1 through 8");

  // Chain-Link dedicated page displays zoning warning without duplicate prefix
  const chainLinkHtml = fs.readFileSync(path.join(ROOT, "fences/chain-link/index.html"), "utf8");
  assert.match(chainLinkHtml, /Beavercreek/i);
  assert.match(chainLinkHtml, /Huber Heights/i);
  assert.match(chainLinkHtml, /Kettering/i);
  assert.match(chainLinkHtml, /zoning-warning/);
  assert.equal(
    /Important Miami Valley Zoning Notice:<\/strong>\s*Local Zoning Notice:/i.test(chainLinkHtml),
    false,
    "Chain-Link zoning warning should not duplicate 'Local Zoning Notice:' prefix"
  );

  // 404.html has noindex, follow
  const notFoundHtml = fs.readFileSync(path.join(ROOT, "404.html"), "utf8");
  assert.match(notFoundHtml, /content="noindex,\s*follow"/i);
});

test("5. All 8 client JS modules pass node --check syntax validation", () => {
  const jsFiles = [
    "assets/js/main.js",
    "assets/js/analytics.js",
    "assets/js/nav.js",
    "assets/js/estimator.js",
    "assets/js/map-estimator.js",
    "assets/js/permits.js",
    "assets/js/gallery.js",
    "assets/js/lead-connector.js",
  ];
  for (const rel of jsFiles) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing client JS file: ${rel}`);
    execFileSync(process.execPath, ["--check", abs], { stdio: "pipe" });
  }
});

test("6. Live browser verification via dev-server + Playwright Chromium (all widgets, live 200 CRM & 503 fallback)", async () => {
  // 1) Start a local mock webhook receiver to verify real live 200 delivery
  const receivedPayloads = [];
  const mockWebhook = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        receivedPayloads.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        // ignore
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ received: true }));
    });
  });

  await new Promise((resolve) => mockWebhook.listen(0, "127.0.0.1", resolve));
  const mockPort = mockWebhook.address().port;

  // 2) Start dev-server WITH webhook configured
  const liveServer = createServer({
    rootDir: ROOT,
    env: {
      CRM_PROVIDER: "webhook",
      CRM_WEBHOOK_URL: `http://127.0.0.1:${mockPort}/hook`,
    },
  });
  await new Promise((resolve) => liveServer.listen(0, "127.0.0.1", resolve));
  const livePort = liveServer.address().port;

  // 3) Start dev-server WITHOUT any provider configured (503 NOT_CONFIGURED fallback test)
  const unconfiguredServer = createServer({
    rootDir: ROOT,
    env: {},
  });
  await new Promise((resolve) => unconfiguredServer.listen(0, "127.0.0.1", resolve));
  const unconfPort = unconfiguredServer.address().port;

  const pyScript = `
import json, sys
from playwright.sync_api import sync_playwright

live_base = sys.argv[1]
unconf_base = sys.argv[2]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
    context = browser.new_context(viewport={"width": 1280, "height": 900})
    context.route("https://fonts.**", lambda route: route.abort())
    page = context.new_page()

    console_errors = []
    page_errors = []
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    # A. Homepage load & interactive checks
    resp = page.goto(f"{live_base}/", wait_until="load")
    assert resp.status == 200, f"Home HTTP {resp.status}"
    assert page.locator("h1").count() == 1

    # Desktop dropdown open, sibling close, Escape close with focus restore
    res_toggle = page.locator('[data-dropdown-toggle="residential"]')
    com_toggle = page.locator('[data-dropdown-toggle="commercial"]')
    res_menu = page.locator("#nav-dd-residential")
    com_menu = page.locator("#nav-dd-commercial")

    res_toggle.click()
    assert res_toggle.get_attribute("aria-expanded") == "true"
    assert res_menu.is_visible()

    com_toggle.click()
    assert res_toggle.get_attribute("aria-expanded") == "false"
    assert not res_menu.is_visible()
    assert com_toggle.get_attribute("aria-expanded") == "true"
    assert com_menu.is_visible()

    page.keyboard.press("Escape")
    assert com_toggle.get_attribute("aria-expanded") == "false"
    assert not com_menu.is_visible()

    # Estimator default calculation parity ($5,550 – $7,450)
    assert page.locator("#est-range").inner_text().strip() == "$5,550 – $7,450", page.locator("#est-range").inner_text()
    assert not page.locator("#est-zoning-warning").is_visible()

    # Switch to chainlink, 40 ft, 4', 0 walk gates -> $1,800 – $2,450 floor + zoning warning visible
    page.locator('[data-est-material="chainlink"]').click()
    assert page.locator("#est-zoning-warning").is_visible()
    assert "Beavercreek" in page.locator("#est-zoning-warning").inner_text()
    page.locator("#est-feet").fill("40")
    page.locator("#est-feet").dispatch_event("input")
    page.locator('[data-est-height="4"]').click()
    page.locator("#est-walk-dec").click()
    assert page.locator("#est-range").inner_text().strip() == "$1,800 – $2,450", page.locator("#est-range").inner_text()

    # Permit checker WAI-ARIA tabs + keyboard ArrowRight
    dayton_tab = page.locator('#tab-city-dayton')
    assert dayton_tab.get_attribute("aria-selected") == "true"
    dayton_tab.focus()
    page.keyboard.press("ArrowRight")
    kettering_tab = page.locator('#tab-city-kettering')
    assert kettering_tab.get_attribute("aria-selected") == "true"
    assert "Kettering" in page.locator("#permit-city").inner_text()
    assert "service-areas/kettering-oh/" in page.locator("#permit-city-link").get_attribute("href")

    # Gallery filtering + #gallery-count + #project-lightbox open & Escape close with focus restore
    assert page.locator("#gallery-count").inner_text().strip() == "Showing 8 of 8 projects"
    page.locator('[data-filter="wood"]').click()
    assert page.locator("#gallery-count").inner_text().strip() == "Showing 2 of 8 projects"
    assert page.locator('.project-card:not(.is-hidden)').count() == 2
    page.locator('[data-filter="all"]').click()
    assert page.locator("#gallery-count").inner_text().strip() == "Showing 8 of 8 projects"

    first_trigger = page.locator('[data-project-open="kettering-horizontal-cedar"]')
    first_trigger.click()
    lightbox = page.locator("#project-lightbox")
    assert lightbox.is_visible()
    assert "Kettering" in page.locator("[data-lb-loc]").text_content()
    page.keyboard.press("Escape")
    assert not lightbox.is_visible()
    focused_attr = page.evaluate("document.activeElement?.getAttribute('data-project-open')")
    assert focused_attr == "kettering-horizontal-cedar", f"Focus not restored: {focused_attr}"

    # Quote form mode toggle + client validation + live 200 submit
    company_field = page.locator("#company-field")
    assert not company_field.is_visible()
    page.locator('[data-quote-mode="commercial"]').click()
    assert company_field.is_visible()
    page.locator('[data-quote-mode="residential"]').click()
    assert not company_field.is_visible()

    # Trigger validation error with empty required fields
    page.locator("#quote-submit-btn").click()
    assert page.locator("#quote-name").get_attribute("aria-invalid") == "true"
    assert page.locator("#quote-status.is-error").is_visible()

    # Fill valid residential lead and submit live to mock webhook via /api/quote
    page.locator("#quote-name").fill("Jordan Taylor")
    page.locator("#quote-phone").fill("(937) 555-0148")
    page.locator("#quote-email").fill("jordan.taylor@example.com")
    page.locator("#quote-city").fill("Kettering")
    page.locator("#quote-material").select_option("cedar")
    page.locator("#quote-notes").fill("180 ft cedar privacy backyard fence")
    page.locator("#quote-submit-btn").click()

    page.locator("#quote-success.is-visible").wait_for(state="visible", timeout=5000)
    assert not page.locator("#quote-form").is_visible(), "#quote-form must be visually hidden after HTTP 200 success"
    form_display = page.evaluate("getComputedStyle(document.getElementById('quote-form')).display")
    assert form_display == "none", f"Expected #quote-form display:none after 200 success, got {form_display}"
    lead_id_text = page.locator("#quote-lead-id").inner_text()
    assert "UF-" in lead_id_text, f"Expected UF- leadId, got {lead_id_text}"

    # B. Standalone Estimator ?material=vinyl & handoff to /contact/
    page.goto(f"{live_base}/tools/fence-estimator/?material=vinyl", wait_until="load")
    assert page.locator('[data-est-material="vinyl"]').get_attribute("aria-pressed") == "true"
    page.locator("#send-est-to-quote").click()
    page.wait_for_url("**/contact/?*material=vinyl*", timeout=5000)
    assert page.locator("#quote-material").input_value() == "vinyl"
    assert "Ballpark Estimator Specs" in page.locator("#quote-notes").input_value()

    # C. Permit checker ?city=invalid fallback + ?city=springboro
    page.goto(f"{live_base}/tools/permit-checker/?city=invalid-town", wait_until="load")
    assert page.locator("#tab-city-dayton").get_attribute("aria-selected") == "true"
    page.goto(f"{live_base}/tools/permit-checker/?city=springboro", wait_until="load")
    assert page.locator("#tab-city-springboro").get_attribute("aria-selected") == "true"
    assert "Springboro" in page.locator("#permit-city").inner_text()

    # D. Unconfigured server (503 NOT_CONFIGURED) -> honest #quote-fallback
    page.goto(f"{unconf_base}/contact/?city=Beavercreek&material=aluminum", wait_until="load")
    assert page.locator("#quote-city").input_value() == "Beavercreek"
    assert page.locator("#quote-material").input_value() == "aluminum"
    page.locator("#quote-name").fill("Morgan Case")
    page.locator("#quote-phone").fill("937-555-0199")
    page.locator("#quote-email").fill("morgan@example.com")
    page.locator("#quote-submit-btn").click()

    page.locator("#quote-fallback.is-visible").wait_for(state="visible", timeout=5000)
    assert not page.locator("#quote-success").is_visible(), "MUST NOT fake success on 503!"
    assert page.locator("#quote-form").is_visible(), "#quote-form should remain visible for editing/retry on 503 fallback"
    mailto_href = page.locator("#quote-fallback-mailto").get_attribute("href")
    assert mailto_href.startswith("mailto:estimates@uprightfence.com?"), mailto_href
    assert "Morgan" in mailto_href
    assert page.locator("#quote-fallback-copy").is_visible()

    # E. Mobile viewport drawer test (390x844)
    mobile_ctx = browser.new_context(viewport={"width": 390, "height": 844})
    mobile_ctx.route("https://fonts.**", lambda route: route.abort())
    m_page = mobile_ctx.new_page()
    m_page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    m_page.on("pageerror", lambda err: page_errors.append(str(err)))
    m_page.goto(f"{live_base}/", wait_until="load")
    m_btn = m_page.locator("#mobile-menu-btn")
    m_drawer = m_page.locator("#mobile-drawer")
    assert not m_drawer.is_visible()
    m_btn.click()
    assert m_drawer.is_visible()
    assert m_btn.get_attribute("aria-expanded") == "true"
    m_page.keyboard.press("Escape")
    assert not m_drawer.is_visible()
    assert m_btn.get_attribute("aria-expanded") == "false"
    mobile_ctx.close()

    # F. Spot-check subpages & 404.html for zero console/page errors
    for sub in ["/fences/chain-link/", "/service-areas/beavercreek-oh/", "/gallery/", "/privacy-policy/"]:
        r = page.goto(f"{live_base}{sub}", wait_until="load")
        assert r.status == 200, f"{sub} HTTP {r.status}"
    r404 = page.goto(f"{live_base}/does-not-exist-xyz", wait_until="load")
    assert r404.status == 404, f"Expected 404, got {r404.status}"
    assert "404" in page.locator("h1, .error-code").first.inner_text()

    browser.close()

# Filter out intentional 503/404/aborted-font browser resource log noise, ensure zero JS/runtime errors
real_console_errors = [
    e for e in console_errors
    if "status of 503" not in e and "status of 404" not in e and "ERR_FAILED" not in e
]
assert len(page_errors) == 0, f"Uncaught page errors: {page_errors}"
assert len(real_console_errors) == 0, f"Unexpected console errors: {real_console_errors}"
print("PLAYWRIGHT_OK")
`;

  try {
    const { stdout } = await execFileAsync(
      "python3",
      ["-c", pyScript, `http://127.0.0.1:${livePort}`, `http://127.0.0.1:${unconfPort}`],
      { encoding: "utf8", timeout: 60000 }
    );
    assert.match(stdout, /PLAYWRIGHT_OK/);
    assert.equal(receivedPayloads.length, 1, "Mock webhook should have received exactly 1 live lead");
    assert.equal(receivedPayloads[0].lead.name, "Jordan Taylor");
    assert.equal(receivedPayloads[0].lead.city, "Kettering");
    assert.equal(receivedPayloads[0].lead.material, "cedar");
    assert.match(receivedPayloads[0].leadId, /^UF-\d{8}-[A-Z0-9]{4}$/);
  } finally {
    await Promise.all([
      new Promise((resolve) => liveServer.close(resolve)),
      new Promise((resolve) => unconfiguredServer.close(resolve)),
      new Promise((resolve) => mockWebhook.close(resolve)),
    ]);
  }
});

test("7. Regression checks: concurrent submit lock, URL param clamping & prototype safety, and 31/31 mobile 375x812 zero-overflow", async () => {
  // Delayed mock webhook (450ms) to verify concurrency lock blocks duplicate concurrent submit events
  const receivedPayloads = [];
  const delayedWebhook = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        receivedPayloads.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        // ignore
      }
      setTimeout(() => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ received: true }));
      }, 450);
    });
  });

  await new Promise((resolve) => delayedWebhook.listen(0, "127.0.0.1", resolve));
  const mockPort = delayedWebhook.address().port;

  const liveServer = createServer({
    rootDir: ROOT,
    env: {
      CRM_PROVIDER: "webhook",
      CRM_WEBHOOK_URL: `http://127.0.0.1:${mockPort}/hook`,
    },
  });
  await new Promise((resolve) => liveServer.listen(0, "127.0.0.1", resolve));
  const livePort = liveServer.address().port;

  const pyScript = `
import json, sys
from playwright.sync_api import sync_playwright

live_base = sys.argv[1]
routes = json.loads(sys.argv[2])

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])

    # 1. Concurrency lock + URL param clamping + prototype-safe MATERIAL_LABELS
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    ctx.route("https://fonts.**", lambda route: route.abort())
    page = ctx.new_page()

    page_errors = []
    api_posts = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))
    page.on("request", lambda req: api_posts.append(req.post_data) if req.method == "POST" and req.url.endswith("/api/quote") else None)

    # Hydrate URL with extreme estimator params (?feet=999999&walk=-3&drive=999&height=99)
    page.goto(f"{live_base}/contact/?material=cedar&feet=999999&walk=-3&drive=999&height=99", wait_until="load")
    hydrated_notes = page.locator("#quote-notes").input_value()
    assert "100000 linear ft" in hydrated_notes, f"Expected clamped 100000 linear ft, got: {hydrated_notes}"
    assert "999999" not in hydrated_notes, f"Unclamped feet leaked into notes: {hydrated_notes}"
    assert "30' height" in hydrated_notes, f"Expected clamped 30' height, got: {hydrated_notes}"
    assert "0 walk gate(s), 100 drive/double gate(s)" in hydrated_notes, f"Unexpected gate clamping: {hydrated_notes}"

    # Verify prototype-safe MATERIAL_LABELS lookup on upright:apply-estimate with material='toString'
    page.evaluate("""() => {
      document.dispatchEvent(new CustomEvent('upright:apply-estimate', {
        detail: {
          material: 'toString',
          feet: 999999,
          height: 6,
          walkGates: 1,
          driveGates: 999,
          range: '$2,000 – $3,000'
        }
      }));
    }""")
    proto_notes = page.locator("#quote-notes").input_value()
    assert "function toString" not in proto_notes and "[native code]" not in proto_notes, f"Prototype leak in notes: {proto_notes}"
    assert "100000 linear ft" in proto_notes, f"Expected clamped feet in custom event: {proto_notes}"
    assert "100 drive/double gate(s)" in proto_notes, f"Expected clamped driveGates in custom event: {proto_notes}"

    # Fill required fields and dispatch two concurrent submit events while delayed response is in-flight
    page.locator("#quote-name").fill("Casey Morgan")
    page.locator("#quote-phone").fill("(937) 555-0182")
    page.locator("#quote-email").fill("casey.morgan@example.com")
    page.locator("#quote-city").fill("Beavercreek")
    page.locator("#quote-material").select_option("cedar")

    page.evaluate("""() => {
      const f = document.getElementById('quote-form');
      f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }""")

    page.locator("#quote-success.is-visible").wait_for(state="visible", timeout=5000)
    assert not page.locator("#quote-form").is_visible(), "#quote-form must be hidden after 200"
    assert len(api_posts) == 1, f"Expected exactly 1 POST /api/quote under concurrent submit, got {len(api_posts)}"
    posted = json.loads(api_posts[0])
    assert posted["estimator"]["feet"] <= 100000, f"Posted feet exceeded cap: {posted['estimator']}"
    assert posted["estimator"]["driveGates"] <= 100, f"Posted driveGates exceeded cap: {posted['estimator']}"
    ctx.close()

    # 2. Full 31-route mobile responsive overflow check at 375x812 + /residential/ 1-column stack check
    m_ctx = browser.new_context(viewport={"width": 375, "height": 812})
    m_ctx.route("https://fonts.**", lambda route: route.abort())
    m_page = m_ctx.new_page()
    m_page.on("pageerror", lambda err: page_errors.append(str(err)))

    overflows = []
    for r in routes:
        resp = m_page.goto(f"{live_base}{r}", wait_until="load")
        assert resp.status == 200, f"Mobile route {r} returned HTTP {resp.status}"
        dims = m_page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        if dims["sw"] > dims["iw"] + 1:
            overflows.append(f"{r}: scrollWidth={dims['sw']} > innerWidth={dims['iw']}")
        if r == "/residential/":
            col_count = m_page.evaluate("""() => {
              const g = document.querySelector('.services-grid');
              const cols = getComputedStyle(g).gridTemplateColumns.trim().split(/\\s+/);
              return cols.length;
            }""")
            assert col_count == 1, f"/residential/ .services-grid should stack to 1 column at 375px, got {col_count}"

    assert len(overflows) == 0, f"Mobile 375x812 horizontal overflows detected: {overflows}"
    assert len(page_errors) == 0, f"Uncaught page errors: {page_errors}"
    m_ctx.close()
    browser.close()

print("REGRESSION_OK")
`;

  try {
    const { stdout } = await execFileAsync(
      "python3",
      ["-c", pyScript, `http://127.0.0.1:${livePort}`, JSON.stringify(EXPECTED_42_ROUTES)],
      { encoding: "utf8", timeout: 90000 }
    );
    assert.match(stdout, /REGRESSION_OK/);
    assert.equal(receivedPayloads.length, 1, "Delayed mock webhook must receive exactly 1 hit under concurrent submits");
    assert.equal(receivedPayloads[0].lead.estimator.feet, 100000);
    assert.equal(receivedPayloads[0].lead.estimator.driveGates, 100);
  } finally {
    await Promise.all([
      new Promise((resolve) => liveServer.close(resolve)),
      new Promise((resolve) => delayedWebhook.close(resolve)),
    ]);
  }
});
