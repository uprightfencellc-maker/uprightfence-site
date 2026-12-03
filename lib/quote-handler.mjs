/**
 * Upright Fence LLC — Core Quote & CRM Lead Capture Pipeline.
 * Zero external dependencies — standard Web Platform APIs only (Node 22 & Cloudflare Workers compatible).
 */

import * as formspree from './providers/formspree.mjs';
import * as resend from './providers/resend.mjs';
import * as jobber from './providers/jobber.mjs';
import * as housecallpro from './providers/housecallpro.mjs';
import * as webhook from './providers/webhook.mjs';

export { escapeHtml } from './providers/resend.mjs';

export const FALLBACK_CONTACT = Object.freeze({
  phone: '(937) 802-4080',
  email: 'estimates@uprightfence.com',
});

export const KNOWN_PROVIDERS = Object.freeze([
  'formspree',
  'resend',
  'jobber',
  'housecallpro',
  'webhook',
]);

const PROVIDER_ADAPTERS = Object.freeze({
  formspree,
  resend,
  jobber,
  housecallpro,
  webhook,
});

const LEAD_TYPES = new Set(['residential', 'commercial']);
const MATERIALS = new Set(['cedar', 'vinyl', 'aluminum', 'chainlink', 'commercial']);
const TIMELINES = new Set(['asap', '30days', '60days', 'bid']);

const DEFAULT_TIMEOUT_MS = 10_000;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const MULTILINE_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const LOCAL_PART_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const TLD_LABEL_RE = /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})$/;
const UTM_KEY_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const FORBIDDEN_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  ...Object.getOwnPropertyNames(Object.prototype),
]);

const SECRET_ENV_KEYS = Object.freeze([
  'RESEND_API_KEY',
  'JOBBER_ACCESS_TOKEN',
  'HCP_API_KEY',
  'CRM_WEBHOOK_SECRET',
  'JOBBER_WEBHOOK_SECRET',
  'HCP_WEBHOOK_SECRET',
  'CRM_WEBHOOK_URL',
  'JOBBER_WEBHOOK_URL',
  'HCP_WEBHOOK_URL',
  'FORMSPREE_ENDPOINT',
  'FORMSPREE_FORM_ID',
  'TURNSTILE_SECRET_KEY',
]);

function hasValue(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function sanitizeSingleLine(value, maxLen) {
  const cleaned = value.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  if (typeof maxLen === 'number' && cleaned.length > maxLen) {
    return cleaned.slice(0, maxLen).trim();
  }
  return cleaned;
}

function isValidEmail(raw) {
  if (typeof raw !== 'string') return false;
  // Reject CRLF / control chars BEFORE trimming so trailing \r\n cannot slip past validation.
  if (/[\u0000-\u001F\u007F]/.test(raw)) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return false;
  if (/\s/.test(trimmed)) return false;

  const parts = trimmed.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;

  if (!local || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!LOCAL_PART_RE.test(local)) return false;

  if (!domain || domain.length < 3 || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) return false;
  }
  const tld = labels[labels.length - 1];
  if (!TLD_LABEL_RE.test(tld)) return false;

  return true;
}

function sanitizeHttpUrl(raw, maxLen = 500) {
  if (typeof raw !== 'string') return '';
  const cleaned = sanitizeSingleLine(raw, maxLen);
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function sanitizeMapSummary(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};

  if (typeof raw.measuredFeet === 'number' && Number.isFinite(raw.measuredFeet) && raw.measuredFeet > 0 && raw.measuredFeet <= 100_000) {
    out.measuredFeet = Math.round(raw.measuredFeet);
  }
  if (typeof raw.segments === 'number' && Number.isInteger(raw.segments) && raw.segments >= 1 && raw.segments <= 200) {
    out.segments = raw.segments;
  }
  if (typeof raw.centerLat === 'number' && Number.isFinite(raw.centerLat) && raw.centerLat >= -90 && raw.centerLat <= 90) {
    out.centerLat = Number(raw.centerLat.toFixed(6));
  }
  if (typeof raw.centerLng === 'number' && Number.isFinite(raw.centerLng) && raw.centerLng >= -180 && raw.centerLng <= 180) {
    out.centerLng = Number(raw.centerLng.toFixed(6));
  }
  if (typeof raw.closedLoop === 'boolean') {
    out.closedLoop = raw.closedLoop;
  }
  const safeMapUrl = sanitizeHttpUrl(raw.mapUrl, 300);
  if (safeMapUrl) {
    out.mapUrl = safeMapUrl;
  } else if (typeof out.centerLat === 'number' && typeof out.centerLng === 'number') {
    out.mapUrl = `https://www.google.com/maps/@${out.centerLat},${out.centerLng},19z/data=!3m1!1e3`;
  }

  return Object.keys(out).length > 0 ? out : null;
}

