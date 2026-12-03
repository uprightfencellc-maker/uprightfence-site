import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  loadSiteData,
  computeBasePath,
  generateSiteDataJs,
  buildSitemapXml,
  buildRobotsTxt,
  build,
} from "../scripts/build.mjs";
import {
  validateSiteData,
  validateAssets,
  validateCrossSvgRefs,
  validateJsonLdScripts,
  validateSitemapXml,
  validateInternalLinks,
  isValidWebpBuffer,
  readJpegDimensions,
  readPngDimensions,
  runVerify,
} from "../scripts/verify.mjs";

import { renderPage, renderBreadcrumbs, escapeHtml } from "../src/templates/layout.mjs";
import {
  buildLocalBusinessSchema,
  buildWebsiteSchema,
  buildServiceSchema,
  buildBreadcrumbSchema,
  buildFaqSchema,
  wrapSchemaGraph,
  renderJsonLdScript,
} from "../src/templates/schema.mjs";
import {
  renderBrandMark,
  renderResponsivePicture,
  renderFrostLineBlueprint,
  renderFenceElevation,
  renderProjectVisual,
} from "../src/templates/partials/visuals.mjs";
import { renderHeader } from "../src/templates/partials/header.mjs";
import { renderFooter } from "../src/templates/partials/footer.mjs";
import { calculateEstimate, renderEstimator } from "../src/templates/partials/estimator.mjs";
import { renderPermitChecker } from "../src/templates/partials/permit-checker.mjs";
import { renderQuoteSection } from "../src/templates/partials/quote-section.mjs";
import { renderProcessSteps, renderBuiltUprightStandard } from "../src/templates/partials/process-steps.mjs";
import { renderWarrantyBand } from "../src/templates/partials/warranty-band.mjs";
import { renderReviewsBand } from "../src/templates/partials/reviews-band.mjs";
import { renderServiceAreaMap } from "../src/templates/partials/service-area-map.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const data = loadSiteData(ROOT);

test("1. All 7 src/data/*.json configs contain verified Upright Fence LLC facts & valid cross-refs", () => {
  const errors = validateSiteData(data, ROOT);
  assert.deepEqual(errors, []);

  assert.equal(data.business.owner, "Mathew J. Gregg");
  assert.equal(data.business.foundedDate, "2017-01-01");
  assert.equal(data.business.incorporatedDate, "2021-09-06");
  assert.equal(data.business.address.full, "4231 Old Troy Pike, Dayton, OH 45404");
  assert.equal(data.business.phoneDisplay, "(937) 802-4080");
  assert.equal(data.business.phoneHref, "tel:9378024080");
  assert.equal(data.business.email, "estimates@uprightfence.com");
  assert.equal(data.business.legacyEmail, "Uprightfencellc@gmail.com");
  assert.equal(data.business.ratings.bbbRating, "A+");
  assert.equal(data.business.ratings.bbbAccreditedSince, "2024-04-15");
  assert.equal(data.business.ratings.googleScore, "5.0");
  assert.equal(data.business.ratings.googleCount, 54);
  assert.equal(data.business.warranty.materials.length, 4);
  assert.equal(data.business.financing.enabled, false);
  assert.match(data.business.disambiguationNote, /Westland, MI/);

  // 7 services & 5 estimator systems
  assert.equal(data.services.services.length, 7);
  assert.deepEqual(Object.keys(data.services.estimatorSystems).sort(), [
    "aluminum",
    "cedar",
    "chainlink",
    "commercial",
    "vinyl",
  ]);

  // 21 Miami Valley cities incl. huber-heights, springboro, miamisburg, troy & xenia
  assert.equal(data.cities.length, 21);
  const cityKeys = data.cities.map((c) => c.key);
  assert.ok(cityKeys.includes("huber-heights"));
  assert.ok(cityKeys.includes("springboro"));
  assert.ok(cityKeys.includes("miamisburg"));
  assert.ok(cityKeys.includes("troy"));
  assert.ok(cityKeys.includes("xenia"));

  // Projects cover all 5 categories incl. chainlink
  const cats = new Set(data.projects.map((p) => p.category));
  for (const cat of ["wood", "vinyl", "aluminum", "chainlink", "commercial"]) {
    assert.ok(cats.has(cat), `Expected project category ${cat}`);
  }

  // Authentic Ryan R. review and zero placeholder slots
  const reviewsJson = JSON.stringify(data.reviews);
  assert.doesNotMatch(reviewsJson, /Slot/i);
  assert.equal(data.reviews.verifiedReviews[0].author, "Ryan R.");
  assert.match(data.reviews.verifiedReviews[0].text, /marry stellar quality with great customer service/);

  // CRM config is strictly public (zero secrets)
  const crmJson = JSON.stringify(data.crm);
  assert.doesNotMatch(crmJson, /(api_key|access_token|secret|password)/i);
  assert.equal(data.crm.endpoint, "/api/quote");
});

