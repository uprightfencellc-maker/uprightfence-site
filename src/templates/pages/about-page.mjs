export function renderAboutPage({ data, basePath, route, layout, schema, partials }) {
  const { business, cities, reviews } = data;
  const esc = layout.escapeHtml;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "About Upright Fence", path: "/about/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const heroPhotoHtml = partials.visuals.renderResponsivePicture({
    basePath,
    srcWebp: "assets/img/hero-cedar-fence.webp",
    srcWebpSm: "assets/img/hero-cedar-fence-800.webp",
    srcJpg: "assets/img/hero-cedar-fence.jpg",
    width: 960,
    height: 536,
    alt: "Custom cedar fence craftsmanship by Upright Fence LLC in Dayton, Ohio",
    sizes: "(max-width: 1024px) 100vw, 45vw",
    priority: true,
  });

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container subpage-hero-grid">
        <div>
          <span class="eyebrow">Locally Owned in Dayton, Ohio Since ${esc(business.foundedYear)}</span>
          <h1>About Upright Fence LLC &mdash; Built Upright for the Miami Valley</h1>
          <p class="hero-lead">
            Founded by ${esc(business.owner)} in ${esc(business.foundedYear)} (incorporated as ${esc(business.legalName)} in September 2021), Upright Fence was built on a straightforward promise: answer the phone, dig every post below Ohio&apos;s frost line, use honest materials, and leave every yard or commercial site cleaner than we found it.
          </p>
          <div class="subpage-badges">
            ${business.credentials
              .map((cred) => `<span class="subpage-badge">${esc(cred)}</span>`)
              .join("\n            ")}
          </div>
          <div class="hero-actions" style="margin-bottom:0;">
            <a href="${esc(basePath)}contact/" class="btn btn-primary">Schedule Free Estimate</a>
            <a href="${esc(business.phoneHref)}" class="btn btn-secondary">Call ${esc(business.phoneDisplay)}</a>
          </div>
        </div>
        <div class="hero-media">
          <div class="hero-photo-frame">
            ${heroPhotoHtml}
            <div class="photo-caption-bar">
              <strong>${esc(business.legalName)} &middot; ${esc(business.address.street)}</strong>
              <span class="photo-caption-tag">Dayton, OH ${esc(business.address.zip)}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="review-featured-grid">
          <div class="prose-card" style="max-width:100%;">
            <span class="eyebrow">Our Dayton Roots</span>
            <h2 style="margin-top:0; font-size:1.55rem;">Hands-On Local Leadership &amp; Accountability</h2>
            <p>
              Homeowners and commercial facility managers across Montgomery, Greene, Miami, and Clark counties hire Upright Fence because they deal directly with a Dayton team that stands behind every linear foot installed.
            </p>
            <p>
              Operating from <strong>${esc(business.address.full)}</strong>, we pair old-school layout precision with commercial-grade engineering &mdash; whether we&apos;re building a cedar backyard fence in Kettering, a pool-code aluminum enclosure in Beavercreek, or a cantilever automatic slide gate at an industrial facility near Dayton International Airport.
            </p>
            <ul class="spec-list">
              <li><strong>Owner:</strong> ${esc(business.owner)} (${esc(business.ownerTitle)})</li>
              <li><strong>BBB Accreditation:</strong> ${esc(business.ratings.bbbRating)} Rating (Accredited since ${esc(business.ratings.bbbAccreditedDisplay)})</li>
              <li><strong>Industry Membership:</strong> Fence Workers of America</li>
              <li><strong>Service Territory:</strong> ${esc(business.serviceCounties.join(" · "))}</li>
            </ul>
          </div>

          <div class="prose-card" style="max-width:100%; border-left:4px solid var(--cedar-600);">
            <span class="eyebrow">Important Local Verification</span>
            <h2 style="margin-top:0; font-size:1.45rem;">Dayton, Ohio vs. Out-of-State Companies</h2>
            <p>${esc(business.disambiguationNote)}</p>
            <ul class="spec-list">
              <li><strong>Official Dayton Phone:</strong> <a href="${esc(business.phoneHref)}">${esc(business.phoneDisplay)}</a></li>
              <li><strong>Official Office Address:</strong> ${esc(business.address.full)}</li>
              <li><strong>Official Email:</strong> <a href="mailto:${esc(business.email)}">${esc(business.email)}</a></li>
              <li><strong>BBB Profile:</strong> <a href="${esc(business.ratings.bbbUrl)}" target="_blank" rel="noopener noreferrer">Verify Dayton, OH BBB A+ Record &rarr;</a></li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    ${partials.processSteps
      .renderBuiltUprightStandard({
        basePath,
        uid: "about-std",
        sectionId: "standard",
      })
      .replace("<svg data-spec-id=", '<svg style="width:100%;height:auto;display:block;" data-spec-id=')}

    ${partials.warrantyBand.renderWarrantyBand({
      business,
      basePath,
      sectionId: "warranty",
    })}

    ${partials.processSteps.renderProcessSteps({
      basePath,
      sectionId: "process",
    })}

    ${partials.reviewsBand.renderReviewsBand({
      business,
      reviews,
      basePath,
      sectionId: "reviews",
    })}
  `;

  return layout.renderPage({
    route,
    title: "About Upright Fence LLC | Dayton, OH Fence Contractor Since 2017",
    description:
      "Meet Upright Fence LLC in Dayton, OH — locally owned by Mathew J. Gregg since 2017. BBB A+ accredited, Fence Workers of America member, 5.0★ Google rating, and 36-inch frost-line craftsmanship.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
