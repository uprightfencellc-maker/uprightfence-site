export function renderServiceAreasHubPage({ data, basePath, route, layout, schema, partials }) {
  const { business, cities } = data;
  const esc = layout.escapeHtml;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Miami Valley Service Areas", path: "/service-areas/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const countyCards = [
    {
      county: "Montgomery County, OH",
      cities: "Dayton, Kettering, Centerville, Oakwood, Huber Heights, Vandalia, Englewood, Miamisburg, West Carrollton, Trotwood, Brookville, Clayton",
      note: "Home base at 4231 Old Troy Pike in Dayton — fast on-site estimates and commercial dispatch along I-75, I-70, and I-675.",
    },
    {
      county: "Greene County, OH",
      cities: "Beavercreek, Bellbrook, Fairborn, Xenia, Sugarcreek Township",
      note: "Deep familiarity with Beavercreek's residential chain-link ban, HOA architectural review packets, and hilly creek-bed lots.",
    },
    {
      county: "Miami & Warren Counties, OH",
      cities: "Springboro, Tipp City, Troy, Huber Heights (Miami Co. side)",
      note: "Serving fast-growing southern and northern suburbs with pool-code aluminum, vinyl privacy, and western red cedar installations.",
    },
    {
      county: "Clark County, OH",
      cities: "Springfield, New Carlisle, Enon",
      note: "Residential privacy fencing, farm/acreage runs, and industrial security perimeters along the I-70 corridor.",
    },
  ];

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">4-County Local Fence Coverage</span>
        <h1>Dayton &amp; Miami Valley Fence Service Areas</h1>
        <p class="hero-lead">
          Dispatched daily from our Dayton shop at <strong>${esc(business.address.full)}</strong> across Montgomery, Greene, Miami, and Clark counties &mdash; with localized permit knowledge for every municipality we serve.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">${cities.length} Dedicated City Fence Guides</span>
          <span class="subpage-badge">4 Counties Served</span>
          <span class="subpage-badge">Residential &amp; Commercial</span>
        </div>
        <div class="hero-actions" style="margin-bottom:0;">
          <a href="${esc(basePath)}tools/permit-checker/" class="btn btn-primary">Open 11-City Permit Checker</a>
          <a href="${esc(basePath)}contact/" class="btn btn-secondary">Request On-Site Estimate</a>
        </div>
      </div>
    </section>

    ${partials.serviceAreaMap.renderServiceAreaMap({
      cities,
      business,
      basePath,
      sectionId: "service-areas-map",
      title: "Interactive Miami Valley Coverage Map & City Directory",
      subtitle:
        "Click any city node on the map or select a municipality card to review local fence permits, rear/front height rules, soil notes, and recommended fence materials.",
    })}

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">County-by-County Dispatch</span>
          <h2>Four-County Miami Valley Territory</h2>
          <p>We handle residential neighborhoods, rural acreage, and commercial/industrial facilities throughout greater Dayton.</p>
        </div>
        <div class="checklist-grid">
          ${countyCards
            .map(
              (c) => `<div class="check-item">
            <div class="check-num">${esc(c.county)}</div>
            <h3>${esc(c.cities)}</h3>
            <p>${esc(c.note)}</p>
          </div>`
            )
            .join("\n          ")}
        </div>

        <div class="prose-card" style="max-width:100%; margin-top:28px;">
          <span class="eyebrow">Additional Communities Served</span>
          <h3 style="margin-top:0;">Surrounding Miami Valley Towns &amp; Townships</h3>
          <p>
            In addition to our 11 core municipal guides above, Upright Fence regularly installs residential and commercial fencing in:
            <strong>${esc(business.secondaryCities.join(" · "))}</strong>.
          </p>
          <div style="display:flex; flex-wrap:wrap; gap:12px; margin-top:14px;">
            <a href="${esc(basePath)}contact/" class="btn btn-primary btn-sm" style="white-space:normal; text-align:center;">Confirm Your Address &amp; Book Estimate &rarr;</a>
            <a href="${esc(business.phoneHref)}" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Call ${esc(business.phoneDisplay)}</a>
          </div>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Service Areas | Dayton, Kettering, Beavercreek, Centerville & Miami Valley — Upright Fence",
    description:
      "Upright Fence LLC serves Dayton, Kettering, Beavercreek, Centerville, Oakwood, Huber Heights, Vandalia, Englewood, Bellbrook, Springboro, Springfield & 4 Miami Valley counties.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
