# Owner Customization Guide — Upright Fence LLC

Prepared for **Mathew J. Gregg (Upright Fence LLC — Dayton, Ohio)**.

Every business fact, warranty detail, pricing rate, gallery photo, verified review, and public CRM setting on `uprightfence.com` is stored in clean JSON files inside `src/data/`. You never have to hunt through 31 separate HTML files—edit the single JSON file below, run the build & verification command, and every page updates automatically.

## Quick Reference Map

| What You Want to Update | File(s) to Edit |
| :--- | :--- |
| Warranty terms & workmanship coverage | `src/data/business.json` (`warranty`) |
| Per-linear-foot pricing, gate costs, tear-out & financing | `src/data/services.json` (`estimatorSystems` & `services[]`) + `src/data/business.json` (`financing`) |
| Real Dayton job photos (hero, commercial gate, gallery) | `assets/` or `assets/img/projects/` + `src/data/projects.json` |
| Actual Google reviews & optional live review widget | `src/data/reviews.json` + `src/data/business.json` (`ratings`) |
| Business hours (NAP) & `estimates@uprightfence.com` email/DNS | `src/data/business.json` (`hours`, `email`) + DNS registrar |
| CRM & quote form delivery (Formspree, Resend, Jobber, HCP, Webhook) | `src/data/crm.json` (GitHub Pages only) OR hosting Environment Variables (Vercel/Netlify/Cloudflare) |

---

## 1. Updating Your Exact Warranty Terms

Open **`src/data/business.json`** and locate the `"warranty"` block. This single block powers the Warranty & Craftsmanship section across the homepage, material pages, and About page.

```json
"warranty": {
  "headline": "Backed by Written Workmanship & Manufacturer Warranties",
  "summary": "Every installation is backed by written terms reviewed before work begins.",
  "workmanship": {
    "title": "Upright Fence Workmanship Warranty",
    "durationLabel": "2-Year Written Workmanship Warranty",
    "summary": "Covers post stability, gate alignment, and installation craftsmanship.",
    "highlights": [
      "36-inch frost-line concrete footings engineered for Montgomery County clay soil",
      "Written warranty duration and coverage terms confirmed on your proposal",
      "Direct Dayton-based service follow-up with Mathew J. Gregg and crew"
    ]
  },
  "materials": [
    { "system": "Vinyl Privacy & Ranch Rail", "coverage": "Manufacturer limited lifetime structural warranty (terms per supplier)" },
    { "system": "Ornamental Aluminum & Pool", "coverage": "Manufacturer powder-coat and structural coverage (terms per supplier)" },
    { "system": "Western Red Cedar & Treated Wood", "coverage": "Material grade & fastener workmanship coverage" },
    { "system": "Automatic Gate Operators", "coverage": "Manufacturer operator warranty (LiftMaster / HySecurity / Doorking)" }
  ],
  "claimPhone": "(937) 802-4080",
  "claimEmail": "estimates@uprightfence.com",
  "disclaimer": "Warranty durations and exclusions are governed by your signed written installation contract and applicable manufacturer warranty certificates."
}
```

**Important Notes:**
- Update `warranty.workmanship.title`, `warranty.workmanship.durationLabel`, `warranty.workmanship.summary`, `warranty.workmanship.highlights`, `warranty.materials[].coverage`, `warranty.claimPhone`, and `warranty.claimEmail` to match your exact written contract.
- Keep `warranty.disclaimer` **non-empty**—`npm run verify` checks that a written-contract disclaimer is present so the site never makes unsupported guarantees.

---

## 2. Updating Per-Linear-Foot Pricing, Gate Costs, Tear-Out & Optional Financing

### Step A: Update Fence & Gate Rates in `src/data/services.json`