function sanitizePhotos(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const item of raw) {
    if (out.length >= 3) break;
    if (!isPlainObject(item)) continue;
    const filename = typeof item.filename === 'string' ? sanitizeSingleLine(item.filename, 100) : '';
    const key = typeof item.key === 'string' ? sanitizeSingleLine(item.key, 160) : '';
    const url = sanitizeHttpUrl(item.url, 400);
    const sizeKb =
      typeof item.sizeKb === 'number' && Number.isFinite(item.sizeKb) && item.sizeKb >= 0 && item.sizeKb <= 20_000
        ? Math.round(item.sizeKb)
        : undefined;
    const uploaded = typeof item.uploaded === 'boolean' ? item.uploaded : Boolean(key || url);

    if (!filename && !key && !url) continue;
    out.push({
      ...(filename ? { filename } : {}),
      ...(key ? { key } : {}),
      ...(url ? { url } : {}),
      ...(sizeKb !== undefined ? { sizeKb } : {}),
      uploaded,
    });
  }
  return out.length > 0 ? out : null;
}

function sanitizeEstimator(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};

  if (typeof raw.feet === 'number' && Number.isFinite(raw.feet) && raw.feet >= 0 && raw.feet <= 100_000) {
    out.feet = raw.feet;
  }
  if (typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height >= 1 && raw.height <= 30) {
    out.height = raw.height;
  }
  if (
    typeof raw.walkGates === 'number' &&
    Number.isInteger(raw.walkGates) &&
    raw.walkGates >= 0 &&
    raw.walkGates <= 100
  ) {
    out.walkGates = raw.walkGates;
  }
  if (
    typeof raw.driveGates === 'number' &&
    Number.isInteger(raw.driveGates) &&
    raw.driveGates >= 0 &&
    raw.driveGates <= 100
  ) {
    out.driveGates = raw.driveGates;
  }
  if (typeof raw.tearOut === 'boolean') {
    out.tearOut = raw.tearOut;
  }
  if (typeof raw.range === 'string') {
    const range = sanitizeSingleLine(raw.range, 80);
    if (range) out.range = range;
  }
  const mapSummary = sanitizeMapSummary(raw.mapSummary);
  if (mapSummary) {
    out.mapSummary = mapSummary;
  }

  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeSource(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};

  if (typeof raw.pageUrl === 'string') {
    const pageUrl = sanitizeSingleLine(raw.pageUrl, 500);
    if (pageUrl) out.pageUrl = pageUrl;
  }
  if (typeof raw.pageTitle === 'string') {
    const pageTitle = sanitizeSingleLine(raw.pageTitle, 200);
    if (pageTitle) out.pageTitle = pageTitle;
  }
  if (typeof raw.referrer === 'string') {
    const referrer = sanitizeSingleLine(raw.referrer, 500);
    if (referrer) out.referrer = referrer;
  }
  if (isPlainObject(raw.utm)) {
    const utm = {};
    let count = 0;
    for (const [key, val] of Object.entries(raw.utm)) {
      if (count >= 10) break;
      if (FORBIDDEN_KEYS.has(key) || !UTM_KEY_RE.test(key)) continue;
      if (typeof val !== 'string') continue;
      const cleanVal = sanitizeSingleLine(val, 150);
      if (!cleanVal) continue;
      utm[key] = cleanVal;
      count += 1;
    }
    if (count > 0) out.utm = utm;
  }

  return Object.keys(out).length > 0 ? out : null;
}

