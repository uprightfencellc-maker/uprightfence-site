/**
 * Comprehensive unit + real local-HTTP-mock integration tests for the Upright Fence CRM Backend (M2).
 * Zero external dependencies — runnable via `node --test tests/crm-backend.test.mjs`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  FALLBACK_CONTACT,
  KNOWN_PROVIDERS,
  escapeHtml,
  generateLeadId,
  validateLeadPayload,
  getConfiguredProviders,
  handleQuoteRequest,
} from '../lib/quote-handler.mjs';
import vercelDefault, { handler as vercelHandler } from '../api/quote.js';
import netlifyV2, { handler as netlifyV1 } from '../netlify/functions/quote.js';
import {
  onRequest as cfOnRequest,
  onRequestGet as cfOnRequestGet,
  onRequestOptions as cfOnRequestOptions,
  onRequestPost as cfOnRequestPost,
} from '../functions/api/quote.js';
import { createServer, parsePort } from '../server/dev-server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeValidPayload(overrides = {}) {
  return {
    leadType: 'residential',
    name: 'Alex Morgan',
    phone: '(937) 555-0192',
    email: 'alex.morgan@example.com',
    city: 'Kettering',
    company: '',
    material: 'cedar',
    timeline: '30days',
    notes: 'Backyard privacy fence along north property line.',
    website: '',
    estimator: {
      feet: 180,
      height: 6,
      walkGates: 1,
      driveGates: 0,
      tearOut: true,
      range: '$6,200 – $8,400',
    },
    source: {
      pageUrl: 'https://uprightfence.com/contact/?material=cedar',
      pageTitle: 'Request a Quote | Upright Fence',
      referrer: 'https://uprightfence.com/fences/wood-cedar/',
      utm: { utm_source: 'google', utm_medium: 'organic' },
    },
    ...overrides,
  };
}

/**
 * Start a real local node:http mock server on an ephemeral port.
 */
async function startMockServer(handlerFn) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks).toString('utf8');
    let json = null;
    try {
      json = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      json = null;
    }

    const record = {
      method: req.method,
      url: req.url,
      headers: { ...req.headers },
      rawBody,
      json,
    };
    requests.push(record);
    await handlerFn(record, res, requests);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    port: addr.port,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}

/**
 * Send a raw HTTP/1.1 request over a TCP socket (bypassing URL normalization).
 */
function sendRawHttp(port, rawRequest) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(rawRequest);
    });
    const chunks = [];
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => {
      const responseText = Buffer.concat(chunks).toString('utf8');
      const statusMatch = /^HTTP\/1\.\d\s+(\d{3})/.exec(responseText);
      resolve({
        status: statusMatch ? Number(statusMatch[1]) : 0,
        raw: responseText,
      });
    });
    socket.on('error', reject);
  });
}

function makeMockVercelRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    body: '',
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk = '') {
      this.body = chunk ? String(chunk) : '';
    },
  };
  return res;
}

