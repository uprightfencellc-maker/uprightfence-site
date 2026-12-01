export function renderFenceEstimatorPage({ data, basePath, route, layout, schema, partials }) {
  const { business, services, cities } = data;
  const esc = layout.escapeHtml;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Instant Fence Estimator", path: "/tools/fence-estimator/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const mainHtml = `
    ${partials.estimator.renderEstimator({
      services,
      business,
      basePath,
      defaultMaterial: "cedar",
      hasInlineEstimate: false,
      headingTag: "h1",
      sectionId: "estimator",
      title: "Instant Dayton Ballpark Fence Cost Estimator",
      subtitle:
        "No email or phone gatekeeping. Select your fence system, approximate linear footage, height, gates, and tear-out needs to calculate a realistic 2026 Miami Valley installed price range.",
    })}

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">How Our Ballpark Math Works</span>
          <h2>Transparent 2026 Miami Valley Pricing Methodology</h2>
          <p>Our estimator uses the same baseline installed rates our Dayton estimators reference during site walks &mdash; never artificially low teaser numbers.</p>
        </div>

        <div class="checklist-grid">
          <div class="check-item">
            <div class="check-num">INCLUDED IN BALLPARK</div>
            <h3>Materials, Concrete Footings &amp; Labor</h3>
            <p>Includes commercial-grade posts set 30&ndash;36&quot;+ deep in concrete below southwest Ohio&apos;s frost line, quality hardware, full installation, and cleanup ($1,800 minimum job).</p>
          </div>
          <div class="check-item">
            <div class="check-num">CONFIRMED ON SITE</div>
            <h3>Slopes, Tree Roots, Permits &amp; Access</h3>
            <p>Steep grade transitions, limestone/root excavation, custom cantilever automation, and municipal permit fees are confirmed transparently during your free on-site walkthrough.</p>
          </div>
        </div>

        <div style="margin-top:26px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}tools/dayton-fence-cost-guide/" class="btn btn-dark btn-sm" style="white-space:normal; text-align:center;">Read Full 2026 Dayton Fence Cost Guide &rarr;</a>
          <a href="${esc(basePath)}tools/permit-checker/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Check 11-City Permit Rules</a>
          <a href="${esc(basePath)}tools/faq-material-comparison/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Compare Materials Side-by-Side</a>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Deep-Dive System Specs</span>
          <h2>Explore Dedicated Material &amp; Commercial Pages</h2>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px;">
          ${services.services
            .map(
              (s) =>
                `<a href="${esc(basePath)}${esc(s.route)}" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">${esc(s.shortName)} (${esc(s.priceDisplay)})</a>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Instant Dayton Fence Cost Estimator | 2026 Installed Ballpark Calculator — Upright Fence",
    description:
      "Calculate your 2026 Dayton, OH fence installation ballpark in 30 seconds. Compare Western Red Cedar, vinyl, pool aluminum, chain-link, and commercial security pricing with gates & tear-out.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
