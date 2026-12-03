#!/usr/bin/env node
/**
 * Upright Fence LLC — Owner Data Synchronizer (Zero Dependencies)
 * Keeps duplicated display/schema fields in sync after CMS or manual edits:
 *   1. Syncs pricing from services.json estimatorSystems -> services[] (and residential priceDisplay)
 *   2. Syncs review score/count/Google links from reviews.json -> business.json ratings
 *   3. Normalizes CMS media paths (stripping leading '/') in projects.json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_ROOT = path.resolve(__dirname, "..");

const PER_FT_DISPLAY_RE = /^~?\$\d[\d,]*\s*[–-]\s*\$\d[\d,]*\s*\/\s*(?:linear\s+)?ft$/i;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJsonIfChanged(filePath, data) {
  const next = `${JSON.stringify(data, null, 2)}\n`;
  const prev = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  if (next === prev) return false;
  fs.writeFileSync(filePath, next, "utf8");
  return true;
}

/**
 * Pure helper: synchronize estimatorSystems pricing into services[].
 * Preserves commercial dumpster-enclosures manual driveGateCost and Custom/Turnkey Bid labels.
 */
export function syncServicesPricing(servicesData) {
  const out = structuredClone(servicesData);
  const estSystems = out?.estimatorSystems || {};
  const services = Array.isArray(out?.services) ? out.services : [];
  const syncedSlugs = [];

  for (const svc of services) {
    if (!svc || typeof svc.estimatorKey !== "string") continue;
    if (!Object.hasOwn(estSystems, svc.estimatorKey)) continue;
    const est = estSystems[svc.estimatorKey];
    if (!est || typeof est !== "object") continue;

    let svcChanged = false;
    const sharedFields = ["lowPerFt", "highPerFt", "walkGateCost", "tearOutPerFt", "minJob"];
    for (const field of sharedFields) {
      if (Number.isFinite(est[field]) && svc[field] !== est[field]) {
        svc[field] = est[field];
        svcChanged = true;
      }
    }

    if (svc.category !== "commercial" && Number.isFinite(est.driveGateCost) && svc.driveGateCost !== est.driveGateCost) {
      svc.driveGateCost = est.driveGateCost;
      svcChanged = true;
    }

    if (est.heightMultipliers && typeof est.heightMultipliers === "object") {
      const prevMult = JSON.stringify(svc.heightMultipliers || {});
      const nextMult = JSON.stringify(est.heightMultipliers);
      if (prevMult !== nextMult) {
        svc.heightMultipliers = { ...est.heightMultipliers };
        svcChanged = true;
      }
    }

    if (
      svc.category !== "commercial" &&
      Number.isFinite(est.lowPerFt) &&
      Number.isFinite(est.highPerFt) &&
      (typeof svc.priceDisplay !== "string" || !svc.priceDisplay.trim() || PER_FT_DISPLAY_RE.test(svc.priceDisplay.trim()))
    ) {
      const nextDisplay = `~$${est.lowPerFt}–$${est.highPerFt} / ft`;
      if (svc.priceDisplay !== nextDisplay) {
        svc.priceDisplay = nextDisplay;
        svcChanged = true;
      }
    }

    if (svcChanged) syncedSlugs.push(svc.slug || svc.key);
  }

  return { data: out, syncedSlugs };
}

/**
 * Pure helper: mirror review summary & direct Google links from reviews.json -> business.json.
 */
export function syncBusinessRatings(businessData, reviewsData) {
  const out = structuredClone(businessData);
  const summary = reviewsData?.summary;
  const links = reviewsData?.links;
  if (!out.ratings || typeof out.ratings !== "object") {
    return { data: out, changed: false };
  }

  let changed = false;
  const mapPairs = [
    ["googleScore", summary?.googleScore],
    ["googleCount", summary?.googleCount],
    ["googleCountDisplay", summary?.googleCountDisplay],
    ["angiScore", summary?.angiScore],
    ["bbbRating", summary?.bbbRating],
    ["bbbAccreditedSince", summary?.bbbAccreditedSince],
    ["googleReviewUrl", links?.googleReviews],
    ["leaveReviewUrl", links?.leaveGoogleReview],
    ["bbbUrl", links?.bbbProfile],
    ["angiUrl", links?.angiProfile],
    ["homeAdvisorUrl", links?.homeAdvisorProfile],
  ];

  for (const [key, val] of mapPairs) {
    if (val !== undefined && val !== null && val !== "" && out.ratings[key] !== val) {
      out.ratings[key] = val;
      changed = true;
    }
  }

  return { data: out, changed };
}

/**
 * Pure helper: normalize CMS-saved media paths in projects.json (strip leading '/').
 */
export function normalizeProjects(projectsData) {
  if (!Array.isArray(projectsData)) return { data: projectsData, changed: false };
  const out = structuredClone(projectsData);
  let changed = false;

  for (const proj of out) {
    if (!proj || typeof proj !== "object") continue;
    for (const field of ["sourceImage", "imageWebp", "imageWebpSm", "imageJpg"]) {
      if (typeof proj[field] === "string") {
        const cleaned = proj[field].trim().replace(/\\/g, "/").replace(/^\/+/, "");
        if (cleaned !== proj[field]) {
          proj[field] = cleaned;
          changed = true;
        }
      }
    }
  }

  return { data: out, changed };
}

export function syncAllData({ rootDir = DEFAULT_ROOT, silent = false } = {}) {
  const log = silent ? () => {} : (msg) => console.log(msg);
  const dataDir = path.join(rootDir, "src", "data");

  const servicesPath = path.join(dataDir, "services.json");
  const businessPath = path.join(dataDir, "business.json");
  const reviewsPath = path.join(dataDir, "reviews.json");
  const projectsPath = path.join(dataDir, "projects.json");

  const updatedFiles = [];

  if (fs.existsSync(servicesPath)) {
    const { data: syncedServices, syncedSlugs } = syncServicesPricing(readJson(servicesPath));
    if (syncedSlugs.length > 0 && writeJsonIfChanged(servicesPath, syncedServices)) {
      updatedFiles.push("src/data/services.json");
      log(`[sync-data] Synced pricing in src/data/services.json (${syncedSlugs.join(", ")})`);
    }
  }

  if (fs.existsSync(businessPath) && fs.existsSync(reviewsPath)) {
    const { data: syncedBusiness, changed } = syncBusinessRatings(readJson(businessPath), readJson(reviewsPath));
    if (changed && writeJsonIfChanged(businessPath, syncedBusiness)) {
      updatedFiles.push("src/data/business.json");
      log("[sync-data] Synced ratings/links from reviews.json -> src/data/business.json");
    }
  }

  if (fs.existsSync(projectsPath)) {
    const { data: normalizedProjects, changed } = normalizeProjects(readJson(projectsPath));
    if (changed && writeJsonIfChanged(projectsPath, normalizedProjects)) {
      updatedFiles.push("src/data/projects.json");
      log("[sync-data] Normalized media paths in src/data/projects.json");
    }
  }

  if (updatedFiles.length === 0) {
    log("[sync-data] OK — all owner data files already synchronized.");
  }

  return { ok: true, updatedFiles };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  syncAllData();
}