function isProviderConfigured(provider, env) {
  if (!env || typeof env !== 'object') return false;
  switch (provider) {
    case 'formspree':
      return hasValue(env.FORMSPREE_ENDPOINT) || hasValue(env.FORMSPREE_FORM_ID);
    case 'resend':
      return hasValue(env.RESEND_API_KEY);
    case 'jobber':
      return hasValue(env.JOBBER_ACCESS_TOKEN) || hasValue(env.JOBBER_WEBHOOK_URL);
    case 'housecallpro':
      return hasValue(env.HCP_API_KEY) || hasValue(env.HCP_WEBHOOK_URL);
    case 'webhook':
      return hasValue(env.CRM_WEBHOOK_URL);
    default:
      return false;
  }
}

/**
 * Generate a unique uppercase lead ID formatted as UF-YYYYMMDD-XXXX.
 * Uses Web Crypto API (zero node:* imports).
 * @param {Date} [now]
 * @returns {string}
 */
export function generateLeadId(now = new Date()) {
  const dateObj = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const yyyymmdd = dateObj.toISOString().slice(0, 10).replace(/-/g, '');
  const bytes = new Uint8Array(2);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `UF-${yyyymmdd}-${hex}`;
}

/**
 * Validate and sanitize a lead submission payload.
 * @param {unknown} payload
 * @returns {{ ok: true, value: Record<string, any> } | { ok: false, errors: Record<string, string> }}
 */
