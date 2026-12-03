import { getAttributionUtm, getStoredAttribution, trackEvent } from "./analytics.js";

/**
 * Dual-Mode Lead Capture & CRM Connector (#quote-form)
 * - Exact JSON LeadPayload parity with lib/quote-handler.mjs
 * - WAI-ARIA mode tabs ([data-quote-mode]) + [data-open-quote-mode] triggers
 * - Estimator event ("upright:apply-estimate") & URL query param hydration
 * - Strict client-side validation + server 400 field error display
 * - Optional Cloudflare Turnstile human verification & 429 rate-limit handling
 * - Live HTTP 200 delivery (#quote-success with leadId)
 * - Honest fallback (#quote-fallback with pre-filled mailto:, tel:, copy summary) on 503/502/network error
 *   (NEVER fakes live delivery!)
 */
const ALLOWED_MODES = new Set(["residential", "commercial"]);
const ALLOWED_MATERIALS = new Set(["cedar", "vinyl", "aluminum", "chainlink", "commercial"]);
const ALLOWED_TIMELINES = new Set(["asap", "30days", "60days", "bid"]);

const EMAIL_LOCAL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_DOMAIN_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const EMAIL_TLD_RE = /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})$/;

const MATERIAL_LABELS = Object.freeze(
  Object.assign(Object.create(null), {
    cedar: "Wood / Western Red Cedar",
    vinyl: "Vinyl Privacy Fence",
    aluminum: "Ornamental Aluminum / Pool Fence",
    chainlink: "Chain-Link Fence",
    commercial: "Commercial Perimeter / Automatic Gate",
  })
);

function getMaterialLabel(key, fallback = "") {
  const normalized = typeof key === "string" ? key.trim().toLowerCase() : "";
  if (normalized && Object.hasOwn(MATERIAL_LABELS, normalized)) {
    return MATERIAL_LABELS[normalized];
  }
  return fallback;
}

function clampPositiveInt(raw, min, max) {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function clampNonNegativeInt(raw, min, max, fallback = 0) {
  if (raw === null || raw === undefined || raw === "") return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function isValidEmail(raw) {
  if (typeof raw !== "string") return false;
  if (/[\u0000-\u001F\u007F]/.test(raw)) return false;
  const email = raw.trim();
  if (!email || email.length > 254 || /\s/.test(email)) return false;
  const atIndex = email.indexOf("@");
  if (atIndex <= 0 || atIndex !== email.lastIndexOf("@")) return false;
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (local.length > 64 || domain.length < 3 || domain.length > 253) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (!EMAIL_LOCAL_RE.test(local)) return false;
  const labels = domain.split(".");
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!EMAIL_DOMAIN_LABEL_RE.test(label)) return false;
  }
  return EMAIL_TLD_RE.test(labels[labels.length - 1]);
}

function collectUtmParams() {
  return getAttributionUtm();
}

function sanitizeClientMapSummary(raw) {
  if (!raw || typeof raw !== "object") return null;
  const measuredFeet = clampPositiveInt(raw.measuredFeet, 1, 100000);
  const segments = clampPositiveInt(raw.segments, 1, 200);
  const lat = Number(raw.centerLat);
  const lng = Number(raw.centerLng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  if (!measuredFeet && !hasCoords) return null;
  return {
    ...(measuredFeet ? { measuredFeet } : {}),
    ...(segments ? { segments } : {}),
    ...(hasCoords ? { centerLat: Number(lat.toFixed(6)), centerLng: Number(lng.toFixed(6)) } : {}),
    closedLoop: Boolean(raw.closedLoop),
    ...(hasCoords ? { mapUrl: `https://www.google.com/maps/@${lat.toFixed(6)},${lng.toFixed(6)},19z/data=!3m1!1e3` } : {}),
  };
}

function buildSafeBookingHref(rawBaseUrl, payload, leadId) {
  const cleaned = String(rawBaseUrl || "").trim();
  if (!cleaned) return "";
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:") return "";
    if (payload?.name) parsed.searchParams.set("name", payload.name);
    if (payload?.email) parsed.searchParams.set("email", payload.email);
    if (leadId) parsed.searchParams.set("notes", `Upright Fence Ref #${leadId}`);
    return parsed.toString();
  } catch {
    return "";
  }
}

