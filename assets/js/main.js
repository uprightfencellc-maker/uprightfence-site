import { initAnalytics } from "./analytics.js";
import { initNav } from "./nav.js";
import { initEstimator, initFinancingCalc } from "./estimator.js";
import { initPermits } from "./permits.js";
import { initGallery } from "./gallery.js";
import { initLeadConnector } from "./lead-connector.js";

/**
 * Determine relative basePath ("./", "../", "../../") for internal navigation
 * across root domains and GitHub Pages project subpaths.
 */
export function getBasePath(el = null) {
  if (el && typeof el.getAttribute === "function") {
    const direct = el.getAttribute("data-base-path");
    if (direct) return normalizeBasePath(direct);
    const contactUrl = el.getAttribute("data-contact-url");
    if (contactUrl && contactUrl.endsWith("contact/")) {
      return normalizeBasePath(contactUrl.slice(0, -"contact/".length));
    }
  }

  const brandLink = document.querySelector("a.brand");
  const brandHref = brandLink?.getAttribute("href");
  if (brandHref) {
    return normalizeBasePath(brandHref);
  }

  const stylesheet = document.querySelector('link[rel="stylesheet"][href$="assets/css/styles.css"]');
  const styleHref = stylesheet?.getAttribute("href");
  if (styleHref) {
    return normalizeBasePath(styleHref.replace(/assets\/css\/styles\.css$/, ""));
  }

  return "./";
}

function normalizeBasePath(raw) {
  const str = String(raw || "").trim();
  if (!str) return "./";
  return str.endsWith("/") ? str : `${str}/`;
}

function boot() {
  const data = typeof window !== "undefined" && window.UPRIGHT_DATA ? window.UPRIGHT_DATA : {};
  const ctx = { data, getBasePath };

  try {
    initAnalytics(ctx);
  } catch (err) {
    console.error("[UprightFence] Analytics init error:", err);
  }

  try {
    initNav(ctx);
  } catch (err) {
    console.error("[UprightFence] Nav init error:", err);
  }

  try {
    initEstimator(ctx);
    initFinancingCalc();
  } catch (err) {
    console.error("[UprightFence] Estimator init error:", err);
  }

  try {
    initPermits(ctx);
  } catch (err) {
    console.error("[UprightFence] Permits init error:", err);
  }

  try {
    initGallery(ctx);
  } catch (err) {
    console.error("[UprightFence] Gallery init error:", err);
  }

  try {
    initLeadConnector(ctx);
  } catch (err) {
    console.error("[UprightFence] Lead connector init error:", err);
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