// =============================================================================
// 1. Cross-Runtime Portability (Zero node:* / Buffer in lib/ & Cloudflare)
// =============================================================================
test('lib/ and functions/api/quote.js use strictly Web Platform APIs (no node:* imports, no Buffer, no bare process)', async () => {
  const portableFiles = [
    'lib/quote-handler.mjs',
    'lib/providers/formspree.mjs',
    'lib/providers/resend.mjs',
    'lib/providers/jobber.mjs',
    'lib/providers/housecallpro.mjs',
    'lib/providers/webhook.mjs',
    'functions/api/quote.js',
  ];

  for (const relPath of portableFiles) {
    const rawContent = await fs.readFile(path.join(REPO_ROOT, relPath), 'utf8');
    // Strip block and line comments before checking code tokens
    const codeOnly = rawContent.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    assert.doesNotMatch(codeOnly, /from\s+['"]node:/, `${relPath} must not import node:* modules`);
    assert.doesNotMatch(codeOnly, /\bBuffer\b/, `${relPath} must not reference Buffer`);
    // Ensure bare `process.env` is not used (only `globalThis.process?.env` is allowed)
    assert.doesNotMatch(codeOnly, /(?<!globalThis\.)\bprocess\.env\b/, `${relPath} must not use bare process.env`);
  }
});

// =============================================================================
// 2. Validation, Sanitization & Lead ID
// =============================================================================
test('generateLeadId matches UF-YYYYMMDD-XXXX format and escapeHtml escapes all 5 special characters', () => {
  const id = generateLeadId(new Date('2026-11-30T15:00:00.000Z'));
  assert.match(id, /^UF-20261130-[A-F0-9]{4}$/);
  assert.equal(escapeHtml(`& < > " '`), '&amp; &lt; &gt; &quot; &#39;');
});

test('validateLeadPayload rejects non-objects and missing required fields', () => {
  for (const bad of [null, undefined, [], 'hello', 42, true]) {
    const res = validateLeadPayload(bad);
    assert.equal(res.ok, false);
    assert.ok(res.errors.payload);
  }

  const empty = validateLeadPayload({});
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.name);
  assert.ok(empty.errors.phone);
  assert.ok(empty.errors.email);
  assert.ok(empty.errors.city);
  assert.ok(empty.errors.material);
});

test('validateLeadPayload enforces phone, email (including CRLF), enum, length, and sanitizer rules', () => {
  // Valid phones of various formats
  for (const phone of ['(937) 555-0199', '+1-937-555-0199', '555-0199', '+1 (937) 555-0199 ext. 42']) {
    const res = validateLeadPayload(makeValidPayload({ phone }));
    assert.equal(res.ok, true, `Expected valid phone: ${phone}`);
  }

  // Invalid phones
  for (const phone of ['123456', 'abc-defg', '1'.repeat(21), '1234567' + '-x'.repeat(20)]) {
    const res = validateLeadPayload(makeValidPayload({ phone }));
    assert.equal(res.ok, false, `Expected invalid phone: ${phone}`);
    assert.ok(res.errors.phone);
  }

  // Invalid emails (including CRLF injection BEFORE trim)
  for (const email of [
    'user@localhost',
    'a..b@example.com',
    'a@b.c',
    'a@b@c.com',
    'user@example.com\r\nBcc:evil@example.com',
    'user@example.com\r\n',
    'user name@example.com',
    '.leading@example.com',
  ]) {
    const res = validateLeadPayload(makeValidPayload({ email }));
    assert.equal(res.ok, false, `Expected invalid email: ${JSON.stringify(email)}`);
    assert.ok(res.errors.email);
  }

  // Defaults for omitted leadType and timeline, plus CRLF stripping from name/city
  const normalized = validateLeadPayload(
    makeValidPayload({
      leadType: undefined,
      timeline: '',
      name: '  Alex\r\nMorgan\tJr. ',
      city: 'Dayton\nOH',
      material: 'VINYL',
      notes: 'Line 1\r\nLine 2\u0000Clean',
    }),
  );
  assert.equal(normalized.ok, true);
  assert.equal(normalized.value.leadType, 'residential');
  assert.equal(normalized.value.timeline, 'asap');
  assert.equal(normalized.value.material, 'vinyl');
  assert.equal(normalized.value.name, 'Alex Morgan Jr.');
  assert.equal(normalized.value.city, 'Dayton OH');
  assert.equal(normalized.value.notes, 'Line 1\nLine 2Clean');

  // Invalid enums and lengths
  const invalidEnums = validateLeadPayload(
    makeValidPayload({
      leadType: 'government',
      material: 'bamboo',
      timeline: 'next_decade',
      name: 'A'.repeat(121),
      company: 'C'.repeat(141),
      notes: 'N'.repeat(4001),
    }),
  );
  assert.equal(invalidEnums.ok, false);
  assert.ok(invalidEnums.errors.leadType);
  assert.ok(invalidEnums.errors.material);
  assert.ok(invalidEnums.errors.timeline);
  assert.ok(invalidEnums.errors.name);
  assert.ok(invalidEnums.errors.company);
  assert.ok(invalidEnums.errors.notes);
});

test('validateLeadPayload sanitizes estimator & source allowlist-only without prototype pollution', () => {
  const malicious = JSON.parse(
    JSON.stringify({
      ...makeValidPayload(),
      estimator: {
        feet: 200,
        height: 6,
        walkGates: 1,
        driveGates: 1,
        tearOut: false,
        range: '$7,000 – $9,500',
        extraField: 'drop-me',
        __proto__: { polluted: true },
      },
      source: {
        pageUrl: 'https://uprightfence.com/contact/',
        utm: {
          utm_source: 'google',
          'bad key!': 'ignored',
          __proto__: 'ignored',
          constructor: 'ignored',
          prototype: 'ignored',
        },
        injected: 'drop-me',
      },
    }),
  );

  const res = validateLeadPayload(malicious);
  assert.equal(res.ok, true);
  assert.equal(res.value.estimator.feet, 200);
  assert.equal('extraField' in res.value.estimator, false);
  assert.equal(({}).polluted, undefined);
  assert.deepEqual(res.value.source.utm, { utm_source: 'google' });
  assert.equal('injected' in res.value.source, false);
});

// =============================================================================
// 3. Honeypot & Provider Resolution
// =============================================================================
test('honeypot short-circuits BEFORE validation and provider lookup with ZERO upstream HTTP calls', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  try {
    // Even with invalid/empty fields AND configured provider, honeypot returns 200 UF-IGNORED with 0 calls
    const res1 = await handleQuoteRequest(
      { website: 'https://spam-bot.example' },
      { CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` },
    );
    assert.equal(res1.status, 200);
    assert.deepEqual(res1.body, { ok: true, leadId: 'UF-IGNORED', accepted: true });
    assert.equal(mock.requests.length, 0);

    // Even with unconfigured env, honeypot still returns 200 UF-IGNORED (not 503)
    const res2 = await handleQuoteRequest({ ...makeValidPayload(), website: '  buy-links  ' }, {});
    assert.equal(res2.status, 200);
    assert.equal(res2.body.leadId, 'UF-IGNORED');

    // Whitespace-only website does NOT trigger honeypot
    const res3 = await handleQuoteRequest(
      makeValidPayload({ website: '   \t  ' }),
      { CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` },
    );
    assert.equal(res3.status, 200);
    assert.match(res3.body.leadId, /^UF-\d{8}-[A-F0-9]{4}$/);
    assert.equal(mock.requests.length, 1);
  } finally {
    await mock.close();
  }
});

test('getConfiguredProviders and 503 NOT_CONFIGURED enforce strict allowlist & auto-detection rules', async () => {
  assert.deepEqual(getConfiguredProviders({}), []);

  // Explicit CRM_PROVIDER without its credentials must NOT fall back to other configured providers
  const restricted = getConfiguredProviders({
    CRM_PROVIDER: 'resend',
    FORMSPREE_FORM_ID: 'abc123',
  });
  assert.deepEqual(restricted, []);

  const res503 = await handleQuoteRequest(makeValidPayload(), {
    CRM_PROVIDER: 'resend',
    FORMSPREE_FORM_ID: 'abc123',
  });
  assert.equal(res503.status, 503);
  assert.equal(res503.body.code, 'NOT_CONFIGURED');
  assert.deepEqual(res503.body.fallback, FALLBACK_CONTACT);

  // Case-insensitive, deduplicated, unknown ignored
  const parsed = getConfiguredProviders({
    CRM_PROVIDER: 'RESEND, Formspree , unknown_crm , resend',
    RESEND_API_KEY: 're_test_123',
    FORMSPREE_FORM_ID: 'xyz789',
  });
  assert.deepEqual(parsed, ['resend', 'formspree']);

  // Auto-detect canonical order when CRM_PROVIDER is unset
  const auto = getConfiguredProviders({
    CRM_WEBHOOK_URL: 'https://example.com/hook',
    HCP_API_KEY: 'hcp_key',
    JOBBER_WEBHOOK_URL: 'https://example.com/jobber',
    RESEND_API_KEY: 're_key',
    FORMSPREE_FORM_ID: 'form_id',
  });
  assert.deepEqual(auto, [...KNOWN_PROVIDERS]);
});