export function validateLeadPayload(payload) {
  if (!isPlainObject(payload)) {
    return {
      ok: false,
      errors: { payload: 'Request body must be a JSON object.' },
    };
  }

  const errors = {};

  // name (required, 1..120)
  let name = '';
  if (typeof payload.name !== 'string') {
    errors.name = 'Please enter your name.';
  } else {
    name = payload.name.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
    if (!name) {
      errors.name = 'Please enter your name.';
    } else if (name.length > 120) {
      errors.name = 'Name must be 120 characters or fewer.';
    }
  }

  // phone (required, max 40 chars, 7..20 digits)
  let phone = '';
  if (typeof payload.phone !== 'string') {
    errors.phone = 'Please enter a valid phone number.';
  } else {
    phone = payload.phone.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
    const digits = phone.replace(/\D/g, '').length;
    if (!phone || digits < 7 || digits > 20 || phone.length > 40) {
      errors.phone = 'Please enter a valid phone number with at least 7 digits.';
    }
  }

  // email (required, RFC-safe linear check rejecting CRLF/control chars)
  let email = '';
  if (typeof payload.email !== 'string' || !isValidEmail(payload.email)) {
    errors.email = 'Please enter a valid email address.';
  } else {
    email = payload.email.trim();
  }

  // city (required, 1..100)
  let city = '';
  if (typeof payload.city !== 'string') {
    errors.city = 'Please enter your city or neighborhood.';
  } else {
    city = payload.city.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
    if (!city) {
      errors.city = 'Please enter your city or neighborhood.';
    } else if (city.length > 100) {
      errors.city = 'City must be 100 characters or fewer.';
    }
  }

  // leadType (optional, defaults to 'residential')
  let leadType = 'residential';
  if (payload.leadType !== undefined && payload.leadType !== null && payload.leadType !== '') {
    if (typeof payload.leadType !== 'string') {
      errors.leadType = 'Invalid inquiry type.';
    } else {
      const normalized = payload.leadType.trim().toLowerCase();
      if (!LEAD_TYPES.has(normalized)) {
        errors.leadType = 'Inquiry type must be residential or commercial.';
      } else {
        leadType = normalized;
      }
    }
  }

  // material (required enum)
  let material = '';
  if (typeof payload.material !== 'string' || !payload.material.trim()) {
    errors.material = 'Please select a fence material.';
  } else {
    const normalized = payload.material.trim().toLowerCase();
    if (!MATERIALS.has(normalized)) {
      errors.material = 'Material must be one of: cedar, vinyl, aluminum, chainlink, commercial.';
    } else {
      material = normalized;
    }
  }

  // timeline (optional, defaults to 'asap')
  let timeline = 'asap';
  if (payload.timeline !== undefined && payload.timeline !== null && payload.timeline !== '') {
    if (typeof payload.timeline !== 'string') {
      errors.timeline = 'Invalid project timeline.';
    } else {
      const normalized = payload.timeline.trim().toLowerCase();
      if (!TIMELINES.has(normalized)) {
        errors.timeline = 'Timeline must be one of: asap, 30days, 60days, bid.';
      } else {
        timeline = normalized;
      }
    }
  }

  // company (optional, max 140)
  let company = '';
  if (payload.company !== undefined && payload.company !== null) {
    if (typeof payload.company !== 'string') {
      errors.company = 'Company name must be text.';
    } else {
      company = payload.company.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
      if (company.length > 140) {
        errors.company = 'Company name must be 140 characters or fewer.';
      }
    }
  }

  // notes (optional, max 4000)
  let notes = '';
  if (payload.notes !== undefined && payload.notes !== null) {
    if (typeof payload.notes !== 'string') {
      errors.notes = 'Project notes must be text.';
    } else {
      notes = payload.notes
        .replace(/\r\n?/g, '\n')
        .replace(MULTILINE_CONTROL_CHARS_RE, '')
        .trim();
      if (notes.length > 4000) {
        errors.notes = 'Notes must be 4000 characters or fewer.';
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const photos = sanitizePhotos(payload.photos);

  return {
    ok: true,
    value: {
      leadType,
      name,
      phone,
      email,
      city,
      company,
      material,
      timeline,
      notes,
      estimator: sanitizeEstimator(payload.estimator),
      source: sanitizeSource(payload.source),
      ...(photos ? { photos } : {}),
    },
  };
}

/**
 * Resolve active, credential-ready CRM providers from env.
 * When CRM_PROVIDER is explicitly set, intersects the deduplicated allowlist with
 * known configured providers (never falls back to unrequested providers).
 * When CRM_PROVIDER is unset/blank, auto-detects in canonical KNOWN_PROVIDERS order.
 * @param {Record<string, string | undefined>} [env]
 * @returns {string[]}
 */
export function getConfiguredProviders(env = globalThis.process?.env ?? {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};

  if (hasValue(safeEnv.CRM_PROVIDER)) {
    const requested = new Set(
      safeEnv.CRM_PROVIDER.split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean),
    );
    const resolved = [];
    for (const provider of requested) {
      if (Object.prototype.hasOwnProperty.call(PROVIDER_ADAPTERS, provider) && isProviderConfigured(provider, safeEnv)) {
        resolved.push(provider);
      }
    }
    return resolved;
  }

  return KNOWN_PROVIDERS.filter((provider) => isProviderConfigured(provider, safeEnv));
}

function sanitizeErrorMessage(err, env) {
  let msg = '';
  try {
    if (err instanceof Error && typeof err.message === 'string') {
      msg = err.message;
    } else if (err && typeof err === 'object' && typeof err.message === 'string') {
      msg = err.message;
    } else if (err !== null && err !== undefined) {
      msg = String(err);
    } else {
      msg = 'Upstream delivery failed.';
    }
  } catch {
    msg = 'Upstream delivery failed.';
  }

  msg = msg.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!msg) msg = 'Upstream delivery failed.';

  // Redact configured secrets, raw & URL-normalized webhook URLs, raw & encoded Formspree IDs,
  // URL userinfo/query tokens, and auth header values.
  if (env && typeof env === 'object') {
    for (const key of SECRET_ENV_KEYS) {
      const secret = env[key];
      if (hasValue(secret)) {
        const trimmed = secret.trim();
        const variants = new Set([trimmed]);
        try {
          const parsed = new URL(trimmed);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            variants.add(parsed.toString());
          }
        } catch {
          // Not a URL; redact verbatim value only.
        }
        if (key === 'FORMSPREE_FORM_ID') {
          variants.add(encodeURIComponent(trimmed));
        }
        for (const variant of [...variants].sort((a, b) => b.length - a.length)) {
          if (variant) {
            msg = msg.split(variant).join('[REDACTED]');
          }
        }
      }
    }
  }
  msg = msg.replace(/\b(Bearer|Token|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]');
  msg = msg.replace(/(https?:\/\/)([^/\s@]+)@/gi, '$1[REDACTED]@');
  msg = msg.replace(/([?&](?:token|key|secret|api_key|apikey|auth|password|access_token)=)[^&\s]+/gi, '$1[REDACTED]');

  if (msg.length > 240) {
    msg = `${msg.slice(0, 237)}...`;
  }
  return msg;
}

async function runWithTimeout(fn, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const timeoutErr = new Error(`Provider timed out after ${timeoutMs}ms.`);
      timeoutErr.name = 'TimeoutError';
      controller.abort(timeoutErr);
      reject(timeoutErr);
    }, timeoutMs);
  });

  try {
    const taskPromise = Promise.resolve().then(() => fn(controller.signal));
    // Prevent unhandled rejection if the timeout wins before a non-aborting fetch settles.
    taskPromise.catch(() => {});
    return await Promise.race([taskPromise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

const DEFAULT_TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const DEFAULT_RATE_LIMIT_MAX = 15;
const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 600;
const MAX_RATE_BUCKETS = 2000;
const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost']);

const rateLimitBuckets = new Map();

function parsePositiveEnvInt(raw, fallback) {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const num = Number(raw.trim());
  return Number.isInteger(num) && num > 0 ? num : fallback;
}

/**
 * Clear in-memory rate limit buckets (primarily for isolated tests).
 */
export function resetRateLimiter() {
  rateLimitBuckets.clear();
}

/**
 * Sliding-window per-IP rate limiter for quote submissions.
 * Skips loopback addresses unless RATE_LIMIT_ENFORCE_LOCALHOST=true so local dev/tests stay frictionless.
 * @param {string | undefined} clientIp
 * @param {Record<string, string | undefined>} [env]
 * @param {number} [nowMs]
 */
export function checkRateLimit(clientIp, env = {}, nowMs = Date.now()) {
  if (String(env?.RATE_LIMIT_ENABLED || '').trim().toLowerCase() === 'false') {
    return { allowed: true };
  }
  const ip = typeof clientIp === 'string' ? clientIp.trim().slice(0, 128) : '';
  if (!ip) {
    return { allowed: true };
  }
  if (
    LOOPBACK_IPS.has(ip.toLowerCase()) &&
    String(env?.RATE_LIMIT_ENFORCE_LOCALHOST || '').trim().toLowerCase() !== 'true'
  ) {
    return { allowed: true };
  }

  const maxRequests = parsePositiveEnvInt(env?.RATE_LIMIT_MAX_REQUESTS, DEFAULT_RATE_LIMIT_MAX);
  const windowSeconds = parsePositiveEnvInt(env?.RATE_LIMIT_WINDOW_SECONDS, DEFAULT_RATE_LIMIT_WINDOW_SECONDS);
  const windowMs = windowSeconds * 1000;
  const cutoff = nowMs - windowMs;

  if (rateLimitBuckets.size >= MAX_RATE_BUCKETS && !rateLimitBuckets.has(ip)) {
    // Evict stale entries before accepting a new IP bucket.
    for (const [key, stamps] of rateLimitBuckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, fresh);
      }
    }
    if (rateLimitBuckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = rateLimitBuckets.keys().next().value;
      if (oldestKey !== undefined) rateLimitBuckets.delete(oldestKey);
    }
  }

  const existing = (rateLimitBuckets.get(ip) || []).filter((t) => t > cutoff);
  if (existing.length >= maxRequests) {
    const oldest = existing[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateLimitBuckets.set(ip, existing);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  existing.push(nowMs);
  rateLimitBuckets.set(ip, existing);
  return { allowed: true, remaining: Math.max(0, maxRequests - existing.length) };
}

async function verifyTurnstileToken(token, env, { clientIp, fetchImpl, timeoutMs }) {
  if (!hasValue(env?.TURNSTILE_SECRET_KEY)) {
    return { ok: true };
  }

  const cleanedToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanedToken || cleanedToken.length > 2048) {
    return {
      ok: false,
      status: 400,
      code: 'CAPTCHA_FAILED',
      message: 'Please complete the human verification check and try again.',
    };
  }

  const rawUrl = hasValue(env?.TURNSTILE_VERIFY_URL)
    ? env.TURNSTILE_VERIFY_URL.trim()
    : DEFAULT_TURNSTILE_VERIFY_URL;
  let verifyUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid protocol');
    }
    verifyUrl = parsed.toString();
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'CAPTCHA_UNAVAILABLE',
      message: `Human verification service is misconfigured. Please call ${FALLBACK_CONTACT.phone} or email ${FALLBACK_CONTACT.email}.`,
    };
  }

  const body = new URLSearchParams();
  body.set('secret', env.TURNSTILE_SECRET_KEY.trim());
  body.set('response', cleanedToken);
  if (typeof clientIp === 'string' && clientIp.trim()) {
    body.set('remoteip', clientIp.trim());
  }

  try {
    const result = await runWithTimeout(async (signal) => {
      const resp = await fetchImpl(verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal,
      });
      const text = await resp.text();
      let json = null;
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }
      return { ok: resp.ok, status: resp.status, json };
    }, timeoutMs);

    if (!result.ok || !result.json || typeof result.json !== 'object') {
      return {
        ok: false,
        status: 502,
        code: 'CAPTCHA_UNAVAILABLE',
        message: `Unable to verify human check right now. Please try again or call ${FALLBACK_CONTACT.phone}.`,
      };
    }

    if (result.json.success !== true) {
      return {
        ok: false,
        status: 400,
        code: 'CAPTCHA_FAILED',
        message: 'Human verification check expired or failed. Please try again.',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'CAPTCHA_UNAVAILABLE',
      message: `Unable to verify human check right now. Please try again or call ${FALLBACK_CONTACT.phone}.`,
    };
  }
}