> **Important:** Pricing numbers appear in **two places** inside `src/data/services.json`:
> 1. **`estimatorSystems.<key>`** (`cedar`, `vinyl`, `aluminum`, `chainlink`, `commercial`) — powers the interactive Instant Ballpark Fence Estimator.
> 2. **`services[]`** (`wood-cedar`, `vinyl`, `aluminum-pool`, `chain-link`, `automatic-gates`, `security-perimeter`, `dumpster-enclosures`) — powers each dedicated Material/Commercial subpage and `/tools/dayton-fence-cost-guide/`.
>
> Update **both** matching blocks (including `priceDisplay` on `services[]`) so the estimator and cost tables always agree.

Fields to update in **`estimatorSystems.<key>`** and the matching **`services[]`** item:

- `lowPerFt` / `highPerFt`: Installed ballpark low and high price per linear foot (numbers, e.g. `32` and `44`)
- `priceDisplay` (in `services[]` only): Human-readable range shown on cards and headers (e.g. `"$32 – $44 / linear ft"`)
- `walkGateCost`: Installed ballpark cost per single walk gate (e.g. `420`)
- `driveGateCost`: Installed ballpark cost per double drive gate or commercial gate (e.g. `1050` residential / `4800` commercial)
- `tearOutPerFt`: Old fence tear-out and haul-away rate per linear foot (e.g. `6` or `8`)
- `minJob`: Minimum project floor in dollars (currently `1800`)
- `heightMultipliers`: Multipliers for `4'`, `6'`, and `8'` heights (`{ "4": 0.88, "6": 1.0, "8": 1.24 }`)
- `timeline`, `note`, `zoningWarning`: Lead-time note, material note, and any local zoning alert (such as chain-link residential restrictions in Beavercreek/Kettering/Huber Heights)

### Step B: Enable or Adjust Optional Financing Display in `src/data/business.json`

Locate the `"financing"` object in **`src/data/business.json`**:

```json
"financing": {
  "enabled": false,
  "defaultTermMonths": 48,
  "estimatedApr": 9.99,
  "providerName": "",
  "providerUrl": "",
  "disclaimer": "Estimated monthly payment is illustrative only; financing availability, APR, and terms are subject to lender approval."
}
```

- Set `"enabled": true` once you have an active financing partner (e.g., Wisetack, Enhancify, Hearth, or Synchrony).
- Fill in `defaultTermMonths`, `estimatedApr`, `providerName`, `providerUrl`, and update `disclaimer` to match your lender's compliance wording. When `enabled` is `true`, the Fence Estimator automatically displays an illustrative monthly estimate alongside the total ballpark range.

---

## 3. Swapping in Real Dayton Job Photos

There are **two distinct workflows** depending on whether you are replacing the two main hero/gate photos or adding new project photos to the portfolio gallery.

### Path A: Replacing the Hero Cedar Photo or Commercial Automatic Gate Photo

The optimization script **`scripts/optimize-assets.py`** specifically converts two raw source JPEGs into 9 web-optimized assets (`<=150 KB` WebP/JPEG responsive variants, the branded `1200x630` Open Graph social banner `assets/img/og-cover.jpg`, and favicons):

1. Replace **`assets/hero-cedar-fence.jpg`** (crop to roughly **16:9**, e.g. `1600x900`, so it maps cleanly to `960x536` / `800x447` without stretching).
2. Replace **`assets/commercial-auto-gate.jpg`** (crop to roughly **4:3**, e.g. `1600x1200`, so it maps cleanly to `960x717` / `800x597` without stretching).
3. Run the optimizer:

```bash
npm run optimize-assets
```

### Path B: Adding Real Dayton Photos to the Portfolio Gallery (`assets/source/projects/` → `assets/img/projects/`)

> **Tip (Zero-JSON Option):** You can upload raw phone photos directly through the visual **Owner CMS at `https://uprightfence.com/admin/`** (or drop raw `.jpg`/`.png`/`.webp` files into `assets/source/projects/`). Note that `scripts/optimize-assets.py` scans **`assets/source/projects/`** (it does **not** automatically scan `assets/img/projects/`, which is the compressed output folder).

To replace the architectural SVG elevation cards with your real Dayton job photos (or add new projects):