// =============================================================================
// 4. Real node:http Mock Upstream Tests for ALL 5 Providers
// =============================================================================
test('Formspree adapter supports FORMSPREE_BASE_URL + FORMSPREE_FORM_ID (with trailing slash) and FORMSPREE_ENDPOINT', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  try {
    const res1 = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'formspree',
      FORMSPREE_BASE_URL: `${mock.baseUrl}/`,
      FORMSPREE_FORM_ID: 'mwpqtest',
    });
    assert.equal(res1.status, 200);
    assert.equal(mock.requests.length, 1);
    const req1 = mock.requests[0];
    assert.equal(req1.method, 'POST');
    assert.equal(req1.url, '/f/mwpqtest');
    assert.equal(req1.headers.accept, 'application/json');
    assert.equal(req1.headers['content-type'], 'application/json');
    assert.equal(req1.json._replyto, 'alex.morgan@example.com');
    assert.match(req1.json._subject, /Upright Fence Residential/);
    assert.equal(req1.json.leadId, res1.body.leadId);
    assert.match(req1.json.estimatorSummary, /180 linear ft/);

    // Explicit FORMSPREE_ENDPOINT takes precedence
    const res2 = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'formspree',
      FORMSPREE_ENDPOINT: `${mock.baseUrl}/custom/intake`,
      FORMSPREE_FORM_ID: 'ignored_id',
    });
    assert.equal(res2.status, 200);
    assert.equal(mock.requests[1].url, '/custom/intake');
  } finally {
    await mock.close();
  }
});

test('Resend adapter sends Bearer auth, defaults, multi-recipient array, and strict HTML escaping BEFORE <br>', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'email_001' }));
  });

  try {
    const xssPayload = makeValidPayload({
      name: `O'Brien <script>alert("xss")</script> & Co`,
      notes: `Line 1: <img src=x onerror=alert(1)>\nLine 2: "quoted" & 'single'`,
    });

    const res1 = await handleQuoteRequest(xssPayload, {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_secret_test_key',
      RESEND_BASE_URL: `${mock.baseUrl}/`,
    });
    assert.equal(res1.status, 200);
    assert.equal(res1.body.providers[0].externalId, 'email_001');

    const req1 = mock.requests[0];
    assert.equal(req1.url, '/emails');
    assert.equal(req1.headers.authorization, 'Bearer re_secret_test_key');
    assert.equal(req1.json.from, 'Upright Fence Website <estimates@uprightfence.com>');
    assert.equal(req1.json.to, 'estimates@uprightfence.com');
    assert.equal(req1.json.reply_to, 'alex.morgan@example.com');
    assert.doesNotMatch(req1.json.html, /<script>/i);
    assert.doesNotMatch(req1.json.html, /<img\s+src=x/i);
    assert.match(req1.json.html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);
    assert.match(req1.json.html, /O&#39;Brien/);
    assert.match(req1.json.html, /&lt;img src=x onerror=alert\(1\)&gt;<br>Line 2:/);
    assert.match(req1.json.text, /Lead ID:/);

    // Multi-recipient comma-separated RESEND_TO_EMAIL
    const res2 = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_secret_test_key',
      RESEND_BASE_URL: mock.baseUrl,
      RESEND_TO_EMAIL: 'estimates@uprightfence.com, owner@uprightfence.com',
    });
    assert.equal(res2.status, 200);
    assert.deepEqual(mock.requests[1].json.to, ['estimates@uprightfence.com', 'owner@uprightfence.com']);
  } finally {
    await mock.close();
  }
});

test('Jobber adapter supports Direct GraphQL (2025-04-16), detects GraphQL errors & userErrors, and supports Webhook bridge', async () => {
  let mode = 'success';
  const mock = await startMockServer((req, res) => {
    if (req.url === '/jobber-webhook') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
      return;
    }

    assert.equal(req.url, '/api/graphql');
    assert.equal(req.headers.authorization, 'Bearer jobber_tok_999');
    assert.equal(req.headers['x-jobber-graphql-version'], '2025-04-16');

    const query = req.json?.query || '';
    if (mode === 'top_level_error') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ errors: [{ message: 'Invalid GraphQL API version' }] }));
      return;
    }

    if (query.includes('clientCreate')) {
      if (mode === 'client_user_error') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: { clientCreate: { client: null, userErrors: [{ message: 'Email invalid', path: ['email'] }] } },
          }),
        );
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: { clientCreate: { client: { id: 'client_42' }, userErrors: [] } },
        }),
      );
      return;
    }

    if (query.includes('requestCreate')) {
      if (mode === 'request_user_error') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: { requestCreate: { request: null, userErrors: [{ message: 'Missing title', path: ['title'] }] } },
          }),
        );
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: { requestCreate: { request: { id: 'req_99' }, userErrors: [] } },
        }),
      );
      return;
    }

    res.writeHead(400);
    res.end();
  });

  try {
    // 1. Direct GraphQL happy path (and precedence over JOBBER_WEBHOOK_URL)
    const okRes = await handleQuoteRequest(makeValidPayload({ company: 'Dayton Logistics' }), {
      CRM_PROVIDER: 'jobber',
      JOBBER_ACCESS_TOKEN: 'jobber_tok_999',
      JOBBER_GRAPHQL_URL: `${mock.baseUrl}/api/graphql`,
      JOBBER_WEBHOOK_URL: `${mock.baseUrl}/jobber-webhook`,
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.providers[0].mode, 'graphql');
    assert.equal(okRes.body.providers[0].externalId, 'req_99');
    assert.equal(mock.requests.length, 2);
    assert.equal(mock.requests[0].json.variables.input.firstName, 'Alex');
    assert.equal(mock.requests[0].json.variables.input.lastName, 'Morgan');
    assert.equal(mock.requests[0].json.variables.input.companyName, 'Dayton Logistics');
    assert.equal(mock.requests[1].json.variables.input.clientId, 'client_42');

    // 2. Top-level GraphQL error on HTTP 200
    mode = 'top_level_error';
    const errTop = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'jobber',
      JOBBER_ACCESS_TOKEN: 'jobber_tok_999',
      JOBBER_GRAPHQL_URL: `${mock.baseUrl}/api/graphql`,
    });
    assert.equal(errTop.status, 502);
    assert.match(errTop.body.providers[0].error, /Invalid GraphQL API version/);

    // 3. clientCreate userErrors on HTTP 200
    mode = 'client_user_error';
    const errClient = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'jobber',
      JOBBER_ACCESS_TOKEN: 'jobber_tok_999',
      JOBBER_GRAPHQL_URL: `${mock.baseUrl}/api/graphql`,
    });
    assert.equal(errClient.status, 502);
    assert.equal(errClient.body.providers[0].status, 422);

    // 4. requestCreate userErrors on HTTP 200
    mode = 'request_user_error';
    const errReq = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'jobber',
      JOBBER_ACCESS_TOKEN: 'jobber_tok_999',
      JOBBER_GRAPHQL_URL: `${mock.baseUrl}/api/graphql`,
    });
    assert.equal(errReq.status, 502);
    assert.equal(errReq.body.providers[0].status, 422);

    // 5. Webhook bridge mode when JOBBER_ACCESS_TOKEN is unset
    mock.requests.length = 0;
    const whRes = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'jobber',
      JOBBER_WEBHOOK_URL: `${mock.baseUrl}/jobber-webhook`,
      JOBBER_WEBHOOK_SECRET: 'jobber_wh_secret',
    });
    assert.equal(whRes.status, 200);
    assert.equal(whRes.body.providers[0].mode, 'webhook');
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0].headers['x-webhook-secret'], 'jobber_wh_secret');
    assert.equal(mock.requests[0].json.event, 'jobber.request.created');
  } finally {
    await mock.close();
  }
});

