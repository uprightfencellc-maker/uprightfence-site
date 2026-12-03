import { escapeHtml } from "./visuals.mjs";

export function renderQuoteSection({
  business,
  crm,
  basePath = "./",
  defaultMode = "residential",
  defaultMaterial = "cedar",
  defaultCity = "",
  sectionId = "estimate",
  eyebrow = "Talk Directly With Dayton's Team",
  heading = "Ready for an Honest, Itemized Quote?",
  subheading = "Call us directly for fast scheduling or send your project details using the form. We serve homeowners and commercial properties across the entire Miami Valley.",
}) {
  const mode = defaultMode === "commercial" ? "commercial" : "residential";
  const materialOptions = [
    { value: "cedar", label: "Wood / Western Red Cedar" },
    { value: "vinyl", label: "Vinyl Privacy Fence" },
    { value: "aluminum", label: "Ornamental Aluminum / Pool Fence" },
    { value: "chainlink", label: "Chain-Link Fence" },
    { value: "commercial", label: "Commercial Perimeter / Automatic Gate" },
  ];

  const timelines = crm.timelines || [
    { value: "asap", label: "As soon as possible" },
    { value: "30days", label: "Within 30 days" },
    { value: "60days", label: "1–3 months (planning / HOA)" },
    { value: "bid", label: "Commercial bid / spec review" },
  ];

  const submitLabel =
    mode === "commercial" ? "Request Commercial Bid & Site Walk" : "Request My Free On-Site Estimate";
  const fallbackMailto = `mailto:${crm.fallbackEmail || business.email}?subject=${encodeURIComponent("Upright Fence Estimate Request (Dayton, OH)")}`;

  return `<section id="${escapeHtml(sectionId)}" class="section section-white">
    <div class="container quote-grid">
      <aside class="direct-contact-card">
        <span class="eyebrow">${escapeHtml(eyebrow)}</span>
        <h2>${escapeHtml(heading)}</h2>
        <p>${escapeHtml(subheading)}</p>

        <div class="contact-detail-list">
          <div class="contact-detail">
            <span>Phone (Call or Text)</span>
            <strong><a href="${escapeHtml(business.phoneHref)}">${escapeHtml(business.phoneDisplay)}</a></strong>
          </div>
          <div class="contact-detail">
            <span>Email</span>
            <strong><a href="mailto:${escapeHtml(business.email)}">${escapeHtml(business.email)}</a></strong>
          </div>
          <div class="contact-detail">
            <span>Dayton Office</span>
            <strong>${escapeHtml(business.address.full)}</strong>
          </div>
          <div class="contact-detail">
            <span>Hours</span>
            <strong>${escapeHtml(business.hours.display)}</strong>
          </div>
        </div>

        <p style="font-size:0.82rem; margin:0; color:#8f9fab;">
          Serving Dayton, Kettering, Beavercreek, Centerville, Oakwood, Huber Heights, Vandalia,
          Englewood, Bellbrook, Springboro, Springfield &amp; surrounding Miami Valley communities.
        </p>
      </aside>

      <div class="quote-form-card">
        <div class="form-mode-tabs" role="tablist" aria-label="Estimate Type">
          <button
            type="button"
            class="pill-opt${mode === "residential" ? " is-active" : ""}"
            role="tab"
            aria-selected="${mode === "residential" ? "true" : "false"}"
            data-quote-mode="residential"
          >
            Residential Fence Estimate
          </button>
          <button
            type="button"
            class="pill-opt${mode === "commercial" ? " is-active" : ""}"
            role="tab"
            aria-selected="${mode === "commercial" ? "true" : "false"}"
            data-quote-mode="commercial"
          >
            Commercial / Automatic Gate Bid
          </button>
        </div>

        <form
          id="quote-form"
          class="form-grid"
          data-endpoint="${escapeHtml(crm.endpoint || "/api/quote")}"
          data-default-mode="${escapeHtml(mode)}"
          data-base-path="${escapeHtml(basePath)}"
          novalidate
        >
          <div class="field">
            <label for="quote-name">Full Name *</label>
            <input id="quote-name" name="name" type="text" required autocomplete="name" placeholder="Alex Morgan" />
          </div>

          <div class="field">
            <label for="quote-phone">Phone Number *</label>
            <input id="quote-phone" name="phone" type="tel" required autocomplete="tel" placeholder="(937) 555-0192" />
          </div>

          <div class="field">
            <label for="quote-email">Email Address *</label>
            <input id="quote-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com" />
          </div>

          <div class="field">
            <label for="quote-city">City / Neighborhood *</label>
            <input
              id="quote-city"
              name="city"
              type="text"
              required
              autocomplete="address-level2"
              value="${escapeHtml(defaultCity)}"
              placeholder="e.g., Kettering, Beavercreek, Dayton"
            />
          </div>

          <div id="company-field" class="field field-full"${mode === "commercial" ? "" : " hidden"}>
            <label for="quote-company">Company / Organization / GC Name</label>
            <input
              id="quote-company"
              name="company"
              type="text"
              autocomplete="organization"
              placeholder="Facility or General Contractor Name"
            />
          </div>

          <div class="field">
            <label for="quote-material">Fence System *</label>
            <select id="quote-material" name="material" required>
              ${materialOptions
                .map(
                  (opt) =>
                    `<option value="${escapeHtml(opt.value)}"${opt.value === defaultMaterial ? " selected" : ""}>${escapeHtml(opt.label)}</option>`
                )
                .join("\n              ")}
            </select>
          </div>

          <div class="field">
            <label for="quote-timeline">Target Timeframe</label>
            <select id="quote-timeline" name="timeline">
              ${timelines
                .map((t) => `<option value="${escapeHtml(t.value)}">${escapeHtml(t.label)}</option>`)
                .join("\n              ")}
            </select>
          </div>

          <div class="field field-full">
            <label for="quote-notes">Project Details (Footage, Gates, Slope, Tear-Out)</label>
            <textarea
              id="quote-notes"
              name="notes"
              rows="3"
              placeholder="Tell us a bit about your yard, pool, commercial site, or gate access needs..."
            ></textarea>
          </div>

          <div class="field field-full">
            <label for="quote-photos">Optional Yard / Lot Survey Photos (up to 3 — JPEG, PNG, WebP)</label>
            <input
              id="quote-photos"
              name="photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              class="file-input"
            />
            <span class="field-hint">Snap photos of your yard slope, existing fence tear-out, or property survey (auto-compressed before upload).</span>
            <div id="quote-photo-previews" class="photo-preview-list" aria-live="polite" hidden></div>
          </div>

          <div class="hp-field" aria-hidden="true">
            <label for="quote-website">Website</label>
            <input id="quote-website" name="website" type="text" tabindex="-1" autocomplete="off" />
          </div>

          <div
            id="quote-turnstile"
            class="turnstile-slot field-full"
            data-sitekey="${escapeHtml(crm.turnstileSiteKey || "")}"
            ${crm.turnstileSiteKey ? "" : "hidden"}
          ></div>

          <div id="quote-status" class="form-status field-full" role="status" aria-live="polite"></div>

          <div class="field field-full">
            <button id="quote-submit-btn" type="submit" class="btn btn-primary" style="width:100%;">
              ${escapeHtml(submitLabel)}
            </button>
          </div>
        </form>

        <div id="quote-success" class="form-success" role="status" aria-live="polite" hidden>
          <span id="quote-lead-id" class="lead-id-badge"></span>
          <h3 style="margin-bottom:8px; color:var(--pine-800);">Estimate Request Received</h3>
          <p id="success-summary" style="margin:0 0 14px;"></p>
          <div class="success-actions">
            <a
              id="quote-booking-cta"
              ${crm.bookingUrl && /^https:\/\//i.test(crm.bookingUrl) ? `href="${escapeHtml(crm.bookingUrl)}" target="_blank" rel="noopener noreferrer"` : 'rel="noopener noreferrer"'}
              class="btn btn-primary btn-sm"
              hidden
            >
              ${escapeHtml(crm.bookingLabel || "Pick Your Free On-Site Measure Window →")}
            </a>
            <a href="${escapeHtml(business.phoneHref)}" class="btn btn-dark btn-sm">
              Need Immediate Help? Call ${escapeHtml(business.phoneDisplay)}
            </a>
          </div>
        </div>

        <div id="quote-fallback" class="form-fallback" role="region" aria-label="Direct Contact Fallback" hidden>
          <h3>Direct Contact Needed to Complete Your Request</h3>
          <p id="quote-fallback-message">
            Online form delivery is currently unavailable on this connection. Send your pre-filled estimate details directly to our Dayton team by email or call us right now.
          </p>
          <div class="fallback-actions">
            <a id="quote-fallback-mailto" href="${escapeHtml(fallbackMailto)}" class="btn btn-primary btn-sm">
              Email Estimate Details
            </a>
            <a href="${escapeHtml(crm.fallbackPhoneHref || business.phoneHref)}" class="btn btn-dark btn-sm">
              Call ${escapeHtml(crm.fallbackPhone || business.phoneDisplay)}
            </a>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}
