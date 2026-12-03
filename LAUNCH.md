# Production Go-Live Runbook — Upright Fence LLC (`uprightfence.com`)

**Target Hosting Platform:** Cloudflare Pages + Cloudflare DNS + Cloudflare Email Routing + Cloudflare R2 + Cloudflare Turnstile  
**Owner:** Mathew J. Gregg — Upright Fence LLC (Dayton, Ohio)  
**Repository:** `uprightfencellc-maker/uprightfence-site`

Follow these 8 steps in order to launch `https://uprightfence.com` with full lead delivery, spam protection, yard photo uploads, the visual Owner CMS (`/admin/`), and Google Search visibility.

---

## Step 1: Connect GitHub Repo to Cloudflare Pages

1. Sign in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) and open **Workers & Pages → Create → Pages → Connect to Git**.
2. Authorize GitHub and select **`uprightfencellc-maker/uprightfence-site`**.
3. Configure the build settings:
   - **Project name:** `uprightfence-site`
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** `npm run build && npm run verify`
   - **Build output directory:** `.`
4. Add initial build environment variable:
   - `NODE_VERSION` = `22`
5. Click **Save and Deploy**. Cloudflare Pages will automatically compile:
   - All **42 static HTML routes** (`41` indexable pages + `404.html`), `sitemap.xml`, and `robots.txt`
   - Edge security headers from `_headers` and legacy GoDaddy 301 redirects from `_redirects`
   - Internal source-file protection middleware from `functions/_middleware.js`
   - Serverless Functions: `functions/api/quote.js`, `functions/api/quote-photo.js`, `functions/api/cms-auth.js`, and `functions/api/cms-callback.js`

---

## Step 2: Connect `uprightfence.com` Domain, HTTPS & `www` Redirect

1. If `uprightfence.com` DNS is still at GoDaddy, add `uprightfence.com` to **Cloudflare DNS** (Free plan) and update your GoDaddy nameservers to the two Cloudflare nameservers assigned.
2. In **Workers & Pages → `uprightfence-site` → Custom domains**, add:
   - `uprightfence.com` (primary apex)
   - `www.uprightfence.com`
3. In **Rules → Redirect Rules**, add a single 301 rule so `www` canonicalizes cleanly to apex:
   - **When incoming requests match:** Hostname equals `www.uprightfence.com`
   - **Then:** Dynamic URL redirect → `concat("https://uprightfence.com", http.request.uri.path)` with status **`301`** and **Preserve query string** enabled.
4. In **SSL/TLS → Edge Certificates**:
   - Enable **Always Use HTTPS**
   - Enable **Automatic HTTPS Rewrites**
   - Confirm **SSL/TLS encryption mode** is **Full (strict)**

---

## Step 3: Set Up `estimates@uprightfence.com` & Resend Email Deliverability

### A. Receive Mail on `estimates@uprightfence.com` (Free via Cloudflare Email Routing)
1. In Cloudflare Dashboard → **uprightfence.com → Email → Email Routing**, enable Email Routing (Cloudflare automatically adds the required `MX` and `TXT` records).
2. Add destination address **`Uprightfencellc@gmail.com`** and verify the confirmation email sent to Gmail.
3. Add custom address rule: **`estimates@uprightfence.com` → Send to `Uprightfencellc@gmail.com`**.
   *(Alternatively, if using Google Workspace or Microsoft 365 for `estimates@uprightfence.com`, skip Cloudflare Email Routing and configure their MX records instead.)*