test('Housecall Pro adapter uses Authorization: Token with NO /v1 prefix and supports Webhook bridge', async () => {
  const mock = await startMockServer((req, res) => {
    if (req.url.startsWith('/v1/')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Housecall Pro API does not use /v1 prefix' }));
      return;
    }

    if (req.url === '/hcp-webhook') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    assert.equal(req.headers.authorization, 'Token hcp_live_key_123');

    if (req.url === '/customers') {
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'cus_555' }));
      return;
    }

    if (req.url === '/leads') {
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'lead_777' }));
      return;
    }

    res.writeHead(404);
    res.end();
  });

  try {
    // 1. Direct REST mode (takes precedence over HCP_WEBHOOK_URL)
    const restRes = await handleQuoteRequest(makeValidPayload({ leadType: 'commercial', company: 'Miami Valley Logistics', material: 'commercial' }), {
      CRM_PROVIDER: 'housecallpro',
      HCP_API_KEY: 'hcp_live_key_123',
      HCP_BASE_URL: `${mock.baseUrl}/`,
      HCP_WEBHOOK_URL: `${mock.baseUrl}/hcp-webhook`,
    });
    assert.equal(restRes.status, 200);
    assert.equal(restRes.body.providers[0].mode, 'rest');
    assert.equal(restRes.body.providers[0].externalId, 'lead_777');
    assert.equal(mock.requests.length, 2);
    assert.equal(mock.requests[0].url, '/customers');
    assert.equal(mock.requests[0].json.company, 'Miami Valley Logistics');
    assert.equal(mock.requests[1].url, '/leads');
    assert.equal(mock.requests[1].json.customer_id, 'cus_555');

    // 2. Webhook bridge mode
    mock.requests.length = 0;
    const whRes = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'housecallpro',
      HCP_WEBHOOK_URL: `${mock.baseUrl}/hcp-webhook`,
      HCP_WEBHOOK_SECRET: 'hcp_wh_sec',
    });
    assert.equal(whRes.status, 200);
    assert.equal(whRes.body.providers[0].mode, 'webhook');
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0].headers['x-webhook-secret'], 'hcp_wh_sec');
    assert.equal(mock.requests[0].json.event, 'housecallpro.lead.created');
  } finally {
    await mock.close();
  }
});

test('Generic Webhook adapter sends structured envelope and conditionally includes X-Webhook-Secret', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  try {
    // With secret
    const res1 = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'webhook',
      CRM_WEBHOOK_URL: `${mock.baseUrl}/lead-hook`,
      CRM_WEBHOOK_SECRET: 'top-secret-42',
    });
    assert.equal(res1.status, 200);
    assert.equal(mock.requests[0].headers['x-webhook-secret'], 'top-secret-42');
    assert.equal(mock.requests[0].json.event, 'lead.created');
    assert.equal(mock.requests[0].json.business, 'Upright Fence LLC');
    assert.equal(mock.requests[0].json.leadId, res1.body.leadId);

    // Without secret
    const res2 = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'webhook',
      CRM_WEBHOOK_URL: `${mock.baseUrl}/lead-hook`,
    });
    assert.equal(res2.status, 200);
    assert.equal('x-webhook-secret' in mock.requests[1].headers, false);
  } finally {
    await mock.close();
  }
});

// =============================================================================
// 5. Concurrent Fan-Out Resilience, Secret Redaction & Timeout Abort
// =============================================================================
test('concurrent fan-out returns 200 on partial failure, 502 on total failure, redacts secrets, and enforces timeoutMs', async () => {
  const failingMock = await startMockServer((_req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Failed using secret re_super_secret_token' }));
  });
  const okMock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  const slowTimers = [];
  const slowMock = await startMockServer((_req, res) => {
    const t = setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200);
        res.end('{}');
      }
    }, 2000);
    t.unref();
    slowTimers.push(t);
  });

  try {
    // Partial failure: resend fails (500), webhook succeeds (200) -> overall 200
    const partial = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'resend,webhook',
      RESEND_API_KEY: 're_super_secret_token',
      RESEND_BASE_URL: failingMock.baseUrl,
      CRM_WEBHOOK_URL: `${okMock.baseUrl}/hook`,
    });
    assert.equal(partial.status, 200);
    assert.equal(partial.body.ok, true);
    assert.equal(partial.body.providers.length, 2);
    assert.equal(partial.body.providers[0].ok, false);
    assert.equal(partial.body.providers[0].status, 500);
    assert.doesNotMatch(partial.body.providers[0].error, /re_super_secret_token/);
    assert.match(partial.body.providers[0].error, /\[REDACTED\]/);
    assert.equal(partial.body.providers[1].ok, true);

    // Total failure -> 502 UPSTREAM_ERROR
    const allFail = await handleQuoteRequest(makeValidPayload(), {
      CRM_PROVIDER: 'resend',
      RESEND_API_KEY: 're_super_secret_token',
      RESEND_BASE_URL: failingMock.baseUrl,
    });
    assert.equal(allFail.status, 502);
    assert.equal(allFail.body.code, 'UPSTREAM_ERROR');
    assert.deepEqual(allFail.body.fallback, FALLBACK_CONTACT);
    assert.match(allFail.body.leadId, /^UF-\d{8}-[A-F0-9]{4}$/);

    // Timeout abort -> 502 quickly without hanging
    const startedAt = Date.now();
    const timedOut = await handleQuoteRequest(
      makeValidPayload(),
      { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: `${slowMock.baseUrl}/slow` },
      { timeoutMs: 120 },
    );
    const elapsedMs = Date.now() - startedAt;
    assert.equal(timedOut.status, 502);
    assert.equal(timedOut.body.providers[0].ok, false);
    assert.ok(elapsedMs < 1500, `Expected fast timeout abort, got ${elapsedMs}ms`);
  } finally {
    for (const t of slowTimers) clearTimeout(t);
    await Promise.all([failingMock.close(), okMock.close(), slowMock.close()]);
  }
});

