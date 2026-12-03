export function renderResidentialHubPage({ data, basePath, route, layout, schema, partials }) {
  const { business, services, cities } = data;
  const esc = layout.escapeHtml;

  const residentialServices = services.services.filter((s) => s.category === "residential");
  const resLows = residentialServices.map((s) => s.lowPerFt).filter(Number.isFinite);
  const resHighs = residentialServices.map((s) => s.highPerFt).filter(Number.isFinite);
  const lowPerFt = resLows.length > 0 ? Math.min(...resLows) : 20;
  const highPerFt = resHighs.length > 0 ? Math.max(...resHighs) : 54;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Residential Fences", path: "/residential/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildServiceSchema(
      {
        name: "Residential Fence Installation in Dayton, OH",
        route: "residential/",
        categoryLabel: "Residential Fencing",
        summary:
          "Custom Western Red Cedar, vinyl privacy, ornamental pool-code aluminum, and residential chain-link fencing installed across Dayton and the Miami Valley.",
        lowPerFt,
        highPerFt,
      },
      business
    ),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const cardsHtml = residentialServices
    .map((svc, idx) => {
      const visualHtml = svc.image?.isStarterPhoto && svc.image?.jpg
        ? partials.visuals.renderResponsivePicture({
            basePath,
            srcWebp: svc.image.webp,
            srcWebpSm: svc.image.webpSm,
            srcJpg: svc.image.jpg,
            width: svc.image.width || 960,
            height: svc.image.height || 536,
            alt: svc.image.alt || svc.name,
            sizes: "(max-width: 768px) 100vw, 50vw",
            priority: idx === 0,
          })
        : partials.visuals.renderFenceElevation(svc.image?.svgType || svc.key, {
            uid: `res-hub-${svc.slug}-${idx}`,
            viewBox: "0 0 400 220",
            decorative: true,
          });

      return `<article class="service-card">
          <div class="service-visual">${visualHtml}</div>
          <div class="service-body">
            <div class="service-meta">${esc(svc.bestFor)}</div>
            <h3><a href="${esc(basePath)}${esc(svc.route)}" style="text-decoration:none;">${esc(svc.name)}</a></h3>
            <p>${esc(svc.summary)}</p>
            <div class="service-footer">
              <span class="service-price">${esc(svc.priceDisplay)}</span>
              <a href="${esc(basePath)}${esc(svc.route)}" class="text-link">Specs &amp; Pricing &rarr;</a>
            </div>
          </div>
        </article>`;
    })
    .join("\n        ");

  const comparisonRows = residentialServices
    .map(
      (svc) => `<tr>
          <td><strong><a href="${esc(basePath)}${esc(svc.route)}">${esc(svc.name)}</a></strong></td>
          <td class="num-cell">${esc(svc.priceDisplay)}</td>
          <td>${esc(svc.bestFor)}</td>
          <td>${esc(svc.timeline)}</td>
          <td>${svc.zoningWarning ? "Restricted in some suburbs" : "Widely approved"}</td>
        </tr>`
    )
    .join("\n        ");

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Miami Valley Homeowners</span>
        <h1>Residential Fence Installation in Dayton, OH</h1>
        <p class="hero-lead">
          Privacy for your backyard, secure enclosures for dogs, and ICC-compliant pool barriers across Dayton, Kettering, Beavercreek, Centerville, Oakwood, and Springboro &mdash; engineered for Ohio clay soil and installed plumb from the ground up.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">30&ndash;36&quot;+ Frost-Line Footings</span>
          <span class="subpage-badge">OHIO811 Locate &amp; Permit Guidance</span>
          <span class="subpage-badge">Old Fence Tear-Out Available</span>
        </div>
        <div class="hero-actions" style="margin-bottom:0;">
          <a href="#estimator" class="btn btn-primary">Estimate Your Backyard Fence</a>
          <a href="${esc(basePath)}contact/" class="btn btn-secondary">Request Free On-Site Quote</a>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Four Proven Residential Systems</span>
          <h2>Choose the Right Material for Your Yard &amp; HOA</h2>
          <p>Explore detailed specifications, local installed pricing, height options, and Dayton zoning watchouts for every residential fence system we build.</p>
        </div>
        <div class="services-grid">
          ${cardsHtml}
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">At-a-Glance Comparison</span>
          <h2>Side-by-Side Dayton Residential Fence Comparison</h2>
          <p>Compare typical 2026 Miami Valley installed cost ranges, primary strengths, build duration, and municipal zoning considerations.</p>
        </div>
        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>Fence System</th>
                <th>Typical Installed Cost</th>
                <th>Best For</th>
                <th>Typical Build Time</th>
                <th>Local Zoning Fit</th>
              </tr>
            </thead>
            <tbody>
              ${comparisonRows}
            </tbody>
          </table>
        </div>
        <div style="margin-top:20px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}tools/faq-material-comparison/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Full Material Comparison &amp; FAQs</a>
          <a href="${esc(basePath)}tools/permit-checker/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Check Your City&apos;s Fence Permit Rules</a>
          <a href="${esc(basePath)}tools/dayton-fence-cost-guide/" class="btn btn-dark btn-sm" style="white-space:normal; text-align:center;">2026 Dayton Cost Guide &rarr;</a>
        </div>
      </div>
    </section>

    ${partials.warrantyBand.renderWarrantyBand({
      business,
      basePath,
      sectionId: "warranty",
    })}

    ${partials.estimator.renderEstimator({
      services,
      business,
      basePath,
      defaultMaterial: "cedar",
      hasInlineEstimate: false,
      headingTag: "h2",
      sectionId: "estimator",
      title: "Calculate Your Backyard Fence Ballpark",
      subtitle: "Compare cedar, vinyl, pool aluminum, and chain-link pricing side-by-side before scheduling your free on-site layout walkthrough.",
    })}

    ${partials.processSteps.renderProcessSteps({
      basePath,
      sectionId: "process",
    })}
  `;

  return layout.renderPage({
    route,
    title: "Residential Fence Installation in Dayton, OH | Wood, Vinyl, Aluminum & Chain-Link — Upright Fence",
    description:
      "Compare residential wood cedar, vinyl privacy, pool-code aluminum, and chain-link fences in Dayton & the Miami Valley. Transparent 2026 installed pricing and free on-site estimates.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
