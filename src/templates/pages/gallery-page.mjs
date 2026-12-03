import { escapeHtml } from "../partials/visuals.mjs";

const GALLERY_FILTERS = [
  { key: "all", label: "All Projects" },
  { key: "wood", label: "Wood & Cedar" },
  { key: "vinyl", label: "Vinyl" },
  { key: "aluminum", label: "Aluminum & Pool" },
  { key: "chainlink", label: "Chain-Link" },
  { key: "commercial", label: "Commercial & Gates" },
];

export function renderLightboxModal({ basePath = "./" }) {
  const safeBasePath = escapeHtml(basePath);
  return `<div id="project-lightbox" class="lightbox-backdrop" role="dialog" aria-modal="true" aria-labelledby="lightbox-title" hidden>
    <div class="lightbox-dialog" tabindex="-1">
      <button type="button" class="lightbox-close" aria-label="Close project details">&times;</button>
      <div class="lightbox-media"></div>
      <div class="lightbox-body">
        <div class="project-loc" data-lb-loc></div>
        <h3 id="lightbox-title" data-lb-title></h3>
        <p class="project-specs" data-lb-specs style="margin-bottom:10px;"></p>
        <p data-lb-summary></p>
        <div class="lightbox-case-study" data-lb-case-study hidden></div>
        <blockquote class="lightbox-review" data-lb-review hidden></blockquote>
        <div class="lightbox-actions">
          <a data-lb-request href="${safeBasePath}contact/" class="btn btn-primary btn-sm">Request Similar Fence &rarr;</a>
          <a data-lb-service href="${safeBasePath}residential/" class="btn btn-secondary btn-sm">View Material Details</a>
        </div>
      </div>
    </div>
  </div>`;
}

export function renderGallerySection({
  projects = [],
  visuals,
  basePath = "./",
  sectionId = "gallery",
  eyebrow = "Recent Miami Valley Installations",
  title = "Real Craftsmanship Across Dayton & Suburbs",
  subtitle = "Filter by fence material to inspect residential privacy, pool-code aluminum, chain-link, and turnkey commercial gate installations across the Miami Valley. Click any project for full specs.",
  showAllLink = false,
  includeLightbox = true,
  uidPrefix = "gal",
  whiteBg = false,
}) {
  const esc = visuals.escapeHtml;
  const total = projects.length;

  const cardsHtml = projects
    .map((proj, idx) => {
      const visualHtml = visuals.renderProjectVisual(proj, {
        basePath,
        uid: `${uidPrefix}-${proj.id || idx}`,
      });
      return `<article class="project-card" data-project-cat="${esc(proj.category)}" data-project-id="${esc(proj.id)}">
          <button type="button" class="project-card-trigger" data-project-open="${esc(proj.id)}" aria-label="Inspect project details: ${esc(proj.title)}">
            <div class="project-thumb">${visualHtml}</div>
            <div class="project-info">
              <div class="project-loc">${esc(proj.city)} &middot; ${esc(proj.categoryLabel)}</div>
              <h3>${esc(proj.title)}</h3>
              <p class="project-specs">${esc(proj.specs)}</p>
            </div>
          </button>
        </article>`;
    })
    .join("\n        ");

  return `<section id="${esc(sectionId)}" class="section${whiteBg ? " section-white" : ""}">
    <div class="container" data-gallery data-base-path="${esc(basePath)}">
      <div class="section-header">
        <span class="eyebrow">${esc(eyebrow)}</span>
        <h2>${esc(title)}</h2>
        <p>${esc(subtitle)}</p>
      </div>

      <div class="gallery-toolbar">
        <div class="filter-bar" role="group" aria-label="Filter projects by category">
          ${GALLERY_FILTERS.map((f, i) => {
            const active = i === 0;
            return `<button type="button" class="filter-btn${active ? " is-active" : ""}" data-filter="${esc(f.key)}" aria-pressed="${active ? "true" : "false"}">${esc(f.label)}</button>`;
          }).join("\n          ")}
        </div>
        <div id="gallery-count" class="gallery-count" aria-live="polite">Showing ${total} of ${total} project${total === 1 ? "" : "s"}</div>
      </div>

      <div class="gallery-grid">
        ${cardsHtml}
      </div>

      <div id="gallery-empty" class="prose-card" style="margin-top:20px; text-align:center;" hidden>
        <p style="margin:0;">No projects match this filter yet. Select &ldquo;All Projects&rdquo; to view our full Miami Valley portfolio or <a href="${esc(basePath)}contact/" class="text-link">contact our Dayton team</a> for photos of your specific style.</p>
      </div>

      ${
        showAllLink
          ? `<div style="margin-top:28px; display:flex; flex-wrap:wrap; gap:12px; align-items:center;">
        <a href="${esc(basePath)}gallery/" class="btn btn-dark">Explore Full Project Gallery &rarr;</a>
        <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-secondary">Calculate Your Fence Cost</a>
      </div>`
          : ""
      }
    </div>
    ${includeLightbox ? renderLightboxModal({ basePath }) : ""}
  </section>`;
}

export function renderGalleryPage({ data, basePath, route, layout, schema, partials }) {
  const { business, projects } = data;
  const esc = layout.escapeHtml;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Project Gallery", path: "/gallery/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, data.cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Dayton &amp; Miami Valley Portfolio</span>
        <h1>Fence &amp; Automatic Gate Project Gallery</h1>
        <p class="hero-lead">
          Browse residential Western Red Cedar, vinyl privacy, pool-code aluminum, black chain-link, and turnkey commercial security gate installations across Dayton, Kettering, Beavercreek, Centerville, Oakwood, Vandalia, and Springboro.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">${projects.length} Featured Local Installations</span>
          <span class="subpage-badge">Residential &amp; Commercial</span>
          <span class="subpage-badge">36&quot; Frost-Line Footings</span>
        </div>
        <div class="hero-actions" style="margin-bottom:0;">
          <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-primary">Estimate a Similar Project</a>
          <a href="${esc(basePath)}contact/" class="btn btn-secondary">Request Free On-Site Quote</a>
        </div>
      </div>
    </section>

    ${renderGallerySection({
      projects,
      visuals: partials.visuals,
      basePath,
      sectionId: "portfolio-gallery",
      eyebrow: "Filter By System",
      title: "Click Any Project for Full Build Specs",
      subtitle:
        "Use the category pills below to narrow down styles, or click any card to inspect height, footage, hardware specs, and request a similar installation for your property.",
      showAllLink: false,
      includeLightbox: true,
      uidPrefix: "galpage",
      whiteBg: true,
    })}

    <section class="section">
      <div class="container">
        <div class="prose-card" style="max-width:100%; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:20px;">
          <div style="max-width:640px;">
            <span class="eyebrow">Plan Your Project</span>
            <h2 style="margin-top:0; font-size:1.65rem;">Want to See How Your Yard or Facility Prices Out?</h2>
            <p style="margin-bottom:0;">Use our instant Dayton ballpark estimator for a 30-second budget check, or schedule a free on-site layout walkthrough with Mathew and the Upright Fence crew.</p>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:12px;">
            <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-primary">Launch Ballpark Estimator &rarr;</a>
            <a href="${esc(basePath)}contact/" class="btn btn-dark">Schedule Site Walkthrough</a>
          </div>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Project Gallery | Residential & Commercial Fences in Dayton, OH — Upright Fence",
    description:
      "Explore Upright Fence installations across Dayton, Kettering, Beavercreek, Centerville, Oakwood, and Springboro — cedar, vinyl, pool aluminum, chain-link, and commercial automatic gates.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