// =============================================================================
// 6. All 3 Serverless Entrypoints (Vercel, Netlify v1+v2, Cloudflare Pages)
// =============================================================================
test('Vercel api/quote.js handles OPTIONS, GET health, POST (object/string/Buffer/stream), 400, 413, 405', async () => {
  assert.equal(vercelDefault, vercelHandler);

  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  const env = { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` };

  try {
    // OPTIONS -> 204
    const resOpt = makeMockVercelRes();
    await vercelHandler({ method: 'OPTIONS', env }, resOpt);
    assert.equal(resOpt.statusCode, 204);

    // GET -> 200 health
    const resGet = makeMockVercelRes();
    await vercelHandler({ method: 'GET', env }, resGet);
    assert.equal(resGet.statusCode, 200);
    assert.deepEqual(JSON.parse(resGet.body).configuredProviders, ['webhook']);

    // DELETE -> 405
    const resDel = makeMockVercelRes();
    await vercelHandler({ method: 'DELETE', env }, resDel);
    assert.equal(resDel.statusCode, 405);
    assert.equal(resDel.headers.allow, 'GET, POST, OPTIONS');

    // POST parsed object
    const resObj = makeMockVercelRes();
    await vercelHandler({ method: 'POST', body: makeValidPayload(), env }, resObj);
    assert.equal(resObj.statusCode, 200);

    // POST string body
    const resStr = makeMockVercelRes();
    await vercelHandler({ method: 'POST', body: JSON.stringify(makeValidPayload()), env }, resStr);
    assert.equal(resStr.statusCode, 200);

    // POST Buffer body
    const resBuf = makeMockVercelRes();
    await vercelHandler({ method: 'POST', body: Buffer.from(JSON.stringify(makeValidPayload()), 'utf8'), env }, resBuf);
    assert.equal(resBuf.statusCode, 200);

    // POST raw readable stream
    const streamReq = Readable.from([Buffer.from(JSON.stringify(makeValidPayload()), 'utf8')]);
    streamReq.method = 'POST';
    streamReq.headers = {};
    streamReq.env = env;
    const resStream = makeMockVercelRes();
    await vercelHandler(streamReq, resStream);
    assert.equal(resStream.statusCode, 200);

    // POST invalid JSON -> 400 INVALID_JSON
    const resBad = makeMockVercelRes();
    await vercelHandler({ method: 'POST', body: '{invalid json', env }, resBad);
    assert.equal(resBad.statusCode, 400);
    assert.equal(JSON.parse(resBad.body).code, 'INVALID_JSON');

    // POST >64KB -> 413 PAYLOAD_TOO_LARGE
    const resBig = makeMockVercelRes();
    await vercelHandler({ method: 'POST', body: JSON.stringify({ notes: 'x'.repeat(70_000) }), env }, resBig);
    assert.equal(resBig.statusCode, 413);
    assert.equal(JSON.parse(resBig.body).code, 'PAYLOAD_TOO_LARGE');
  } finally {
    await mock.close();
  }
});

test('Netlify netlify/functions/quote.js supports BOTH v2 (Fetch API) and v1 (Lambda + base64)', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  const env = { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` };

  try {
    // --- v2 ---
    const optV2 = await netlifyV2(new Request('https://uprightfence.com/.netlify/functions/quote', { method: 'OPTIONS' }), { env });
    assert.equal(optV2.status, 204);

    const getV2 = await netlifyV2(new Request('https://uprightfence.com/.netlify/functions/quote', { method: 'GET' }), { env });
    assert.equal(getV2.status, 200);
    assert.deepEqual((await getV2.json()).configuredProviders, ['webhook']);

    const putV2 = await netlifyV2(new Request('https://uprightfence.com/.netlify/functions/quote', { method: 'PUT' }), { env });
    assert.equal(putV2.status, 405);

    const postV2 = await netlifyV2(
      new Request('https://uprightfence.com/.netlify/functions/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload()),
      }),
      { env },
    );
    assert.equal(postV2.status, 200);

    const badV2 = await netlifyV2(
      new Request('https://uprightfence.com/.netlify/functions/quote', { method: 'POST', body: 'not-json' }),
      { env },
    );
    assert.equal(badV2.status, 400);

    const bigV2 = await netlifyV2(
      new Request('https://uprightfence.com/.netlify/functions/quote', {
        method: 'POST',
        body: JSON.stringify({ notes: 'a'.repeat(70_000) }),
      }),
      { env },
    );
    assert.equal(bigV2.status, 413);

    // --- v1 ---
    const optV1 = await netlifyV1({ httpMethod: 'OPTIONS' }, { env });
    assert.equal(optV1.statusCode, 204);

    const getV1 = await netlifyV1({ httpMethod: 'GET' }, { env });
    assert.equal(getV1.statusCode, 200);
    assert.deepEqual(JSON.parse(getV1.body).configuredProviders, ['webhook']);

    const delV1 = await netlifyV1({ httpMethod: 'DELETE' }, { env });
    assert.equal(delV1.statusCode, 405);

    const postV1 = await netlifyV1(
      { httpMethod: 'POST', body: JSON.stringify(makeValidPayload()), isBase64Encoded: false },
      { env },
    );
    assert.equal(postV1.statusCode, 200);

    const b64Body = Buffer.from(JSON.stringify(makeValidPayload()), 'utf8').toString('base64');
    const postB64 = await netlifyV1({ httpMethod: 'POST', body: b64Body, isBase64Encoded: true }, { env });
    assert.equal(postB64.statusCode, 200);

    const badV1 = await netlifyV1({ httpMethod: 'POST', body: '{bad' }, { env });
    assert.equal(badV1.statusCode, 400);

    const bigV1 = await netlifyV1(
      { httpMethod: 'POST', body: JSON.stringify({ notes: 'b'.repeat(70_000) }) },
      { env },
    );
    assert.equal(bigV1.statusCode, 413);
  } finally {
    await mock.close();
  }
});

