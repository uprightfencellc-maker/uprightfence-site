import { escapeHtml } from "./visuals.mjs";

export function renderWarrantyBand({ business, basePath = "./", sectionId = "warranty" }) {
  const warranty = business.warranty;
  const workmanship = warranty.workmanship;

  return `<section id="${escapeHtml(sectionId)}" class="section">
    <div class="container">
      <div class="section-header">
        <span class="eyebrow">Written Protection &amp; Local Accountability</span>
        <h2>${escapeHtml(warranty.headline)}</h2>
        <p>${escapeHtml(warranty.summary)}</p>
      </div>

      <div class="warranty-card-grid">
        <article class="warranty-primary">
          <div>
            <span class="warranty-duration-pill">${escapeHtml(workmanship.durationLabel)}</span>
            <h3>${escapeHtml(workmanship.title)}</h3>
            <p>${escapeHtml(workmanship.summary)}</p>
            <ul class="warranty-highlights">
              ${(workmanship.highlights || [])
                .map((item) => `<li>${escapeHtml(item)}</li>`)
                .join("\n              ")}
            </ul>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:10px; padding-top:14px; border-top:1px solid rgba(255,255,255,0.12);">
            <a href="${escapeHtml(basePath)}contact/" class="btn btn-primary btn-sm">Request Written Quote &amp; Terms</a>
            <a href="${escapeHtml(business.phoneHref)}" class="btn btn-outline-light btn-sm">Call ${escapeHtml(warranty.claimPhone || business.phoneDisplay)}</a>
          </div>
        </article>

        <div class="warranty-materials-grid">
          ${(warranty.materials || [])
            .map(
              (mat) => `<article class="warranty-item">
            <h4>${escapeHtml(mat.system)}</h4>
            <p>${escapeHtml(mat.coverage)}</p>
          </article>`
            )
            .join("\n          ")}
        </div>
      </div>

      <p class="warranty-disclaimer">
        <strong>Transparency Note:</strong> ${escapeHtml(warranty.disclaimer)}
      </p>
    </div>
  </section>`;
}