/**
 * Process a quote submission end-to-end:
 * 1) Plain-object guard -> 400
 * 2) Honeypot short-circuit -> 200 UF-IGNORED (0 upstream HTTP calls)
 * 3) Optional per-IP sliding-window rate limit -> 429 RATE_LIMITED
 * 4) Payload validation & sanitization -> 400 VALIDATION_ERROR
 * 5) Optional Cloudflare Turnstile verification -> 400 CAPTCHA_FAILED / 502 CAPTCHA_UNAVAILABLE
 * 6) Provider resolution -> 503 NOT_CONFIGURED
 * 7) Lead ID + timestamp generation
 * 8) Concurrent Promise.allSettled fan-out with per-provider AbortController timeouts
 * 9) 200 on >=1 success, 502 UPSTREAM_ERROR if all fail
 *
 * @param {unknown} payload
 * @param {Record<string, string | undefined>} [env]
 * @param {{ timeoutMs?: number, fetch?: typeof fetch, now?: Date, clientIp?: string }} [options]
 * @returns {Promise<{ status: number, body: Record<string, any>, headers?: Record<string, string> }>}
 */
export async function handleQuoteRequest(payload, env = globalThis.process?.env ?? {}, options = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const opts = isPlainObject(options) ? options : {};

  // 1. Plain non-null non-array object guard
  if (!isPlainObject(payload)) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Request body must be a JSON object.',
        errors: { payload: 'Request body must be a JSON object.' },
      },
    };
  }

  // 2. Honeypot check BEFORE field validation and provider lookup
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return {
      status: 200,
      body: {
        ok: true,
        leadId: 'UF-IGNORED',
        accepted: true,
      },
    };
  }

  // 3. Per-IP sliding-window rate limit check (when clientIp is provided)
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  if (typeof opts.clientIp === 'string' && opts.clientIp.trim()) {
    const rateCheck = checkRateLimit(opts.clientIp, safeEnv, now.getTime());
    if (!rateCheck.allowed) {
      return {
        status: 429,
        headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          message: `Too many estimate requests from this connection. Please wait a few minutes or call ${FALLBACK_CONTACT.phone}.`,
          fallback: { ...FALLBACK_CONTACT },
        },
      };
    }
  }

  // 4. Validate & sanitize payload
  const validation = validateLeadPayload(payload);
  if (!validation.ok) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted fields and try again.',
        errors: validation.errors,
      },
    };
  }

  const timeoutMs =
    typeof opts.timeoutMs === 'number' && Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0
      ? opts.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const fetchImpl = typeof opts.fetch === 'function' ? opts.fetch : globalThis.fetch;

  // 5. Optional Cloudflare Turnstile human verification (active only when TURNSTILE_SECRET_KEY is configured)
  const captchaCheck = await verifyTurnstileToken(payload.turnstileToken, safeEnv, {
    clientIp: opts.clientIp,
    fetchImpl,
    timeoutMs,
  });
  if (!captchaCheck.ok) {
    return {
      status: captchaCheck.status,
      body: {
        ok: false,
        code: captchaCheck.code,
        message: captchaCheck.message,
        ...(captchaCheck.status >= 500 ? { fallback: { ...FALLBACK_CONTACT } } : {}),
      },
    };
  }

  // 6. Resolve configured CRM providers
  const providers = getConfiguredProviders(safeEnv);
  if (providers.length === 0) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: `Online quote routing is not configured yet. Please call ${FALLBACK_CONTACT.phone} or email ${FALLBACK_CONTACT.email}.`,
        fallback: { ...FALLBACK_CONTACT },
      },
    };
  }

  // 7. Generate lead ID & timestamp
  const submittedAt = now.toISOString();
  const leadId = generateLeadId(now);
  const context = { leadId, submittedAt, lead: validation.value };

  // 8. Concurrent fan-out via Promise.allSettled with per-provider AbortController timeout
  const settled = await Promise.allSettled(
    providers.map(async (provider) => {
      const adapter = PROVIDER_ADAPTERS[provider];
      return runWithTimeout(
        (signal) => adapter.send(context, safeEnv, { signal, fetchImpl }),
        timeoutMs,
      );
    }),
  );

  const results = settled.map((outcome, index) => {
    const provider = providers[index];
    if (outcome.status === 'fulfilled') {
      const val = outcome.value || {};
      return {
        provider,
        ok: true,
        status: Number.isInteger(val.status) ? val.status : 200,
        ...(val.mode ? { mode: val.mode } : {}),
        ...(val.externalId ? { externalId: val.externalId } : {}),
        ...(val.customerReceipt ? { customerReceipt: val.customerReceipt } : {}),
      };
    }

    const err = outcome.reason;
    return {
      provider,
      ok: false,
      status: Number.isInteger(err?.status) ? err.status : 0,
      error: sanitizeErrorMessage(err, safeEnv),
    };
  });

  // 9. Succeed if >= 1 provider delivered; otherwise 502 UPSTREAM_ERROR
  if (results.some((entry) => entry.ok)) {
    return {
      status: 200,
      body: {
        ok: true,
        leadId,
        providers: results,
      },
    };
  }

  return {
    status: 502,
    body: {
      ok: false,
      code: 'UPSTREAM_ERROR',
      message: `We could not deliver your estimate request right now. Please call ${FALLBACK_CONTACT.phone} or email ${FALLBACK_CONTACT.email}.`,
      leadId,
      providers: results,
      fallback: { ...FALLBACK_CONTACT },
    },
  };
}
