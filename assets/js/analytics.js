/**
 * Upright Fence LLC — Privacy-First Analytics & Cross-Page Attribution
 * - Persists initial UTM parameters + ad click IDs (gclid, fbclid, msclkid) in sessionStorage
 *   so visitors browsing multiple pages before submitting /contact/ retain attribution.
 * - Lazily injects Plausible, Cloudflare Web Analytics, or GA4 ONLY when configured in src/data/crm.json.
 * - Emits unified conversion events across configured providers and CustomEvent("upright:analytics").
 */

export const ATTRIBUTION_STORAGE_KEY = "uf_attribution_v1";

const CLICK_ID_KEYS = new Set(["gclid", "fbclid", "msclkid"]);
const SAFE_PARAM_KEY_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const MAX_UTM_KEYS = 10;
const MAX_VAL_LEN = 150;

function readSessionJson(key) {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeSessionJson(key, value) {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private browsing restrictions.
  }
}

function extractUrlAttributionParams(search = "") {
  const params = new URLSearchParams(search);
  const out = {};
  let count = 0;

  for (const [rawKey, rawVal] of params.entries()) {
    if (count >= MAX_UTM_KEYS) break;
    const key = String(rawKey || "").trim();
    const lower = key.toLowerCase();
    if (!SAFE_PARAM_KEY_RE.test(key)) continue;
    if (!lower.startsWith("utm_") && !CLICK_ID_KEYS.has(lower)) continue;

    const val = String(rawVal || "").trim().slice(0, MAX_VAL_LEN);
    if (!val) continue;
    out[lower] = val;
    count += 1;
  }
  return out;
}

function isExternalReferrer(referrer, currentOrigin) {
  if (!referrer) return false;
  try {
    const parsed = new URL(referrer);
    return parsed.origin !== currentOrigin;
  } catch {
    return false;
  }
}

export function getStoredAttribution() {
  const stored = readSessionJson(ATTRIBUTION_STORAGE_KEY);
  if (!stored) {
    return { utm: {}, landingPage: "", referrer: "" };
  }
  const utm = {};
  if (stored.utm && typeof stored.utm === "object" && !Array.isArray(stored.utm)) {
    let count = 0;
    for (const [k, v] of Object.entries(stored.utm)) {
      if (count >= MAX_UTM_KEYS) break;
      if (!SAFE_PARAM_KEY_RE.test(k) || typeof v !== "string") continue;
      const clean = v.trim().slice(0, MAX_VAL_LEN);
      if (!clean) continue;
      utm[k] = clean;
      count += 1;
    }
  }
  return {
    utm,
    landingPage: typeof stored.landingPage === "string" ? stored.landingPage.slice(0, 200) : "",
    referrer: typeof stored.referrer === "string" ? stored.referrer.slice(0, 500) : "",
  };
}

export function captureAttribution() {
  if (typeof window === "undefined") return { utm: {}, landingPage: "", referrer: "" };
  const existing = getStoredAttribution();
  const currentParams = extractUrlAttributionParams(window.location.search);

  const mergedUtm = {};
  let count = 0;
  for (const [k, v] of Object.entries({ ...existing.utm, ...currentParams })) {
    if (count >= MAX_UTM_KEYS) break;
    if (!SAFE_PARAM_KEY_RE.test(k) || typeof v !== "string" || !v) continue;
    mergedUtm[k] = v.slice(0, MAX_VAL_LEN);
    count += 1;
  }

  const landingPage = existing.landingPage || String(window.location.pathname || "/").slice(0, 200);
  const currentRef = typeof document !== "undefined" ? String(document.referrer || "").trim() : "";
  const referrer =
    existing.referrer ||
    (isExternalReferrer(currentRef, window.location.origin) ? currentRef.slice(0, 500) : "");

  const next = { utm: mergedUtm, landingPage, referrer };
  writeSessionJson(ATTRIBUTION_STORAGE_KEY, next);
  return next;
}

/**
 * Return sanitized attribution parameters merging persisted sessionStorage params with current URL.
 */
export function getAttributionUtm() {
  const stored = getStoredAttribution();
  const current =
    typeof window !== "undefined" ? extractUrlAttributionParams(window.location.search) : {};
  const merged = {};
  let count = 0;
  for (const [k, v] of Object.entries({ ...stored.utm, ...current })) {
    if (count >= MAX_UTM_KEYS) break;
    if (!SAFE_PARAM_KEY_RE.test(k) || typeof v !== "string" || !v) continue;
    merged[k] = v.slice(0, MAX_VAL_LEN);
    count += 1;
  }
  return merged;
}

