export function renderPermitCheckerPage({ data, basePath, route, layout, schema, partials }) {
  const { business, cities, faqs } = data;
  const esc = layout.escapeHtml;
  const permitFaqs = Array.isArray(faqs.permits) ? faqs.permits : [];

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "11-City Permit & Zoning Checker", path: "/tools/permit-checker/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
    schema.buildFaqSchema(permitFaqs),
  ]);

  const tableRowsHtml = cities
    .map(
      (c) => `<tr>
          <td><strong><a href="${esc(basePath)}${esc(c.route)}">${esc(c.name)}, ${esc(c.state)}</a></strong></td>
          <td>${esc(c.county)}</td>
          <td><span class="city-permit-pill${c.permitRequired ? "" : " no-permit"}">${c.permitRequired ? "Permit Required" : "Zoning Rules Apply"}</span></td>
          <td>${esc(c.rearHeight)}</td>
          <td>${esc(c.frontHeight)}</td>
          <td>${esc(c.watchout)}</td>
        </tr>`
    )
    .join("\n        ");

  const mainHtml = `
    ${partials.permitChecker.renderPermitChecker({
      cities,
      basePath,
      defaultCity: "dayton",
      headingTag: "h1",
      sectionId: "permits",
      title: "Miami Valley Fence Permit & Zoning Quick-Checker",
      subtitle:
        "Select any of the 11 Dayton-area municipalities below to check permit requirements, rear and front yard height limits, chain-link bans, and HOA watchouts before you build.",
    })}

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">All 11 Municipalities Compared</span>
          <h2>Dayton &amp; Miami Valley Fence Zoning Reference Table</h2>
          <p>Click any city name for full local permit authority info, soil &amp; terrain notes, neighborhoods served, and localized FAQs.</p>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>City</th>
                <th>County</th>
                <th>Permit Status</th>
                <th>Side / Rear Max</th>
                <th>Front Yard Limit</th>
                <th>Key Local Watchout</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Before Post Holes Are Dug</span>
          <h2>OHIO811 Utility Locates, Property Lines &amp; HOA Packages</h2>
        </div>
        <div class="checklist-grid">
          <div class="check-item">
            <div class="check-num">OHIO811 / CALL 811</div>
            <h3>Public Underground Utility Marking</h3>
            <p>Upright Fence coordinates OHIO811 public utility locates (electric, gas, water, telecom) prior to excavation. Remember to let us know about private underground lines like pool heaters, invisible dog fences, or irrigation zones.</p>
          </div>
          <div class="check-item">
            <div class="check-num">HOA &amp; ARB APPROVAL</div>
            <h3>Clean Material Spec Sheets for Your HOA</h3>
            <p>Living in a Beavercreek, Centerville, Bellbrook, or Springboro HOA? We provide written fence height, style, color, and layout summaries so your Architectural Review Board packet moves smoothly.</p>
          </div>
        </div>

        ${
          permitFaqs.length > 0
            ? `<div class="faq-list" style="margin-top:30px;">
          ${permitFaqs
            .map(
              (faq, idx) => `<details class="faq-item"${idx === 0 ? " open" : ""}>
              <summary>${esc(faq.question)}</summary>
              <div class="faq-body">${esc(faq.answer)}</div>
            </details>`
            )
            .join("\n          ")}
        </div>`
            : ""
        }

        <div style="margin-top:26px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}contact/" class="btn btn-primary btn-sm">Ask About Your Exact Address &rarr;</a>
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-secondary btn-sm">Estimate Your Fence Cost</a>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Dayton & Miami Valley Fence Permit Checker (11 Cities) — Upright Fence",
    description:
      "Check fence permit requirements, height limits, and chain-link bans across Dayton, Kettering, Beavercreek, Centerville, Oakwood, Huber Heights, Vandalia, Englewood, Bellbrook, Springboro & Springfield, OH.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
