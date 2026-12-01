import { escapeHtml } from "./visuals.mjs";

export function renderReviewsBand({ business, reviews, basePath = "./", sectionId = "reviews" }) {
  const summary = reviews.summary || {};
  const links = reviews.links || {};
  const verifiedList = reviews.verifiedReviews || [];
  const themes = reviews.reviewThemes || [];

  const googleUrl = links.googleReviews || business.ratings?.googleReviewUrl || "#";
  const leaveReviewUrl = links.leaveGoogleReview || business.ratings?.leaveReviewUrl || googleUrl;
  const bbbUrl = links.bbbProfile || business.ratings?.bbbUrl || "#";

  const widgetHook = reviews.googlePlaceId
    ? `<div class="review-widget-mount" data-google-place-id="${escapeHtml(reviews.googlePlaceId)}" data-widget-provider="${escapeHtml(reviews.widgetEmbedProvider || "google-places")}"></div>`
    : `<div class="review-widget-mount" data-google-place-id="" hidden></div>`;

  return `<section id="${escapeHtml(sectionId)}" class="section section-white">
    <div class="container">
      <div class="reviews-header">
        <div class="section-header" style="margin-bottom:0;">
          <span class="eyebrow">Verified Miami Valley Social Proof</span>
          <h2>${escapeHtml(summary.headline || "Rated 5.0 Stars Across Dayton")}</h2>
          <p>${escapeHtml(summary.subheadline || "")}</p>
        </div>

        <div class="trust-badges-bar">
          <a class="trust-badge-link" href="${escapeHtml(googleUrl)}" target="_blank" rel="noopener noreferrer">
            <span class="trust-badge-score">${escapeHtml(summary.googleScore || business.ratings.googleScore)}</span>
            <span>
              <span class="stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</span><br />
              <strong style="font-size:0.84rem; color:var(--slate-900);">${escapeHtml(summary.googleCountDisplay || business.ratings.googleCountDisplay)} Google Reviews</strong>
            </span>
          </a>

          <a class="trust-badge-link" href="${escapeHtml(bbbUrl)}" target="_blank" rel="noopener noreferrer">
            <span class="trust-badge-score" style="color:var(--pine-700);">${escapeHtml(summary.bbbRating || business.ratings.bbbRating)}</span>
            <span>
              <strong style="display:block; font-size:0.86rem; color:var(--slate-950);">BBB Accredited</strong>
              <span style="font-size:0.78rem; color:var(--slate-500);">Dayton, OH &middot; Since Apr 2024</span>
            </span>
          </a>
        </div>
      </div>

      <div class="review-featured-grid">
        ${verifiedList
          .map((rev) => {
            const rawRating = Number(rev.rating);
            const starCount = Number.isFinite(rawRating)
              ? Math.max(1, Math.min(5, Math.round(rawRating)))
              : 5;
            return `<article class="review-card">
          <div>
            <span class="review-source-tag">Verified ${escapeHtml(rev.source)} Review</span>
            <div class="stars" style="margin-bottom:10px;" aria-label="${escapeHtml(starCount)} out of 5 stars">${"&#9733;".repeat(starCount)}</div>
            <blockquote>&ldquo;${escapeHtml(rev.text)}&rdquo;</blockquote>
          </div>
          <div class="review-author">
            <strong>${escapeHtml(rev.author)}</strong>
            <span>${escapeHtml(rev.service)} &middot; ${escapeHtml(rev.location)}</span>
          </div>
        </article>`;
          })
          .join("\n        ")}

        <aside class="review-card" style="background-color:var(--slate-950); color:var(--white); border-color:var(--slate-800);">
          <div>
            <span class="eyebrow" style="color:var(--cedar-500);">Independent Verification</span>
            <h3 style="color:var(--white); font-size:1.3rem; margin-bottom:10px;">
              Read All ${escapeHtml(summary.googleCountDisplay || "54+")} Customer Reviews Directly
            </h3>
            <p style="color:#b7c4ce; font-size:0.92rem; margin:0 0 18px;">
              We only publish verified customer quotes — never stock filler. Browse our full public
              track record on Google and the Better Business Bureau before scheduling your estimate.
            </p>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:10px;">
            <a href="${escapeHtml(googleUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
              Read Google Reviews &rarr;
            </a>
            <a href="${escapeHtml(bbbUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-light btn-sm">
              View BBB A+ Profile
            </a>
          </div>
        </aside>
      </div>

      <div class="review-themes-grid">
        ${themes
          .map(
            (theme) => `<article class="review-theme-card">
          <span class="review-source-tag">${escapeHtml(theme.countLabel)}</span>
          <h3>${escapeHtml(theme.title)}</h3>
          <p>${escapeHtml(theme.summary)}</p>
        </article>`
          )
          .join("\n        ")}
      </div>

      ${widgetHook}

      <div class="review-cta-row">
        <a href="${escapeHtml(basePath)}contact/" class="btn btn-dark btn-sm">Request Your Free Estimate</a>
        <a href="${escapeHtml(leaveReviewUrl)}" target="_blank" rel="noopener noreferrer" class="text-link">
          Recent Upright Fence customer? Leave us a Google Review &rarr;
        </a>
      </div>
    </div>
  </section>`;
}