test("2. Optimized visual assets in assets/img/ satisfy dimensions and < 150 KB hard cap", () => {
  const errors = validateAssets(ROOT);
  assert.deepEqual(errors, []);

  const imgDir = path.join(ROOT, "assets", "img");
  const expectedFiles = [
    "hero-cedar-fence.webp",
    "hero-cedar-fence-800.webp",
    "hero-cedar-fence.jpg",
    "commercial-auto-gate.webp",
    "commercial-auto-gate-800.webp",
    "commercial-auto-gate.jpg",
    "og-cover.jpg",
    "favicon.svg",
    "apple-touch-icon.png",
  ];

  for (const name of expectedFiles) {
    const filePath = path.join(imgDir, name);
    assert.ok(fs.existsSync(filePath), `Missing ${name}`);
    const size = fs.statSync(filePath).size;
    if (name.endsWith(".webp") || name.endsWith(".jpg")) {
      assert.ok(size < 150_000, `${name} must be < 150,000 bytes (got ${size})`);
    }
  }

  const ogDims = readJpegDimensions(fs.readFileSync(path.join(imgDir, "og-cover.jpg")));
  assert.deepEqual(ogDims, { width: 1200, height: 630 });

  const appleDims = readPngDimensions(fs.readFileSync(path.join(imgDir, "apple-touch-icon.png")));
  assert.deepEqual(appleDims, { width: 180, height: 180 });

  const favSvg = fs.readFileSync(path.join(imgDir, "favicon.svg"), "utf8");
  assert.match(favSvg, /<svg[\s\S]*<\/svg>/);
});

test("3. Extended assets/css/styles.css preserves design tokens and adds all M1 component rules", () => {
  const css = fs.readFileSync(path.join(ROOT, "assets", "css", "styles.css"), "utf8");
  const required = [
    "--slate-950: #131a1f",
    "--cedar-600: #b66632",
    "--pine-700: #264e3b",
    "--alabaster: #f7f5f0",
    ".skip-link",
    ":focus-visible",
    '[aria-selected="true"]',
    '[aria-pressed="true"]',
    ".nav-dropdown-menu",
    ".breadcrumb-list",
    ".subpage-hero",
    ".warranty-card-grid",
    ".process-grid",
    ".data-table",
    ".zoning-warning",
    ".service-map-svg",
    ".gallery-toolbar",
    "#project-lightbox",
    ".hp-field",
    ".form-status",
    ".form-fallback",
    ".error-shell",
    ".prose-card",
    "overflow-x: clip",
    "@media (prefers-reduced-motion: reduce)",
  ];
  for (const token of required) {
    assert.ok(css.includes(token), `Missing CSS token/selector: ${token}`);
  }
});