test('Cloudflare Pages functions/api/quote.js handles OPTIONS, GET, POST, 400, 413, and 405 fallback', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  const env = { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` };

  try {
    const opt = await cfOnRequestOptions({ env });
    assert.equal(opt.status, 204);

    const get = await cfOnRequestGet({ env });
    assert.equal(get.status, 200);
    assert.deepEqual((await get.json()).configuredProviders, ['webhook']);

    const post = await cfOnRequestPost({
      env,
      request: new Request('https://uprightfence.com/api/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload()),
      }),
    });
    assert.equal(post.status, 200);

    const bad = await cfOnRequestPost({
      env,
      request: new Request('https://uprightfence.com/api/quote', { method: 'POST', body: '{broken' }),
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).code, 'INVALID_JSON');

    const big = await cfOnRequestPost({
      env,
      request: new Request('https://uprightfence.com/api/quote', {
        method: 'POST',
        body: JSON.stringify({ notes: 'z'.repeat(70_000) }),
      }),
    });
    assert.equal(big.status, 413);

    const fallback = await cfOnRequest({ env });
    assert.equal(fallback.status, 405);
    assert.equal(fallback.headers.get('allow'), 'GET, POST, OPTIONS');
  } finally {
    await mock.close();
  }
});

// =============================================================================
// 7. server/dev-server.mjs Full-Stack HTTP, Static Routing & Raw-Socket Security
// =============================================================================
test('dev-server.mjs serves API routes, static files, clean directory redirects, 404.html, and blocks path traversal/secrets', async () => {
  const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'uf-devserver-'));
  const siteRoot = path.join(tmpBase, 'site');
  const outsideFile = path.join(tmpBase, 'outside-secret.txt');

  await fs.mkdir(path.join(siteRoot, 'residential'), { recursive: true });
  await fs.mkdir(path.join(siteRoot, 'assets'), { recursive: true });
  await fs.mkdir(path.join(siteRoot, 'lib'), { recursive: true });
  await fs.writeFile(path.join(siteRoot, 'index.html'), '<!doctype html><h1>Home</h1>');
  await fs.writeFile(path.join(siteRoot, 'residential', 'index.html'), '<!doctype html><h1>Residential</h1>');
  await fs.writeFile(path.join(siteRoot, 'assets', 'test.css'), 'body { color: #1e293b; }');
  await fs.writeFile(path.join(siteRoot, '404.html'), '<!doctype html><h1>Custom 404</h1>');
  await fs.writeFile(path.join(siteRoot, '.env'), 'RESEND_API_KEY=do_not_expose\n');
  await fs.writeFile(path.join(siteRoot, 'lib', 'secret.mjs'), 'export const x = 1;\n');
  await fs.writeFile(outsideFile, 'OUTSIDE_SECRET_CONTENT');
  await fs.symlink(outsideFile, path.join(siteRoot, 'escaped.txt'));

  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  const server = createServer({
    rootDir: siteRoot,
    env: { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // API: GET /api/health
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), {
      ok: true,
      service: 'uprightfence-quote-api',
      configuredProviders: ['webhook'],
    });

    // API: HEAD /api/health
    const healthHead = await fetch(`${base}/api/health`, { method: 'HEAD' });
    assert.equal(healthHead.status, 200);
    assert.equal(await healthHead.text(), '');

    // API: OPTIONS /api/quote
    const quoteOpt = await fetch(`${base}/api/quote`, { method: 'OPTIONS' });
    assert.equal(quoteOpt.status, 204);

    // API: GET /api/quote -> 405
    const quoteGet = await fetch(`${base}/api/quote`);
    assert.equal(quoteGet.status, 405);

    // API: unknown /api/nope -> 404 JSON
    const api404 = await fetch(`${base}/api/nope`);
    assert.equal(api404.status, 404);
    assert.equal((await api404.json()).code, 'NOT_FOUND');

    // API: POST /api/quote invalid JSON -> 400
    const badJson = await fetch(`${base}/api/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).code, 'INVALID_JSON');

    // API: POST /api/quote oversized -> 413
    const bigBody = await fetch(`${base}/api/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'q'.repeat(70_000) }),
    });
    assert.equal(bigBody.status, 413);
    assert.equal((await bigBody.json()).code, 'PAYLOAD_TOO_LARGE');

    // API: POST /api/quote end-to-end delivery -> 200
    const quoteOk = await fetch(`${base}/api/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload()),
    });
    assert.equal(quoteOk.status, 200);
    assert.equal(mock.requests.length, 1);

    // Static: GET /
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type') || '', /text\/html/);
    assert.match(await home.text(), /<h1>Home<\/h1>/);

    // Static: CSS MIME type & HEAD
    const css = await fetch(`${base}/assets/test.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type') || '', /text\/css/);
    const cssHead = await fetch(`${base}/assets/test.css`, { method: 'HEAD' });
    assert.equal(cssHead.status, 200);
    assert.equal(await cssHead.text(), '');
    assert.ok(Number(cssHead.headers.get('content-length')) > 0);

    // Clean directory redirect: /residential?material=cedar -> 301 /residential/?material=cedar
    const redir = await fetch(`${base}/residential?material=cedar`, { redirect: 'manual' });
    assert.equal(redir.status, 301);
    assert.equal(redir.headers.get('location'), '/residential/?material=cedar');

    // Trailing-slash directory serves index.html with 200
    const resDir = await fetch(`${base}/residential/`);
    assert.equal(resDir.status, 200);
    assert.match(await resDir.text(), /<h1>Residential<\/h1>/);

    // 404.html served with status 404
    const missing = await fetch(`${base}/does-not-exist/`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /Custom 404/);

    // Dotfile, internal source dir, and symlink escape -> 403
    assert.equal((await fetch(`${base}/.env`)).status, 403);
    assert.equal((await fetch(`${base}/lib/secret.mjs`)).status, 403);
    assert.equal((await fetch(`${base}/escaped.txt`)).status, 403);

    // Raw TCP socket path traversal & malformed encoding checks
    const rawTraversal1 = await sendRawHttp(port, 'GET /../../etc/passwd HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
    assert.equal(rawTraversal1.status, 403);

    const rawTraversal2 = await sendRawHttp(port, 'GET /%2e%2e/%2e%2e/etc/passwd HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
    assert.equal(rawTraversal2.status, 403);

    const rawDoubleEncoded = await sendRawHttp(port, 'GET /%252e%252e/etc/passwd HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
    assert.equal(rawDoubleEncoded.status, 403);

    const rawNullByte = await sendRawHttp(port, 'GET /index.html%00.txt HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
    assert.equal(rawNullByte.status, 400);

    const rawMalformedPct = await sendRawHttp(port, 'GET /%ZZ HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
    assert.equal(rawMalformedPct.status, 400);

    // Fallback 404 when 404.html is absent
    await fs.unlink(path.join(siteRoot, '404.html'));
    const fallback404 = await fetch(`${base}/still-missing`);
    assert.equal(fallback404.status, 404);
    assert.match(await fallback404.text(), /404 Not Found/);
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
    await mock.close();
    await fs.rm(tmpBase, { recursive: true, force: true });
  }
});

test('dev-server.mjs CLI entrypoint honors PORT=0, prints bound URL, serves /api/health, and exits cleanly on SIGTERM', async () => {
  const child = spawn(process.execPath, [path.join(REPO_ROOT, 'server/dev-server.mjs')], {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      HOST: '127.0.0.1',
      PORT: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const boundUrl = await new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for dev-server startup. stdout=${stdout} stderr=${stderr}`));
      }, 5000);
      timer.unref();

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
        const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(stdout);
        if (match) {
          clearTimeout(timer);
          resolve(match[0]);
        }
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`dev-server exited early with code ${code}. stderr=${stderr}`));
      });
    });

    const health = await fetch(`${boundUrl}/api/health`);
    assert.equal(health.status, 200);
    const data = await health.json();
    assert.equal(data.ok, true);
    assert.deepEqual(data.configuredProviders, []);

    const exitCode = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for SIGTERM shutdown')), 5000);
      timer.unref();
      child.once('exit', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      child.kill('SIGTERM');
    });
    assert.equal(exitCode, 0);
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGKILL');
    }
  }
});