1. **Automated Workflow (Recommended):**
   - Drop raw phone/camera photos into **`assets/source/projects/`** named after the project `id` (for example `assets/source/projects/beavercreek-vinyl-privacy.jpg`), **or** upload them via `/admin/` under **Portfolio Projects & Job Photos**.
   - Run `npm run optimize-media` (or let the `CMS Media Optimization & Site Rebuild` GitHub Action run automatically on push).
   - The pipeline strips EXIF/GPS privacy metadata, normalizes rotation, generates `<150 KB` responsive variants in **`assets/img/projects/`** (`<slug>.webp`, `<slug>-800.webp`, `<slug>.jpg`), and updates `imageWebp`, `imageWebpSm`, `imageJpg`, exact pixel `width`, `heightPx`, and `isStarterPhoto: false` inside **`src/data/projects.json`**.
2. **Manual JSON Reference (`src/data/projects.json`):**
   Each synced project entry looks like this:

```json
{
  "id": "beavercreek-vinyl-privacy",
  "title": "6' White Vinyl Privacy Fence — Beavercreek",
  "city": "Beavercreek",
  "citySlug": "beavercreek-oh",
  "category": "vinyl",
  "categoryLabel": "Vinyl",
  "materialKey": "vinyl",
  "serviceSlug": "vinyl",
  "footage": 210,
  "height": "6'",
  "specs": "Steel-reinforced bottom rails, aluminum-stiffened gate posts, 36\" frost-line footings",
  "summary": "Full backyard privacy enclosure installed for a Beavercreek corner lot.",
  "imageWebp": "assets/img/projects/beavercreek-vinyl-privacy.webp",
  "imageWebpSm": "assets/img/projects/beavercreek-vinyl-privacy-800.webp",
  "imageJpg": "assets/img/projects/beavercreek-vinyl-privacy.jpg",
  "width": 960,
  "heightPx": 640,
  "svgType": "vinyl-pool",
  "svgLabel": "6' Vinyl Privacy",
  "alt": "6-foot white vinyl privacy fence installed by Upright Fence LLC in Beavercreek, Ohio",
  "isStarterPhoto": false
}
```

**Field Checklist (enforced by `npm run verify`):**
- `heightPx` is the image's pixel height (number, e.g. `640`), whereas `height` is the fence height label (string, e.g. `"6'"`).
- `citySlug` **must** match one of the 11 city slugs in `src/data/cities.json` (`dayton-oh`, `kettering-oh`, `beavercreek-oh`, `centerville-oh`, `oakwood-oh`, `huber-heights-oh`, `vandalia-oh`, `englewood-oh`, `bellbrook-oh`, `springboro-oh`, `springfield-oh`).
- Set `"isStarterPhoto": false` for your own real Dayton job photos.
- Every path listed in `imageWebp`, `imageWebpSm`, and `imageJpg` must exist on disk inside `assets/img/` so GitHub Pages and `npm run verify` include and validate them.

---

## 4. Adding Actual Google Reviews & Live Review Widgets

### Option A: Add Verified Real Customer Reviews (Fastest, Zero Third-Party Scripts)

1. Open **`src/data/reviews.json`** and append real, verified customer quotes to **`verifiedReviews[]`**:

```json
{
  "id": "google-jane-d-kettering",
  "author": "Jane D.",
  "location": "Kettering, OH",
  "date": "2026-04-12",
  "source": "Google",
  "rating": 5,
  "service": "Cedar Privacy Fence",
  "text": "Paste the customer's exact verbatim Google review text here.",
  "verified": true
}
```

2. Keep the existing verbatim **`Ryan R.`** review entry in `verifiedReviews[]`, and **never** insert placeholder or fabricated reviews (`npm run verify` blocks placeholder text).
3. Update your review count and direct Google review links in **`src/data/reviews.json`**:
   - `summary.googleScore`, `summary.googleCount`, `summary.googleCountDisplay` (e.g. `"60+"`)
   - `links.googleReviews` — your direct Google Business Profile reviews URL
   - `links.leaveGoogleReview` — your direct `https://g.page/r/.../review` link
