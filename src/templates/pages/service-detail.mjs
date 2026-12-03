export function renderServiceDetailPage(service, { data, basePath, route, layout, schema, partials }) {
  const { business, services, cities, projects } = data;
  const esc = layout.escapeHtml;
  const isCommercial = service.category === "commercial";
  const hubCrumb = isCommercial
    ? { name: "Commercial & Automatic Gates", path: "/commercial/" }
    : { name: "Residential Fences", path: "/residential/" };

  const breadcrumbs = [
    { name: "Home", path: "/" },
    hubCrumb,
    { name: service.name, path: `/${service.route}` },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildServiceSchema(service, business),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
    schema.buildFaqSchema(service.faqs || []),
  ]);

  const heroVisualHtml =
    service.image?.isStarterPhoto && service.image?.jpg
      ? partials.visuals.renderResponsivePicture({
          basePath,
          srcWebp: service.image.webp,
          srcWebpSm: service.image.webpSm,
          srcJpg: service.image.jpg,
          width: service.image.width || 960,
          height: service.image.height || 536,
          alt: service.image.alt || service.name,
          sizes: "(max-width: 1024px) 100vw, 45vw",
          priority: true,
        })
      : `<div class="service-visual" style="height:auto; aspect-ratio:400/240; background:#f8f6f1; padding:12px;">${partials.visuals
          .renderFenceElevation(service.image?.svgType || service.key, {
            uid: `svc-hero-${service.slug}`,
            viewBox: "0 0 400 240",
            decorative: false,
            ariaLabel: service.image?.alt || `${service.name} architectural elevation`,
          })
          .replace("<svg ", '<svg style="width:100%;height:auto;display:block;" ')}</div>`;

  // Config-driven Pricing Table (4', 6', 8' per-LF + 150', 200', 300' totals)
  const heightMults = service.heightMultipliers || { "4": 0.88, "6": 1.0, "8": 1.24 };
  const heightRows = [4, 6, 8]
    .map((h) => {
      const m = Number(heightMults[String(h)] ?? 1.0);
      const lowFt = Math.round(service.lowPerFt * m);
      const highFt = Math.round(service.highPerFt * m);
      const calc150 = partials.estimator.calculateEstimate(services, {
        material: service.estimatorKey,
        feet: 150,
        height: h,
        walkGates: 1,
        driveGates: 0,
        tearOut: false,
      });
      const calc200 = partials.estimator.calculateEstimate(services, {
        material: service.estimatorKey,
        feet: 200,
        height: h,
        walkGates: 1,
        driveGates: 0,
        tearOut: false,
      });
      const calc300 = partials.estimator.calculateEstimate(services, {
        material: service.estimatorKey,
        feet: 300,
        height: h,
        walkGates: 1,
        driveGates: 0,
        tearOut: false,
      });
      return `<tr>
          <td><strong>${h}&apos; Height</strong></td>
          <td class="num-cell">$${lowFt}&ndash;$${highFt} / ft</td>
          <td class="num-cell">${esc(calc150.rangeText)}</td>
          <td class="num-cell">${esc(calc200.rangeText)}</td>
          <td class="num-cell">${esc(calc300.rangeText)}</td>
        </tr>`;
    })
    .join("\n        ");

  const relatedProjects = projects.filter(
    (p) => p.serviceSlug === service.slug || p.materialKey === service.estimatorKey
  );

  const relatedProjectsHtml =
    relatedProjects.length > 0
      ? `<section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Local Project Examples</span>
          <h2>Recent ${esc(service.shortName)} Work in the Miami Valley</h2>
          <p>Specs and layouts from recent installations across Dayton and surrounding suburbs.</p>
        </div>
        <div class="gallery-grid">
          ${relatedProjects
            .map((proj, idx) => {
              const visualHtml = partials.visuals.renderProjectVisual(proj, {
                basePath,
                uid: `svc-rel-${service.slug}-${proj.id}-${idx}`,
              });
              return `<article class="project-card">
                <div class="project-thumb">${visualHtml}</div>
                <div class="project-info">
                  <div class="project-loc">${esc(proj.city)} &middot; ${esc(proj.categoryLabel)}</div>
                  <h3>${esc(proj.title)}</h3>
                  <p class="project-specs">${esc(proj.specs)}</p>
                  <p style="font-size:0.86rem; margin:10px 0 0;">${esc(proj.summary)}</p>
                </div>
              </article>`;
            })
            .join("\n          ")}
        </div>
        <div style="margin-top:22px;">
          <a href="${esc(basePath)}gallery/" class="btn btn-secondary btn-sm">Explore Full Interactive Gallery &rarr;</a>
        </div>
      </div>
    </section>`
      : "";

  const siblingServices = services.services.filter((s) => s.slug !== service.slug);
  const quoteHref = isCommercial
    ? `${basePath}contact/?mode=commercial&material=commercial`
    : `${basePath}contact/?material=${encodeURIComponent(service.estimatorKey)}`;
  const estimatorHref = `${basePath}tools/fence-estimator/?material=${encodeURIComponent(service.estimatorKey)}`;

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container subpage-hero-grid">
        <div>
          <span class="eyebrow">${esc(service.categoryLabel)} &middot; Dayton &amp; Miami Valley</span>
          <h1>${esc(service.name)} in Dayton, OH</h1>
          <p class="hero-lead">${esc(service.summary)}</p>
          <div class="subpage-badges">
            <span class="subpage-badge">${esc(service.priceDisplay)}</span>
            <span class="subpage-badge">Build Time: ${esc(service.timeline)}</span>
            <span class="subpage-badge">Best For: ${esc(service.bestFor)}</span>
          </div>
          <div class="hero-actions" style="margin-bottom:0;">
            <a href="${esc(quoteHref)}" class="btn btn-primary" style="white-space:normal; text-align:center;">
              ${isCommercial ? "Request Commercial Bid &rarr;" : `Get Free ${esc(service.shortName)} Quote &rarr;`}
            </a>
            <a href="${esc(estimatorHref)}" class="btn btn-secondary" style="white-space:normal; text-align:center;">Calculate Ballpark Cost</a>
          </div>
        </div>

        <div class="hero-media">
          <div class="hero-photo-frame">
            ${heroVisualHtml}
            <div class="photo-caption-bar">
              <strong>${esc(service.name)}</strong>
              <span class="photo-caption-tag">${esc(service.priceDisplay)}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    ${
      service.zoningWarning
        ? `<section class="section" style="padding-top:32px; padding-bottom:0;">
      <div class="container">
        <div class="zoning-warning" role="note" style="margin-top:0; font-size:0.95rem; padding:18px 20px;">
          <strong>Important Miami Valley Zoning Notice:</strong> ${esc(service.zoningWarning.replace(/^Local Zoning Notice:\s*/i, ""))}
          <div style="margin-top:10px;">
            <a href="${esc(basePath)}tools/permit-checker/" class="text-link">Check Your City&apos;s Exact Fence Rules in Our 11-City Permit Checker &rarr;</a>
          </div>
        </div>
      </div>
    </section>`
        : ""
    }

    <section class="section">
      <div class="container">
        <div class="review-featured-grid">
          <div class="prose-card" style="max-width:100%;">
            <span class="eyebrow">Styles &amp; Configurations</span>
            <h2 style="margin-top:0; font-size:1.5rem;">Available ${esc(service.shortName)} Styles</h2>
            <p>${esc(service.note)}</p>
            <ul class="spec-list">
              ${(service.styles || []).map((st) => `<li>${esc(st)}</li>`).join("\n              ")}
            </ul>
          </div>

          <div class="prose-card" style="max-width:100%;">
            <span class="eyebrow">Built Upright Engineering</span>
            <h2 style="margin-top:0; font-size:1.5rem;">Installation &amp; Hardware Specifications</h2>
            <p>Every project is built for southwest Ohio clay soil, freeze-thaw cycles, and municipal inspection standards.</p>
            <ul class="spec-list">
              ${(service.specs || []).map((sp) => `<li>${esc(sp)}</li>`).join("\n              ")}
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">2026 Dayton Transparent Pricing</span>
          <h2>${esc(service.name)} Installed Cost Ranges</h2>
          <p>Typical Miami Valley installed pricing including materials, 30&ndash;36&quot;+ concrete footings, and installation ($${esc(service.minJob.toLocaleString("en-US"))} minimum job). Yard totals below include 1 walk gate.</p>
        </div>

        <div class="table-scroll">
          <table class="pricing-table">
            <thead>
              <tr>
                <th>Fence Height</th>
                <th>Installed Rate / LF</th>
                <th>150&apos; Project (+1 Gate)</th>
                <th>200&apos; Project (+1 Gate)</th>
                <th>300&apos; Project (+1 Gate)</th>
              </tr>
            </thead>
            <tbody>
              ${heightRows}
            </tbody>
          </table>
        </div>

        <div class="checklist-grid" style="margin-top:20px;">
          <div class="check-item">
            <div class="check-num">GATES &amp; TEAR-OUT</div>
            <h3>Common Add-On Allowances</h3>
            <p>
              ${(() => {
                const estSys =
                  typeof service.estimatorKey === "string" &&
                  Object.hasOwn(services.estimatorSystems || {}, service.estimatorKey)
                    ? services.estimatorSystems[service.estimatorKey]
                    : null;
                if (estSys && Number.isFinite(estSys.driveGateCost) && estSys.driveGateCost !== service.driveGateCost) {
                  return `Walk gates typically add <strong>~$${esc(service.walkGateCost.toLocaleString("en-US"))}</strong>; manual heavy-duty steel double swing dumpster gates start around <strong>~$${esc(service.driveGateCost.toLocaleString("en-US"))}+</strong> (while the commercial estimator below defaults to automated cantilever drive gates starting around <strong>~$${esc(estSys.driveGateCost.toLocaleString("en-US"))}+</strong>). Old fence tear-out &amp; haul-away averages <strong>~$${esc(service.tearOutPerFt)}/ft</strong>.`;
                }
                return `Walk gates typically add <strong>~$${esc(service.walkGateCost.toLocaleString("en-US"))}</strong>; drive/double or commercial cantilever gates start around <strong>~$${esc(service.driveGateCost.toLocaleString("en-US"))}+</strong>. Old fence tear-out &amp; haul-away averages <strong>~$${esc(service.tearOutPerFt)}/ft</strong>.`;
              })()}
            </p>
          </div>
          <div class="check-item">
            <div class="check-num">WARRANTY COVERAGE</div>
            <h3>Workmanship &amp; Material Protection</h3>
            <p>
              ${esc(service.warrantySummary)} Written warranty details are provided with every Upright Fence LLC contract. <a href="${esc(basePath)}about/#warranty" class="text-link">View Warranty Standards &rarr;</a>
            </p>
          </div>
        </div>
      </div>
    </section>

    ${relatedProjectsHtml}

    ${partials.estimator.renderEstimator({
      services,
      business,
      basePath,
      defaultMaterial: service.estimatorKey,
      hasInlineEstimate: false,
      headingTag: "h2",
      sectionId: "estimator",
      title: `Estimate Your ${service.shortName} Project`,
      subtitle: `Pre-configured for ${service.name}. Adjust footage, height, gates, and old fence tear-out to get a realistic Dayton ballpark range.`,
    })}

    ${
      Array.isArray(service.faqs) && service.faqs.length > 0
        ? `<section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">${esc(service.shortName)} FAQs</span>
          <h2>Frequently Asked Questions About ${esc(service.name)}</h2>
        </div>
        <div class="faq-list">
          ${service.faqs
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

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Explore Other Fence Systems</span>
          <h2>Compare All Upright Fence Options</h2>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px;">
          ${siblingServices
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
    title: `${service.name} in Dayton, OH | Installed Pricing & Specs — Upright Fence`,
    description: `${service.name} installed across Dayton & the Miami Valley (${service.priceDisplay}). ${service.summary}`,
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
