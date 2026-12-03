export function renderCityDetailPage(city, { data, basePath, route, layout, schema, partials }) {
  const { business, services, cities } = data;
  const esc = layout.escapeHtml;

  const serviceBySlug = new Map(services.services.map((s) => [s.slug, s]));
  const cityBySlug = new Map(cities.map((c) => [c.slug, c]));

  const recommended = (city.recommendedMaterials || [])
    .map((slug) => serviceBySlug.get(slug))
    .filter(Boolean);

  const nearby = (city.nearbySlugs || [])
    .map((slug) => cityBySlug.get(slug))
    .filter(Boolean);

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Service Areas", path: "/service-areas/" },
    { name: `${city.name}, ${city.state}`, path: `/${city.route}` },
  ];

  const residentialServices = services.services.filter((s) => s.category === "residential");
  const priceSource = residentialServices.length > 0 ? residentialServices : services.services;
  const cityLows = priceSource.map((s) => s.lowPerFt).filter(Number.isFinite);
  const cityHighs = priceSource.map((s) => s.highPerFt).filter(Number.isFinite);
  const lowPerFt = cityLows.length > 0 ? Math.min(...cityLows) : 20;
  const highPerFt = cityHighs.length > 0 ? Math.max(...cityHighs) : 54;

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildServiceSchema(
      {
        name: `Fence Installation in ${city.name}, ${city.state}`,
        route: city.route,
        categoryLabel: "Residential & Commercial Fencing",
        summary: `Custom wood cedar, vinyl privacy, pool-code aluminum, chain-link, and commercial automatic gate installation in ${city.name}, OH (${city.county}).`,
        lowPerFt,
        highPerFt,
      },
      business,
      { city }
    ),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
    schema.buildFaqSchema(city.faqs || []),
  ]);

  const quoteCityUrl = `${basePath}contact/?city=${encodeURIComponent(city.name)}`;
  const permitCityUrl = `${basePath}tools/permit-checker/?city=${encodeURIComponent(city.key)}`;

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">${esc(city.county)} &middot; Local Fence Contractor</span>
        <h1>Fence Installation &amp; Permit Guide in ${esc(city.name)}, ${esc(city.state)}</h1>
        <p class="hero-lead">
          Locally owned in nearby Dayton since ${esc(business.foundedYear)}, Upright Fence LLC builds frost-line cedar privacy, vinyl, pool-code aluminum, chain-link, and commercial automatic gate systems engineered for ${esc(city.name)} properties and municipal zoning standards.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">${city.permitRequired ? "Fence Permit Required" : "Zoning Rules Apply"}</span>
          <span class="subpage-badge">Rear / Side Max: ${esc(city.rearHeight)}</span>
          <span class="subpage-badge">${esc(city.county)}</span>
        </div>
        <div class="hero-actions" style="margin-bottom:0;">
          <a href="${esc(quoteCityUrl)}" class="btn btn-primary" style="white-space:normal; text-align:center;">Request Free ${esc(city.name)} Estimate &rarr;</a>
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-secondary" style="white-space:normal; text-align:center;">Calculate Ballpark Cost</a>
          <a href="${esc(permitCityUrl)}" class="btn btn-secondary" style="white-space:normal; text-align:center;">Open Permit Checker</a>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Local Municipal Rules</span>
          <h2>${esc(city.name)}, OH Fence Permit &amp; Zoning Summary</h2>
          <p>Key municipal height rules, permit authority details, and neighborhood watchouts we verify before digging in ${esc(city.name)}.</p>
        </div>

        <div class="permit-shell">
          <div class="permit-result">
            <div>
              <h3 style="font-size:1.4rem; margin-bottom:4px;">${esc(city.fullName || `City of ${city.name}, ${city.state}`)}</h3>
              <p style="font-size:0.88rem; color:var(--slate-500); margin:0 0 12px;">
                Authority: <strong>${esc(city.permitAuthority)}</strong>
              </p>
              <div class="permit-facts">
                <div class="permit-fact">
                  <span>Permit Requirement</span>
                  <strong>${esc(city.permitSummary)}</strong>
                </div>
                <div class="permit-fact">
                  <span>Side &amp; Rear Yard Max</span>
                  <strong>${esc(city.rearHeight)}</strong>
                </div>
                <div class="permit-fact">
                  <span>Front Yard Limit</span>
                  <strong>${esc(city.frontHeight)}</strong>
                </div>
                <div class="permit-fact">
                  <span>Local Watchout / HOA</span>
                  <strong>${esc(city.watchout)}</strong>
                </div>
              </div>
            </div>

            <div class="permit-callout">
              <h4>How Upright Fence Helps in ${esc(city.name)}</h4>
              <p>${esc(city.tip)}</p>
              <div style="display:flex; flex-wrap:wrap; gap:10px;">
                <a href="${esc(quoteCityUrl)}" class="btn btn-dark btn-sm" style="white-space:normal; text-align:center;">Schedule ${esc(city.name)} Site Walk &rarr;</a>
                <a href="${esc(business.phoneHref)}" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Call ${esc(business.phoneDisplay)}</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="review-featured-grid">
          <div class="prose-card" style="max-width:100%;">
            <span class="eyebrow">Local Soil &amp; Terrain</span>
            <h2 style="margin-top:0; font-size:1.45rem;">Building for ${esc(city.name)} Ground Conditions</h2>
            <p>${esc(city.soilTerrain)}</p>
            <p style="margin-bottom:0;">
              Every ${esc(city.name)} installation follows our <strong>SPEC UF-36C</strong> frost-line standard (30&ndash;36&quot;+ concrete-set footings, OHIO811 utility locates, and property-pin verification) so gates stay latched and fence lines stay straight through Ohio freeze-thaw cycles.
            </p>
          </div>

          <div class="prose-card" style="max-width:100%;">
            <span class="eyebrow">Local Neighborhoods</span>
            <h2 style="margin-top:0; font-size:1.45rem;">${esc(city.name)} Areas We Serve</h2>
            <p>Our Dayton crews work throughout ${esc(city.name)}, including:</p>
            <ul class="spec-list">
              ${(city.neighborhoods || []).map((n) => `<li>${esc(n)}</li>`).join("\n              ")}
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Best-Fit Systems for ${esc(city.name)}</span>
          <h2>Recommended Fence Materials in ${esc(city.name)}, OH</h2>
          <p>Top fence styles chosen by ${esc(city.name)} homeowners and commercial sites based on local zoning rules, HOA aesthetics, and terrain.</p>
        </div>

        <div class="services-grid">
          ${recommended
            .map((svc, idx) => {
              const visualHtml =
                svc.image?.isStarterPhoto && svc.image?.jpg
                  ? partials.visuals.renderResponsivePicture({
                      basePath,
                      srcWebp: svc.image.webp,
                      srcWebpSm: svc.image.webpSm,
                      srcJpg: svc.image.jpg,
                      width: svc.image.width || 960,
                      height: svc.image.height || 536,
                      alt: svc.image.alt || svc.name,
                      sizes: "(max-width: 768px) 100vw, 33vw",
                    })
                  : partials.visuals.renderFenceElevation(svc.image?.svgType || svc.key, {
                      uid: `city-${city.key}-${svc.slug}-${idx}`,
                      viewBox: "0 0 400 220",
                      decorative: true,
                    });

              return `<article class="service-card">
            <div class="service-visual">${visualHtml}</div>
            <div class="service-body">
              <div class="service-meta">${esc(svc.categoryLabel)} &middot; ${esc(svc.bestFor)}</div>
              <h3><a href="${esc(basePath)}${esc(svc.route)}" style="text-decoration:none;">${esc(svc.name)}</a></h3>
              <p>${esc(svc.summary)}</p>
              <div class="service-footer">
                <span class="service-price">${esc(svc.priceDisplay)}</span>
                <a href="${esc(basePath)}${esc(svc.route)}" class="text-link">Specs &amp; Pricing &rarr;</a>
              </div>
            </div>
          </article>`;
            })
            .join("\n          ")}
        </div>
      </div>
    </section>

    ${
      Array.isArray(city.faqs) && city.faqs.length > 0
        ? `<section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">${esc(city.name)} Local FAQs</span>
          <h2>Frequently Asked Fence Questions in ${esc(city.name)}, OH</h2>
        </div>
        <div class="faq-list">
          ${city.faqs
            .map(
              (faq, idx) => `<details class="faq-item"${idx === 0 ? " open" : ""}>
            <summary>${esc(faq.question)}</summary>
            <div class="faq-body">${esc(faq.answer)}</div>
          </details>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>`
        : ""
    }

    ${
      nearby.length > 0
        ? `<section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Nearby Communities</span>
          <h2>Also Serving Suburbs Adjacent to ${esc(city.name)}</h2>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px;">
          ${nearby
            .map(
              (nb) =>
                `<a href="${esc(basePath)}${esc(nb.route)}" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">${esc(nb.name)}, ${esc(nb.state)} Fence Guide &rarr;</a>`
            )
            .join("\n          ")}
        </div>
      </div>
    </section>`
        : ""
    }

    ${partials.serviceAreaMap.renderServiceAreaMap({
      cities,
      business,
      basePath,
      currentSlug: city.slug,
      sectionId: "service-areas-map",
      title: `Explore All 11 Miami Valley Service Areas`,
      subtitle: `${city.name} is highlighted below. Click any neighboring city to compare permit watchouts and local fence installation guides.`,
    })}
  `;

  return layout.renderPage({
    route,
    title: `${city.name}, OH Fence Contractor | Permits, Wood, Vinyl & Pool Fences — Upright Fence`,
    description: `Trusted fence installation in ${city.name}, ${city.state} (${city.county}). ${city.permitSummary} Get 2026 pricing on cedar, vinyl, pool aluminum, chain-link & commercial gates from Upright Fence LLC.`,
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
