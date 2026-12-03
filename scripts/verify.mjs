#!/usr/bin/env node
/**
 * Upright Fence LLC — Static Integrity & Build Verification Suite
 * Exports pure validators for unit testing and runs full CLI checks via `npm run verify`.
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadSiteData } from "./build.mjs";
import * as layout from "../src/templates/layout.mjs";
import * as schema from "../src/templates/schema.mjs";
import { renderFenceElevation, renderFrostLineBlueprint, renderProjectVisual } from "../src/templates/partials/visuals.mjs";
import { renderHeader } from "../src/templates/partials/header.mjs";
import { renderFooter } from "../src/templates/partials/footer.mjs";
import { renderEstimator } from "../src/templates/partials/estimator.mjs";
import { renderPermitChecker } from "../src/templates/partials/permit-checker.mjs";
import { renderQuoteSection } from "../src/templates/partials/quote-section.mjs";
import { renderProcessSteps, renderBuiltUprightStandard } from "../src/templates/partials/process-steps.mjs";
import { renderWarrantyBand } from "../src/templates/partials/warranty-band.mjs";
import { renderReviewsBand } from "../src/templates/partials/reviews-band.mjs";
import { renderServiceAreaMap } from "../src/templates/partials/service-area-map.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_ROOT = path.resolve(__dirname, "..");

const SECRET_KEY_RE = /(api[_-]?key|access[_-]?token|secret|password|private[_-]?key|bearer\s+[a-z0-9._-]{8,}|re_[a-zA-Z0-9]{12,})/i;
const SLOT_PLACEHOLDER_RE = /(Homeowner Testimonial Slot|Facility Manager Slot|Testimonial Slot)/i;

const REQUIRED_IMAGE_ASSETS = [
  { name: "hero-cedar-fence.webp", maxBytes: 150_000 },
  { name: "hero-cedar-fence-800.webp", maxBytes: 150_000 },
  { name: "hero-cedar-fence.jpg", maxBytes: 150_000, width: 960, height: 536 },
  { name: "commercial-auto-gate.webp", maxBytes: 150_000 },
  { name: "commercial-auto-gate-800.webp", maxBytes: 150_000 },
  { name: "commercial-auto-gate.jpg", maxBytes: 150_000, width: 960, height: 717 },
  { name: "og-cover.jpg", maxBytes: 150_000, width: 1200, height: 630 },
  { name: "favicon.svg", maxBytes: 50_000 },
  { name: "apple-touch-icon.png", maxBytes: 100_000, width: 180, height: 180 },
];

export function isValidWebpBuffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  );
}

export function readPngDimensions(buf) {
  if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

export function readJpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > buf.length) break;
    const len = buf.readUInt16BE(offset);
    // SOF0, SOF1, SOF2 (baseline / extended / progressive JPEG)
    if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && offset + 7 < buf.length) {
      return {
        height: buf.readUInt16BE(offset + 3),
        width: buf.readUInt16BE(offset + 5),
      };
    }
    offset += len;
  }
  return null;
}

export function validateSiteData(data, rootDir = DEFAULT_ROOT) {
  const errors = [];

  // 1. Business checks
  if (!data.business || data.business.legalName !== "Upright Fence LLC") {
    errors.push("business.json: legalName must be 'Upright Fence LLC'");
  }
  if (data.business?.owner !== "Mathew J. Gregg") {
    errors.push("business.json: owner must be 'Mathew J. Gregg'");
  }
  if (data.business?.phoneHref !== "tel:9378024080") {
    errors.push("business.json: phoneHref must be 'tel:9378024080'");
  }
  if (!data.business?.warranty?.disclaimer) {
    errors.push("business.json: warranty.disclaimer is required");
  }
  if (!data.business?.disambiguationNote?.includes("Westland")) {
    errors.push("business.json: disambiguationNote must disambiguate Dayton OH vs Westland MI");
  }

  // 2. Services & estimator checks
  const expectedEstKeys = ["cedar", "vinyl", "aluminum", "chainlink", "commercial"];
  const estSystems = data.services?.estimatorSystems || {};
  const checkPricingBounds = (entry, label) => {
    if (!Number.isFinite(entry.lowPerFt) || !Number.isFinite(entry.highPerFt) || entry.lowPerFt <= 0 || entry.lowPerFt > entry.highPerFt) {
      errors.push(`services.json: ${label} has invalid per-LF bounds (${entry.lowPerFt}..${entry.highPerFt})`);
    }
    for (const numField of ["walkGateCost", "driveGateCost", "tearOutPerFt", "minJob"]) {
      const val = entry[numField];
      if (!Number.isFinite(val) || val < 0) {
        errors.push(`services.json: ${label}.${numField} must be a finite non-negative number (got ${val})`);
      }
    }
  };

  for (const k of expectedEstKeys) {
    if (!Object.hasOwn(estSystems, k) || !estSystems[k]) {
      errors.push(`services.json: missing estimatorSystems.${k}`);
    } else {
      checkPricingBounds(estSystems[k], `estimatorSystems.${k}`);
    }
  }
  const expectedServiceSlugs = [
    "wood-cedar",
    "vinyl",
    "aluminum-pool",
    "chain-link",
    "automatic-gates",
    "security-perimeter",
    "dumpster-enclosures",
  ];
  const serviceList = Array.isArray(data.services?.services) ? data.services.services : [];
  const serviceSlugs = new Set(serviceList.map((s) => s.slug));
  for (const slug of expectedServiceSlugs) {
    if (!serviceSlugs.has(slug)) {
      errors.push(`services.json: missing service slug '${slug}'`);
    }
  }
  for (const svc of serviceList) {
    checkPricingBounds(svc, `services[${svc.slug}]`);
    const est = typeof svc.estimatorKey === "string" && Object.hasOwn(estSystems, svc.estimatorKey)
      ? estSystems[svc.estimatorKey]
      : null;
    if (!est) {
      errors.push(`services.json: services[${svc.slug}] references unknown estimatorKey '${svc.estimatorKey}'`);
    } else {
      for (const field of ["lowPerFt", "highPerFt", "walkGateCost", "tearOutPerFt", "minJob"]) {
        if (svc[field] !== est[field]) {
          errors.push(
            `services.json: services[${svc.slug}].${field} (${svc[field]}) mismatches estimatorSystems.${svc.estimatorKey}.${field} (${est[field]})`
          );
        }
      }
      // Commercial dumpster enclosures use manual double swing gates while the shared commercial estimator defaults to automated cantilever gates.
      if (svc.category !== "commercial" && svc.driveGateCost !== est.driveGateCost) {
        errors.push(
          `services.json: services[${svc.slug}].driveGateCost (${svc.driveGateCost}) mismatches estimatorSystems.${svc.estimatorKey}.driveGateCost (${est.driveGateCost})`
        );
      }
    }
  }

  // 3. Cities checks (all 21 Miami Valley cities + cross-refs)
  const expectedCities = [
    "dayton",
    "kettering",
    "beavercreek",
    "centerville",
    "oakwood",
    "huber-heights",
    "vandalia",
    "englewood",
    "bellbrook",
    "springboro",
    "springfield",
    "miamisburg",
    "west-carrollton",
    "trotwood",
    "brookville",
    "clayton",
    "tipp-city",
    "troy",
    "fairborn",
    "xenia",
    "new-carlisle",
  ];
  const cities = Array.isArray(data.cities) ? data.cities : [];
  if (cities.length < expectedCities.length) {
    errors.push(`cities.json: expected at least ${expectedCities.length} cities, found ${cities.length}`);
  }
  const cityKeys = new Set(cities.map((c) => c.key));
  const citySlugs = new Set(cities.map((c) => c.slug));
  for (const k of expectedCities) {
    if (!cityKeys.has(k)) errors.push(`cities.json: missing city key '${k}'`);
  }
  for (const city of cities) {
    for (const near of city.nearbySlugs || []) {
      if (!citySlugs.has(near)) {
        errors.push(`cities.json: ${city.key} references unknown nearbySlug '${near}'`);
      }
    }
    for (const mat of city.recommendedMaterials || []) {
      if (!serviceSlugs.has(mat)) {
        errors.push(`cities.json: ${city.key} references unknown recommendedMaterial '${mat}'`);
      }
    }
    if (!city.mapCoords || typeof city.mapCoords.x !== "number" || typeof city.mapCoords.y !== "number") {
      errors.push(`cities.json: ${city.key} missing numeric mapCoords`);
    }
  }

  // 4. Projects checks (all 5 categories + all referenced photos exist inside assets/img/ under 150 KB)
  const projects = Array.isArray(data.projects) ? data.projects : [];
  const projectCats = new Set(projects.map((p) => p.category));
  for (const cat of ["wood", "vinyl", "aluminum", "chainlink", "commercial"]) {
    if (!projectCats.has(cat)) {
      errors.push(`projects.json: missing category '${cat}'`);
    }
  }
  for (const p of projects) {
    if (!citySlugs.has(p.citySlug)) {
      errors.push(`projects.json: ${p.id} references unknown citySlug '${p.citySlug}'`);
    }
    for (const rel of [p.imageWebp, p.imageWebpSm, p.imageJpg, p.beforeImageWebp, p.beforeImageJpg].filter(Boolean)) {
      const normalizedRel = String(rel).replace(/\\/g, "/");
      if (!normalizedRel.startsWith("assets/img/") || normalizedRel.includes("..")) {
        errors.push(`projects.json: ${p.id} photo path must be inside assets/img/: ${rel}`);
        continue;
      }
      const full = path.join(rootDir, normalizedRel);
      if (!fs.existsSync(full)) {
        errors.push(`projects.json: ${p.id} photo missing on disk: ${rel}`);
        continue;
      }
      const stat = fs.statSync(full);
      if (!stat.isFile()) {
        errors.push(`projects.json: ${p.id} photo path is not a file: ${rel}`);
        continue;
      }
      const size = stat.size;
      if (size > 150_000) {
        errors.push(`projects.json: ${p.id} photo exceeds 150,000 byte budget (${size} B): ${rel}`);
      }
    }
  }

  // 5. Reviews checks (authentic Ryan R., zero fake slots)
  const reviewsText = JSON.stringify(data.reviews || {});
  if (SLOT_PLACEHOLDER_RE.test(reviewsText)) {
    errors.push("reviews.json: contains forbidden placeholder slot text");
  }
  const hasRyan = (data.reviews?.verifiedReviews || []).some(
    (r) => r.author === "Ryan R." && r.text.includes("marry stellar quality with great customer service")
  );
  if (!hasRyan) {
    errors.push("reviews.json: missing verbatim verified Ryan R. review");
  }

  // 6. FAQs checks
  for (const cat of ["residential", "commercial", "permits", "warranty", "general"]) {
    if (!Array.isArray(data.faqs?.[cat]) || data.faqs[cat].length === 0) {
      errors.push(`faqs.json: missing or empty category '${cat}'`);
    }
  }
  if (!JSON.stringify(data.faqs || {}).includes("Westland")) {
    errors.push("faqs.json: missing Dayton OH vs Westland MI disambiguation FAQ");
  }

  // 7. CRM public config secret-leak check
  const crmStr = JSON.stringify(data.crm || {});
  if (SECRET_KEY_RE.test(crmStr)) {
    errors.push("crm.json: contains secret-like key or credential pattern");
  }
  if (data.crm?.endpoint !== "/api/quote") {
    errors.push("crm.json: endpoint must be '/api/quote'");
  }

  return errors;
}

export function validateAssets(rootDir = DEFAULT_ROOT) {
  const errors = [];
  const imgDir = path.join(rootDir, "assets", "img");

  for (const spec of REQUIRED_IMAGE_ASSETS) {
    const filePath = path.join(imgDir, spec.name);
    if (!fs.existsSync(filePath)) {
      errors.push(`Missing required optimized asset: assets/img/${spec.name}`);
      continue;
    }
    const stat = fs.statSync(filePath);
    if (stat.size === 0) {
      errors.push(`Empty asset file: assets/img/${spec.name}`);
      continue;
    }
    if (stat.size > spec.maxBytes) {
      errors.push(`Asset exceeds size budget: assets/img/${spec.name} is ${stat.size} B > ${spec.maxBytes} B`);
    }
    const buf = fs.readFileSync(filePath);
    if (spec.name.endsWith(".webp") && !isValidWebpBuffer(buf)) {
      errors.push(`Invalid WebP header (expected RIFF....WEBP) in assets/img/${spec.name}`);
    }
    if (spec.name.endsWith(".jpg") && spec.width && spec.height) {
      const dims = readJpegDimensions(buf);
      if (!dims || dims.width !== spec.width || dims.height !== spec.height) {
        errors.push(
          `Asset dimension mismatch for assets/img/${spec.name}: expected ${spec.width}x${spec.height}, got ${dims ? `${dims.width}x${dims.height}` : "unreadable"}`
        );
      }
    }
    if (spec.name.endsWith(".png") && spec.width && spec.height) {
      const dims = readPngDimensions(buf);
      if (!dims || dims.width !== spec.width || dims.height !== spec.height) {
        errors.push(
          `Asset dimension mismatch for assets/img/${spec.name}: expected ${spec.width}x${spec.height}, got ${dims ? `${dims.width}x${dims.height}` : "unreadable"}`
        );
      }
    }
    if (spec.name.endsWith(".svg")) {
      const text = buf.toString("utf8");
      if (!text.includes("<svg") || !text.includes("</svg>")) {
        errors.push(`Invalid SVG markup in assets/img/${spec.name}`);
      }
    }
  }

  // CSS check
  const cssPath = path.join(rootDir, "assets", "css", "styles.css");
  if (!fs.existsSync(cssPath)) {
    errors.push("Missing assets/css/styles.css");
  } else {
    const css = fs.readFileSync(cssPath, "utf8");
    const requiredSelectors = [
      "--slate-950",
      "--cedar-600",
      ".skip-link",
      ".nav-dropdown-menu",
      ".breadcrumb-list",
      ".warranty-card-grid",
      ".process-grid",
      ".data-table",
      ".service-map-svg",
      "#project-lightbox",
      ".form-fallback",
      "prefers-reduced-motion",
    ];
    for (const sel of requiredSelectors) {
      if (!css.includes(sel)) {
        errors.push(`assets/css/styles.css missing required token/selector: ${sel}`);
      }
    }
  }

  return errors;
}

export function validateCrossSvgRefs(html, label = "document") {
  const errors = [];
  const svgMatches = String(html).match(/<svg\b[\s\S]*?<\/svg>/gi) || [];
  const globalIds = new Set();

  svgMatches.forEach((svg, index) => {
    const localIds = new Set();
    const idRe = /\bid\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = idRe.exec(svg)) !== null) {
      const id = m[1];
      localIds.add(id);
      if (globalIds.has(id)) {
        errors.push(`${label}: duplicate SVG element id="${id}" across SVGs (svg #${index + 1})`);
      }
      globalIds.add(id);
    }

    const urlRe = /url\(\s*['"]?#([^)\s"']+)['"]?\s*\)/gi;
    while ((m = urlRe.exec(svg)) !== null) {
      const refId = m[1];
      if (!localIds.has(refId)) {
        errors.push(`${label}: SVG #${index + 1} references dangling/cross-SVG url(#${refId}) without local id="${refId}"`);
      }
    }
  });

  return errors;
}

export function validateJsonLdScripts(html, label = "document") {
  const errors = [];
  const scriptRe = /<script\b[^>]*type\s*=\s*"application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let count = 0;

  while ((match = scriptRe.exec(String(html))) !== null) {
    count += 1;
    try {
      const parsed = JSON.parse(match[1]);
      if (!parsed || typeof parsed !== "object") {
        errors.push(`${label}: JSON-LD block #${count} is not a JSON object`);
      }
    } catch (err) {
      errors.push(`${label}: invalid JSON-LD block #${count}: ${err.message}`);
    }
  }

  if (count === 0) {
    errors.push(`${label}: no JSON-LD script found`);
  }
  return errors;
}

export function validateSitemapXml(xml, expectedCount = 30) {
  const errors = [];
  const locMatches = [...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (expectedCount !== null && locMatches.length !== expectedCount) {
    errors.push(`sitemap.xml: expected ${expectedCount} URLs, found ${locMatches.length}`);
  }
  const seen = new Set();
  for (const loc of locMatches) {
    if (seen.has(loc)) {
      errors.push(`sitemap.xml: duplicate <loc> entry: ${loc}`);
    }
    seen.add(loc);
    if (loc.includes("#")) {
      errors.push(`sitemap.xml: invalid #hash fragment URL: ${loc}`);
    }
    if (loc.endsWith("/404.html") || loc.includes("404.html")) {
      errors.push(`sitemap.xml: must exclude 404.html (${loc})`);
    }
    if (!loc.startsWith("https://")) {
      errors.push(`sitemap.xml: URL must be absolute https:// (${loc})`);
    }
  }
  return errors;
}

export function validateInternalLinks(rootDir, htmlFiles) {
  const errors = [];
  const attrRe = /\b(?:href|src)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  const srcsetRe = /\bsrcset\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;

  const checkRef = (rawRef, relHtml, pageDir) => {
    const raw = String(rawRef || "").trim();
    if (
      !raw ||
      raw.startsWith("#") ||
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("tel:") ||
      raw.startsWith("data:") ||
      raw.startsWith("javascript:")
    ) {
      return;
    }

    const cleaned = raw.split("#")[0].split("?")[0];
    if (!cleaned) return;

    if (cleaned.startsWith("/")) {
      errors.push(`${relHtml}: disallowed root-absolute reference "${raw}" (must use relative basePath)`);
      return;
    }

    const resolved = path.resolve(pageDir, cleaned);

    let exists = fs.existsSync(resolved);
    if (exists && fs.statSync(resolved).isDirectory()) {
      exists = fs.existsSync(path.join(resolved, "index.html"));
    } else if (!exists && cleaned.endsWith("/")) {
      exists = fs.existsSync(path.join(resolved, "index.html"));
    }

    if (!exists) {
      errors.push(`${relHtml}: broken relative reference "${raw}" -> ${path.relative(rootDir, resolved)}`);
    }
  };

  for (const relHtml of htmlFiles) {
    const absHtml = path.join(rootDir, relHtml);
    const html = fs.readFileSync(absHtml, "utf8");
    const pageDir = path.dirname(absHtml);
    let m;
    attrRe.lastIndex = 0;
    while ((m = attrRe.exec(html)) !== null) {
      checkRef(m[1] ?? m[2], relHtml, pageDir);
    }
    srcsetRe.lastIndex = 0;
    while ((m = srcsetRe.exec(html)) !== null) {
      const val = m[1] ?? m[2] ?? "";
      const candidates = val.split(",");
      for (const candidate of candidates) {
        const urlPart = candidate.trim().split(/\s+/)[0];
        if (urlPart) {
          checkRef(urlPart, relHtml, pageDir);
        }
      }
    }
  }
  return errors;
}

export function validateSiteDataJs(rootDir = DEFAULT_ROOT) {
  const errors = [];
  const filePath = path.join(rootDir, "assets", "js", "site-data.js");
  if (!fs.existsSync(filePath)) {
    return ["Missing assets/js/site-data.js (run `npm run build`)"];
  }
  const code = fs.readFileSync(filePath, "utf8");
  if (SECRET_KEY_RE.test(code)) {
    errors.push("assets/js/site-data.js: contains secret-like token or key pattern");
  }
  try {
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox, { filename: "site-data.js" });
    const d = sandbox.window.UPRIGHT_DATA;
    if (!d || !d.business || !d.services || !Array.isArray(d.cities) || !Array.isArray(d.projects) || !d.crm) {
      errors.push("assets/js/site-data.js: window.UPRIGHT_DATA missing required top-level properties");
    }
  } catch (err) {
    errors.push(`assets/js/site-data.js: runtime parse error: ${err.message}`);
  }
  return errors;
}

export function validateTemplateSmokeRender(data) {
  const errors = [];
  const basePath = "./";

  const mainHtml = [
    renderEstimator({ services: data.services, business: data.business, basePath, hasInlineEstimate: true }),
    renderBuiltUprightStandard({ basePath, uid: "smoke" }),
    renderProcessSteps({ basePath }),
    renderWarrantyBand({ business: data.business, basePath }),
    renderPermitChecker({ cities: data.cities, basePath }),
    renderReviewsBand({ business: data.business, reviews: data.reviews, basePath }),
    renderServiceAreaMap({ cities: data.cities, business: data.business, basePath }),
    renderQuoteSection({ business: data.business, crm: data.crm, basePath }),
    ...data.projects.map((p) => renderProjectVisual(p, { basePath, uid: `smoke-${p.id}` })),
    renderFenceElevation("chainlink", { uid: "smoke-cl-1" }),
    renderFenceElevation("commercial-chainlink", { uid: "smoke-cl-2" }),
    renderFrostLineBlueprint({ uid: "smoke-fp" }),
  ].join("\n");

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(data.business, data.cities),
    schema.buildWebsiteSchema(data.business),
    schema.buildServiceSchema(data.services.services[0], data.business),
    schema.buildBreadcrumbSchema([{ name: "Home", path: "/" }], data.business.siteUrl),
    schema.buildFaqSchema(data.faqs.general),
  ]);

  const fullPage = layout.renderPage({
    route: "/",
    title: "Upright Fence LLC | Dayton, OH",
    description: "Verified smoke render test page for Upright Fence LLC.",
    canonicalPath: "/",
    mainHtml,
    breadcrumbs: [{ name: "Home", path: "/" }],
    jsonLd,
    hasInlineEstimate: true,
    data,
  });

  errors.push(...validateCrossSvgRefs(fullPage, "template-smoke"));
  errors.push(...validateJsonLdScripts(fullPage, "template-smoke"));

  if (SLOT_PLACEHOLDER_RE.test(fullPage)) {
    errors.push("template-smoke: contains forbidden placeholder slot string");
  }
  if (/>\s*undefined\s*</.test(fullPage) || />\s*NaN\s*</.test(fullPage)) {
    errors.push("template-smoke: rendered undefined or NaN text node");
  }
  // Ensure header & footer smoke checks
  const hdr = renderHeader({ business: data.business, basePath: "../", currentRoute: "/about/" });
  if (!hdr.includes('aria-current="page"')) {
    errors.push("header.mjs: missing aria-current=\"page\" on active route");
  }
  const ftr = renderFooter({ business: data.business, services: data.services, cities: data.cities, basePath: "../" });
  if (!ftr.includes("privacy-policy/")) {
    errors.push("footer.mjs: missing link to privacy-policy/");
  }

  return errors;
}

export function validateAdminCms(rootDir = DEFAULT_ROOT) {
  const errors = [];
  const adminDir = path.join(rootDir, "admin");
  if (!fs.existsSync(adminDir)) {
    return errors;
  }

  const indexPath = path.join(adminDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    errors.push("admin/index.html is missing");
  } else {
    const html = fs.readFileSync(indexPath, "utf8");
    if (!/<meta\s+name="robots"\s+content="noindex,\s*nofollow"\s*\/?>/i.test(html)) {
      errors.push("admin/index.html must include <meta name=\"robots\" content=\"noindex, nofollow\" />");
    }
    if (SECRET_KEY_RE.test(html)) {
      errors.push("admin/index.html contains secret-like key or credential pattern");
    }
  }

  const configPath = path.join(adminDir, "config.yml");
  if (!fs.existsSync(configPath)) {
    errors.push("admin/config.yml is missing");
  } else {
    const yml = fs.readFileSync(configPath, "utf8");
    if (!yml.includes("uprightfencellc-maker/uprightfence-site")) {
      errors.push("admin/config.yml must target uprightfencellc-maker/uprightfence-site");
    }
    if (!yml.includes("auth_endpoint: api/cms-auth")) {
      errors.push("admin/config.yml must set auth_endpoint: api/cms-auth");
    }
    if (!yml.includes("media_folder: assets/source/projects")) {
      errors.push("admin/config.yml must set media_folder: assets/source/projects");
    }
    if (SECRET_KEY_RE.test(yml)) {
      errors.push("admin/config.yml contains secret-like key or credential pattern");
    }
  }

  return errors;
}

export async function runVerify({ rootDir = DEFAULT_ROOT, silent = false } = {}) {
  const log = silent ? () => {} : (msg) => console.log(msg);
  const errors = [];

  const data = loadSiteData(rootDir);
  errors.push(...validateSiteData(data, rootDir));
  errors.push(...validateSiteDataJs(rootDir));
  errors.push(...validateAssets(rootDir));
  errors.push(...validateAdminCms(rootDir));
  errors.push(...validateTemplateSmokeRender(data));

  const registryPath = path.join(rootDir, "src", "templates", "pages", "registry.mjs");
  let mode = "m1-foundation";

  if (fs.existsSync(registryPath)) {
    mode = "full-site";
    const registryMod = await import(pathToFileURL(registryPath).href);
    const routes = registryMod.getRoutes(data);
    const htmlFiles = [];

    for (const entry of routes) {
      const rel = entry.outputFile;
      const abs = path.join(rootDir, rel);
      if (!fs.existsSync(abs)) {
        errors.push(`Missing generated HTML file: ${rel}`);
        continue;
      }
      htmlFiles.push(rel);
      const html = fs.readFileSync(abs, "utf8");
      if (!/<title>[^<]+<\/title>/.test(html)) {
        errors.push(`${rel}: missing <title>`);
      }
      if (!/<link\s+rel="canonical"\s+href="https:\/\//.test(html)) {
        errors.push(`${rel}: missing absolute canonical link`);
      }
      const h1Count = (html.match(/<h1\b/gi) || []).length;
      if (h1Count !== 1) {
        errors.push(`${rel}: expected exactly 1 <h1>, found ${h1Count}`);
      }
      if (SLOT_PLACEHOLDER_RE.test(html)) {
        errors.push(`${rel}: contains forbidden placeholder slot string`);
      }
      errors.push(...validateCrossSvgRefs(html, rel));
      errors.push(...validateJsonLdScripts(html, rel));
    }

    errors.push(...validateInternalLinks(rootDir, htmlFiles));

    const sitemapPath = path.join(rootDir, "sitemap.xml");
    if (!fs.existsSync(sitemapPath)) {
      errors.push("Missing sitemap.xml");
    } else {
      const indexableCount = routes.filter(
        (r) => r.indexable !== false && r.route !== "/404.html" && r.route !== "404.html"
      ).length;
      errors.push(...validateSitemapXml(fs.readFileSync(sitemapPath, "utf8"), indexableCount));
    }

    const robotsPath = path.join(rootDir, "robots.txt");
    if (!fs.existsSync(robotsPath) || !fs.readFileSync(robotsPath, "utf8").includes("sitemap.xml")) {
      errors.push("robots.txt missing or does not reference sitemap.xml");
    }
  }

  if (errors.length === 0) {
    log(`[verify] PASS (${mode}) — all data, asset, SVG, JSON-LD, and template checks passed.`);
  } else {
    log(`[verify] FAIL (${mode}) — ${errors.length} issue(s) found:`);
    for (const e of errors) log(`  - ${e}`);
  }

  return { ok: errors.length === 0, mode, errors };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  runVerify()
    .then((res) => {
      if (!res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error("[verify] CRASH:", err);
      process.exit(1);
    });
}
