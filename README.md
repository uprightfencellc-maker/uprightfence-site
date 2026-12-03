# Upright Fence LLC — Website & CRM Lead Capture Platform

Production-ready, zero-dependency, static-first **41-page Hub-and-Spoke website** (`+ 404.html`, `sitemap.xml`, and `robots.txt`) for **Upright Fence LLC** (Dayton, Ohio), paired with a portable multi-provider serverless CRM lead capture pipeline.

> **Site Owner (Mathew J. Gregg):** Looking to update warranty language, per-linear-foot pricing, real Dayton job photos, Google reviews, business hours, or CRM credentials? Start with the step-by-step **[Owner Customization Guide (`CUSTOMIZATION.md`)](./CUSTOMIZATION.md)**.

---

## Architecture Overview

- **Zero npm Dependencies:** Built with Node.js 22 native ESM (`scripts/build.mjs`, `scripts/verify.mjs`, `lib/quote-handler.mjs`, `server/dev-server.mjs`) and Python 3.12 (`scripts/optimize-assets.py` via Pillow).
- **Single-Source Owner Data (`src/data/*.json`):** Business facts, warranty terms, per-linear-foot pricing, 21 Miami Valley cities, portfolio items (with optional Before/After case studies & linked reviews), verified reviews, FAQs, and public client CRM settings live in 7 JSON files compiled into static HTML and `assets/js/site-data.js`.
- **Portable Relative Routing (`basePath`):** Every internal link, stylesheet, script, and image uses depth-relative paths (`./`, `../`, `../../`), allowing the exact same build to run cleanly at both custom domain root (`https://uprightfence.com/`) and GitHub Pages project subpaths (`https://uprightfencellc-maker.github.io/uprightfence-site/`), while canonical tags, Open Graph metadata, JSON-LD, and `sitemap.xml` always emit absolute `https://uprightfence.com/...` URLs.
- **41 Indexable Pages + Branded `404.html` (42 HTML Routes):**
  - **Core & GoDaddy 1:1 Legacy-Parity Pages (8):** `/`, `/residential/`, `/commercial/`, `/gallery/`, `/about/`, `/contact/`, `/financing/`, `/privacy-policy/`
  - **Material & Commercial Subpages (7):** `/fences/wood-cedar/`, `/fences/vinyl/`, `/fences/aluminum-pool/`, `/fences/chain-link/`, `/commercial/automatic-gates/`, `/commercial/security-perimeter/`, `/commercial/dumpster-enclosures/`
  - **Interactive Tools & Guides (4):** `/tools/fence-estimator/` (with lazy-loaded satellite yard-drawing measurement tool), `/tools/permit-checker/`, `/tools/dayton-fence-cost-guide/`, `/tools/faq-material-comparison/`
  - **Service Areas Hub + 21 Miami Valley City SEO Pages (22):** `/service-areas/` plus Dayton, Kettering, Beavercreek, Centerville, Oakwood, Huber Heights, Vandalia, Englewood, Bellbrook, Springboro, Springfield, Miamisburg, West Carrollton, Trotwood, Brookville, Clayton, Tipp City, Troy, Fairborn, Xenia, and New Carlisle (`/service-areas/<city>-oh/`)
  - **Error Page (1, excluded from `sitemap.xml`):** `/404.html`
- **Multi-Provider Lead Pipeline:** Portable serverless adapters for **Cloudflare Pages** (`functions/api/quote.js`, `functions/api/quote-photo.js`, `functions/api/cms-auth.js`, `functions/api/cms-callback.js`), **Vercel** (`api/quote.js`), and **Netlify** (`netlify/functions/quote.js`), plus a full-stack local dev server (`server/dev-server.mjs`) and honest static fallback (`mailto:` / `tel:9378024080` or direct Formspree).

---

## One-Click Deployment

### Deploy with Vercel (Recommended — Full Static + Serverless CRM API)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fuprightfencellc-maker%2Fuprightfence-site&project-name=uprightfence-site&repository-name=uprightfence-site&env=CRM_PROVIDER&envDescription=Comma-separated%20CRM%20providers%20%28formspree%2C%20resend%2C%20jobber%2C%20housecallpro%2C%20webhook%29.%20Add%20provider%20credentials%20in%20Project%20Settings.&envLink=https%3A%2F%2Fgithub.com%2Fuprightfencellc-maker%2Fuprightfence-site%2Fblob%2Fmain%2F.env.example)

