export function renderCommercialHubPage({ data, basePath, route, layout, schema, partials }) {
  const { business, services, cities, projects } = data;
  const esc = layout.escapeHtml;

  const commercialServices = services.services.filter((s) => s.category === "commercial");
  const commercialProjects = projects.filter((p) => p.category === "commercial");
  const comLows = commercialServices.map((s) => s.lowPerFt).filter(Number.isFinite);
  const comHighs = commercialServices.map((s) => s.highPerFt).filter(Number.isFinite);
  const lowPerFt = comLows.length > 0 ? Math.min(...comLows) : 42;
  const highPerFt = comHighs.length > 0 ? Math.max(...comHighs) : 68;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Commercial & Automatic Gates", path: "/commercial/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildServiceSchema(
      {
        name: "Commercial Security Fencing & Automatic Gate Systems in Dayton, OH",
        route: "commercial/",
        categoryLabel: "Commercial Fencing & Access Control",
        summary:
          "Turnkey cantilever automatic gates, industrial security perimeters, and municipal-code commercial dumpster enclosures for Dayton & Miami Valley properties.",
        lowPerFt,
        highPerFt,
      },
      business
    ),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const heroImgHtml = partials.visuals.renderResponsivePicture({
    basePath,
    srcWebp: "assets/img/commercial-auto-gate.webp",
    srcWebpSm: "assets/img/commercial-auto-gate-800.webp",
    srcJpg: "assets/img/commercial-auto-gate.jpg",
    width: 960,
    height: 717,
    alt: "Turnkey commercial cantilever automatic gate system installed in Dayton, Ohio",
    sizes: "(max-width: 1024px) 100vw, 45vw",
    priority: true,
  });

  const serviceCardsHtml = commercialServices
    .map((svc, idx) => {
      const visualHtml = svc.image?.isStarterPhoto && svc.image?.jpg
        ? partials.visuals.renderResponsivePicture({
            basePath,
            srcWebp: svc.image.webp,
            srcWebpSm: svc.image.webpSm,
            srcJpg: svc.image.jpg,
            width: svc.image.width || 960,
            height: svc.image.height || 717,
            alt: svc.image.alt || svc.name,
            sizes: "(max-width: 768px) 100vw, 33vw",
          })
        : partials.visuals.renderFenceElevation(svc.image?.svgType || svc.key, {
            uid: `com-hub-${svc.slug}-${idx}`,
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
              <a href="${esc(basePath)}${esc(svc.route)}" class="text-link">View Commercial Specs &rarr;</a>
            </div>
          </div>
        </article>`;
    })
    .join("\n        ");

  const projectCardsHtml = commercialProjects
    .map((proj, idx) => {
      const visualHtml = partials.visuals.renderProjectVisual(proj, {
        basePath,
        uid: `com-proj-${proj.id}-${idx}`,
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
    .join("\n        ");

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container subpage-hero-grid">
        <div>
          <span class="eyebrow">Commercial, Industrial &amp; Access Control</span>
          <h1>Commercial Fencing &amp; Automatic Gate Systems in Dayton, OH</h1>
          <p class="hero-lead">
            Turnkey perimeter security, UL 325-compliant cantilever and swing gate operators, heavy-gauge chain-link, and code-compliant dumpster enclosures built for I-75 / I-70 logistics yards, commercial campuses, multi-family properties, and general contractors.
          </p>
          <div class="subpage-badges">
            <span class="subpage-badge">Single-Source Fence + Gate Automation</span>
            <span class="subpage-badge">COI &amp; Plan-Spec Bids</span>
            <span class="subpage-badge">UL 325 Safety Compliance</span>
          </div>
          <div class="hero-actions" style="margin-bottom:0;">
            <a href="${esc(basePath)}contact/?mode=commercial&amp;material=commercial" class="btn btn-primary">Request Commercial Bid &rarr;</a>
            <a href="${esc(business.phoneHref)}" class="btn btn-secondary">Call ${esc(business.phoneDisplay)}</a>
          </div>
        </div>
        <div class="hero-media">
          <div class="hero-photo-frame">
            ${heroImgHtml}
            <div class="photo-caption-bar">
              <strong>Commercial Cantilever Slide Gate + Keypad Access</strong>
              <span class="photo-caption-tag">Dayton / Miami Valley</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Three Commercial Specialties</span>
          <h2>Turnkey Commercial Systems Engineered for Heavy Use</h2>
          <p>Select a specialty below for detailed post schedules, footing specs, gate automation options, and commercial bid checklists.</p>
        </div>
        <div class="services-grid">
          ${serviceCardsHtml}
        </div>
      </div>
    </section>

    <section class="section section-dark">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">General Contractors &amp; Facility Managers</span>
          <h2>Built for Commercial Schedules, COIs &amp; Plan-Spec Compliance</h2>
          <p>We work smoothly alongside Dayton-area GCs, industrial facility managers, HOAs, and property management teams from bid takeoff through final safety-device commissioning.</p>
        </div>
        <div class="checklist-grid">
          <div class="check-item" style="background:rgba(255,255,255,0.05); border-color:rgba(255,255,255,0.14);">
            <div class="check-num" style="color:var(--cedar-500);">01 / PLAN TAKEOFFS</div>
            <h3 style="color:#fff;">Itemized Spec Bids</h3>
            <p style="color:#c8d4dc;">Clear line-item proposals breaking out linear footage, post gauges, gate operator models, safety loops, bollard protection, and concrete pad work.</p>
          </div>
          <div class="check-item" style="background:rgba(255,255,255,0.05); border-color:rgba(255,255,255,0.14);">
            <div class="check-num" style="color:var(--cedar-500);">02 / CREDENTIALS</div>
            <h3 style="color:#fff;">Certificates of Insurance (COI)</h3>
            <p style="color:#c8d4dc;">Commercial liability insurance certificates issued promptly for vendor onboarding, job-site access, and general contractor compliance packets.</p>
          </div>
          <div class="check-item" style="background:rgba(255,255,255,0.05); border-color:rgba(255,255,255,0.14);">
            <div class="check-num" style="color:var(--cedar-500);">03 / SINGLE-SOURCE</div>
            <h3 style="color:#fff;">Fence + Gate + Access Together</h3>
            <p style="color:#c8d4dc;">One accountable local contractor coordinating posts, cantilever frames, UL 325 photo-eyes/edges, keypad pedestals, and access control handoff.</p>
          </div>
          <div class="check-item" style="background:rgba(255,255,255,0.05); border-color:rgba(255,255,255,0.14);">
            <div class="check-num" style="color:var(--cedar-500);">04 / MINIMAL DOWNTIME</div>
            <h3 style="color:#fff;">Active-Site Coordination</h3>
            <p style="color:#c8d4dc;">Phased tear-out and perimeter cutovers designed to keep loading docks, fleet yards, and tenant parking operational during installation.</p>
          </div>
        </div>
        <div style="margin-top:28px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}contact/?mode=commercial&amp;material=commercial" class="btn btn-primary" style="white-space:normal; text-align:center;">Send Plans or Request Site Walk &rarr;</a>
          <a href="${esc(basePath)}tools/fence-estimator/?material=commercial" class="btn btn-outline-light" style="white-space:normal; text-align:center;">Commercial Ballpark Estimator</a>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Commercial Portfolio</span>
          <h2>Recent Commercial &amp; Gate Installations</h2>
          <p>Examples of automated vehicle entry, industrial yard perimeters, and commercial enclosures across Dayton, Vandalia, and Springboro.</p>
        </div>
        <div class="gallery-grid">
          ${projectCardsHtml}
        </div>
        <div style="margin-top:24px;">
          <a href="${esc(basePath)}gallery/?category=commercial" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">View Commercial Project Gallery &rarr;</a>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Commercial Fencing & Automatic Gates in Dayton, OH | Security Perimeters & Enclosures — Upright Fence",
    description:
      "Turnkey commercial security fencing, UL 325 automatic cantilever/swing gates, and dumpster enclosures in Dayton, Vandalia, Huber Heights & the Miami Valley. Request a COI-ready commercial bid.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