// =============================================================================
// 8. Iteration 2 Regression Tests (Serverless Body Errors, Symlinks, Redirects,
//    PORT Whitespace, Hostless Provider Base URLs & Null Options Guard)
// =============================================================================
test('Vercel api/quote.js returns 400 INVALID_JSON with CORS headers on throwing req.body getter and stream error', async () => {
  const env = { CORS_ALLOWED_ORIGIN: 'https://uprightfence.com' };

  // Simulates @vercel/node lazy req.body getter throwing on malformed application/json
  const getterReq = {
    method: 'POST',
    env,
    get body() {
      throw new SyntaxError('Invalid JSON');
    },
  };
  const getterRes = makeMockVercelRes();
  await vercelHandler(getterReq, getterRes);
  assert.equal(getterRes.statusCode, 400);
  assert.equal(JSON.parse(getterRes.body).code, 'INVALID_JSON');
  assert.equal(getterRes.headers['access-control-allow-origin'], 'https://uprightfence.com');
  assert.equal(getterRes.headers['cache-control'], 'no-store');

  // Simulates raw request stream emitting 'error' before 'end'
  const errStream = new EventEmitter();
  errStream.method = 'POST';
  errStream.headers = {};
  errStream.env = env;
  const streamRes = makeMockVercelRes();
  const pending = vercelHandler(errStream, streamRes);
  errStream.emit('error', new Error('Client connection reset'));
  await pending;
  assert.equal(streamRes.statusCode, 400);
  assert.equal(JSON.parse(streamRes.body).code, 'INVALID_JSON');
  assert.equal(streamRes.headers['access-control-allow-origin'], 'https://uprightfence.com');
});

test('Netlify v2 netlify/functions/quote.js returns 400 INVALID_JSON with CORS headers when request.text() rejects', async () => {
  const env = { CORS_ALLOWED_ORIGIN: 'https://uprightfence.com' };
  const brokenRequest = {
    method: 'POST',
    headers: new Headers({ 'content-type': 'application/json' }),
    async text() {
      throw new Error('Aborted body stream');
    },
  };

  const res = await netlifyV2(brokenRequest, { env });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://uprightfence.com');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.code, 'INVALID_JSON');
});

