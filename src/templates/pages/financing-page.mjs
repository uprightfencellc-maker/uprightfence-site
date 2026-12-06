export function renderFinancingPage({ data, basePath, route, layout, schema, partials }) {
  const { business } = data;
  const esc = layout.escapeHtml;
  const fin = business.financing || {};
  const enabled = Boolean(fin.enabled);
  const defaultTerm = Number.isFinite(Number(fin.defaultTermMonths)) && Number(fin.defaultTermMonths) > 0
    ? Math.round(Number(fin.defaultTermMonths))
    : 48;
  const defaultApr = Number.isFinite(Number(fin.estimatedApr)) && Number(fin.estimatedApr) >= 0
    ? Number(fin.estimatedApr)
    : 9.99;
  const defaultAmount = 7500;

  const monthlyRate = defaultApr / 100 / 12;
  const defaultMonthly =
    monthlyRate > 0
      ? Math.round(
          (defaultAmount * (monthlyRate * Math.pow(1 + monthlyRate, defaultTerm))) /
            (Math.pow(1 + monthlyRate, defaultTerm) - 1)
        )
      : Math.round(defaultAmount / defaultTerm);

  const safeProviderUrl =
    typeof fin.providerUrl === "string" && /^https:\/\//i.test(fin.providerUrl.trim())
      ? fin.providerUrl.trim()
      : "";
  const providerName = typeof fin.providerName === "string" ? fin.providerName.trim() : "";

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Financing & Payment Options", path: "/financing/" },
  ];

  const financingFaqs = [
    {
      question: "How do payment milestones work for a Dayton fence installation?",
      answer:
        "Every project starts with a free, itemized written estimate — zero obligation. Once approved, we confirm material lead times, permit requirements, and transparent deposit/final-walkthrough payment terms directly on your written Upright Fence LLC contract.",
    },
    {
      question: "Can I estimate my fence project cost before requesting financing?",
      answer:
        "Yes. Use our Instant Fence Cost Estimator or Satellite Map Yard-Drawing tool to see a realistic Miami Valley installed ballpark range for cedar, vinyl, aluminum, or chain-link before scheduling your free on-site measurement.",
    },
    {
      question: "Does Upright Fence require full payment up front?",
      answer:
        "No. Final payment is only due after your fence is installed, gates are verified for smooth latch alignment, and you complete a final walkthrough with our Dayton crew.",
    },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, data.cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
    schema.buildFaqSchema(financingFaqs),
  ]);

  const statusHeadline = enabled && providerName
    ? `Flexible Monthly Financing via ${providerName}`
    : "Transparent Payment Options & Flexible Monthly Planning";
  const statusCopy = enabled && providerName
    ? `Spread your new Dayton fence investment into predictable monthly payments through ${providerName}, paired with our itemized written on-site estimate.`
    : "Every Upright Fence installation begins with a free, itemized written quote with zero hidden fees. Ask Mathew during your on-site walkthrough about current payment milestones and available monthly financing options.";

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Dayton Fence Budget Planning</span>
        <h1>Fence Financing &amp; Payment Options in Dayton, OH</h1>
        <p class="hero-lead">${esc(statusCopy)}</p>
        <div class="subpage-badges">
          <span class="subpage-badge">Free Itemized Written Estimates</span>
          <span class="subpage-badge">Final Balance Upon Walkthrough</span>
          <span class="subpage-badge">Residential &amp; Commercial Projects</span>
        </div>
        <div class="hero-actions" style="margin-top:24px; margin-bottom:0;">
          ${
            enabled && safeProviderUrl
              ? `<a href="${esc(safeProviderUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Explore ${esc(providerName || "Financing")} Options &rarr;</a>`
              : `<a href="${esc(basePath)}contact/" class="btn btn-primary">Request Free Written Estimate &rarr;</a>`
          }
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-secondary">Launch Fence Cost Estimator</a>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Illustrative Payment Planner</span>
          <h2>${esc(statusHeadline)}</h2>
          <p>Preview illustrative monthly payments by project budget and term length, then lock in an exact written quote on site.</p>
        </div>

        <div
          class="financing-calc-shell"
          data-financing-calc
          data-default-apr="${esc(defaultApr)}"
          data-default-term="${esc(defaultTerm)}"
        >
          <div class="financing-controls">
            <div class="control-group">
              <label class="group-label" for="fin-amount">
                <span>1. Estimated Project Total</span>
                <span id="fin-amount-value" class="control-readout">$${defaultAmount.toLocaleString("en-US")}</span>
              </label>
              <input
                id="fin-amount"
                class="range-input"
                type="range"
                min="2000"
                max="25000"
                step="250"
                value="${defaultAmount}"
              />
              <div class="range-scale">
                <span>$2,000</span>
                <span>$8,000 (avg yard)</span>
                <span>$25,000+</span>
              </div>
            </div>

            <div class="control-group">
              <span class="group-label">2. Illustrative Term Length</span>
              <div class="pill-toggle-row" role="group" aria-label="Select financing term length">
                ${[12, 24, 36, 48, 60]
                  .map((term) => {
                    const active = term === defaultTerm;
                    return `<button type="button" class="pill-opt${active ? " is-active" : ""}" data-fin-term="${term}" aria-pressed="${active ? "true" : "false"}">${term} mos</button>`;
                  })
                  .join("\n                ")}
              </div>
            </div>

            <div class="financing-highlights">
              <div class="financing-highlight-item">
                <span>Written Proposal</span>
                <strong>Itemized Line-by-Line</strong>
              </div>
              <div class="financing-highlight-item">
                <span>Typical Dayton Yard</span>
                <strong>$5,500 &ndash; $8,500</strong>
              </div>
              <div class="financing-highlight-item">
                <span>Final Balance</span>
                <strong>After Walkthrough</strong>
              </div>
            </div>
          </div>

          <aside class="estimator-summary" aria-live="polite">
            <div>
              <div class="summary-label">Illustrative Monthly Estimate</div>
              <div id="fin-monthly" class="estimate-range">~$${defaultMonthly.toLocaleString("en-US")}/mo</div>
              <div id="fin-meta" class="estimate-sub">${defaultTerm} months &middot; ${defaultApr}% illustrative APR</div>
              <p class="estimate-note" style="margin-top:14px;">
                ${esc(fin.disclaimer || "Estimated monthly payment is illustrative only; financing availability, APR, and terms are subject to lender approval.")}
              </p>
            </div>
            <div>
              <a href="${esc(basePath)}contact/" class="btn btn-primary" style="width:100%;">
                Get Your Exact Written Quote &rarr;
              </a>
            </div>
          </aside>
        </div>
      </div>
    </section>

    ${partials.warrantyBand.renderWarrantyBand({ business, basePath, whiteBg: false })}

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Payment &amp; Financing FAQs</span>
          <h2>Common Questions About Fence Pricing &amp; Payments</h2>
        </div>
        <div class="faq-list">
          ${financingFaqs
            .map(
              (f, idx) => `<details class="faq-item"${idx === 0 ? " open" : ""}>
            <summary>${esc(f.question)}</summary>
            <div class="faq-answer"><p>${esc(f.answer)}</p></div>
          </details>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Fence Financing & Payment Options | Dayton, OH — Upright Fence LLC",
    description:
      "Explore transparent fence payment milestones, illustrative monthly budget planning, and free itemized written estimates in Dayton & the Miami Valley from Upright Fence LLC.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
