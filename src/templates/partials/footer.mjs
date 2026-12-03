import { escapeHtml, renderBrandMark } from "./visuals.mjs";

export function renderFooter({ business, services = null, cities = [], basePath = "./", hasInlineEstimate = false }) {
  const quoteHref = hasInlineEstimate ? "#estimate" : `${basePath}contact/`;
  const serviceList = Array.isArray(services) ? services : services?.services || [];
  const featuredCities = (cities || []).slice(0, 8);

  return `<footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-col">
          <div class="brand" style="margin-bottom:14px;">
            <span class="brand-mark" aria-hidden="true">${renderBrandMark({ size: 20 })}</span>
            <span class="brand-text">
              <span class="brand-name" style="color:#FFFFFF;">${escapeHtml(business.legalName.toUpperCase())}</span>
              <span class="brand-sub" style="color:#8796A1;">Dayton, Ohio &middot; BBB ${escapeHtml(business.ratings.bbbRating)}</span>
            </span>
          </div>
          <p style="font-size:0.88rem; margin:0 0 12px;">
            Locally owned residential, commercial, and automatic gate contractor serving Dayton &amp; the
            Miami Valley since ${escapeHtml(business.foundedYear)}.
          </p>
          <p style="font-size:0.84rem; margin:0;">
            ${escapeHtml(business.address.full)}<br />
            <a href="${escapeHtml(business.phoneHref)}" style="color:#FFFFFF; font-weight:700;">${escapeHtml(business.phoneDisplay)}</a><br />
            <a href="mailto:${escapeHtml(business.email)}" style="color:#CBD5DC;">${escapeHtml(business.email)}</a>
          </p>
        </div>

        <div class="footer-col">
          <h2 class="footer-heading">Fence Systems</h2>
          <ul>
            <li><a href="${escapeHtml(basePath)}residential/">Residential Fencing Hub</a></li>
            ${serviceList
              .filter((s) => s.category === "residential")
              .map((s) => `<li><a href="${escapeHtml(basePath + s.route)}">${escapeHtml(s.shortName)}</a></li>`)
              .join("\n            ")}
            <li><a href="${escapeHtml(basePath)}commercial/">Commercial &amp; Automatic Gates</a></li>
            <li><a href="${escapeHtml(basePath)}commercial/automatic-gates/">Automatic Gate Systems</a></li>
          </ul>
        </div>

        <div class="footer-col">
          <h2 class="footer-heading">Service Areas</h2>
          <ul>
            <li><a href="${escapeHtml(basePath)}service-areas/">All Miami Valley Areas</a></li>
            ${featuredCities
              .map((c) => `<li><a href="${escapeHtml(basePath + c.route)}">${escapeHtml(c.name)}, OH</a></li>`)
              .join("\n            ")}
          </ul>
        </div>

        <div class="footer-col">
          <h2 class="footer-heading">Tools &amp; Company</h2>
          <ul>
            <li><a href="${escapeHtml(basePath)}tools/fence-estimator/">Instant Fence Cost Estimator</a></li>
            <li><a href="${escapeHtml(basePath)}tools/permit-checker/">${escapeHtml((cities || []).length || 21)}-City Permit Checker</a></li>
            <li><a href="${escapeHtml(basePath)}tools/dayton-fence-cost-guide/">Dayton Fence Cost Guide</a></li>
            <li><a href="${escapeHtml(basePath)}tools/faq-material-comparison/">FAQ &amp; Material Comparison</a></li>
            <li><a href="${escapeHtml(basePath)}financing/">Financing &amp; Payment Options</a></li>
            <li><a href="${escapeHtml(basePath)}gallery/">Completed Local Projects</a></li>
            <li><a href="${escapeHtml(basePath)}about/">About Upright Fence</a></li>
            <li><a href="${escapeHtml(basePath)}contact/">Request Free Estimate</a></li>
            <li><a href="${escapeHtml(basePath)}privacy-policy/">Privacy Policy</a></li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <span>&copy; ${escapeHtml(business.copyrightYear || 2026)} ${escapeHtml(business.legalName)} &middot; Dayton, Ohio. All Rights Reserved.</span>
        <span>Licensed &amp; Insured &middot; BBB ${escapeHtml(business.ratings.bbbRating)} Accredited &middot; Fence Workers of America</span>
      </div>

      <p class="footer-disambiguation">
        ${escapeHtml(business.disambiguationNote)}
      </p>
    </div>
  </footer>

  <div class="mobile-sticky-bar" aria-label="Quick Contact Actions">
    <a href="${escapeHtml(business.phoneHref)}" class="btn btn-secondary">Call ${escapeHtml(business.phoneDisplay)}</a>
    <a href="${escapeHtml(quoteHref)}" class="btn btn-primary">Free Estimate</a>
  </div>`;
}