test('dev-server.mjs blocks internal secret symlinks, external dir redirect oracles, encodes Location, and parses PORT safely', async () => {
  const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'uf-devserver-sec-'));
  const siteRoot = path.join(tmpBase, 'site');
  const outsideDir = path.join(tmpBase, 'outside-site');

  await fs.mkdir(path.join(siteRoot, 'lib'), { recursive: true });
  await fs.mkdir(path.join(siteRoot, 'café'), { recursive: true });
  await fs.mkdir(path.join(siteRoot, 'tricky-dir'), { recursive: true });
  await fs.mkdir(outsideDir, { recursive: true });

  await fs.writeFile(path.join(siteRoot, '.env'), 'RESEND_API_KEY=internal_secret_value\n');
  await fs.writeFile(path.join(siteRoot, 'package.json'), '{"name":"internal-pkg"}\n');
  await fs.writeFile(path.join(siteRoot, 'lib', 'index.html'), '<h1>Internal Lib</h1>');
  await fs.writeFile(path.join(siteRoot, 'café', 'index.html'), '<h1>Cafe Page</h1>');
  await fs.writeFile(path.join(outsideDir, 'index.html'), '<h1>Outside Site</h1>');

  // Internal symlinks targeting dotfiles & BLOCKED_TOP_LEVEL
  await fs.symlink(path.join(siteRoot, '.env'), path.join(siteRoot, 'public-link-to-env.txt'));
  await fs.symlink(path.join(siteRoot, 'package.json'), path.join(siteRoot, 'public-link-to-pkg.json'));
  await fs.symlink(path.join(siteRoot, '.env'), path.join(siteRoot, 'tricky-dir', 'index.html'));
  await fs.symlink(path.join(siteRoot, 'lib'), path.join(siteRoot, 'link-internal-lib'));
  await fs.symlink(outsideDir, path.join(siteRoot, 'link-outside-dir'));
  await fs.symlink(path.join(siteRoot, '.env'), path.join(siteRoot, '404.html'));

  const server = createServer({ rootDir: siteRoot, env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Internal symlinks to .env and package.json must return 403
    const envLink = await fetch(`${base}/public-link-to-env.txt`);
    assert.equal(envLink.status, 403);
    assert.doesNotMatch(await envLink.text(), /internal_secret_value/);

    const pkgLink = await fetch(`${base}/public-link-to-pkg.json`);
    assert.equal(pkgLink.status, 403);
    assert.doesNotMatch(await pkgLink.text(), /internal-pkg/);

    // Symlinked external directory requested WITHOUT trailing slash must return 403 (NOT 301 oracle)
    const outsideDirNoSlash = await fetch(`${base}/link-outside-dir`, { redirect: 'manual' });
    assert.equal(outsideDirNoSlash.status, 403);
    assert.equal(outsideDirNoSlash.headers.get('location'), null);

    // Symlinked internal blocked directory requested WITHOUT trailing slash must return 403 (NOT 301)
    const internalLibNoSlash = await fetch(`${base}/link-internal-lib`, { redirect: 'manual' });
    assert.equal(internalLibNoSlash.status, 403);
    assert.equal(internalLibNoSlash.headers.get('location'), null);

    // Directory whose index.html is a symlink to .env must return 403 (both without and with trailing slash)
    const trickyNoSlash = await fetch(`${base}/tricky-dir`, { redirect: 'manual' });
    assert.equal(trickyNoSlash.status, 403);
    const trickyWithSlash = await fetch(`${base}/tricky-dir/`);
    assert.equal(trickyWithSlash.status, 403);

    // 404.html symlinked to .env must NOT leak .env contents
    const notFoundRes = await fetch(`${base}/nonexistent-route`);
    assert.equal(notFoundRes.status, 404);
    const notFoundText = await notFoundRes.text();
    assert.doesNotMatch(notFoundText, /internal_secret_value/);
    assert.match(notFoundText, /404 Not Found/);

    // Non-ASCII directory redirect Location must be percent-encoded ASCII
    const rawCafeRedir = await sendRawHttp(
      port,
      'GET /caf%C3%A9?ref=test HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n',
    );
    assert.equal(rawCafeRedir.status, 301);
    assert.match(rawCafeRedir.raw, /\r\nLocation: \/caf%C3%A9\/\?ref=test\r\n/i);

    // Whitespace-only PORT falls back to default 4173 while PORT="0" preserves ephemeral port
    assert.equal(parsePort('   '), 4173);
    assert.equal(parsePort('\t\n '), 4173);
    assert.equal(parsePort(''), 4173);
    assert.equal(parsePort(undefined), 4173);
    assert.equal(parsePort('0'), 0);
    assert.equal(parsePort(' 0 '), 0);
    assert.equal(parsePort('8080'), 8080);
    assert.equal(parsePort('-1'), 4173);
    assert.equal(parsePort('70000'), 4173);
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
    await fs.rm(tmpBase, { recursive: true, force: true });
  }
});

test('Provider adapters reject hostless *_BASE_URL (http:// and https://) with 502 UPSTREAM_ERROR without calling fetch', async () => {
  let fetchCalls = 0;
  const spyFetch = async () => {
    fetchCalls += 1;
    throw new Error('fetch must not be called for hostless base URL');
  };

  const cases = [
    { CRM_PROVIDER: 'formspree', FORMSPREE_FORM_ID: 'abc123', FORMSPREE_BASE_URL: 'http://' },
    { CRM_PROVIDER: 'formspree', FORMSPREE_FORM_ID: 'abc123', FORMSPREE_BASE_URL: 'https://' },
    { CRM_PROVIDER: 'resend', RESEND_API_KEY: 're_test_key', RESEND_BASE_URL: 'http://' },
    { CRM_PROVIDER: 'resend', RESEND_API_KEY: 're_test_key', RESEND_BASE_URL: 'https://' },
    { CRM_PROVIDER: 'housecallpro', HCP_API_KEY: 'hcp_test_key', HCP_BASE_URL: 'http://' },
    { CRM_PROVIDER: 'housecallpro', HCP_API_KEY: 'hcp_test_key', HCP_BASE_URL: 'https://' },
  ];

  for (const env of cases) {
    const res = await handleQuoteRequest(makeValidPayload(), env, { fetch: spyFetch });
    assert.equal(res.status, 502, `Expected 502 for ${JSON.stringify(env)}`);
    assert.equal(res.body.code, 'UPSTREAM_ERROR');
    assert.equal(res.body.providers[0].ok, false);
    assert.match(res.body.providers[0].error, /Invalid .* URL\./);
  }
  assert.equal(fetchCalls, 0);
});

test('handleQuoteRequest safely accepts null as 3rd options argument without throwing TypeError', async () => {
  const mock = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  try {
    const res = await handleQuoteRequest(
      makeValidPayload(),
      { CRM_PROVIDER: 'webhook', CRM_WEBHOOK_URL: `${mock.baseUrl}/hook` },
      null,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(mock.requests.length, 1);
  } finally {
    await mock.close();
  }
});
