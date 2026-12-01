import { renderGallerySection } from "./gallery-page.mjs";

export function renderHomePage({ data, basePath, route, layout, schema, partials }) {
  const { business, services, cities, projects, reviews, faqs, crm } = data;
  const esc = layout.escapeHtml;

  const homeServiceOrder = [
    "wood-cedar",
    "vinyl",
    "aluminum-pool",
    "chain-link",
    "security-perimeter",
    "automatic-gates",
  ];
  const serviceBySlug = new Map(services.services.map((s) => [s.slug, s]));
  const homeServices = homeServiceOrder.map((slug) => serviceBySlug.get(slug)).filter(Boolean);

  const featuredFaqs = Object.values(faqs)
    .flat()
    .filter((item) => item && item.featuredOnHome);

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildWebsiteSchema(business),
    schema.buildFaqSchema(featuredFaqs),
  ]);

  const heroPictureHtml = partials.visuals.renderResponsivePicture({
    basePath,
    srcWebp: "assets/img/hero-cedar-fence.webp",
    srcWebpSm: "assets/img/hero-cedar-fence-800.webp",
    srcJpg: "assets/img/hero-cedar-fence.jpg",
    width: 960,
    height: 536,
    alt: "Horizontal Western Red Cedar privacy fence built by Upright Fence in the Dayton, Ohio area",
    sizes: "(max-width: 1024px) 100vw, 48vw",
    priority: true,
  });

  const commercialPictureHtml = partials.visuals.renderResponsivePicture({
    basePath,
    srcWebp: "assets/img/commercial-auto-gate.webp",
    srcWebpSm: "assets/img/commercial-auto-gate-800.webp",
    srcJpg: "assets/img/commercial-auto-gate.jpg",
    width: 960,
    height: 717,
    alt: "Commercial cantilever automatic slide gate and keypad access pedestal installed in the Dayton Miami Valley",
    sizes: "(max-width: 1024px) 100vw, 50vw",
    priority: false,
  });

  const serviceCardsHtml = homeServices
    .map((svc, idx) => {
      const visualHtml = svc.image?.isStarterPhoto && svc.image?.jpg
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
            uid: `home-svc-${svc.slug}-${idx}`,
            viewBox: "0 0 400 220",
            decorative: true,
          });

      const ctaHref =
        svc.category === "commercial"
          ? `${basePath}${svc.route}`
          : `${basePath}${svc.route}`;

      return `<article class="service-card">
          <div class="service-visual">${visualHtml}</div>
          <div class="service-body">
            <div class="service-meta">${esc(svc.categoryLabel)} &middot; ${esc(svc.bestFor)}</div>
            <h3><a href="${esc(ctaHref)}" style="text-decoration:none;">${esc(svc.name)}</a></h3>
            <p>${esc(svc.summary)}</p>
            <div class="service-footer">
              <span class="service-price">${esc(svc.priceDisplay)}</span>
              <a href="${esc(ctaHref)}" class="text-link">Explore ${esc(svc.shortName)} &rarr;</a>
            </div>
          </div>
        </article>`;
    })
    .join("\n        ");

  const featuredFaqsHtml = featuredFaqs
    .map(
      (faq, idx) => `<details class="faq-item"${idx === 0 ? " open" : ""}>
          <summary>${esc(faq.question)}</summary>
          <div class="faq-body">${esc(faq.answer)}</div>
        </details>`
    )
    .join("\n        ");

  const mainHtml = `
    <!-- 1. HERO -->
    <section class="hero">
      <div class="container hero-grid">
        <div class="hero-copy">
          <span class="eyebrow">Built Upright &middot; Engineered for Ohio Soil &amp; Weather</span>
          <h1>Dayton&rsquo;s 5-Star Fence &amp; Automatic Gate Installers</h1>
          <p class="hero-lead">
            Residential privacy, pool-code aluminum, commercial security perimeters, and automatic gate systems across Dayton, Kettering, Beavercreek, Centerville, and Oakwood &mdash; installed plumb, deep below the frost line, and backed by honest local communication.
          </p>
          <div class="hero-actions">
            <a href="#estimate" class="btn btn-primary">Get a Free On-Site Estimate</a>
            <a href="#estimator" class="btn btn-secondary">Calculate Ballpark Cost</a>
          </div>
          <div class="trust-metrics">
            <div class="trust-metric">
              <strong>${esc(business.ratings.googleScore)}&#9733; Google</strong>
              <span>${esc(business.ratings.googleCountDisplay)} verified Miami Valley reviews</span>
            </div>
            <div class="trust-metric">
              <strong>BBB ${esc(business.ratings.bbbRating)} Rated</strong>
              <span>Accredited &middot; Licensed &amp; Insured</span>
            </div>
            <div class="trust-metric">
              <strong>Since ${esc(business.foundedYear)}</strong>
              <span>Locally owned in Dayton, OH</span>
            </div>
          </div>
        </div>

        <div class="hero-media">
          <div class="hero-photo-frame">
            ${heroPictureHtml}
            <div class="photo-caption-bar">
              <strong>6&apos; Horizontal Western Red Cedar &middot; Steel Post Framing</strong>
              <span class="photo-caption-tag">Kettering / Dayton, OH</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 2. SIX CORE FENCING & ACCESS SYSTEMS -->
    <section id="services" class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Residential &amp; Commercial Systems</span>
          <h2>Six Fencing &amp; Access Systems Built to Last</h2>
          <p>
            Every system is priced transparently and engineered specifically for southwest Ohio&apos;s freeze-thaw clay soil, municipal zoning rules, and heavy wind loads.
          </p>
        </div>
        <div class="services-grid">
          ${serviceCardsHtml}
        </div>
        <div style="margin-top:26px; display:flex; flex-wrap:wrap; gap:12px;">
          <a href="${esc(basePath)}residential/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Compare All Residential Fences</a>
          <a href="${esc(basePath)}commercial/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">Explore Commercial &amp; Dumpster Enclosures</a>
          <a href="${esc(basePath)}tools/dayton-fence-cost-guide/" class="btn btn-dark btn-sm" style="white-space:normal; text-align:center;">2026 Dayton Fence Cost Guide &rarr;</a>
        </div>
      </div>
    </section>

    <!-- 3. INTERACTIVE BALLPARK ESTIMATOR -->
    ${partials.estimator.renderEstimator({
      services,
      business,
      basePath,
      defaultMaterial: "cedar",
      hasInlineEstimate: true,
      headingTag: "h2",
      sectionId: "estimator",
    })}

    <!-- 4. BUILT UPRIGHT STANDARD + SPEC UF-36C BLUEPRINT -->
    ${partials.processSteps
      .renderBuiltUprightStandard({
        basePath,
        uid: "home-std",
        sectionId: "standard",
      })
      .replace("<svg data-spec-id=", '<svg style="width:100%;height:auto;display:block;" data-spec-id=')}

    <!-- 5. WARRANTY & CRAFTSMANSHIP BAND -->
    ${partials.warrantyBand.renderWarrantyBand({
      business,
      basePath,
      sectionId: "warranty",
    })}

    <!-- 6. INTERACTIVE 11-CITY PERMIT QUICK-CHECKER -->
    ${partials.permitChecker.renderPermitChecker({
      cities,
      basePath,
      defaultCity: "dayton",
      headingTag: "h2",
      sectionId: "permits",
    })}

    <!-- 7. COMMERCIAL & AUTOMATIC GATES SPECIALTY BAND -->
    <section id="commercial" class="section section-dark">
      <div class="container commercial-grid">
        <div>
          <span class="eyebrow">Commercial, Industrial &amp; Access Control</span>
          <h2>Security Perimeters &amp; Automatic Gate Systems</h2>
          <p style="margin-top:12px;">
            Unlike residential-only crews that sub out gate operators, Upright Fence builds complete commercial perimeters and turnkey automated vehicle access in-house for Dayton warehouses, contractors, apartments, and municipal sites.
          </p>
          <ul class="commercial-list">
            <li>Cantilever slide &amp; swing gate operators with keypad pedestals, card readers, safety photo-eyes, and cellular entry</li>
            <li>Heavy-gauge commercial chain-link (galvanized &amp; black vinyl-coated) and ornamental steel security fencing</li>
            <li>Code-compliant commercial dumpster enclosures, equipment yards, and utility cages</li>
            <li>Certificates of Insurance (COI), itemized plan-spec bids, and reliable scheduling for GCs &amp; property managers</li>
          </ul>
          <div style="display:flex; flex-wrap:wrap; gap:12px;">
            <a href="${esc(basePath)}contact/?mode=commercial" data-open-quote-mode="commercial" class="btn btn-primary">
              Request Commercial Bid &rarr;
            </a>
            <a href="${esc(basePath)}commercial/automatic-gates/" class="btn btn-outline-light">
              Automatic Gate Details
            </a>
            <a href="${esc(business.phoneHref)}" class="btn btn-outline-light">
              Call ${esc(business.phoneDisplay)}
            </a>
          </div>
        </div>

        <div class="commercial-photo">
          ${commercialPictureHtml}
          <div class="photo-caption-bar">
            <strong>Cantilever Slide Gate + Keypad Pedestal &middot; Commercial Access</strong>
            <span class="photo-caption-tag">Miami Valley Industrial</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 8. FILTERABLE PROJECT PORTFOLIO PREVIEW + LIGHTBOX -->
    ${renderGallerySection({
      projects,
      visuals: partials.visuals,
      basePath,
      sectionId: "gallery",
      showAllLink: true,
      includeLightbox: true,
      uidPrefix: "home-gal",
      whiteBg: true,
    })}

    <!-- 9. 4-STEP PROCESS -->
    ${partials.processSteps.renderProcessSteps({
      basePath,
      sectionId: "process",
    })}

    <!-- 10. AUTHENTIC VERIFIED REVIEWS & BBB / GOOGLE SOCIAL PROOF -->
    ${partials.reviewsBand.renderReviewsBand({
      business,
      reviews,
      basePath,
      sectionId: "reviews",
    })}

    <!-- 11. FEATURED FAQS -->
    <section id="faq" class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Straight Answers</span>
          <h2>Common Dayton Fence &amp; Gate Questions</h2>
          <p>Quick answers on timelines, tear-out, commercial gate integration, and confirming you&apos;ve reached Upright Fence LLC in Dayton, Ohio.</p>
        </div>
        <div class="faq-list">
          ${featuredFaqsHtml}
        </div>
        <div style="margin-top:24px;">
          <a href="${esc(basePath)}tools/faq-material-comparison/" class="btn btn-secondary btn-sm" style="white-space:normal; text-align:center;">
            All ${Object.values(faqs).flat().length} FAQs &amp; Material Comparison &rarr;
          </a>
        </div>
      </div>
    </section>

    <!-- 12. MIAMI VALLEY SERVICE AREA MAP & DIRECTORY -->
    ${partials.serviceAreaMap.renderServiceAreaMap({
      cities,
      business,
      basePath,
      sectionId: "service-areas-map",
    })}

    <!-- 13. LIVE DUAL-MODE QUOTE FORM -->
    ${partials.quoteSection.renderQuoteSection({
      business,
      crm,
      basePath,
      defaultMode: "residential",
      defaultMaterial: "cedar",
      sectionId: "estimate",
    })}
  `;

  return layout.renderPage({
    route,
    title: "Upright Fence | Dayton, OH Residential & Commercial Fence Contractor",
    description:
      "Upright Fence LLC (Dayton, OH) installs wood cedar, vinyl privacy, pool-code aluminum, chain-link, commercial security fencing, and automatic gates across the Miami Valley. BBB A+ & 5.0★ Google.",
    canonicalPath: "/",
    mainHtml,
    breadcrumbs: [],
    jsonLd,
    hasInlineEstimate: true,
    data,
  });
}
