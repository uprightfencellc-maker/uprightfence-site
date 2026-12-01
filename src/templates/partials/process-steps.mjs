import { escapeHtml, renderFrostLineBlueprint } from "./visuals.mjs";

export function renderProcessSteps({ basePath = "./", sectionId = "process" } = {}) {
  const steps = [
    {
      num: "STEP 01",
      title: "Free On-Site Measure & Scope",
      body: "We walk your property lines, terrain slope, and gate clearances in person and deliver a clear, itemized written quote — zero pushy sales reps.",
    },
    {
      num: "STEP 02",
      title: "Permits, HOA Specs & OHIO811",
      body: "We provide layout drawings and material spec sheets for Dayton or suburb zoning/HOA approval and coordinate public utility locates before digging.",
    },
    {
      num: "STEP 03",
      title: "Frost-Depth Build & Gate Hang",
      body: "Posts are set 30–36\"+ deep in crowned concrete below the Miami Valley frost line, laser-plumbed, and framed with corrosion-resistant hardware.",
    },
    {
      num: "STEP 04",
      title: "Magnetic Sweep & Walkthrough",
      body: "We haul away old fencing and debris, run a magnetic hardware sweep across your lawn, and verify every gate latch with you before sign-off.",
    },
  ];

  return `<section id="${escapeHtml(sectionId)}" class="section section-white">
    <div class="container">
      <div class="section-header">
        <span class="eyebrow">Simple, Predictable Process</span>
        <h2>From On-Site Measure to Finished Fence in 4 Clear Steps</h2>
        <p>
          No disappearing subcontractors or surprise add-ons. Every project follows the same transparent
          workflow across Montgomery, Greene, Miami, and Clark counties.
        </p>
      </div>

      <div class="process-grid">
        ${steps
          .map(
            (step) => `<article class="process-step">
          <span class="process-step-num">${escapeHtml(step.num)}</span>
          <h3>${escapeHtml(step.title)}</h3>
          <p>${escapeHtml(step.body)}</p>
        </article>`
          )
          .join("\n        ")}
      </div>

      <div style="margin-top:28px;">
        <a href="${escapeHtml(basePath)}contact/" class="btn btn-primary">Schedule Step 1: Free On-Site Measure &rarr;</a>
      </div>
    </div>
  </section>`;
}

export function renderBuiltUprightStandard({ basePath = "./", uid = "standard", sectionId = "standard" } = {}) {
  const checklist = [
    {
      num: "01 / FOOTINGS",
      title: "Frost-Line Concrete Depth",
      body: "Posts set 30–36\"+ deep in concrete with gravel base drainage to stop winter frost heave in Miami Valley clay.",
    },
    {
      num: "02 / SAFETY",
      title: "OHIO811 Utility Locate",
      body: "Public utilities marked 48–72 hours before excavation so underground gas, water, and electric lines stay safe.",
    },
    {
      num: "03 / COMPLIANCE",
      title: "Permit & HOA Guidance",
      body: "Property-line layout drawings and material spec sheets ready for Dayton & suburb zoning offices and HOA boards.",
    },
    {
      num: "04 / PRICING",
      title: "Written Itemized Quotes",
      body: "Clear line-item scope for footage, gates, hardware, and old fence tear-out — zero hidden add-ons.",
    },
    {
      num: "05 / CLEANUP",
      title: "Spotless Yard Finish",
      body: "Old fencing, excavated spoil, and offcuts hauled away with a magnetic nail & fastener sweep.",
    },
    {
      num: "06 / ACCOUNTABILITY",
      title: "Owner-Backed Craft",
      body: "BBB A+ Accredited, Licensed & Insured, Fence Workers of America member, locally accountable in Dayton since 2017.",
    },
  ];

  return `<section id="${escapeHtml(sectionId)}" class="section">
    <div class="container standard-grid">
      <div>
        <span class="eyebrow">Why Dayton Homeowners Choose Upright</span>
        <h2 style="font-size: clamp(1.85rem, 3.2vw, 2.5rem); margin-bottom: 14px;">
          Before We Dig: Our 6-Point Installation Standard
        </h2>
        <p style="color: var(--slate-700); margin: 0 0 28px;">
          Most leaning fences in the Miami Valley fail for one reason: shallow posts in dense Ohio
          clay. We include the structural details other contractors cut out of a quote.
        </p>

        <ol class="checklist-grid">
          ${checklist
            .map(
              (item) => `<li class="check-item">
            <div class="check-num">${escapeHtml(item.num)}</div>
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.body)}</p>
          </li>`
            )
            .join("\n          ")}
        </ol>
      </div>

      <aside class="blueprint-card">
        <div class="blueprint-header">
          <strong>Miami Valley Post Footing Detail</strong>
          <span>SPEC UF-36C</span>
        </div>
        ${renderFrostLineBlueprint({ uid })}
        <p class="blueprint-note">
          Every post is laser-aligned, set below the frost line in crowned concrete, and checked for
          plumb before rails or gates are hung. <a href="${escapeHtml(basePath)}about/" class="text-link" style="color:var(--cedar-500);">Learn about our Dayton crew &rarr;</a>
        </p>
      </aside>
    </div>
  </section>`;
}