test("4. JSON-LD schema builders produce valid Schema.org graphs and escape '<' safely", () => {
  const localBiz = buildLocalBusinessSchema(data.business, data.cities);
  assert.equal(localBiz["@type"], "HomeAndConstructionBusiness");
  assert.equal(localBiz.founder.name, "Mathew J. Gregg");
  assert.equal(localBiz.aggregateRating.ratingValue, "5.0");
  assert.equal(localBiz.aggregateRating.reviewCount, "54");
  assert.ok(localBiz.areaServed.length >= 15);

  const website = buildWebsiteSchema(data.business);
  assert.equal(website["@type"], "WebSite");

  const svc = buildServiceSchema(data.services.services[0], data.business, { city: data.cities[0] });
  assert.equal(svc["@type"], "Service");
  assert.equal(svc.areaServed.name, "Dayton, OH");
  assert.equal(svc.offers.lowPrice, "32");

  const bc = buildBreadcrumbSchema(
    [
      { name: "Home", path: "/" },
      { name: "Wood & Cedar", path: "/fences/wood-cedar/" },
    ],
    data.business.siteUrl
  );
  assert.equal(bc["@type"], "BreadcrumbList");
  assert.equal(bc.itemListElement[1].item, "https://uprightfence.com/fences/wood-cedar/");

  const faq = buildFaqSchema([{ question: "Test </script>?", answer: "Safe <answer>" }]);
  assert.equal(faq["@type"], "FAQPage");

  const scriptTag = renderJsonLdScript(wrapSchemaGraph([localBiz, website, svc, bc, faq]));
  assert.ok(!scriptTag.includes("</script>?"), "Raw </script> must be escaped");
  assert.ok(scriptTag.includes("\\u003c/script>"), "Expected \\u003c escape");
  assert.deepEqual(validateJsonLdScripts(scriptTag, "schema-test"), []);
});

test("5. layout.mjs computes exact basePath for depths 0, 1, 2 and escapes HTML", () => {
  assert.equal(computeBasePath("/"), "./");
  assert.equal(computeBasePath("/404.html"), "./");
  assert.equal(computeBasePath(0), "./");
  assert.equal(computeBasePath("/about/"), "../");
  assert.equal(computeBasePath("/residential/"), "../");
  assert.equal(computeBasePath(1), "../");
  assert.equal(computeBasePath("/fences/wood-cedar/"), "../../");
  assert.equal(computeBasePath("/service-areas/dayton-oh/"), "../../");
  assert.equal(computeBasePath(2), "../../");

  assert.equal(escapeHtml(`<script>"a" & 'b'</script>`), "&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;");

  const bcHtml = renderBreadcrumbs(
    [
      { name: "Home", path: "/" },
      { name: "Fences", path: "/residential/" },
      { name: "Wood & Cedar" },
    ],
    "../../"
  );
  assert.ok(bcHtml.includes('href="../../"'));
  assert.ok(bcHtml.includes('href="../../residential/"'));
  assert.ok(bcHtml.includes('aria-current="page"'));

  const html = renderPage({
    route: "/fences/wood-cedar/",
    title: "Wood & Cedar Fences | Upright Fence",
    description: "Custom cedar fences in Dayton, OH.",
    canonicalPath: "/fences/wood-cedar/",
    mainHtml: "<section><h1>Wood &amp; Cedar Fences</h1></section>",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Wood & Cedar" },
    ],
    jsonLd: [buildWebsiteSchema(data.business)],
    data,
  });

  assert.ok(html.includes('href="../../assets/css/styles.css"'));
  assert.ok(html.includes('src="../../assets/js/site-data.js"'));
  assert.ok(html.includes('src="../../assets/js/main.js"'));
  assert.ok(html.includes('href="https://uprightfence.com/fences/wood-cedar/"'));
  assert.ok(html.includes('content="https://uprightfence.com/assets/img/og-cover.jpg"'));
  assert.ok(html.includes('class="skip-link"'));
  assert.ok(html.includes('<main id="main-content">'));
});