4. Mirror the updated score, count, and URLs inside **`src/data/business.json`** under **`ratings`** (`googleScore`, `googleCount`, `googleCountDisplay`, `googleReviewUrl`, `leaveReviewUrl`) so the header utility bar, badges, and JSON-LD stay synchronized.

### Option B: Connect a Live Google Places, Elfsight, or Trustindex Widget

The reviews section already includes a built-in mount container (`<div class="review-widget-mount" ...>`) controlled by **`src/data/reviews.json`**:

1. Populate **`googlePlaceId`** with your Google Business Profile Place ID (find it via Google's Place ID Finder).
2. Set **`widgetEmbedProvider`** to `"google-places"`, `"elfsight"`, or `"trustindex"`, and update `widgetEmbedNote` for your records.
3. If you choose a third-party widget like Elfsight or Trustindex, add their async embed `<script>` tag to `src/templates/layout.mjs` (or paste their widget container attribute onto `.review-widget-mount`). For the fastest Core Web Vitals score, keeping verified quotes in `verifiedReviews[]` with direct Google Business Profile CTA links requires zero external scripts.

---

## 5. Reconciling Business Hours (NAP) & Setting Up `estimates@uprightfence.com`

### Reconciling NAP (Name, Address, Phone, Hours) Across Listings

Local SEO rankings in Dayton and the Miami Valley depend on matching NAP details across your website, **Google Business Profile**, and **BBB Dayton**:

1. Open **`src/data/business.json`** and verify:
   - `legalName`: `"Upright Fence LLC"`
   - `phoneDisplay`: `"(937) 802-4080"`
   - `address.full`: `"4231 Old Troy Pike, Dayton, OH 45404"`
   - `hours.display`: short label shown in the top utility bar (e.g. `"Mon–Fri 7am–5pm · Sat 9am–2pm"`)
   - `hours.fullDisplay`: full weekly schedule shown on `/contact/` and footer
   - `hours.schema`: structured `OpeningHoursSpecification` entries (`dayOfWeek`, `opens`, `closes` in 24-hour `HH:MM` format) used for Google Search JSON-LD
2. Update your **Google Business Profile** and **BBB Dayton** profile so business hours match `src/data/business.json` verbatim.

### Setting Up `estimates@uprightfence.com` Email & DNS Deliverability

Currently, `src/data/business.json` lists `email: "estimates@uprightfence.com"` alongside `legacyEmail: "Uprightfencellc@gmail.com"`. To receive and send mail reliably on `estimates@uprightfence.com`:

1. **Choose an inbox or forwarding option:**
   - **Option 1 (Full Branded Inbox — Recommended):** Create `estimates@uprightfence.com` in **Google Workspace** or **Microsoft 365** and point your `uprightfence.com` `MX` records accordingly.
   - **Option 2 (Free Forwarding to Gmail):** Enable **Cloudflare Email Routing** (or GoDaddy email forwarding) on `uprightfence.com` to forward `estimates@uprightfence.com` → `Uprightfencellc@gmail.com`.
2. **Add Email Authentication DNS Records (Required for Resend / Anti-Spam):**
   - **SPF (`TXT` on `@`):** Include your mail host and Resend (if using Resend for quote notifications).
   - **DKIM (`TXT`/`CNAME`):** Add the DKIM records generated by Google Workspace / Microsoft 365 and by Resend (**Resend Dashboard → Domains → Add `uprightfence.com`**).
   - **DMARC (`TXT` on `_dmarc`):** Start with `v=DMARC1; p=none; rua=mailto:estimates@uprightfence.com` and move to `p=quarantine` once verified.

---

## 6. Connecting Your Quote Form to Formspree, Resend, Jobber, Housecall Pro, or a Webhook

### If You Host on GitHub Pages (Static-Only)

GitHub Pages does not run serverless backend functions. To receive quote submissions automatically on GitHub Pages:

1. Create a free form at [Formspree](https://formspree.io/) and copy its short **Form ID** (for example `xabcdefg` — this is a public form identifier, not a secret key).
2. Open **`src/data/crm.json`** and set **`directFormspreeId`**:
   ```json
   {
     "endpoint": "/api/quote",
     "directFormspreeId": "xabcdefg",
     "fallbackEmail": "estimates@uprightfence.com",
     "fallbackPhone": "(937) 802-4080",
     "fallbackPhoneHref": "tel:9378024080",
     "defaultMode": "residential"
   }
   ```
   - **Never** put API keys, Bearer tokens, or webhook secrets inside `src/data/crm.json` (`npm run verify` will reject secrets in client files).
   - Leave `"endpoint": "/api/quote"` unchanged so serverless deploys continue to work seamlessly.

### If You Host on Vercel, Netlify, or Cloudflare Pages (Full Serverless CRM Pipeline)

Add environment variables in your hosting dashboard (**Vercel → Project Settings → Environment Variables**, **Netlify → Site Configuration → Environment Variables**, or **Cloudflare Pages → Settings → Environment Variables**). Never commit `.env` with real secrets to Git.

1. **(Optional) Choose Active Providers (`CRM_PROVIDER`):**
   - Set `CRM_PROVIDER=resend` (single provider) or `CRM_PROVIDER=resend,jobber` (fan out every lead to both at once), or leave blank to auto-detect any provider whose credentials you enter.
2. **Enter Credentials for One or More Providers:**
   - **Formspree:** Set `FORMSPREE_FORM_ID` (or full `FORMSPREE_ENDPOINT`).
   - **Resend (Email Alerts):** Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (e.g. `Upright Fence Website <estimates@uprightfence.com>`), and `RESEND_TO_EMAIL` (your inbox, or comma-separated emails).
   - **Jobber:**
     - *Recommended (Zero Maintenance):* Create a Zapier or Make webhook trigger that creates a Jobber Client + Request, then set `JOBBER_WEBHOOK_URL` (and optional `JOBBER_WEBHOOK_SECRET`, sent as `X-Webhook-Secret`).
     - *Direct GraphQL Mode:* Set `JOBBER_ACCESS_TOKEN` (uses `X-JOBBER-GRAPHQL-VERSION: 2025-04-16` with `clientCreate` + `requestCreate`). Note that Jobber OAuth access tokens rotate every **60 minutes**, so Direct Mode requires an external token-refresh automation unless you use the Webhook Bridge above.
   - **Housecall Pro:**
     - *Direct REST Mode:* Set `HCP_API_KEY` (the backend sends `Authorization: Token <key>` to `/customers` and `/leads` with no `/v1` prefix).
     - *Webhook Bridge Mode:* Set `HCP_WEBHOOK_URL` (and optional `HCP_WEBHOOK_SECRET`) to push leads through Zapier or Make.
   - **Generic Webhook (Zapier / Make / n8n / Custom CRM):** Set `CRM_WEBHOOK_URL` and optional `CRM_WEBHOOK_SECRET` (sent via `X-Webhook-Secret`).
3. **(Recommended in Production) Lock Down CORS:**
   - Set `CORS_ALLOWED_ORIGIN=https://uprightfence.com` so only your production site can call `/api/quote` from a browser.

---

## 7. Apply & Verify Your Changes

After editing any file in `src/data/` or replacing images in `assets/`, always run these commands from the repository root before pushing:

```bash
# 1. Regenerate all 31 HTML pages, assets/js/site-data.js, sitemap.xml, and robots.txt
npm run build

# 2. Verify data schemas, image budgets, JSON-LD, internal links, and zero secrets
npm run verify

# 3. Run all automated unit, CRM backend, and deployment config tests
npm test
```

### Preview Locally Before Publishing

```bash
# Static site + local /api/quote server on http://127.0.0.1:4173
npm run dev

# Or load a local .env file (e.g. PORT=3000 + sandbox CRM keys) with Node 22:
node --env-file=.env server/dev-server.mjs
```

Once `npm run build`, `npm run verify`, and `npm test` all pass with zero errors, commit and push your changes to `main`—your connected host (Vercel, Netlify, Cloudflare Pages, or GitHub Pages) will automatically rebuild and publish the updated site.