- Configured via [`vercel.json`](./vercel.json) (`buildCommand: "npm run build && npm run verify"`, `cleanUrls: true`, Node.js 22 detected automatically from `package.json` `engines.node`).
- Serves `POST /api/quote`, `GET /api/quote`, and `GET /api/health` (rewritten to `/api/quote`) via [`api/quote.js`](./api/quote.js) with `lib/**` bundled and a 15-second max duration.
- After cloning, open **Project Settings → Environment Variables** in Vercel to add the API key(s) or webhook URL(s) for the CRM provider(s) you entered in `CRM_PROVIDER` (see the [Backend & CRM Configuration Matrix](#backend--crm-configuration-matrix) below).

### Deploy to Netlify (Full Static + Serverless CRM API)

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/uprightfencellc-maker/uprightfence-site)

- Configured via [`netlify.toml`](./netlify.toml) (`publish = "."`, `command = "npm run build && npm run verify"`, `NODE_VERSION = "22"`, `esbuild` function bundler in `netlify/functions`).
- Automatically maps `/api/quote` and `/api/health` to `/.netlify/functions/quote` (`status = 200`, `force = true`), blocks direct HTTP reads of internal source directories and repo config files (`/src/*`, `/lib/*`, `/server/*`, `/scripts/*`, `/tests/*`, `/functions/*`, `/netlify/*`, `/.github/*`, `/api/quote.js`, `/package.json`, `/package-lock.json`, `/.env`, `/.env.example`, `/.env.local`, `/.env.production`, `/.gitignore`, `/vercel.json`, `/netlify.toml`), applies legacy 301 redirects, and serves `/404.html` for unmatched paths.
- Configure your CRM environment variables under **Site Configuration → Environment Variables**.

### Cloudflare Pages (Primary Recommended Stack — Full Static + Pages Functions + R2 + Turnstile)

> **Step-by-Step Go-Live Guide:** Follow **[`LAUNCH.md`](./LAUNCH.md)** for the complete click-by-click Cloudflare Pages, DNS, Email Routing (`estimates@uprightfence.com`), Resend SPF/DKIM/DMARC, R2 bucket, GitHub OAuth CMS, Turnstile, and post-launch QA checklist.

1. In the Cloudflare Dashboard, go to **Workers & Pages → Create → Pages → Connect to Git** and select `uprightfencellc-maker/uprightfence-site`.
2. Set:
   - **Framework preset:** `None`
   - **Build command:** `npm run build && npm run verify`
   - **Build output directory:** `.`
   - **Environment variables:** `NODE_VERSION=22` plus your CRM/CMS variables (see [`LAUNCH.md`](./LAUNCH.md) and table below).
3. Cloudflare Pages automatically compiles [`functions/_middleware.js`](./functions/_middleware.js) (blocks public HTTP reads of internal source/config/EXIF-inbox files), [`functions/api/quote.js`](./functions/api/quote.js), [`functions/api/quote-photo.js`](./functions/api/quote-photo.js), [`functions/api/cms-auth.js`](./functions/api/cms-auth.js), and [`functions/api/cms-callback.js`](./functions/api/cms-callback.js), and reads [`_headers`](./_headers), [`_redirects`](./_redirects), and [`wrangler.toml`](./wrangler.toml).
4. **Endpoint Note (Cloudflare Pages):** Because Cloudflare `_redirects` cannot invoke Pages Functions, use **`POST /api/quote`** for quote submissions and **`GET /api/quote`** for the health check JSON (`{ "ok": true, "service": "uprightfence-quote-api", "configuredProviders": [...] }`). `/api/health` is mapped on Vercel, Netlify, and local dev; on Cloudflare Pages, `GET /api/quote` returns the exact same health payload.
5. **Post-Deploy Verification:** Run `node scripts/launch-check.mjs --url https://uprightfence.com --strict-launch` to audit live routes, security headers, source-file 404 blocks, legacy 301 redirects, `/api/quote` health, and owner content readiness.

### GitHub Pages (Static-Only Hosting + Custom Domain `uprightfence.com`)

GitHub Pages hosts static files only (no Node.js serverless `/api/quote` runtime).

1. Push to `main` on `uprightfencellc-maker/uprightfence-site`.
2. In GitHub, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. The included [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) workflow automatically runs `npm run build && npm run verify`, stages a clean static-only publish directory (excluding `src/`, `lib/`, `api/`, `server/`, `tests/`, `.env*`, and raw unoptimized starter JPEGs), and deploys to GitHub Pages.
4. **Lead Capture on GitHub Pages:** Either set your public Formspree form ID in `src/data/crm.json` (`"directFormspreeId": "yourFormId"`) and rebuild so the quote form posts directly to Formspree, or leave it blank to use the built-in pre-filled `mailto:estimates@uprightfence.com` and `tel:9378024080` fallback.
5. **Connecting Custom Domain `uprightfence.com`:**
   - In **Settings → Pages → Custom domain**, enter `uprightfence.com` (and optionally commit a root `CNAME` file containing `uprightfence.com` — `deploy-pages.yml` preserves `CNAME` automatically when present).
   - At your DNS registrar (e.g., GoDaddy or Cloudflare DNS), configure:
     - **Apex (`@` / `uprightfence.com`) `A` records** pointing to GitHub Pages IPs: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
     - **`www` `CNAME` record** pointing to `uprightfencellc-maker.github.io`
   - Once DNS propagates, enable **Enforce HTTPS** in GitHub Pages settings.

---

## Local Development & Verification

Requires **Node.js 22+** (zero npm packages to install). Python 3.12 with `Pillow` (and `Playwright` for browser E2E tests) is only needed for asset regeneration and E2E testing.

| Command | Underlying Script | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `node server/dev-server.mjs` | Starts the local full-stack static + `/api/quote` + `/api/health` + `/api/cms-auth` server on **`http://127.0.0.1:4173`** by default. |
| `npm run optimize-assets` | `python3 scripts/optimize-assets.py` | Compresses starter JPEGs and any raw owner photos in `assets/source/projects/` into `<150 KB` WebP/JPEG variants, branded `og-cover.jpg` (`1200x630`), and icons in `assets/img/`. |
| `npm run optimize-media` | `python3 scripts/optimize-assets.py --sync-projects` | Runs the full photo optimization pipeline (EXIF/GPS stripped) and syncs matched paths & exact dimensions into `src/data/projects.json`. |
| `npm run sync-data` | `node scripts/sync-data.mjs` | Synchronizes `estimatorSystems` pricing into `services[]`, review counts into `business.json`, and normalizes CMS media paths. |
| `npm run build` | `node scripts/build.mjs` | Compiles `src/data/*.json` and `src/templates/**` into all 42 HTML routes, `assets/js/site-data.js`, `sitemap.xml`, and `robots.txt`. |
| `npm run verify` | `node scripts/verify.mjs` | Validates all 7 JSON data files, `/admin/` CMS config, asset byte budgets & dimensions, JSON-LD schema, internal links, `sitemap.xml` (41 URLs, zero `#hashes`), and `robots.txt`. |
| `npm test` | `node --test tests/*.test.mjs` | Runs all Node.js unit, backend CRM, Owner CMS/media, Phase 2–4, page/client, and deployment config test suites. |
| `npm run test:e2e` | `python3 tests/e2e/run_e2e.py` | Runs the Playwright headless Chromium + local mock CRM end-to-end suite (Tiers 1–4). |

### Loading `.env` Locally

Because this project has zero third-party npm dependencies, `server/dev-server.mjs` does **not** auto-load `.env` files on its own:

- Running `npm run dev` without env vars listens on **`http://127.0.0.1:4173`**.
- To load a local `.env` file (copied from `.env.example`, which sets `PORT=3000`), use Node.js 22's built-in `--env-file` flag:

```bash
cp .env.example .env
# Edit .env with your test/sandbox credentials (never commit .env!)
node --env-file=.env server/dev-server.mjs
```

---

## Backend & CRM Configuration Matrix

### API Endpoints & Request Behavior

| Endpoint | Local Dev | Vercel | Netlify | Cloudflare Pages | Behavior |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `POST /api/quote` | Yes | Yes | Yes | Yes | Validates payload, checks honeypot (`website`), optional Turnstile & per-IP rate limit, fans out via `Promise.allSettled` to all active CRM providers, returns `200` with `leadId`, `400` on validation error, `429` on rate limit, `503 NOT_CONFIGURED` if no provider is configured, or `502 UPSTREAM_ERROR` if all configured providers fail. |
| `POST /api/quote-photo` | Yes | — | — | Yes | Validates JPEG/PNG/WebP magic bytes (1 MB cap) and stores customer yard/survey photos in Cloudflare R2 (`QUOTE_PHOTOS_BUCKET`), keeping `POST /api/quote` under its strict 64 KB cap. |
| `GET /api/health` | Yes | Yes | Yes | Use `GET /api/quote` | Returns `200 { "ok": true, "service": "uprightfence-quote-api", "configuredProviders": [...] }`. |
| `GET /api/quote` | `405` | `200` health | `200` health | `200` health | Health check JSON on all 3 serverless platforms. |
| `OPTIONS /api/quote` | `204` | `204` | `204` | `204` | CORS preflight (controlled by optional `CORS_ALLOWED_ORIGIN`). |
| `GET /api/cms-auth` | Yes | — | — | Yes | Starts GitHub OAuth sign-in for the Owner CMS (`/admin/`) with an `HttpOnly` CSRF state cookie. |
| `GET /api/cms-callback` | Yes | — | — | Yes | Verifies CSRF state cookie, exchanges GitHub OAuth code for token, and completes the strict-origin popup handshake with `/admin/`. |

### Supported CRM Providers (5)

Set `CRM_PROVIDER` to a comma-separated list (for example `CRM_PROVIDER=resend,jobber`) to fan out every lead to multiple systems simultaneously, or leave `CRM_PROVIDER` blank to auto-detect whichever provider credentials are configured (in order: `formspree`, `resend`, `jobber`, `housecallpro`, `webhook`).

| Provider | Key (`CRM_PROVIDER`) | Mode / Protocol | Integration Notes |
| :--- | :--- | :--- | :--- |
| **Formspree** | `formspree` | `POST {FORMSPREE_BASE_URL}/f/{FORMSPREE_FORM_ID}` (or full `FORMSPREE_ENDPOINT`) | Simplest setup. Sends `Accept: application/json` and structured quote/estimator fields. `FORMSPREE_ENDPOINT` takes precedence over `FORMSPREE_FORM_ID`. |
| **Resend** | `resend` | `POST {RESEND_BASE_URL}/emails` (`Authorization: Bearer {RESEND_API_KEY}`) | Transactional HTML + text email notifications directly to `RESEND_TO_EMAIL` (supports comma-separated recipients). Requires a verified sending domain for `RESEND_FROM_EMAIL` in production. |
| **Jobber** | `jobber` | **Direct GraphQL** (`JOBBER_ACCESS_TOKEN`) **OR** **Webhook Bridge** (`JOBBER_WEBHOOK_URL`) | Direct mode posts `clientCreate` + `requestCreate` mutations to `https://api.getjobber.com/api/graphql` with header `X-JOBBER-GRAPHQL-VERSION: 2025-04-16` and checks GraphQL `errors` and `userErrors`. **Important:** Jobber OAuth access tokens expire and rotate every **60 minutes**, so for zero-maintenance serverless hosting we strongly recommend the **Webhook Bridge** (`JOBBER_WEBHOOK_URL` + optional `JOBBER_WEBHOOK_SECRET` sent via `X-Webhook-Secret`) connected to Zapier or Make. |
| **Housecall Pro** | `housecallpro` | **Direct REST** (`HCP_API_KEY`) **OR** **Webhook Bridge** (`HCP_WEBHOOK_URL`) | Direct mode authenticates with **`Authorization: Token {HCP_API_KEY}`** (not `Bearer`) and posts to `/customers` followed by `/leads` on `https://api.housecallpro.com` (**no `/v1` path prefix**). Alternatively, use `HCP_WEBHOOK_URL` (+ optional `HCP_WEBHOOK_SECRET`) to route leads through Zapier or Make. |
| **Generic Webhook** | `webhook` | `POST {CRM_WEBHOOK_URL}` (`event: "lead.created"`) | Connects to Zapier, Make, n8n, HubSpot, GoHighLevel, or any custom CRM receiver. Optionally signs requests with `X-Webhook-Secret: {CRM_WEBHOOK_SECRET}`. |

### Complete Environment Variables Reference

All **22** variables defined in [`.env.example`](./.env.example):

| Variable | Provider / Scope | Required? | Default / Behavior |
| :--- | :--- | :---: | :--- |
| `PORT` | Local dev server | Optional | `.env.example` sets `3000`; `server/dev-server.mjs` defaults to `4173` when unset. |
| `CRM_PROVIDER` | Routing / fan-out | Optional | Comma-separated allowlist (`formspree,resend,jobber,housecallpro,webhook`). Auto-detects configured providers when blank. |
| `FORMSPREE_FORM_ID` | Formspree | Conditional | Formspree form ID (used unless `FORMSPREE_ENDPOINT` is set). |
| `FORMSPREE_ENDPOINT` | Formspree | Optional | Full `https://...` Formspree endpoint URL (takes precedence over `FORMSPREE_FORM_ID`). |
| `FORMSPREE_BASE_URL` | Formspree | Optional | Defaults to `https://formspree.io` (override for local mocks/testing). |
| `RESEND_API_KEY` | Resend | Conditional | Secret API key sent as `Authorization: Bearer`. Never commit real keys. |
| `RESEND_FROM_EMAIL` | Resend | Optional | Defaults to `Upright Fence Website <estimates@uprightfence.com>`. |
| `RESEND_TO_EMAIL` | Resend | Optional | Defaults to `estimates@uprightfence.com` (supports comma-separated addresses). |
| `RESEND_BASE_URL` | Resend | Optional | Defaults to `https://api.resend.com` (override for local mocks/testing). |
| `RESEND_SEND_CUSTOMER_RECEIPT` | Resend (Auto-Reply) | Optional | Set to `true` to also send a branded confirmation receipt email (with `UF-YYYYMMDD-XXXX` ID & estimate summary) to the homeowner; receipt failure never fails the owner lead alert. |
| `JOBBER_ACCESS_TOKEN` | Jobber (Direct) | Conditional | Jobber OAuth Bearer token (takes precedence over `JOBBER_WEBHOOK_URL`; rotates every 60 minutes). |
| `JOBBER_GRAPHQL_URL` | Jobber (Direct) | Optional | Defaults to `https://api.getjobber.com/api/graphql`. |
| `JOBBER_WEBHOOK_URL` | Jobber (Bridge) | Conditional | Zapier / Make webhook URL receiving `event: "jobber.request.created"` when `JOBBER_ACCESS_TOKEN` is unset. |
| `HCP_API_KEY` | Housecall Pro (Direct) | Conditional | API key sent via `Authorization: Token` (takes precedence over `HCP_WEBHOOK_URL`). |
| `HCP_BASE_URL` | Housecall Pro (Direct) | Optional | Defaults to `https://api.housecallpro.com` (no `/v1` prefix). |
| `HCP_WEBHOOK_URL` | Housecall Pro (Bridge) | Conditional | Zapier / Make webhook URL receiving `event: "housecallpro.lead.created"` when `HCP_API_KEY` is unset. |
| `CRM_WEBHOOK_URL` | Generic Webhook | Conditional | Target URL receiving `event: "lead.created"` JSON payload. |
| `CRM_WEBHOOK_SECRET` | Generic Webhook | Optional | Sent as `X-Webhook-Secret` header on generic webhook requests. |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile | Optional | Server-side Cloudflare Turnstile secret key; when set, `/api/quote` requires a verified `turnstileToken` before CRM delivery (pair with public `turnstileSiteKey` in `src/data/crm.json`). |
| `GITHUB_OAUTH_CLIENT_ID` | Owner CMS (`/admin/`) | Conditional | GitHub OAuth App Client ID used by Cloudflare Pages Functions (`/api/cms-auth` & `/api/cms-callback`). |
| `GITHUB_OAUTH_CLIENT_SECRET` | Owner CMS (`/admin/`) | Conditional | GitHub OAuth App Client Secret (server-side only, never exposed to client). |
| `CMS_ALLOWED_ORIGIN` | Owner CMS (`/admin/`) | Optional | Explicit origin (e.g., `https://uprightfence.com`) allowed to receive the CMS OAuth popup handshake; defaults to request origin. |

Additional **4 optional code-supported variables** (supported directly by the backend and serverless entrypoints; not required in `.env.example`):

| Variable | Scope | Default / Behavior |
| :--- | :--- | :--- |
| `JOBBER_WEBHOOK_SECRET` | Jobber (Bridge) | Optional; sent as `X-Webhook-Secret` header when using `JOBBER_WEBHOOK_URL`. |
| `HCP_WEBHOOK_SECRET` | Housecall Pro (Bridge) | Optional; sent as `X-Webhook-Secret` header when using `HCP_WEBHOOK_URL`. |
| `CORS_ALLOWED_ORIGIN` | All serverless & dev endpoints | Defaults to `*`. Set to `https://uprightfence.com` in production to restrict `Access-Control-Allow-Origin`. |
| `HOST` | Local dev server | Defaults to `127.0.0.1` in `server/dev-server.mjs`. |

---

## Owner CMS & Customization

- **Web Owner CMS (`/admin/`):** Sign in at `https://uprightfence.com/admin/` (powered by Sveltia CMS + Cloudflare Pages GitHub OAuth) to update business hours, warranty terms, per-LF pricing, customer reviews, and drag-and-drop real job photos without editing raw JSON. Uploads to `assets/source/projects/` automatically trigger `.github/workflows/cms-media-sync.yml` to strip GPS/EXIF metadata, optimize images under `150 KB`, sync `src/data/*.json`, rebuild, and verify.
- **Step-by-Step Guide:** Follow **[`CUSTOMIZATION.md`](./CUSTOMIZATION.md)** for a plain-English walkthrough covering both the `/admin/` CMS and manual JSON edits.