test("6. All 10 partials uphold PROJECT.md DOM contracts, unique self-contained SVG IDs, and SSR estimator math", () => {
  // Estimator SSR math
  const defEst = calculateEstimate(data.services, {
    material: "cedar",
    feet: 160,
    height: 6,
    walkGates: 1,
    driveGates: 0,
    tearOut: false,
  });
  assert.equal(defEst.rangeText, "$5,550 – $7,450");

  const floorEst = calculateEstimate(data.services, {
    material: "chainlink",
    feet: 40,
    height: 4,
    walkGates: 0,
    driveGates: 0,
    tearOut: false,
  });
  assert.equal(floorEst.rangeText, "$1,800 – $2,450");

  // Estimator DOM contract
  const estHtml = renderEstimator({ services: data.services, business: data.business, basePath: "./" });
  for (const needle of [
    "data-estimator",
    'data-default-material="cedar"',
    'id="est-feet"',
    'id="est-feet-value"',
    'data-est-material="cedar"',
    'data-est-material="commercial"',
    'data-est-height="6"',
    'id="est-walk-dec"',
    'id="est-walk-val"',
    'id="est-walk-inc"',
    'id="est-drive-dec"',
    'id="est-drive-val"',
    'id="est-drive-inc"',
    'id="est-tearout"',
    'id="est-range"',
    "$5,550 – $7,450",
    'id="est-monthly"',
    'id="est-timeline"',
    'id="est-note"',
    'id="est-zoning-warning"',
    'id="send-est-to-quote"',
  ]) {
    assert.ok(estHtml.includes(needle), `Estimator missing contract needle: ${needle}`);
  }

  // Permit Checker DOM contract (all 11 cities + ARIA tablist)
  const permitHtml = renderPermitChecker({ cities: data.cities, basePath: "../" });
  for (const needle of [
    "data-permit-checker",
    'role="tablist"',
    'role="tab"',
    'data-city="huber-heights"',
    'data-city="springboro"',
    'id="permit-city"',
    'id="permit-req"',
    'id="permit-rear"',
    'id="permit-front"',
    'id="permit-watchout"',
    'id="permit-tip"',
    'id="permit-city-link"',
    'href="../service-areas/dayton-oh/"',
  ]) {
    assert.ok(permitHtml.includes(needle), `Permit checker missing contract needle: ${needle}`);
  }
  assert.equal((permitHtml.match(/role="tab"/g) || []).length, 21);

  // Quote Section DOM contract
  const quoteHtml = renderQuoteSection({ business: data.business, crm: data.crm, basePath: "./" });
  for (const needle of [
    'id="quote-form"',
    'role="tablist"',
    'data-quote-mode="residential"',
    'data-quote-mode="commercial"',
    'id="company-field"',
    'id="quote-name"',
    'id="quote-phone"',
    'id="quote-email"',
    'id="quote-city"',
    'id="quote-company"',
    'id="quote-material"',
    'id="quote-timeline"',
    'id="quote-notes"',
    'name="website"',
    'tabindex="-1"',
    'id="quote-status"',
    'aria-live="polite"',
    'id="quote-success"',
    'id="quote-lead-id"',
    'id="quote-fallback"',
    "mailto:estimates@uprightfence.com",
    "tel:9378024080",
  ]) {
    assert.ok(quoteHtml.includes(needle), `Quote section missing contract needle: ${needle}`);
  }

  // Header & Footer DOM contract
  const hdrHtml = renderHeader({ business: data.business, basePath: "../", currentRoute: "/gallery/" });
  assert.ok(hdrHtml.includes('id="mobile-menu-btn"'));
  assert.ok(hdrHtml.includes('id="mobile-drawer"'));
  assert.ok(hdrHtml.includes('data-dropdown-toggle="residential"'));
  assert.ok(hdrHtml.includes('href="../gallery/" aria-current="page"'));

  const ftrHtml = renderFooter({ business: data.business, services: data.services, cities: data.cities, basePath: "../" });
  assert.ok(ftrHtml.includes('href="../privacy-policy/"'));
  assert.ok(ftrHtml.includes("Westland, MI"));

  // Process, Standard, Warranty, Reviews, Service Area Map
  const procHtml = renderProcessSteps({ basePath: "./" }) + renderBuiltUprightStandard({ basePath: "./" });
  assert.ok(procHtml.includes("STEP 04"));
  assert.ok(procHtml.includes("SPEC UF-36C"));

  const warHtml = renderWarrantyBand({ business: data.business, basePath: "./" });
  assert.ok(warHtml.includes("Written Contract Coverage"));
  assert.ok(warHtml.includes("Transparency Note"));

  const revHtml = renderReviewsBand({ business: data.business, reviews: data.reviews, basePath: "./" });
  assert.ok(revHtml.includes("Ryan R."));
  assert.ok(revHtml.includes("54+ Google Reviews"));
  assert.doesNotMatch(revHtml, /Slot/i);

  const mapHtml = renderServiceAreaMap({ cities: data.cities, business: data.business, basePath: "../" });
  assert.equal((mapHtml.match(/class="map-city-node/g) || []).length, data.cities.length);
  assert.ok(mapHtml.includes('href="../service-areas/springboro-oh/"'));
  assert.ok(mapHtml.includes('href="../service-areas/miamisburg-oh/"'));

  // Unique self-contained SVG <defs> IDs (no cross-SVG url(#mesh) bug!)
  const cl1 = renderFenceElevation("chainlink", { uid: "test" });
  const cl2 = renderFenceElevation("chainlink", { uid: "test" });
  const ccl = renderFenceElevation("commercial-chainlink", { uid: "wh" });
  const combined = `${renderBrandMark()}${cl1}${cl2}${ccl}${renderFrostLineBlueprint()}${renderProjectVisual(data.projects[0])}${renderResponsivePicture({
    basePath: "./",
    srcWebp: "assets/img/hero-cedar-fence.webp",
    srcWebpSm: "assets/img/hero-cedar-fence-800.webp",
    srcJpg: "assets/img/hero-cedar-fence.jpg",
    width: 960,
    height: 536,
    alt: "Hero fence",
    priority: true,
  })}`;
  assert.deepEqual(validateCrossSvgRefs(combined, "visuals-test"), []);
  assert.notEqual(cl1, cl2, "Multiple SVG invocations must produce unique pattern IDs");
});

test("7. build.mjs & verify.mjs validators catch broken SVGs, broken links, #hash sitemaps, and pass on workspace", async () => {
  // Sitemap rejects #hash and excludes 404.html
  assert.throws(() => buildSitemapXml([{ route: "/#services" }], "https://uprightfence.com"), /hash fragment/i);

  const xml = buildSitemapXml(
    [
      { route: "/", priority: "1.0" },
      { route: "/about/", priority: "0.8" },
      { route: "/404.html", indexable: false },
    ],
    "https://uprightfence.com"
  );
  assert.deepEqual(validateSitemapXml(xml, 2), []);
  assert.ok(!xml.includes("404.html"));
  assert.match(buildRobotsTxt("https://uprightfence.com"), /Sitemap: https:\/\/uprightfence\.com\/sitemap\.xml/);

  // validateCrossSvgRefs catches legacy broken url(#mesh)
  const brokenSvg = `<svg><rect fill="url(#mesh)" /></svg>`;
  const svgErrs = validateCrossSvgRefs(brokenSvg, "broken-test");
  assert.equal(svgErrs.length, 1);
  assert.match(svgErrs[0], /url\(#mesh\)/);

  // validateInternalLinks catches broken relative hrefs/srcs in a temp dir
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uf-verify-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "ok.css"), "body{}");
    fs.writeFileSync(
      path.join(tmpDir, "index.html"),
      `<link rel="stylesheet" href="./ok.css"><a href="./missing-page/">Broken</a><img src="./nope.jpg" />`
    );
    const linkErrs = validateInternalLinks(tmpDir, ["index.html"]);
    assert.equal(linkErrs.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // site-data.js executes cleanly in VM with zero secrets
  const js = generateSiteDataJs(data);
  const sandbox = { window: {} };
  vm.runInNewContext(js, sandbox);
  assert.equal(sandbox.window.UPRIGHT_DATA.business.legalName, "Upright Fence LLC");
  assert.equal(sandbox.window.UPRIGHT_DATA.cities.length, 21);

  // Isolated build() test in temp dir (keeps test suite 100% read-only on live workspace)
  const buildTmp = fs.mkdtempSync(path.join(os.tmpdir(), "uf-build-"));
  try {
    fs.cpSync(path.join(ROOT, "src", "data"), path.join(buildTmp, "src", "data"), { recursive: true });
    const buildRes = await build({ rootDir: buildTmp, silent: true });
    assert.equal(buildRes.mode, "m1-foundation");
    assert.ok(buildRes.siteDataPath.endsWith(path.join("assets", "js", "site-data.js")));
    assert.ok(fs.existsSync(buildRes.siteDataPath));
    const emitted = fs.readFileSync(buildRes.siteDataPath, "utf8");
    const live = fs.readFileSync(path.join(ROOT, "assets", "js", "site-data.js"), "utf8");
    assert.equal(emitted, live, "Temp build output should match live assets/js/site-data.js");
  } finally {
    fs.rmSync(buildTmp, { recursive: true, force: true });
  }

  // Read-only verify on actual repo succeeds cleanly in M1 mode
  const verifyRes = await runVerify({ rootDir: ROOT, silent: true });
  assert.deepEqual(verifyRes.errors, []);
  assert.equal(verifyRes.ok, true);
});

test("8. CSS visibility cascade, #company-field hidden attribute, #gallery-count selector, and utility bar copy", () => {
  const css = fs.readFileSync(path.join(ROOT, "assets", "css", "styles.css"), "utf8");
  const legacyCssPath = path.join(ROOT, "styles.css");

  // While root legacy styles.css exists (M1), lines 1-1475 must remain verbatim identical
  if (fs.existsSync(legacyCssPath)) {
    const legacyCss = fs.readFileSync(legacyCssPath, "utf8");
    const legacyLines = legacyCss.split("\n");
    const extendedPrefix = css.split("\n").slice(0, legacyLines.length).join("\n");
    assert.equal(extendedPrefix, legacyCss, "Legacy styles.css prefix must remain verbatim untouched");
  }

  // CSS braces must remain balanced
  const openBraces = (css.match(/\{/g) || []).length;
  const closeBraces = (css.match(/\}/g) || []).length;
  assert.equal(openBraces, closeBraces, "assets/css/styles.css must have balanced braces");

  // Required CSS visibility cascade & polish rules
  for (const rule of [
    ".field[hidden]",
    ".form-success:not([hidden])",
    ".form-success[hidden]:not(.is-visible)",
    ".form-fallback[hidden]:not(.is-visible)",
    "#gallery-count,",
  ]) {
    assert.ok(css.includes(rule), `Expected CSS rule missing: ${rule}`);
  }

  // #company-field must NOT carry inline style="display:none;" in either mode
  const resQuote = renderQuoteSection({ business: data.business, crm: data.crm, defaultMode: "residential" });
  assert.ok(resQuote.includes('<div id="company-field" class="field field-full" hidden>'));
  assert.ok(!resQuote.includes('id="company-field" class="field field-full" style="display:none;"'));

  const comQuote = renderQuoteSection({ business: data.business, crm: data.crm, defaultMode: "commercial" });
  assert.ok(comQuote.includes('<div id="company-field" class="field field-full">'));

  // Utility bar BBB / founding year phrasing
  const hdr = renderHeader({ business: data.business, basePath: "./", currentRoute: "/" });
  assert.ok(hdr.includes("BBB A+ Accredited &middot; Est. 2017"));
  assert.ok(!hdr.includes("BBB A+ Accredited &middot; Since 2017"));
});

test("9. estimator.mjs validates finite numbers, clamps negatives, and guards financing term", () => {
  // NaN / Infinity / empty feet fall back to default (160 ft)
  const nanFeet = calculateEstimate(data.services, { material: "cedar", feet: NaN });
  assert.equal(nanFeet.feet, 160);
  assert.equal(nanFeet.rangeText, "$5,550 – $7,450");
  assert.ok(Number.isFinite(nanFeet.low) && Number.isFinite(nanFeet.high));

  const infFeet = calculateEstimate(data.services, { material: "cedar", feet: Infinity });
  assert.equal(infFeet.feet, 160);
  assert.equal(infFeet.rangeText, "$5,550 – $7,450");
  assert.ok(!infFeet.rangeText.includes("∞"));

  // Negative feet clamps to 0 and NEVER subtracts from gate or tear-out costs
  const zeroFeet = calculateEstimate(data.services, {
    material: "cedar",
    feet: 0,
    height: 6,
    walkGates: 5,
    driveGates: 0,
    tearOut: true,
  });
  const negFeet = calculateEstimate(data.services, {
    material: "cedar",
    feet: -50,
    height: 6,
    walkGates: 5,
    driveGates: 0,
    tearOut: true,
  });
  assert.equal(negFeet.feet, 0);
  assert.equal(negFeet.low, zeroFeet.low);
  assert.equal(negFeet.high, zeroFeet.high);
  assert.equal(negFeet.rangeText, zeroFeet.rangeText);

  // NaN / Infinity / negative gates & NaN height
  const badGates = calculateEstimate(data.services, {
    material: "cedar",
    feet: 160,
    height: NaN,
    walkGates: NaN,
    driveGates: Infinity,
  });
  assert.equal(badGates.height, 6);
  assert.equal(badGates.walkGates, 1);
  assert.equal(badGates.driveGates, 0);
  assert.equal(badGates.rangeText, "$5,550 – $7,450");

  const negGates = calculateEstimate(data.services, {
    material: "cedar",
    feet: 160,
    walkGates: -3,
    driveGates: -2,
  });
  assert.equal(negGates.walkGates, 0);
  assert.equal(negGates.driveGates, 0);
  assert.ok(Number.isFinite(negGates.low) && negGates.low >= 1800);

  // Financing term validation (negative, zero, NaN -> fallback to 48 mos)
  for (const badTerm of [-12, 0, NaN, Infinity]) {
    const html = renderEstimator({
      services: data.services,
      business: { ...data.business, financing: { enabled: true, defaultTermMonths: badTerm } },
      basePath: "./",
    });
    assert.ok(html.includes("over 48 mos"), `Expected fallback to 48 mos for term=${badTerm}`);
    assert.ok(!html.includes("$-"), `Must not emit negative monthly payment for term=${badTerm}`);
    assert.ok(!html.includes("$NaN") && !html.includes("$∞"));
  }
});

test("10. service-area-map.mjs blocks SVG coordinate XSS and computeBasePath handles all edge cases", () => {
  const maliciousCities = [
    {
      ...data.cities[0],
      mapCoords: { x: '230" onclick="alert(1)', y: '220" onload="alert(2)' },
    },
  ];
  const mapHtml = renderServiceAreaMap({ cities: maliciousCities, business: data.business, basePath: "./" });
  assert.ok(!mapHtml.includes("onclick="), "Must block attribute breakout in mapCoords.x");
  assert.ok(!mapHtml.includes("onload="), "Must block attribute breakout in mapCoords.y");
  assert.ok(mapHtml.includes('cx="230" cy="220"'), "Invalid mapCoords must fall back to numeric defaults");

  // computeBasePath edge cases
  assert.equal(computeBasePath("./"), "./");
  assert.equal(computeBasePath("./about/"), "../");
  assert.equal(computeBasePath("/404.HTML"), "./");
  assert.equal(computeBasePath("/about/?foo=bar"), "../");
  assert.equal(computeBasePath("/about/#sec"), "../");
  assert.equal(computeBasePath("/fences/wood-cedar/?m=cedar#top"), "../../");
  assert.equal(computeBasePath(Infinity), "./");
  assert.equal(computeBasePath(-Infinity), "./");
  assert.equal(computeBasePath(NaN), "./");
  assert.equal(computeBasePath(-3), "./");
});

test("11. Defensive boundary guards in permit-checker.mjs and reviews-band.mjs", () => {
  assert.equal(renderPermitChecker({ cities: [], basePath: "./", defaultCity: "dayton" }), "");
  assert.equal(renderPermitChecker({ cities: null, basePath: "./" }), "");

  const edgeReviews = {
    ...data.reviews,
    verifiedReviews: [
      { ...data.reviews.verifiedReviews[0], rating: -1 },
      { ...data.reviews.verifiedReviews[0], rating: Infinity },
      { ...data.reviews.verifiedReviews[0], rating: 99 },
      { ...data.reviews.verifiedReviews[0], rating: NaN },
    ],
  };
  const revHtml = renderReviewsBand({ business: data.business, reviews: edgeReviews, basePath: "./" });
  assert.ok(revHtml.includes('aria-label="1 out of 5 stars"'), "Negative rating must clamp to 1 star");
  assert.ok(revHtml.includes('aria-label="5 out of 5 stars"'), "Infinity/99/NaN ratings must clamp/fallback to 5 stars");
});

test("12. Hardened verify.mjs & build.mjs catch srcset links, duplicate sitemap locs, quoted SVG url(), fake WebP, and pre-write #hash routes", async () => {
  // 1) Quoted SVG url('#id') and url("#id")
  const quotedErrs = validateCrossSvgRefs(
    `<svg><rect fill="url('#mesh1')" /><rect fill='url("#mesh2")' /></svg>`,
    "quoted-svg"
  );
  assert.equal(quotedErrs.length, 2);

  // 2) Duplicate <loc> in sitemap.xml
  const dupXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://uprightfence.com/</loc></url>
  <url><loc>https://uprightfence.com/</loc></url>
</urlset>`;
  const dupErrs = validateSitemapXml(dupXml, 2);
  assert.ok(dupErrs.some((e) => /duplicate <loc>/i.test(e)), "Expected duplicate <loc> error");

  // 3) WebP RIFF....WEBP magic-byte validation
  assert.equal(isValidWebpBuffer(Buffer.from("RIFF\x00\x00\x00\x00WEBP")), true);
  assert.equal(isValidWebpBuffer(Buffer.from("NOT_A_WEBP_FILE_AT_ALL")), false);
  const realWebp = fs.readFileSync(path.join(ROOT, "assets", "img", "hero-cedar-fence.webp"));
  assert.equal(isValidWebpBuffer(realWebp), true);

  // 4) srcset broken link detection + pre-write #hash route rejection in build()
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uf-harden-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "ok.webp"), Buffer.from("RIFF\x00\x00\x00\x00WEBP"));
    fs.writeFileSync(
      path.join(tmpDir, "index.html"),
      `<picture><source type="image/webp" srcset="./ok.webp 800w, ./missing-960.webp 960w" /><img src="./ok.webp" srcset="./ok.webp 1x, ./missing-2x.webp 2x" /></picture>`
    );
    const srcsetErrs = validateInternalLinks(tmpDir, ["index.html"]);
    assert.equal(srcsetErrs.length, 2);
    assert.ok(srcsetErrs.some((e) => e.includes("./missing-960.webp")));
    assert.ok(srcsetErrs.some((e) => e.includes("./missing-2x.webp")));

    // Fake WebP file detected by validateAssets
    const assetTmp = path.join(tmpDir, "asset-check");
    fs.cpSync(path.join(ROOT, "assets"), path.join(assetTmp, "assets"), { recursive: true });
    fs.writeFileSync(path.join(assetTmp, "assets", "img", "hero-cedar-fence.webp"), Buffer.from("fake-not-webp-bytes"));
    const assetErrs = validateAssets(assetTmp);
    assert.ok(assetErrs.some((e) => /Invalid WebP header/i.test(e)));

    // Pre-write route validation in build(): #hash route throws BEFORE writing any HTML
    const buildBad = path.join(tmpDir, "build-bad");
    fs.cpSync(path.join(ROOT, "src", "data"), path.join(buildBad, "src", "data"), { recursive: true });
    fs.mkdirSync(path.join(buildBad, "src", "templates", "pages"), { recursive: true });
    fs.writeFileSync(
      path.join(buildBad, "src", "templates", "pages", "registry.mjs"),
      `export function getRoutes() {
        return [
          { route: "/", outputFile: "index.html", render: () => "<html></html>" },
          { route: "/about/#team", outputFile: "about/index.html", render: () => "<html></html>" }
        ];
      }\n`,
      "utf8"
    );
    await assert.rejects(() => build({ rootDir: buildBad, silent: true }), /hash fragment/i);
    assert.equal(fs.existsSync(path.join(buildBad, "index.html")), false, "Must not write partial HTML when a route is invalid");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