/**
 * Emit a conversion or engagement event to configured analytics providers and CustomEvent("upright:analytics").
 * @param {string} name
 * @param {Record<string, string | number | boolean>} [props]
 */
export function trackEvent(name, props = {}) {
  const eventName = String(name || "").trim();
  if (!eventName) return;

  const cleanProps = {};
  if (props && typeof props === "object") {
    for (const [k, v] of Object.entries(props)) {
      if (!SAFE_PARAM_KEY_RE.test(k)) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        cleanProps[k] = typeof v === "string" ? v.slice(0, 150) : v;
      }
    }
  }
  if (typeof window !== "undefined" && !cleanProps.page) {
    cleanProps.page = String(window.location.pathname || "/").slice(0, 150);
  }

  const detail = {
    name: eventName,
    props: cleanProps,
    timestamp: Date.now(),
  };

  if (typeof window !== "undefined") {
    if (!Array.isArray(window.__UPRIGHT_EVENTS__)) {
      window.__UPRIGHT_EVENTS__ = [];
    }
    window.__UPRIGHT_EVENTS__.push(detail);
    if (window.__UPRIGHT_EVENTS__.length > 50) {
      window.__UPRIGHT_EVENTS__.shift();
    }

    if (typeof window.plausible === "function") {
      try {
        window.plausible(eventName, { props: cleanProps });
      } catch {
        // Ignore provider errors
      }
    }

    if (typeof window.gtag === "function") {
      try {
        window.gtag("event", eventName, cleanProps);
      } catch {
        // Ignore provider errors
      }
    }
  }

  if (typeof document !== "undefined" && typeof CustomEvent === "function") {
    document.dispatchEvent(new CustomEvent("upright:analytics", { detail }));
  }
}

function injectScriptOnce(id, attrs) {
  if (typeof document === "undefined" || document.getElementById(id)) return;
  const script = document.createElement("script");
  script.id = id;
  script.defer = true;
  for (const [k, v] of Object.entries(attrs)) {
    script.setAttribute(k, v);
  }
  document.head.appendChild(script);
}

function loadAnalyticsProviders(analyticsCfg) {
  if (!analyticsCfg || typeof analyticsCfg !== "object") return;

  const plausibleDomain = String(analyticsCfg.plausibleDomain || "").trim();
  if (plausibleDomain && /^[a-z0-9.-]+$/i.test(plausibleDomain)) {
    injectScriptOnce("uf-analytics-plausible", {
      src: "https://plausible.io/js/script.js",
      "data-domain": plausibleDomain,
    });
  }

  const cfBeacon = String(analyticsCfg.cfWebAnalyticsId || "").trim();
  if (cfBeacon && /^[a-f0-9-]{8,64}$/i.test(cfBeacon)) {
    injectScriptOnce("uf-analytics-cf-beacon", {
      src: "https://static.cloudflareinsights.com/beacon.min.js",
      "data-cf-beacon": JSON.stringify({ token: cfBeacon }),
    });
  }

  const ga4Id = String(analyticsCfg.ga4MeasurementId || "").trim();
  if (ga4Id && /^G-[A-Z0-9]{4,20}$/i.test(ga4Id)) {
    window.dataLayer = window.dataLayer || [];
    window.gtag =
      window.gtag ||
      function gtag() {
        window.dataLayer.push(arguments);
      };
    window.gtag("js", new Date());
    window.gtag("config", ga4Id, { anonymize_ip: true });
    injectScriptOnce("uf-analytics-ga4", {
      src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`,
      async: "true",
    });
  }
}

export function initAnalytics({ data = {} } = {}) {
  captureAttribution();

  const crmData = data.crm || (typeof window !== "undefined" ? window.UPRIGHT_DATA?.crm : null) || {};
  loadAnalyticsProviders(crmData.analytics);

  if (typeof document === "undefined") return;

  // Delegated tracking for high-intent phone and email CTAs across every page
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!target) return;
    const href = String(target.getAttribute("href") || "").trim();
    const location = target.closest("header")
      ? "header"
      : target.closest("footer")
        ? "footer"
        : target.closest("#estimate, #quote-fallback, #quote-success")
          ? "quote_section"
          : "body";

    if (href.startsWith("tel:")) {
      trackEvent("phone_call_clicked", { location });
    } else if (href.startsWith("mailto:")) {
      trackEvent("email_cta_clicked", { location });
    }
  });
}
