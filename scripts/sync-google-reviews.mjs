#!/usr/bin/env node
/**
 * Upright Fence LLC — Zero-Dependency Google Places Reviews Synchronizer
 * Fetches latest verified Google Business Profile rating, review count, and 5-star reviews
 * via Google Places API (New) and merges them cleanly into src/data/reviews.json
 * (always preserving existing curated reviews such as Ryan R.).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncAllData } from "./sync-data.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_ROOT = path.resolve(__dirname, "..");

const DEFAULT_PLACES_BASE_URL = "https://places.googleapis.com/v1/places";

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function fingerprintReview(author, text) {
  const a = String(author || "").trim().toLowerCase();
  const t = String(text || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80);
  return `${a}::${t}`;
}

function formatIsoDate(raw) {
  if (typeof raw !== "string" || !raw.trim()) return "Verified Google Review";
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match ? match[1] : "Verified Google Review";
}

/**
 * Pure helper: merge Google Places API (New) payload into src/data/reviews.json.
 * Always preserves existing verifiedReviews entries and deduplicates by id & text fingerprint.
 */
export function mergeGoogleReviews(existingReviewsData, placeData, { minRating = 5, maxReviews = 24 } = {}) {
  const out = structuredClone(existingReviewsData || {});
  if (!out.summary || typeof out.summary !== "object") out.summary = {};
  if (!out.links || typeof out.links !== "object") out.links = {};
  if (!Array.isArray(out.verifiedReviews)) out.verifiedReviews = [];

  let addedCount = 0;
  let metaChanged = false;

  if (typeof placeData?.rating === "number" && Number.isFinite(placeData.rating) && placeData.rating > 0) {
    const scoreStr = placeData.rating.toFixed(1);
    if (out.summary.googleScore !== scoreStr) {
      out.summary.googleScore = scoreStr;
      metaChanged = true;
    }
  }

  if (typeof placeData?.userRatingCount === "number" && Number.isInteger(placeData.userRatingCount) && placeData.userRatingCount > 0) {
    if (out.summary.googleCount !== placeData.userRatingCount) {
      out.summary.googleCount = placeData.userRatingCount;
      metaChanged = true;
    }
    const display = `${placeData.userRatingCount}+`;
    if (out.summary.googleCountDisplay !== display) {
      out.summary.googleCountDisplay = display;
      metaChanged = true;
    }
  }

  if (typeof placeData?.googleMapsUri === "string" && /^https:\/\//i.test(placeData.googleMapsUri.trim())) {
    const uri = placeData.googleMapsUri.trim();
    if (out.links.googleReviews !== uri) {
      out.links.googleReviews = uri;
      metaChanged = true;
    }
  }

  const seenIds = new Set(out.verifiedReviews.map((r) => String(r.id || "").trim()));
  const seenFingerprints = new Set(out.verifiedReviews.map((r) => fingerprintReview(r.author, r.text)));

  const incoming = Array.isArray(placeData?.reviews) ? placeData.reviews : [];
  for (const raw of incoming) {
    if (out.verifiedReviews.length >= maxReviews) break;
    const rating = Number(raw?.rating);
    if (!Number.isFinite(rating) || rating < minRating) continue;

    const text = String(raw?.text?.text || raw?.originalText?.text || "").trim();
    if (text.length < 15) continue;

    const author = String(raw?.authorAttribution?.displayName || "").trim() || "Google Reviewer";
    const fp = fingerprintReview(author, text);
    if (seenFingerprints.has(fp)) continue;

    const rawSuffix = slugify(raw?.name?.split("/").pop() || author) || `rev-${out.verifiedReviews.length + 1}`;
    const id = `google-${rawSuffix}`;
    if (seenIds.has(id)) continue;

    out.verifiedReviews.push({
      id,
      author,
      location: "Dayton / Miami Valley, OH",
      date: formatIsoDate(raw?.publishTime),
      source: "Google",
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      service: "Fence Installation",
      text,
      verified: true,
    });
    seenIds.add(id);
    seenFingerprints.add(fp);
    addedCount += 1;
  }

  return {
    data: out,
    addedCount,
    changed: addedCount > 0 || metaChanged,
  };
}

export async function syncGoogleReviews({
  rootDir = DEFAULT_ROOT,
  env = process.env,
  fetchImpl = globalThis.fetch,
  silent = false,
} = {}) {
  const log = silent ? () => {} : (msg) => console.log(msg);
  const reviewsPath = path.join(rootDir, "src", "data", "reviews.json");
  const existing = JSON.parse(fs.readFileSync(reviewsPath, "utf8"));

  const apiKey = String(env?.GOOGLE_PLACES_API_KEY || "").trim();
  const placeId = String(env?.GOOGLE_PLACE_ID || existing.googlePlaceId || "").trim();

  if (!apiKey || !placeId) {
    log("[sync-reviews] Skipped — set GOOGLE_PLACES_API_KEY and reviews.json googlePlaceId to enable Google Places sync.");
    return { ok: true, skipped: true, addedCount: 0, changed: false };
  }

  const baseUrl = String(env?.GOOGLE_PLACES_BASE_URL || DEFAULT_PLACES_BASE_URL).trim().replace(/\/+$/, "");
  const endpoint = `${baseUrl}/${encodeURIComponent(placeId)}`;

  const res = await fetchImpl(endpoint, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri",
    },
  });

  if (!res.ok) {
    throw new Error(`Google Places API returned HTTP ${res.status}`);
  }
  const placeData = await res.json();
  const { data: merged, addedCount, changed } = mergeGoogleReviews(existing, placeData);

  if (changed) {
    fs.writeFileSync(reviewsPath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
    syncAllData({ rootDir, silent: true });
    log(`[sync-reviews] Updated src/data/reviews.json (+${addedCount} new review(s), synced business.json).`);
  } else {
    log("[sync-reviews] OK — no new Google reviews or rating changes.");
  }

  return { ok: true, skipped: false, addedCount, changed };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  syncGoogleReviews().catch((err) => {
    console.error("[sync-reviews] FAILED:", err.message || err);
    process.exit(1);
  });
}
