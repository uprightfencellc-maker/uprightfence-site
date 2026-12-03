/**
 * Phase 2 Test Suite:
 * - Resend automated customer confirmation receipt (success + non-fatal failure isolation + HTML escaping)
 * - Cloudflare Turnstile verification (missing, rejected, outage, valid, honeypot precedence)
 * - Per-IP sliding-window rate limiting + Retry-After header across Cloudflare Pages entrypoint
 * - Live Playwright browser verification of cross-page UTM/GCLID persistence & conversion events
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

import {
  handleQuoteRequest,
  checkRateLimit,
  resetRateLimiter,
} from '../lib/quote-handler.mjs';
import { onRequestPost as cfOnRequestPost } from '../functions/api/quote.js';
import { createServer } from '../server/dev-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makePayload(overrides = {}) {
  return {
    leadType: 'residential',
    name: 'Jordan <script>Lee</script>',
    phone: '(937) 555-0144',
    email: 'jordan.lee@example.com',
    city: 'Beavercreek',
    company: '',
    material: 'vinyl',
    timeline: '30days',
    notes: 'Backyard privacy fence for two dogs.',
    website: '',
    estimator: {
      feet: 190,
      height: 6,
      walkGates: 1,
      driveGates: 0,
      tearOut: false,
      range: '$7,750 – $10,800',
    },
    ...overrides,
  };
}

test('P2-01: Resend sends branded HTML-escaped customer receipt when RESEND_SEND_CUSTOMER_RECEIPT=true and isolates receipt failures', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    return new Response(JSON.stringify({ id: `em_${calls.length}` }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  // 1) Disabled by default -> 1 email (owner alert only)
  const resOff = await handleQuoteRequest(
    makePayload(),
    {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_test_key_00000001',
      RESEND_TO_EMAIL: 'estimates@uprightfence.com',
    },
    { fetch: mockFetch },
  );
  assert.equal(resOff.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(resOff.body.providers[0].customerReceipt, undefined);

  // 2) Enabled -> 2 emails (owner alert + customer receipt with strict HTML escaping)
  calls.length = 0;
  const resOn = await handleQuoteRequest(
    makePayload(),
    {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_test_key_00000001',
      RESEND_TO_EMAIL: 'estimates@uprightfence.com, mathew@uprightfence.com',
      RESEND_SEND_CUSTOMER_RECEIPT: 'true',
    },
    { fetch: mockFetch },
  );
  assert.equal(resOn.status, 200);
  assert.equal(calls.length, 2);
  assert.deepEqual(resOn.body.providers[0].customerReceipt, { sent: true, externalId: 'em_2' });

  const receipt = calls[1].body;
  assert.equal(receipt.to, 'jordan.lee@example.com');
  assert.equal(receipt.reply_to, 'estimates@uprightfence.com');
  assert.ok(receipt.subject.includes(resOn.body.leadId));
  assert.equal(receipt.html.includes('<script>'), false, 'Customer receipt HTML must escape user input');
  assert.ok(receipt.html.includes('Jordan &lt;script&gt;Lee&lt;/script&gt;'));
  assert.ok(receipt.html.includes('190 linear ft'));
  assert.ok(receipt.text.includes('(937) 802-4080'));

  // 3) Customer receipt failure must NOT fail the internal owner lead alert
  let attempt = 0;
  const partialFailFetch = async () => {
    attempt += 1;
    if (attempt === 1) {
      return new Response(JSON.stringify({ id: 'em_owner_ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ message: 'Mailbox bounced' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const resIsolated = await handleQuoteRequest(
    makePayload(),
    {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_test_key_00000001',
      RESEND_SEND_CUSTOMER_RECEIPT: 'true',
    },
    { fetch: partialFailFetch },
  );
  assert.equal(resIsolated.status, 200);
  assert.equal(resIsolated.body.providers[0].ok, true);
  assert.deepEqual(resIsolated.body.providers[0].customerReceipt, { sent: false });
});

test('P2-02: Cloudflare Turnstile verification blocks missing/invalid tokens, handles outages, and preserves honeypot short-circuit', async () => {
  const env = {
    CRM_PROVIDER: 'webhook',
    CRM_WEBHOOK_URL: 'https://crm.example.test/hook',
    TURNSTILE_SECRET_KEY: 'ts_secret_test_value_999',
  };

  // 1) Honeypot still short-circuits with ZERO upstream calls
  let calls = 0;
  const hpRes = await handleQuoteRequest(
    makePayload({ website: 'http://spam.example' }),
    env,
    {
      fetch: async () => {
        calls += 1;
        throw new Error('Should not fetch');
      },
    },
  );
  assert.equal(hpRes.status, 200);
  assert.equal(hpRes.body.leadId, 'UF-IGNORED');
  assert.equal(calls, 0);

  // 2) Missing turnstileToken -> 400 CAPTCHA_FAILED
  const missingRes = await handleQuoteRequest(makePayload(), env, {
    fetch: async () => {
      calls += 1;
      throw new Error('Should not fetch');
    },
  });
  assert.equal(missingRes.status, 400);
  assert.equal(missingRes.body.code, 'CAPTCHA_FAILED');
  assert.equal(calls, 0);

  // 3) Turnstile rejects token -> 400 CAPTCHA_FAILED and zero CRM calls
  const urls = [];
  const rejectedRes = await handleQuoteRequest(
    makePayload({ turnstileToken: 'bad-token-123' }),
    env,
    {
      clientIp: '198.51.100.10',
      fetch: async (url) => {
        urls.push(String(url));
        return new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
  );
  assert.equal(rejectedRes.status, 400);
  assert.equal(rejectedRes.body.code, 'CAPTCHA_FAILED');
  assert.equal(urls.length, 1);
  assert.ok(urls[0].includes('challenges.cloudflare.com/turnstile/v0/siteverify'));

  // 4) Turnstile upstream network outage -> 502 CAPTCHA_UNAVAILABLE with fallback
  const outageRes = await handleQuoteRequest(
    makePayload({ turnstileToken: 'valid-token' }),
    env,
    {
      fetch: async () => {
        throw new Error('ECONNRESET');
      },
    },
  );
  assert.equal(outageRes.status, 502);
  assert.equal(outageRes.body.code, 'CAPTCHA_UNAVAILABLE');
  assert.ok(outageRes.body.fallback?.phone);

  // 5) Valid Turnstile token -> verifies then delivers to CRM webhook -> 200
  const okUrls = [];
  const okRes = await handleQuoteRequest(
    makePayload({ turnstileToken: 'good-token-xyz' }),
    env,
    {
      clientIp: '198.51.100.11',
      fetch: async (url, init) => {
        okUrls.push(String(url));
        if (String(url).includes('siteverify')) {
          assert.ok(String(init.body).includes('secret=ts_secret_test_value_999'));
          assert.ok(String(init.body).includes('response=good-token-xyz'));
          assert.ok(String(init.body).includes('remoteip=198.51.100.11'));
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ received: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
  );
  assert.equal(okRes.status, 200);
  assert.equal(okUrls.length, 2);
});

test('P2-03: Per-IP sliding-window rate limiter enforces 429 + Retry-After on public IPs and skips loopback by default', async () => {
  resetRateLimiter();

  const rlEnv = {
    RATE_LIMIT_MAX_REQUESTS: '2',
    RATE_LIMIT_WINDOW_SECONDS: '60',
  };

  // Loopback skipped by default
  assert.equal(checkRateLimit('127.0.0.1', rlEnv, 1000).allowed, true);
  assert.equal(checkRateLimit('127.0.0.1', rlEnv, 1001).allowed, true);
  assert.equal(checkRateLimit('127.0.0.1', rlEnv, 1002).allowed, true);

  // Public IP allowed twice, blocked on 3rd within window, allowed again after 60s
  assert.equal(checkRateLimit('203.0.113.77', rlEnv, 10_000).allowed, true);
  assert.equal(checkRateLimit('203.0.113.77', rlEnv, 15_000).allowed, true);
  const blocked = checkRateLimit('203.0.113.77', rlEnv, 20_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 50);

  // After window expires (10_000 + 60_000 = 70_000) -> allowed again
  assert.equal(checkRateLimit('203.0.113.77', rlEnv, 71_000).allowed, true);

  // End-to-end through Cloudflare Pages functions/api/quote.js using CF-Connecting-IP
  resetRateLimiter();
  const cfEnv = {
    RATE_LIMIT_MAX_REQUESTS: '1',
    RATE_LIMIT_WINDOW_SECONDS: '120',
  };
  const makeCfReq = () =>
    new Request('https://uprightfence.com/api/quote', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.88',
      },
      body: JSON.stringify(makePayload()),
    });

  // 1st request passes rate limit -> hits 503 NOT_CONFIGURED (no CRM creds in cfEnv)
  const r1 = await cfOnRequestPost({ request: makeCfReq(), env: cfEnv });
  assert.equal(r1.status, 503);

  // 2nd request from same CF-Connecting-IP -> 429 RATE_LIMITED + Retry-After header
  const r2 = await cfOnRequestPost({ request: makeCfReq(), env: cfEnv });
  assert.equal(r2.status, 429);
  const retryAfter = Number(r2.headers.get('retry-after'));
  assert.ok(Number.isFinite(retryAfter) && retryAfter > 0);
  const body2 = await r2.json();
  assert.equal(body2.code, 'RATE_LIMITED');
  resetRateLimiter();
});

test('P2-04: Browser — Cross-page UTM/GCLID persistence in sessionStorage & conversion event instrumentation', async () => {
  const receivedLeads = [];
  const webhookServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      receivedLeads.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });

  await new Promise((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
  const whPort = webhookServer.address().port;

  const devServer = createServer({
    rootDir: ROOT,
    env: {
      CRM_PROVIDER: 'webhook',
      CRM_WEBHOOK_URL: `http://127.0.0.1:${whPort}/lead`,
    },
  });
  await new Promise((resolve) => devServer.listen(0, '127.0.0.1', resolve));
  const devPort = devServer.address().port;

  try {
    const pyScript = `
import json, sys
from playwright.sync_api import sync_playwright

base_url = sys.argv[1]
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
    page.route("https://fonts.gstatic.com/**", lambda route: route.abort())

    # 1. Land on wood-cedar page with Google Ads UTM + gclid
    page.goto(f"{base_url}/fences/wood-cedar/?utm_source=google&utm_medium=cpc&utm_campaign=dayton_cedar&gclid=TEST_GCLID_999", wait_until="load")

    # Click a tel: link (prevent navigation) and verify phone_call_clicked event recorded
    page.evaluate("""() => {
      document.querySelector('a[href^="tel:"]').addEventListener('click', (e) => e.preventDefault());
    }""")
    page.locator('a[href^="tel:"]').first.click()
    tel_events = page.evaluate("() => (window.__UPRIGHT_EVENTS__ || []).filter(e => e.name === 'phone_call_clicked')")
    assert len(tel_events) >= 1, f"Expected phone_call_clicked event, got {tel_events}"

    # 2. Navigate to /contact/ WITHOUT query params (simulating multi-page browse before quote)
    page.goto(f"{base_url}/contact/", wait_until="load")
    stored = page.evaluate("() => JSON.parse(sessionStorage.getItem('uf_attribution_v1') || '{}')")
    assert stored.get("utm", {}).get("utm_source") == "google", f"Missing persisted utm_source: {stored}"
    assert stored.get("utm", {}).get("gclid") == "TEST_GCLID_999", f"Missing persisted gclid: {stored}"

    # 3. Fill and submit #quote-form
    page.fill("#quote-name", "Taylor Brooks")
    page.fill("#quote-phone", "(937) 555-0188")
    page.fill("#quote-email", "taylor.brooks@example.com")
    page.fill("#quote-city", "Centerville")
    page.select_option("#quote-material", "cedar")
    page.click("#quote-submit-btn")

    page.wait_for_selector("#quote-success.is-visible", timeout=5000)
    events = page.evaluate("() => (window.__UPRIGHT_EVENTS__ || []).map(e => e.name)")
    assert "quote_form_started" in events, f"Expected quote_form_started in {events}"
    assert "quote_submitted_live" in events, f"Expected quote_submitted_live in {events}"

    # 4. Verify permit_city_checked event on permit-checker page
    page.goto(f"{base_url}/tools/permit-checker/", wait_until="load")
    page.click('[data-city="beavercreek"]')
    permit_events = page.evaluate("() => (window.__UPRIGHT_EVENTS__ || []).filter(e => e.name === 'permit_city_checked')")
    assert len(permit_events) >= 1 and permit_events[-1]["props"]["city"] == "beavercreek", f"Unexpected permit events: {permit_events}"

    browser.close()
print("PLAYWRIGHT_P2_OK")
`;

    const { stdout } = await execFileAsync('python3', ['-c', pyScript, `http://127.0.0.1:${devPort}`], {
      encoding: 'utf8',
    });
    assert.ok(stdout.includes('PLAYWRIGHT_P2_OK'));

    // Verify backend CRM webhook received the cross-page persisted UTM + gclid!
    assert.equal(receivedLeads.length, 1);
    const deliveredUtm = receivedLeads[0]?.lead?.source?.utm || {};
    assert.equal(deliveredUtm.utm_source, 'google');
    assert.equal(deliveredUtm.utm_medium, 'cpc');
    assert.equal(deliveredUtm.utm_campaign, 'dayton_cedar');
    assert.equal(deliveredUtm.gclid, 'TEST_GCLID_999');
  } finally {
    await new Promise((resolve) => devServer.close(() => resolve()));
    await new Promise((resolve) => webhookServer.close(() => resolve()));
  }
});
