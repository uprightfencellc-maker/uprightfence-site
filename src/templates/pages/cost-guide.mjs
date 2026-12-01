export function renderCostGuidePage({ data, basePath, route, layout, schema, partials }) {
  const { business, services, cities, faqs } = data;
  const esc = layout.escapeHtml;

  const systemOrder = ["cedar", "vinyl", "aluminum", "chainlink", "commercial"];
  const systems = services.estimatorSystems || {};
  const serviceBySlug = new Map(services.services.map((s) => [s.slug, s]));

  const pricingFaqs = [
    ...(Array.isArray(faqs.general) ? faqs.general : []),
    ...(Array.isArray(faqs.residential) ? faqs.residential.slice(0, 2) : []),
  ];

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "2026 Dayton Fence Cost Guide", path: "/tools/dayton-fence-cost-guide/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
    schema.buildFaqSchema(pricingFaqs),
  ]);

  const systemRowsHtml = systemOrder
    .filter((k) => systems[k])
    .map((key) => {
      const sys = systems[key];
      const linkedSvc = serviceBySlug.get(sys.serviceSlug);
      const calc150 = partials.estimator.calculateEstimate(services, {
        material: key,
        feet: 150,
        height: 6,
        walkGates: 1,
        driveGates: 0,
        tearOut: false,
      });
      const calc200 = partials.estimator.calculateEstimate(services, {
        material: key,
        feet: 200,
        height: 6,
        walkGates: 1,
        driveGates: 0,
        tearOut: false,
      });
      const calc300 = partials.estimator.calculateEstimate(services, {
        material: key,
        feet: 300,
        height: 6,
        walkGates: 1,
        driveGates: 0,
        tearOut: false,
      });

      const nameCell = linkedSvc
        ? `<strong><a href="${esc(basePath)}${esc(linkedSvc.route)}">${esc(sys.name)}</a></strong>`
        : `<strong>${esc(sys.name)}</strong>`;

      return `<tr>
          <td>${nameCell}</td>
          <td class="num-cell">$${esc(sys.lowPerFt)}&ndash;$${esc(sys.highPerFt)} / ft</td>
          <td class="num-cell">${esc(calc150.rangeText)}</td>
          <td class="num-cell">${esc(calc200.rangeText)}</td>
          <td class="num-cell">${esc(calc300.rangeText)}</td>
          <td>${esc(sys.timeline)}</td>
        </tr>`;
    })
    .join("\n        ");

  const addonRowsHtml = systemOrder
    .filter((k) => systems[k])
    .map((key) => {
      const sys = systems[key];
      return `<tr>
          <td><strong>${esc(sys.shortLabel)}</strong></td>
          <td class="num-cell">~$${esc(sys.walkGateCost.toLocaleString("en-US"))}</td>
          <td class="num-cell">~$${esc(sys.driveGateCost.toLocaleString("en-US"))}${key === "commercial" ? "+" : ""}</td>
          <td class="num-cell">~$${esc(sys.tearOutPerFt)} / ft</td>
          <td class="num-cell">$${esc((sys.minJob || 1800).toLocaleString("en-US"))}</td>
        </tr>`;
    })
    .join("\n        ");

  const financingEnabled = Boolean(business.financing?.enabled);

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Transparent Local Pricing Guide</span>
        <h1>2026 Dayton &amp; Miami Valley Fence Installation Cost Guide</h1>
        <p class="hero-lead">
          Real installed linear-foot ranges for Western Red Cedar, vinyl privacy, pool-code aluminum, chain-link, and commercial security fencing across Dayton, Kettering, Beavercreek, Centerville, Oakwood, and Springboro.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">Updated for ${esc(business.copyrightYear)}</span>
          <span class="subpage-badge">Includes 30&ndash;36&quot;+ Concrete Footings</span>
          <span class="subpage-badge">$1,800 Minimum Installed Job</span>
        </div>
        <div class="hero-actions" style="margin-bottom:0;">
          <a href="#estimator" class="btn btn-primary" style="white-space:normal; text-align:center;">Customize Your Ballpark Estimate</a>
          <a href="${esc(basePath)}contact/" class="btn btn-secondary" style="white-space:normal; text-align:center;">Request Itemized Written Quote</a>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Installed Linear-Foot Benchmarks</span>
          <h2>Typical 6&apos; Installed Fence Costs Across Dayton, OH</h2>
          <p>Project ranges below reflect 6&apos; standard height with 1 walk gate, commercial-grade posts set deep in concrete, and complete installation (no old fence tear-out).</p>
        </div>

        <div class="table-scroll">
          <table class="pricing-table">
            <thead>
              <tr>
                <th>Fence System</th>
                <th>Installed Rate / LF</th>
                <th>150&apos; Yard (+1 Gate)</th>
                <th>200&apos; Yard (+1 Gate)</th>
                <th>300&apos; Yard (+1 Gate)</th>
                <th>Typical Build Time</th>
              </tr>
            </thead>
            <tbody>
              ${systemRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section section-white">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">Gates, Tear-Out &amp; Minimums</span>
          <h2>Common Add-On Allowances in the Miami Valley</h2>
          <p>Gates, old fence removal, and minimum mobilization allowances are itemized separately on every Upright Fence proposal so you know exactly where every dollar goes.</p>
        </div>

        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>System</th>
                <th>Walk Gate Allowance</th>
                <th>Drive / Double Gate</th>
                <th>Old Fence Tear-Out</th>
                <th>Minimum Job</th>
              </tr>
            </thead>
            <tbody>
              ${addonRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="eyebrow">What Drives Final Written Pricing</span>
          <h2>Four Dayton-Specific Factors That Affect Fence Cost</h2>
          <p>Why two 200-foot yards in Montgomery or Greene County can vary by 10&ndash;20% after an on-site walkthrough:</p>
        </div>
        <div class="checklist-grid">
          <div class="check-item">
            <div class="check-num">01 / CLAY &amp; LIMESTONE SOIL</div>
            <h3>30&ndash;36&quot;+ Frost-Line Excavation</h3>
            <p>Miami Valley glacial clay and shallow limestone pockets (especially near Oakwood, Beavercreek, and Bellbrook) require heavy augering and deeper concrete piers so posts never heave after winter freezes.</p>
          </div>
          <div class="check-item">
            <div class="check-num">02 / GRADE &amp; SLOPES</div>
            <h3>Racked vs. Stepped Construction</h3>
            <p>Sloped yards require custom racked panels or stepped bays to keep dog gaps tight at the bottom while maintaining clean, level top lines.</p>
          </div>
          <div class="check-item">
            <div class="check-num">03 / PERMITS &amp; HOA RULES</div>
            <h3>Suburb-Specific Requirements</h3>
            <p>Municipal permit fees, corner-lot visibility setbacks, pool-code self-closing latch upgrades, or HOA-mandated material specs are confirmed before installation begins.</p>
          </div>
          <div class="check-item">
            <div class="check-num">04 / TEAR-OUT &amp; ACCESS</div>
            <h3>Old Fence Removal &amp; Concrete Footings</h3>
            <p>Removing rotted wood, overgrown chain-link, or legacy poured footings plus tight backyard access gates can add labor and haul-away disposal costs.</p>
          </div>
        </div>

        <div class="prose-card" style="max-width:100%; margin-top:26px;">
          <span class="eyebrow">Payment &amp; Financing Options</span>
          <h3 style="margin-top:0;">${financingEnabled ? "Flexible Monthly Payment Options Available" : "Clear Payment Milestones &amp; Financing Inquiry"}</h3>
          <p style="margin-bottom:0;">
            ${
              financingEnabled
                ? `Illustrative monthly payment estimates are enabled in our calculator (${esc(business.financing.defaultTermMonths)} months). ${esc(business.financing.disclaimer)}`
                : `We provide straightforward, itemized written contracts with clear project milestones and zero hidden fees. Ask about current payment options during your free on-site walkthrough or call <a href="${esc(business.phoneHref)}">${esc(business.phoneDisplay)}</a>.`
            }
          </p>
        </div>
      </div>
    </section>

    ${partials.warrantyBand.renderWarrantyBand({
      business,
      basePath,
      sectionId: "warranty",
    })}

    ${partials.estimator.renderEstimator({
      services,
      business,
      basePath,
      defaultMaterial: "cedar",
      hasInlineEstimate: false,
      headingTag: "h2",
      sectionId: "estimator",
      title: "Build Your Custom Dayton Ballpark Estimate",
      subtitle: "Dial in your exact footage, height, gate count, and tear-out needs using the interactive calculator below.",
    })}
  `;

  return layout.renderPage({
    route,
    title: "2026 Dayton Fence Cost Guide | Installed $/ft Prices — Upright Fence",
    description:
      "Transparent 2026 Dayton, OH fence installation cost guide: per-foot pricing for wood cedar, vinyl, pool aluminum, chain-link, and commercial security gates, plus yard totals and tear-out allowances.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
