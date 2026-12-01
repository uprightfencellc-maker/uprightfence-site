export function renderContactPage({ data, basePath, route, layout, schema, partials }) {
  const { business, cities, crm } = data;
  const esc = layout.escapeHtml;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Contact & Free Estimate", path: "/contact/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Dayton &amp; Miami Valley Scheduling</span>
        <h1>Request Your Free On-Site Fence Estimate or Commercial Bid</h1>
        <p class="hero-lead">
          Call or text <a href="${esc(business.phoneHref)}" style="font-weight:700; text-decoration:underline;">${esc(business.phoneDisplay)}</a> or send your project specs below. Every estimate includes an on-site property-line and slope walkthrough with clear, itemized written pricing &mdash; never high-pressure sales tactics.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">${esc(business.address.full)}</span>
          <span class="subpage-badge">${esc(business.hours.display)}</span>
          <span class="subpage-badge">Free Written Itemized Estimates</span>
        </div>
      </div>
    </section>

    ${partials.quoteSection.renderQuoteSection({
      business,
      crm,
      basePath,
      defaultMode: "residential",
      defaultMaterial: "cedar",
      sectionId: "estimate",
      eyebrow: "Direct Dayton Office",
      heading: "Speak Directly With Upright Fence LLC",
      subheading:
        "Reach our Dayton team by phone, email, or the dual-mode residential/commercial project form. Already used our ballpark estimator? Your dimensions carry over automatically.",
    })}

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">4-County Miami Valley Coverage</span>
          <h2>Where Our Dayton Crews Install Every Week</h2>
          <p>Based at ${esc(business.address.full)}, we dispatch daily across ${esc(business.serviceCounties.join(", "))}.</p>
        </div>
        <div class="checklist-grid">
          <div class="check-item">
            <div class="check-num">PRIMARY CITIES</div>
            <h3>11 Core Suburbs &amp; Municipalities</h3>
            <p>
              ${cities
                .map(
                  (c) =>
                    `<a href="${esc(basePath)}${esc(c.route)}" style="text-decoration:underline; margin-right:8px; display:inline-block;">${esc(c.name)}</a>`
                )
                .join(" ")}
            </p>
          </div>
          <div class="check-item">
            <div class="check-num">EXTENDED MIAMI VALLEY</div>
            <h3>Surrounding Communities</h3>
            <p>${esc(business.secondaryCities.join(" · "))}. Not sure if your address is in range? Call <a href="${esc(business.phoneHref)}">${esc(business.phoneDisplay)}</a> to confirm.</p>
          </div>
        </div>
        <div style="margin-top:24px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Try the 30-Second Ballpark Estimator</a>
          <a href="${esc(basePath)}tools/permit-checker/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Check Your City&apos;s Permit Rules</a>
          <a href="${esc(basePath)}service-areas/" class="btn btn-dark btn-sm" style="white-space:normal; text-align:center;">View Full Service Area Map &rarr;</a>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Contact Upright Fence | Free Fence Estimate in Dayton, OH — (937) 802-4080",
    description:
      "Request a free residential fence estimate or commercial automatic gate bid from Upright Fence LLC in Dayton, OH. Call (937) 802-4080 or submit your project details online.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: true,
    data,
  });
}
