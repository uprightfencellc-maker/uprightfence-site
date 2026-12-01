export function renderNotFoundPage({ data, basePath, route, layout, schema }) {
  const { business, cities } = data;
  const esc = layout.escapeHtml;

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildWebsiteSchema(business),
  ]);

  const mainHtml = `
    <section class="section">
      <div class="container">
        <div class="error-shell">
          <div class="error-code">Error 404 &middot; Page Not Found</div>
          <h1>We Couldn&apos;t Find That Fence Page</h1>
          <p style="margin:14px auto 24px; max-width:520px;">
            The link you followed may have moved during our website redesign. Use the quick links below to calculate a Dayton ballpark fence cost, check your city&apos;s permit rules, or request a free on-site estimate.
          </p>
          <div style="display:flex; flex-wrap:wrap; gap:12px; justify-content:center; margin-bottom:22px;">
            <a href="${esc(basePath)}" class="btn btn-primary">Return to Homepage</a>
            <a href="${esc(basePath)}tools/fence-estimator/" class="btn btn-secondary">Instant Fence Estimator</a>
            <a href="${esc(basePath)}tools/permit-checker/" class="btn btn-secondary">11-City Permit Checker</a>
            <a href="${esc(basePath)}contact/" class="btn btn-dark">Request Free Estimate</a>
          </div>
          <p style="font-size:0.9rem; margin:0; color:var(--slate-500);">
            Need immediate help in Dayton or the Miami Valley? Call or text
            <a href="${esc(business.phoneHref)}" style="font-weight:700; color:var(--cedar-700); text-decoration:underline;">${esc(business.phoneDisplay)}</a>.
          </p>
        </div>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Page Not Found (404) | Upright Fence LLC — Dayton, OH",
    description:
      "The requested page on uprightfence.com could not be found. Return to Upright Fence Dayton, OH for residential & commercial fencing, cost estimates, and permit guides.",
    canonicalPath: "/404.html",
    noindex: true,
    mainHtml,
    breadcrumbs: [],
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
