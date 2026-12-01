const FAQ_GROUPS = [
  { key: "residential", label: "Residential Fence Installation" },
  { key: "commercial", label: "Commercial Security & Automatic Gates" },
  { key: "permits", label: "Dayton Permits, HOAs & OHIO811" },
  { key: "warranty", label: "Warranty & Craftsmanship Standards" },
  { key: "general", label: "Pricing, Seasons & Local Identity" },
];

export function renderFaqComparisonPage({ data, basePath, route, layout, schema }) {
  const { business, services, cities, faqs } = data;
  const esc = layout.escapeHtml;
  const serviceBySlug = new Map((services?.services || []).map((s) => [s.slug, s]));

  const allFaqs = FAQ_GROUPS.flatMap((g) => (Array.isArray(faqs[g.key]) ? faqs[g.key] : []));

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "FAQs & Material Comparison", path: "/tools/faq-material-comparison/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
    schema.buildFaqSchema(allFaqs),
  ]);

  const comparisonRows = [
    {
      name: "Wood & Cedar Privacy",
      route: "fences/wood-cedar/",
      price: serviceBySlug.get("wood-cedar")?.priceDisplay || "~$32–$44 / ft",
      lifespan: "15–20+ yrs (w/ care)",
      maintenance: "Moderate (stain/seal every 2–4 yrs)",
      privacy: "Full privacy",
      poolCode: "Yes (with compliant latch)",
      hoaFit: "High (warm classic look)",
      clayWind: "Strong w/ 36\" footings & steel-post upgrade",
    },
    {
      name: "Vinyl Privacy Fence",
      route: "fences/vinyl/",
      price: serviceBySlug.get("vinyl")?.priceDisplay || "~$38–$54 / ft",
      lifespan: "25–30+ yrs",
      maintenance: "Very Low (rinse w/ hose)",
      privacy: "Full privacy (zero gaps)",
      poolCode: "Yes (5'–6' privacy)",
      hoaFit: "High in Beavercreek & Centerville",
      clayWind: "High w/ aluminum-reinforced rails",
    },
    {
      name: "Ornamental Aluminum / Pool",
      route: "fences/aluminum-pool/",
      price: serviceBySlug.get("aluminum-pool")?.priceDisplay || "~$34–$50 / ft",
      lifespan: "30+ yrs",
      maintenance: "Very Low (powder-coated)",
      privacy: "Open visibility",
      poolCode: "Best choice (ICC pool-code spec)",
      hoaFit: "Highest (preferred by strict HOAs)",
      clayWind: "Excellent (open pickets resist wind)",
    },
    {
      name: "Residential Chain-Link",
      route: "fences/chain-link/",
      price: serviceBySlug.get("chain-link")?.priceDisplay || "~$20–$30 / ft",
      lifespan: "20–25+ yrs",
      maintenance: "Very Low",
      privacy: "Open (optional slats)",
      poolCode: "Check local mesh-size code",
      hoaFit: "Restricted/banned in some suburbs",
      clayWind: "Excellent (galvanized/black vinyl steel)",
    },
    {
      name: "Commercial Perimeter & Auto Gates",
      route: "commercial/automatic-gates/",
      price: serviceBySlug.get("automatic-gates")?.priceDisplay || "Turnkey Bid",
      lifespan: "25–30+ yrs",
      maintenance: "Scheduled operator checkups",
      privacy: "Open or screened/enclosed",
      poolCode: "N/A (UL 325 access safety)",
      hoaFit: "Commercial & industrial zoning",
      clayWind: "Engineered Schedule 40 piers & steel frames",
    },
  ];

  const faqSectionsHtml = FAQ_GROUPS.map((group) => {
    const items = Array.isArray(faqs[group.key]) ? faqs[group.key] : [];
    if (items.length === 0) return "";
    return `<div style="margin-bottom:36px;">
        <h3 style="margin-bottom:14px; font-size:1.3rem;">${esc(group.label)}</h3>
        <div class="faq-list">
          ${items
            .map(
              (faq) => `<details class="faq-item">
            <summary>${esc(faq.question)}</summary>
            <div class="faq-body">${esc(faq.answer)}</div>
          </details>`
            )
            .join("\n          ")}
        </div>
      </div>`;
  }).join("\n      ");

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Homeowner &amp; Commercial Decision Guide</span>
        <h1>Dayton Fence FAQs &amp; Side-by-Side Material Comparison</h1>
        <p class="hero-lead">
          Compare installed pricing, lifespan, upkeep, pool-code compliance, HOA approval, and Ohio clay-soil durability across every fence system &mdash; plus straight answers to the ${allFaqs.length} questions Dayton property owners ask most.
        </p>
        <div class="hero-actions" style="margin-bottom:0;">
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-primary">Launch Ballpark Estimator</a>
          <a href="${esc(basePath)}contact/" class="btn btn-secondary">Ask Our Dayton Team</a>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Material Matrix</span>
          <h2>Side-by-Side Fence Material Comparison for Ohio Yards</h2>
          <p>Use this matrix to weigh upfront installed cost against maintenance, HOA acceptance, pool-safety compliance, and Miami Valley weather performance.</p>
        </div>

        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>Fence Material</th>
                <th>Installed $/ft</th>
                <th>Expected Lifespan</th>
                <th>Maintenance</th>
                <th>Privacy</th>
                <th>Pool-Code</th>
                <th>HOA Fit</th>
                <th>Miami Valley Clay / Wind</th>
              </tr>
            </thead>
            <tbody>
              ${comparisonRows
                .map(
                  (r) => `<tr>
                <td><strong><a href="${esc(basePath)}${esc(r.route)}">${esc(r.name)}</a></strong></td>
                <td class="num-cell">${esc(r.price)}</td>
                <td>${esc(r.lifespan)}</td>
                <td>${esc(r.maintenance)}</td>
                <td>${esc(r.privacy)}</td>
                <td>${esc(r.poolCode)}</td>
                <td>${esc(r.hoaFit)}</td>
                <td>${esc(r.clayWind)}</td>
              </tr>`
                )
                .join("\n              ")}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Complete FAQ Library</span>
          <h2>Frequently Asked Questions (${allFaqs.length} Topics)</h2>
          <p>Organized by residential installation, commercial automatic gates, local permits &amp; OHIO811, warranties, and Dayton-area scheduling.</p>
        </div>
        ${faqSectionsHtml}
        <div style="margin-top:24px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-primary" style="white-space:normal; text-align:center;">Calculate Your Ballpark Estimate &rarr;</a>
          <a href="${esc(basePath)}tools/permit-checker/" class="btn btn-secondary" style="white-space:normal; text-align:center;">Check 11-City Permit Rules</a>
          <a href="${esc(basePath)}contact/" class="btn btn-dark" style="white-space:normal; text-align:center;">Contact Upright Fence LLC</a>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Fence FAQs & Material Comparison | Wood vs. Vinyl vs. Aluminum in Dayton, OH — Upright Fence",
    description:
      "Compare wood cedar, vinyl, pool aluminum, chain-link, and commercial fences side-by-side plus 16 answers on Dayton fence permits, OHIO811, frost-line depth, and automatic gates.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