### B. Verify `uprightfence.com` in Resend (for Instant Lead Alerts + Homeowner Receipts)
1. Sign up / log in at [Resend](https://resend.com/) (Free tier covers 3,000 emails/month).
2. Open **Domains → Add Domain → `uprightfence.com`** (US East / `us-east-1`).
3. Add the **SPF (`TXT`)** and **DKIM (`TXT`)** DNS records Resend provides into **Cloudflare DNS** (DNS-only / gray cloud).
4. Add a **DMARC** record in Cloudflare DNS:
   - Type: `TXT` · Name: `_dmarc` · Content: `v=DMARC1; p=none; rua=mailto:estimates@uprightfence.com`
   *(After 2 weeks of clean delivery, tighten to `p=quarantine`.)*
5. Click **Verify DNS Records** in Resend until status shows **Verified**.
6. Go to **API Keys → Create API Key** (Sending access for `uprightfence.com`) and copy the key for Step 4.

---

## Step 4: Configure Cloudflare Pages Production Environment Variables

In **Workers & Pages → `uprightfence-site` → Settings → Variables and Secrets (Production)**, add:

### Stage 1 — Immediate Launch (Resend Owner Alerts + Homeowner Auto-Reply)
| Variable Name | Type | Example / Value |
| :--- | :--- | :--- |
| `NODE_VERSION` | Plaintext | `22` |
| `CRM_PROVIDER` | Plaintext | `resend` *(or `resend,webhook` if using a Google Sheets/Make tracker)* |
| `RESEND_API_KEY` | **Secret** | *(API key from Step 3)* |
| `RESEND_FROM_EMAIL` | Plaintext | `Upright Fence Website <estimates@uprightfence.com>` |
| `RESEND_TO_EMAIL` | Plaintext | `estimates@uprightfence.com` *(comma-separate extra emails if desired)* |
| `RESEND_SEND_CUSTOMER_RECEIPT` | Plaintext | `true` |
| `CORS_ALLOWED_ORIGIN` | Plaintext | `https://uprightfence.com` |

### Stage 2 — Optional Field-Service CRM Upgrade (Add Anytime)
- **Jobber (Recommended Webhook Bridge via Make/Zapier):**
  - Update `CRM_PROVIDER` to `resend,jobber`
  - Add `JOBBER_WEBHOOK_URL` (Secret) and optional `JOBBER_WEBHOOK_SECRET` (Secret)
- **Housecall Pro (Direct REST — no Zapier/Make needed):**
  - Update `CRM_PROVIDER` to `resend,housecallpro`
  - Add `HCP_API_KEY` (Secret)

---

## Step 5: Enable Yard Photo Uploads (Cloudflare R2 Bucket)

The quote form allows homeowners to attach up to 3 compressed yard/survey photos (`POST /api/quote-photo`), stored safely outside the 64 KB `/api/quote` payload.

1. In Cloudflare Dashboard → **R2 Object Storage → Create bucket**:
   - **Bucket name:** `uprightfence-quote-photos`
   - **Location:** Automatic (Eastern North America)
2. Inside the bucket → **Settings → Object lifecycle rules → Add rule**:
   - Name: `expire-quote-photos-90d`
   - Action: Delete objects after **90 days** (keeps storage well within the free 10 GB/mo tier).
3. In **Workers & Pages → `uprightfence-site` → Settings → Functions → R2 bucket bindings (Production)**:
   - **Variable name:** `QUOTE_PHOTOS_BUCKET`
   - **R2 bucket:** `uprightfence-quote-photos`
4. *(Optional)* If you want direct clickable photo links in Resend emails, connect a custom R2 public domain (or Cloudflare Access-protected subdomain) and set `QUOTE_PHOTOS_PUBLIC_BASE_URL` in Pages Environment Variables.

---

## Step 6: Enable Visual Owner CMS (`/admin/`) via GitHub OAuth

1. In GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**:
   - **Application name:** `Upright Fence CMS`
   - **Homepage URL:** `https://uprightfence.com`
   - **Authorization callback URL:** `https://uprightfence.com/api/cms-callback`
2. Click **Register application**, then click **Generate a new client secret**.
3. In Cloudflare Pages → **Settings → Variables and Secrets (Production)**, add:
   - `GITHUB_OAUTH_CLIENT_ID` (Plaintext)
   - `GITHUB_OAUTH_CLIENT_SECRET` (**Secret**)
   - `CMS_ALLOWED_ORIGIN` (Plaintext) = `https://uprightfence.com`
4. Trigger a redeploy in Cloudflare Pages, then visit **`https://uprightfence.com/admin/`** and sign in with GitHub (`uprightfencellc-maker`).

---

## Step 7: Turnstile Anti-Spam, Privacy Analytics & Weekly Google Reviews Sync

### A. Cloudflare Turnstile (Free Invisible Anti-Spam)
1. In Cloudflare Dashboard → **Turnstile → Add widget**:
   - Domain: `uprightfence.com`
   - Widget Mode: **Managed**
2. Copy the **Secret Key** into Cloudflare Pages Environment Variables as `TURNSTILE_SECRET_KEY` (**Secret**).
3. Put the public **Site Key** into `src/data/crm.json` (`turnstileSiteKey`) via `/admin/` → **Public Lead Form Settings (Client-Safe)** (or direct edit + rebuild).

### B. Cloudflare Web Analytics (Free, Zero Cookies)
1. In Cloudflare Dashboard → **Analytics & Logs → Web Analytics → Add a site** (`uprightfence.com`).
2. Copy the public beacon token into `src/data/crm.json` (`analytics.cloudflareBeaconToken`) via `/admin/`.

### C. Weekly Automated Google Reviews Sync
1. Find your Google Business Profile Place ID and enter it into `src/data/reviews.json` (`googlePlaceId`) via `/admin/`.
2. Create a Google Cloud API key restricted to **Places API (New)** and add it in GitHub → **Settings → Secrets and variables → Actions** as `GOOGLE_PLACES_API_KEY`.
3. The workflow `.github/workflows/sync-reviews.yml` will run every Monday at 10:00 UTC (or on manual **Run workflow**), fetch new 5-star reviews, preserve `Ryan R.`, rebuild the site, and open a PR for one-click review.

---

## Step 8: Owner Content Drop & Live Post-Launch Verification

### A. Owner Content Drop Checklist (Complete in `/admin/` or `src/data/`)
- [ ] **Real Dayton Hero & Commercial Photos:** Replace `assets/hero-cedar-fence.jpg` and `assets/commercial-auto-gate.jpg`, then run `npm run optimize-assets`.
- [ ] **Real Dayton Gallery Projects (6–12 photos):** Upload raw job photos through `/admin/` → **Portfolio Projects & Job Photos** (or drop into `assets/source/projects/`). GitHub Action `cms-media-sync.yml` automatically strips GPS/EXIF metadata, compresses `<150 KB`, and rebuilds.
- [ ] **Optional Before/After Case Studies:** Add a `before` photo, `challenge`, `solution`, and `reviewId` on standout gallery entries to activate the interactive split-screen slider in `/gallery/`.
- [ ] **Warranty & Pricing Final Check:** Confirm exact workmanship warranty years (`src/data/business.json`), per-linear-foot rates (`src/data/services.json`), and business hours matching Google Business Profile & BBB Dayton.
- [ ] **Direct Review & Booking Links:** Populate `reviews.json` (`googlePlaceId`, `links.leaveGoogleReview`) and optional `crm.json` (`bookingUrl` for Cal.com / Jobber online booking).
- [ ] **Social Links & Financing:** Add verified Facebook / Instagram / Houzz URLs in `business.json`; set `financing.enabled = true` once a lender (Wisetack / Hearth / Enhancify) is active.

### B. Run Automated Live Launch Verification
Once `https://uprightfence.com` is deployed, run the built-in zero-dependency launch audit:

```bash
# 1. Check live routes, security headers, source-file 404 blocks, legacy 301s, /api/quote health, and content readiness:
node scripts/launch-check.mjs --url https://uprightfence.com --strict-launch
```

### C. Final Manual QA & Search Engine Submission
- [ ] Submit **1 residential test quote** (with estimator specs + 1 test yard photo) on `https://uprightfence.com/contact/` and verify:
  - Owner HTML lead sheet arrives at `estimates@uprightfence.com`
  - Branded confirmation receipt (`UF-YYYYMMDD-XXXX`) arrives at the test homeowner email
  - Optional Jobber / Housecall Pro / Webhook entry appears cleanly
- [ ] Submit **1 commercial bid test** (toggle **Commercial Bid** on `/contact/`) and confirm company name + commercial specs arrive properly.
- [ ] Verify **`https://uprightfence.com`** in **[Google Search Console](https://search.google.com/search-console)** and submit **`https://uprightfence.com/sitemap.xml`** (`41` indexable URLs).
- [ ] Run Google PageSpeed Insights / Lighthouse on mobile & desktop for `/` and `/tools/fence-estimator/`.