async function compressYardPhoto(file, maxDim = 1200, quality = 0.8) {
  const fallbackName = String(file?.name || "yard-photo.jpg").trim().slice(0, 80);
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return { blob: file, filename: fallbackName, sizeKb: Math.max(1, Math.round((file?.size || 0) / 1024)) };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (!w || !h) {
      return { blob: file, filename: fallbackName, sizeKb: Math.max(1, Math.round((file.size || 0) / 1024)) };
    }
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { blob: file, filename: fallbackName, sizeKb: Math.max(1, Math.round((file.size || 0) / 1024)) };
    }
    ctx.drawImage(img, 0, 0, outW, outH);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) {
      return { blob: file, filename: fallbackName, sizeKb: Math.max(1, Math.round((file.size || 0) / 1024)) };
    }
    const baseStem = fallbackName.replace(/\.[^.]+$/, "") || "yard-photo";
    return {
      blob,
      filename: `${baseStem}.jpg`,
      sizeKb: Math.max(1, Math.round(blob.size / 1024)),
      previewDataUrl: canvas.toDataURL("image/jpeg", 0.5),
    };
  } catch {
    return { blob: file, filename: fallbackName, sizeKb: Math.max(1, Math.round((file.size || 0) / 1024)) };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatEstimateNotes(est) {
  const parts = [];
  const knownLabel = getMaterialLabel(est.material);
  const safeName = knownLabel || (typeof est.materialName === "string" ? est.materialName.trim() : "") || "Fence System";
  parts.push(`Ballpark Estimator Specs: ${safeName}`);
  if (Number.isFinite(est.feet) && Number.isFinite(est.height)) {
    parts.push(`${est.feet} linear ft, ${est.height}' height`);
  }
  if (Number.isFinite(est.walkGates) || Number.isFinite(est.driveGates)) {
    parts.push(`${est.walkGates || 0} walk gate(s), ${est.driveGates || 0} drive/double gate(s)`);
  }
  if (est.tearOut) {
    parts.push("includes old fence tear-out & haul-away");
  }
  if (est.mapSummary?.measuredFeet) {
    parts.push(`satellite map measured (${est.mapSummary.segments || 1} segment(s))`);
  }
  if (est.range) {
    parts.push(`Ballpark: ${est.range}`);
  }
  return parts.join(" · ");
}

function buildFormattedLeadSummary(payload, leadId = "") {
  const lines = [
    "Upright Fence LLC — Estimate Request",
    "====================================",
  ];
  if (leadId) lines.push(`Reference: ${leadId}`);
  lines.push(`Project Type: ${payload.leadType === "commercial" ? "Commercial / Automatic Gate" : "Residential"}`);
  lines.push(`Name: ${payload.name}`);
  lines.push(`Phone: ${payload.phone}`);
  lines.push(`Email: ${payload.email}`);
  lines.push(`City / Neighborhood: ${payload.city}`);
  if (payload.company) lines.push(`Company / Organization: ${payload.company}`);
  lines.push(`Fence System: ${getMaterialLabel(payload.material, "Fence System")}`);
  lines.push(`Target Timeframe: ${payload.timeline}`);
  if (payload.estimator) {
    const e = payload.estimator;
    const estParts = [];
    if (Number.isFinite(e.feet)) estParts.push(`${e.feet} ft`);
    if (Number.isFinite(e.height)) estParts.push(`${e.height}' height`);
    if (Number.isFinite(e.walkGates)) estParts.push(`${e.walkGates} walk gate(s)`);
    if (Number.isFinite(e.driveGates)) estParts.push(`${e.driveGates} drive gate(s)`);
    estParts.push(`tear-out: ${e.tearOut ? "Yes" : "No"}`);
    if (e.range) estParts.push(`ballpark ${e.range}`);
    lines.push(`Estimator Specs: ${estParts.join(", ")}`);
    if (e.mapSummary?.mapUrl) {
      lines.push(`Satellite Map: ${e.mapSummary.mapUrl}`);
    }
  }
  if (Array.isArray(payload.photos) && payload.photos.length > 0) {
    lines.push(
      `Yard Photos (${payload.photos.length}): ${payload.photos.map((p) => p.url || p.filename).join(", ")}`
    );
  }
  if (payload.notes) {
    lines.push(`Notes: ${payload.notes}`);
  }
  lines.push(`Page: ${payload.source?.pageUrl || window.location.href}`);
  return lines.join("\n");
}

function validateLeadClient(payload) {
  const errors = {};
  if (!payload.name || payload.name.length > 120) {
    errors.name = "Please enter your full name.";
  }
  const phoneDigits = String(payload.phone || "").replace(/\D/g, "");
  if (!payload.phone || payload.phone.length > 40 || phoneDigits.length < 7 || phoneDigits.length > 20) {
    errors.phone = "Please enter a valid 7–20 digit phone number.";
  }
  if (!isValidEmail(payload.email)) {
    errors.email = "Please enter a valid email address (e.g., name@example.com).";
  }
  if (!payload.city || payload.city.length > 100) {
    errors.city = "Please enter your city or neighborhood.";
  }
  if (!ALLOWED_MATERIALS.has(payload.material)) {
    errors.material = "Please select a fence system.";
  }
  if (payload.company && payload.company.length > 140) {
    errors.company = "Company name must be 140 characters or fewer.";
  }
  if (payload.notes && payload.notes.length > 4000) {
    errors.notes = "Project notes must be 4,000 characters or fewer.";
  }
  return errors;
}

export function initLeadConnector({ data = {} } = {}) {
  const form = document.getElementById("quote-form");
  const openModeTriggers = Array.from(document.querySelectorAll("[data-open-quote-mode]"));

  // If there is no #quote-form on this page, let [data-open-quote-mode] links navigate normally
  if (!form) return;

  const crmConfig = data.crm || window.UPRIGHT_DATA?.crm || {};
  const business = data.business || window.UPRIGHT_DATA?.business || {};

  const endpoint = form.getAttribute("data-endpoint") || crmConfig.endpoint || "/api/quote";
  const photoUploadEndpoint = crmConfig.photoUploadEndpoint || "/api/quote-photo";
  const directFormspreeId = String(crmConfig.directFormspreeId || "").trim();
  const bookingUrl = String(crmConfig.bookingUrl || "").trim();
  const fallbackEmail = crmConfig.fallbackEmail || business.email || "estimates@uprightfence.com";
  const fallbackPhone = crmConfig.fallbackPhone || business.phoneDisplay || "(937) 802-4080";
  const turnstileEl = form.querySelector("#quote-turnstile");
  const turnstileSiteKey = String(
    turnstileEl?.getAttribute("data-sitekey") || crmConfig.turnstileSiteKey || ""
  ).trim();

  const card = form.closest(".quote-form-card") || form.parentElement;
  const modeTabs = card ? Array.from(card.querySelectorAll("[data-quote-mode]")) : [];

  const nameInput = form.querySelector("#quote-name");
  const phoneInput = form.querySelector("#quote-phone");
  const emailInput = form.querySelector("#quote-email");
  const cityInput = form.querySelector("#quote-city");
  const companyField = form.querySelector("#company-field");
  const companyInput = form.querySelector("#quote-company");
  const materialSelect = form.querySelector("#quote-material");
  const timelineSelect = form.querySelector("#quote-timeline");
  const notesInput = form.querySelector("#quote-notes");
  const photoInput = form.querySelector("#quote-photos");
  const photoPreviewsEl = form.querySelector("#quote-photo-previews");
  const websiteInput = form.querySelector("#quote-website");

  const statusEl = form.querySelector("#quote-status");
  const submitBtn = form.querySelector("#quote-submit-btn");
  const successPanel = document.getElementById("quote-success");
  const leadIdEl = document.getElementById("quote-lead-id");
  const successSummaryEl = document.getElementById("success-summary");
  const bookingCtaEl = document.getElementById("quote-booking-cta");
  const fallbackPanel = document.getElementById("quote-fallback");
  const fallbackMsgEl = document.getElementById("quote-fallback-message");
  const fallbackMailtoEl = document.getElementById("quote-fallback-mailto");
  const fallbackActionsEl = fallbackPanel?.querySelector(".fallback-actions");

  const fieldInputMap = {
    name: nameInput,
    phone: phoneInput,
    email: emailInput,
    city: cityInput,
    company: companyInput,
    material: materialSelect,
    timeline: timelineSelect,
    notes: notesInput,
  };

  let currentMode = ALLOWED_MODES.has(form.getAttribute("data-default-mode"))
    ? form.getAttribute("data-default-mode")
    : ALLOWED_MODES.has(crmConfig.defaultMode)
      ? crmConfig.defaultMode
      : "residential";

  let activeEstimatorData = null;
  let selectedPhotos = [];
  let lastSubmittedSummary = "";
  let isSubmitting = false;
  let hasSucceeded = false;
  let hasTrackedFormStart = false;
  let turnstileToken = "";
  let turnstileWidgetId = null;

  function renderPhotoPreviews() {
    if (!photoPreviewsEl) return;
    photoPreviewsEl.textContent = "";
    if (selectedPhotos.length === 0) {
      photoPreviewsEl.hidden = true;
      return;
    }
    photoPreviewsEl.hidden = false;
    selectedPhotos.forEach((item, idx) => {
      const chip = document.createElement("div");
      chip.className = "photo-preview-chip";
      if (item.previewDataUrl) {
        const thumb = document.createElement("img");
        thumb.src = item.previewDataUrl;
        thumb.alt = item.filename;
        thumb.className = "photo-preview-thumb";
        chip.appendChild(thumb);
      }
      const meta = document.createElement("span");
      meta.className = "photo-preview-name";
      meta.textContent = `${item.filename} (${item.sizeKb} KB)`;
      chip.appendChild(meta);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "photo-preview-remove";
      removeBtn.setAttribute("aria-label", `Remove ${item.filename}`);
      removeBtn.textContent = "\u00d7";
      removeBtn.addEventListener("click", () => {
        selectedPhotos.splice(idx, 1);
        renderPhotoPreviews();
      });
      chip.appendChild(removeBtn);
      photoPreviewsEl.appendChild(chip);
    });
  }

  if (photoInput) {
    photoInput.addEventListener("change", async () => {
      const files = Array.from(photoInput.files || []);
      if (files.length === 0) return;
      const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
      const remainingSlots = Math.max(0, 3 - selectedPhotos.length);
      const toProcess = files.slice(0, remainingSlots);
      for (const file of toProcess) {
        if (file.type && !allowedTypes.has(file.type.toLowerCase())) continue;
        const compressed = await compressYardPhoto(file);
        selectedPhotos.push(compressed);
      }
      photoInput.value = "";
      renderPhotoPreviews();
    });
  }

  if (bookingCtaEl) {
    bookingCtaEl.addEventListener("click", () => {
      trackEvent("booking_cta_clicked", { mode: currentMode });
    });
  }

  function resetTurnstileWidget() {
    turnstileToken = "";
    if (
      turnstileWidgetId !== null &&
      typeof window !== "undefined" &&
      window.turnstile &&
      typeof window.turnstile.reset === "function"
    ) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch {
        // Ignore reset error
      }
    }
  }

  function mountTurnstileWidget() {
    if (!turnstileSiteKey || !turnstileEl) return;
    turnstileEl.hidden = false;
    const renderWidget = () => {
      if (
        turnstileWidgetId !== null ||
        !window.turnstile ||
        typeof window.turnstile.render !== "function"
      ) {
        return;
      }
      turnstileWidgetId = window.turnstile.render(turnstileEl, {
        sitekey: turnstileSiteKey,
        theme: "light",
        callback: (token) => {
          turnstileToken = typeof token === "string" ? token : "";
        },
        "expired-callback": () => {
          turnstileToken = "";
        },
        "error-callback": () => {
          turnstileToken = "";
        },
      });
    };

    if (typeof window !== "undefined" && window.turnstile) {
      renderWidget();
      return;
    }

    let script = document.getElementById("uf-cf-turnstile");
    if (!script) {
      script = document.createElement("script");
      script.id = "uf-cf-turnstile";
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderWidget, { once: true });
  }

  mountTurnstileWidget();

  form.addEventListener(
    "focusin",
    () => {
      if (hasTrackedFormStart) return;
      hasTrackedFormStart = true;
      trackEvent("quote_form_started", { mode: currentMode });
    },
    { once: true }
  );

  function getSubmitButtonDefaultLabel() {
    return currentMode === "commercial"
      ? "Request Commercial Bid & Site Walk"
      : "Request My Free On-Site Estimate";
  }

  function hideFallback() {
    if (fallbackPanel) {
      fallbackPanel.hidden = true;
      fallbackPanel.classList.remove("is-visible");
    }
  }

  function setMode(mode, { focusTab = false } = {}) {
    const nextMode = ALLOWED_MODES.has(mode) ? mode : "residential";
    currentMode = nextMode;

    for (const tab of modeTabs) {
      const isSelected = tab.getAttribute("data-quote-mode") === nextMode;
      tab.classList.toggle("is-active", isSelected);
      tab.setAttribute("aria-selected", String(isSelected));
      tab.setAttribute("tabindex", isSelected ? "0" : "-1");
      if (isSelected && focusTab) {
        tab.focus();
      }
    }

    if (companyField) {
      companyField.hidden = nextMode !== "commercial";
    }

    if (nextMode === "residential" && timelineSelect && timelineSelect.value === "bid") {
      timelineSelect.value = "asap";
    }

    if (submitBtn && !submitBtn.disabled) {
      submitBtn.textContent = getSubmitButtonDefaultLabel();
    }
  }

  function clearSingleFieldError(input) {
    if (!input) return;
    input.removeAttribute("aria-invalid");
    const errId = input.id ? `${input.id}-error` : "";
    if (errId && input.getAttribute("aria-describedby") === errId) {
      input.removeAttribute("aria-describedby");
    }
    const wrap = input.closest(".field");
    const existing = wrap?.querySelector(".field-error");
    if (existing) existing.remove();
  }

  function clearFieldErrors() {
    for (const input of Object.values(fieldInputMap)) {
      clearSingleFieldError(input);
    }
  }

  function showStatus(message, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.classList.toggle("is-error", Boolean(isError && message));
  }

  function applyFieldErrors(errors, summaryMessage) {
    hideFallback();
    clearFieldErrors();
    let firstInvalid = null;
    for (const [field, message] of Object.entries(errors || {})) {
      if (!Object.hasOwn(fieldInputMap, field)) continue;
      const input = fieldInputMap[field];
      if (!input) continue;
      input.setAttribute("aria-invalid", "true");
      if (!firstInvalid) firstInvalid = input;

      const wrap = input.closest(".field");
      if (wrap) {
        const errSpan = document.createElement("span");
        errSpan.className = "field-error";
        if (input.id) {
          errSpan.id = `${input.id}-error`;
          input.setAttribute("aria-describedby", errSpan.id);
        }
        errSpan.textContent = String(message);
        wrap.appendChild(errSpan);
      }
    }
    showStatus(summaryMessage || "Please correct the highlighted fields and try again.", true);
    if (firstInvalid instanceof HTMLElement) {
      firstInvalid.focus();
    }
  }

  function ensureFallbackCopyControls() {
    if (!fallbackPanel || !fallbackActionsEl) return;
    let copyBtn = fallbackPanel.querySelector("#quote-fallback-copy");
    if (!copyBtn) {
      copyBtn = document.createElement("button");
      copyBtn.id = "quote-fallback-copy";
      copyBtn.type = "button";
      copyBtn.className = "btn btn-secondary btn-sm";
      copyBtn.textContent = "Copy Project Summary";
      fallbackActionsEl.appendChild(copyBtn);

      copyBtn.addEventListener("click", async () => {
        if (!lastSubmittedSummary) return;
        let copied = false;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(lastSubmittedSummary);
            copied = true;
          }
        } catch {
          copied = false;
        }
        if (!copied) {
          const summaryBox = fallbackPanel.querySelector("#quote-fallback-summary");
          if (summaryBox instanceof HTMLTextAreaElement) {
            summaryBox.select();
            try {
              copied = document.execCommand("copy");
            } catch {
              copied = false;
            }
          }
        }
        copyBtn.textContent = copied ? "Summary Copied \u2713" : "Select Summary Below to Copy";
        setTimeout(() => {
          copyBtn.textContent = "Copy Project Summary";
        }, 3000);
      });
    }

    let summaryBox = fallbackPanel.querySelector("#quote-fallback-summary");
    if (!summaryBox) {
      summaryBox = document.createElement("textarea");
      summaryBox.id = "quote-fallback-summary";
      summaryBox.readOnly = true;
      summaryBox.rows = 6;
      summaryBox.setAttribute("aria-label", "Formatted project summary to copy");
      summaryBox.style.cssText =
        "width:100%; margin-top:12px; padding:10px 12px; font-family:var(--font-mono); font-size:0.78rem; border:1px solid var(--amber-border); border-radius:6px; background:#fff; color:var(--slate-900);";
      fallbackPanel.appendChild(summaryBox);
    }
    summaryBox.value = lastSubmittedSummary;
  }

  function showSuccess(leadId, payload) {
    hasSucceeded = true;
    if (fallbackPanel) {
      fallbackPanel.hidden = true;
      fallbackPanel.classList.remove("is-visible");
    }
    showStatus("", false);
    form.hidden = true;
    form.style.display = "none";

    if (leadIdEl) {
      leadIdEl.textContent = leadId ? `Reference #${leadId}` : "Request Confirmed";
    }
    if (successSummaryEl) {
      const matLabel = getMaterialLabel(payload.material, "your fence system");
      const modeLabel = payload.leadType === "commercial" ? "commercial bid" : "free on-site estimate";
      successSummaryEl.textContent = `Thank you, ${payload.name}. We received your ${modeLabel} request for ${matLabel} in ${payload.city}. Our Dayton team will reach out to ${payload.phone} or ${payload.email} shortly.`;
    }
    if (bookingCtaEl) {
      const safeHref = buildSafeBookingHref(bookingUrl, payload, leadId);
      if (safeHref) {
        bookingCtaEl.setAttribute("href", safeHref);
        bookingCtaEl.setAttribute("target", "_blank");
        bookingCtaEl.setAttribute("rel", "noopener noreferrer");
        bookingCtaEl.hidden = false;
      } else {
        bookingCtaEl.removeAttribute("href");
        bookingCtaEl.removeAttribute("target");
        bookingCtaEl.hidden = true;
      }
    }
    if (successPanel) {
      successPanel.hidden = false;
      successPanel.classList.add("is-visible");
      successPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    trackEvent("quote_submitted_live", {
      leadType: payload.leadType,
      material: payload.material,
      hasEstimator: Boolean(payload.estimator),
    });
  }

  function showFallback(message, payload, leadId = "", keepFormVisible = true) {
    trackEvent("quote_fallback_used", {
      leadType: payload.leadType,
      material: payload.material,
    });
    if (successPanel) {
      successPanel.hidden = true;
      successPanel.classList.remove("is-visible");
    }
    if (keepFormVisible) {
      form.hidden = false;
      form.style.display = "";
    } else {
      form.hidden = true;
      form.style.display = "none";
    }

    lastSubmittedSummary = buildFormattedLeadSummary(payload, leadId);

    if (fallbackMsgEl) {
      fallbackMsgEl.textContent =
        message ||
        `Online delivery is temporarily unavailable. Use the pre-filled email button below or call ${fallbackPhone} so our Dayton team receives your specs immediately.`;
    }
    if (fallbackMailtoEl) {
      const subject = `Upright Fence ${payload.leadType === "commercial" ? "Commercial Bid" : "Estimate"} Request — ${payload.city || "Dayton, OH"}`;
      fallbackMailtoEl.setAttribute(
        "href",
        `mailto:${fallbackEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lastSubmittedSummary)}`
      );
    }

    ensureFallbackCopyControls();

    if (fallbackPanel) {
      fallbackPanel.hidden = false;
      fallbackPanel.classList.add("is-visible");
      fallbackPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  // Wire WAI-ARIA mode tabs with keyboard support
  for (let i = 0; i < modeTabs.length; i += 1) {
    const tab = modeTabs[i];
    tab.addEventListener("click", () => {
      setMode(tab.getAttribute("data-quote-mode"), { focusTab: false });
    });
    tab.addEventListener("keydown", (event) => {
      let nextIndex = -1;
      if (event.key === "ArrowRight") {
        nextIndex = (i + 1) % modeTabs.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (i - 1 + modeTabs.length) % modeTabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = modeTabs.length - 1;
      }
      if (nextIndex >= 0) {
        event.preventDefault();
        const nextMode = modeTabs[nextIndex].getAttribute("data-quote-mode");
        setMode(nextMode, { focusTab: true });
      }
    });
  }

  // Wire [data-open-quote-mode="commercial"] triggers on pages with inline #quote-form
  for (const trigger of openModeTriggers) {
    trigger.addEventListener("click", (event) => {
      const targetMode = trigger.getAttribute("data-open-quote-mode");
      if (!ALLOWED_MODES.has(targetMode)) return;
      event.preventDefault();
      setMode(targetMode, { focusTab: false });
      if (targetMode === "commercial" && materialSelect) {
        materialSelect.value = "commercial";
      }
      if (targetMode === "commercial" && timelineSelect) {
        timelineSelect.value = "bid";
      }
      const section = document.getElementById("estimate") || form;
      section.scrollIntoView({ behavior: "smooth", block: "start" });
      if (nameInput instanceof HTMLElement) {
        setTimeout(() => nameInput.focus(), 250);
      }
    });
  }

  // Listen for estimator handoff event on same page
  document.addEventListener("upright:apply-estimate", (event) => {
    const detail = event instanceof CustomEvent ? event.detail : null;
    if (!detail || typeof detail !== "object") return;

    const rawLeadType = typeof detail.leadType === "string" ? detail.leadType.trim().toLowerCase() : "";
    const rawMaterial = typeof detail.material === "string" ? detail.material.trim().toLowerCase() : "";
    const isAllowedMaterial = Object.hasOwn(MATERIAL_LABELS, rawMaterial) && ALLOWED_MATERIALS.has(rawMaterial);

    if (ALLOWED_MODES.has(rawLeadType)) {
      setMode(rawLeadType, { focusTab: false });
    }
    if (materialSelect && isAllowedMaterial) {
      materialSelect.value = rawMaterial;
    }
    if (rawLeadType === "commercial" && timelineSelect) {
      timelineSelect.value = "bid";
    } else if (currentMode === "residential" && timelineSelect && timelineSelect.value === "bid") {
      timelineSelect.value = "asap";
    }

    const clampedFeet = clampPositiveInt(detail.feet, 1, 100000);
    const clampedHeight = clampPositiveInt(detail.height, 1, 30) ?? 6;
    const clampedWalk = clampNonNegativeInt(detail.walkGates, 0, 100, 0);
    const clampedDrive = clampNonNegativeInt(detail.driveGates, 0, 100, 0);
    const clampedRange = String(detail.range || "").trim().slice(0, 80);
    const mapSummary = sanitizeClientMapSummary(detail.mapSummary);

    activeEstimatorData = {
      ...(clampedFeet !== null ? { feet: clampedFeet } : {}),
      height: clampedHeight,
      walkGates: clampedWalk,
      driveGates: clampedDrive,
      tearOut: Boolean(detail.tearOut),
      range: clampedRange,
      ...(mapSummary ? { mapSummary } : {}),
    };

    if (notesInput) {
      notesInput.value = formatEstimateNotes({
        material: isAllowedMaterial ? rawMaterial : "",
        materialName: isAllowedMaterial && typeof detail.materialName === "string" ? detail.materialName : "",
        ...activeEstimatorData,
      });
    }
  });

  // Hydrate from URL query params (?mode=, ?material=, ?timeline=, ?city=, ?feet=, ?height=, ?walk=, ?drive=, ?tearout=, ?range=, ?project=, ?mapFeet=...)
  const params = new URLSearchParams(window.location.search);
  const qMode = (params.get("mode") || "").trim().toLowerCase();
  const qMaterial = (params.get("material") || "").trim().toLowerCase();
  const qTimeline = (params.get("timeline") || "").trim().toLowerCase();
  const qCity = (params.get("city") || "").trim();
  const qProject = (params.get("project") || "").trim();
  const qFeet = params.get("feet");
  const qHeight = params.get("height");
  const qWalk = params.get("walk");
  const qDrive = params.get("drive");
  const qTearout = params.get("tearout");
  const qRange = (params.get("range") || "").trim();
  const qMapSummary = sanitizeClientMapSummary({
    measuredFeet: params.get("mapFeet"),
    segments: params.get("mapSegments"),
    centerLat: params.get("mapLat"),
    centerLng: params.get("mapLng"),
    closedLoop: params.get("mapLoop") === "1" || params.get("mapLoop") === "true",
  });

  if (ALLOWED_MODES.has(qMode)) {
    currentMode = qMode;
  } else if (qMaterial === "commercial") {
    currentMode = "commercial";
  }

  setMode(currentMode, { focusTab: false });

  if (materialSelect && ALLOWED_MATERIALS.has(qMaterial)) {
    materialSelect.value = qMaterial;
  }
  if (timelineSelect) {
    if (ALLOWED_TIMELINES.has(qTimeline)) {
      timelineSelect.value = qTimeline;
    } else if (currentMode === "commercial") {
      timelineSelect.value = "bid";
    }
  }
  if (cityInput && qCity) {
    cityInput.value = qCity.slice(0, 100);
  }

  const clampedFeet = clampPositiveInt(qFeet, 1, 100000);
  if (clampedFeet !== null) {
    const walkGates = clampNonNegativeInt(qWalk, 0, 100, 0);
    const driveGates = clampNonNegativeInt(qDrive, 0, 100, 0);
    const height = clampPositiveInt(qHeight, 1, 30) ?? 6;
    const tearOut = qTearout === "1" || qTearout === "true";

    activeEstimatorData = {
      feet: clampedFeet,
      height,
      walkGates,
      driveGates,
      tearOut,
      range: qRange.slice(0, 80),
      ...(qMapSummary ? { mapSummary: qMapSummary } : {}),
    };

    if (notesInput && !notesInput.value.trim()) {
      const safeMaterialKey = ALLOWED_MATERIALS.has(materialSelect?.value)
        ? materialSelect.value
        : ALLOWED_MATERIALS.has(qMaterial)
          ? qMaterial
          : "cedar";
      notesInput.value = formatEstimateNotes({
        material: safeMaterialKey,
        ...activeEstimatorData,
      });
    }
  } else if (qProject && notesInput && !notesInput.value.trim()) {
    notesInput.value = `Interested in a project similar to: ${qProject.slice(0, 200)}`;
  }

  // Clear individual field error on input
  for (const input of Object.values(fieldInputMap)) {
    if (!input) continue;
    input.addEventListener("input", () => {
      if (input.getAttribute("aria-invalid") === "true") {
        clearSingleFieldError(input);
      }
    });
  }

  async function tryDirectFormspree(payload) {
    if (!directFormspreeId) return null;
    try {
      const res = await fetch(`https://formspree.io/f/${encodeURIComponent(directFormspreeId)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        return { ok: true, leadId: `UF-FS-${Date.now().toString(36).toUpperCase().slice(-6)}` };
      }
      return null;
    } catch {
      return null;
    }
  }

  async function uploadSelectedPhotos() {
    if (selectedPhotos.length === 0) return [];
    const results = [];
    for (const item of selectedPhotos.slice(0, 3)) {
      if (item.uploadedMeta) {
        results.push(item.uploadedMeta);
        continue;
      }
      try {
        const fd = new FormData();
        fd.append("file", item.blob, item.filename);
        const res = await fetch(photoUploadEndpoint, {
          method: "POST",
          headers: { Accept: "application/json" },
          body: fd,
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json && json.ok === true) {
          const meta = {
            filename: item.filename,
            key: json.key || "",
            url: json.url || "",
            sizeKb: item.sizeKb,
            uploaded: true,
          };
          item.uploadedMeta = meta;
          results.push(meta);
          continue;
        }
      } catch {
        // Non-fatal: still include manifest entry so owner knows homeowner has photos ready
      }
      results.push({
        filename: item.filename,
        sizeKb: item.sizeKb,
        uploaded: false,
      });
    }
    return results;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting || hasSucceeded) return;
    hideFallback();
    clearFieldErrors();

    const rawWebsite = websiteInput ? String(websiteInput.value || "") : "";
    const selectedTimeline = timelineSelect ? String(timelineSelect.value || "asap").trim().toLowerCase() : "asap";
    const selectedMaterial = materialSelect ? String(materialSelect.value || "").trim().toLowerCase() : "";

    const storedAttr = getStoredAttribution();
    const resolvedReferrer = (document.referrer || storedAttr.referrer || "").slice(0, 500);

    const payload = {
      leadType: currentMode,
      name: String(nameInput?.value || "").trim(),
      phone: String(phoneInput?.value || "").trim(),
      email: String(emailInput?.value || "").trim(),
      city: String(cityInput?.value || "").trim(),
      company: currentMode === "commercial" ? String(companyInput?.value || "").trim() : "",
      material: selectedMaterial,
      timeline: ALLOWED_TIMELINES.has(selectedTimeline) ? selectedTimeline : "asap",
      notes: String(notesInput?.value || "").trim(),
      website: rawWebsite,
      source: {
        pageUrl: window.location.href.slice(0, 500),
        pageTitle: (document.title || "").slice(0, 200),
        referrer: resolvedReferrer,
        utm: collectUtmParams(),
      },
    };

    if (activeEstimatorData) {
      payload.estimator = activeEstimatorData;
    }

    if (turnstileSiteKey) {
      const domTokenInput = form.querySelector('input[name="cf-turnstile-response"]');
      const resolvedToken = turnstileToken || (domTokenInput ? String(domTokenInput.value || "").trim() : "");
      if (resolvedToken) {
        payload.turnstileToken = resolvedToken;
      }
    }

    // Run client-side validation for normal users (if honeypot filled, submit to server for silent handling)
    if (!rawWebsite.trim()) {
      const clientErrors = validateLeadClient(payload);
      if (Object.keys(clientErrors).length > 0) {
        applyFieldErrors(clientErrors, "Please correct the highlighted fields and try again.");
        return;
      }
      if (turnstileSiteKey && !payload.turnstileToken) {
        showStatus("Please complete the human verification check below and try again.", true);
        return;
      }
    }

    isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = selectedPhotos.length > 0 ? "Uploading Photos & Sending\u2026" : "Sending Request\u2026";
    }
    showStatus(
      selectedPhotos.length > 0
        ? "Uploading your yard photos and sending request to our Dayton team\u2026"
        : "Sending your request to our Dayton team\u2026",
      false
    );

    if (selectedPhotos.length > 0 && !rawWebsite.trim()) {
      const uploadedPhotos = await uploadSelectedPhotos();
      if (uploadedPhotos.length > 0) {
        payload.photos = uploadedPhotos;
      }
    }

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const contentType = response.headers.get("content-type") || "";
      const isJson = contentType.includes("application/json");
      const body = isJson ? await response.json().catch(() => null) : null;

      if (response.ok && body && body.ok === true) {
        showSuccess(body.leadId || "", payload);
        return;
      }

      if (response.status === 400 && body && body.code === "VALIDATION_ERROR") {
        applyFieldErrors(body.errors || {}, body.message || "Please correct the highlighted fields.");
        return;
      }

      if (response.status === 400 && body && body.code === "CAPTCHA_FAILED") {
        resetTurnstileWidget();
        showStatus(body.message || "Please complete the human verification check and try again.", true);
        return;
      }

      if (response.status === 429) {
        resetTurnstileWidget();
        showStatus(
          body?.message || `Too many requests from this connection. Please wait a few minutes or call ${fallbackPhone}.`,
          true
        );
        showFallback(
          body?.message ||
            `Rate limit reached for online submissions. Email your pre-filled details below or call ${fallbackPhone} right away.`,
          payload,
          "",
          true
        );
        return;
      }

      if (response.status === 400 || response.status === 413) {
        resetTurnstileWidget();
        showStatus(body?.message || "Unable to submit your request. Please check your entries and try again.", true);
        return;
      }

      if (response.status === 503 || response.status === 404 || response.status === 405 || !isJson) {
        const directRes = await tryDirectFormspree(payload);
        if (directRes?.ok) {
          showSuccess(directRes.leadId, payload);
          return;
        }
        showStatus(
          `Online delivery is not yet configured on this host — use the pre-filled email option below or call ${fallbackPhone}.`,
          false
        );
        showFallback(
          body?.message ||
            `Online form delivery is not yet configured on this host. Click "Email Estimate Details" below with your project info pre-filled, copy your summary, or call ${fallbackPhone} directly.`,
          payload,
          "",
          true
        );
        return;
      }

      // 502 UPSTREAM_ERROR or other 5xx — keep form visible for retry AND show honest fallback
      showStatus(
        `Temporary delivery issue — you can try submitting again, use the pre-filled email option below, or call ${fallbackPhone}.`,
        true
      );
      showFallback(
        body?.message ||
          `We hit a temporary connection error delivering to our CRM. Try submitting again, send the pre-filled email below, or call ${fallbackPhone}.`,
        payload,
        body?.leadId || "",
        true
      );
    } catch {
      const directRes = await tryDirectFormspree(payload);
      if (directRes?.ok) {
        showSuccess(directRes.leadId, payload);
        return;
      }
      showStatus(
        `Network error — please try again, use the pre-filled email button below, or call ${fallbackPhone}.`,
        true
      );
      showFallback(
        `Could not reach the estimate submission endpoint from this connection. Send your pre-filled details by email, copy your project summary, or call ${fallbackPhone}.`,
        payload,
        "",
        true
      );
    } finally {
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = hasSucceeded;
        submitBtn.textContent = getSubmitButtonDefaultLabel();
      }
    }
  });
}
