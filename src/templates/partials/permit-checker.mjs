import { escapeHtml } from "./visuals.mjs";

export function renderPermitChecker({
  cities,
  basePath = "./",
  defaultCity = "dayton",
  headingTag = "h2",
  sectionId = "permits",
  title = "Miami Valley Fence Permit & Zoning Quick-Checker",
  subtitle = "Every municipality around Dayton enforces different fence height limits, chain-link restrictions, and permit rules. Select your city to check key watchouts before you plan.",
}) {
  if (!Array.isArray(cities) || cities.length === 0) {
    return "";
  }
  const active = cities.find((c) => c.key === defaultCity) || cities[0];
  const tag = headingTag === "h1" ? "h1" : "h2";
  const cityHeadingTag = tag === "h1" ? "h2" : "h3";
  const calloutHeadingTag = tag === "h1" ? "h3" : "h4";

  return `<section id="${escapeHtml(sectionId)}" class="section section-white">
    <div class="container">
      <div class="section-header">
        <span class="eyebrow">Local Municipal Intelligence</span>
        <${tag}>${escapeHtml(title)}</${tag}>
        <p>${escapeHtml(subtitle)}</p>
      </div>

      <div
        class="permit-shell"
        data-permit-checker
        data-default-city="${escapeHtml(active.key)}"
        data-base-path="${escapeHtml(basePath)}"
      >
        <div class="city-tabs" role="tablist" aria-label="Select Miami Valley City">
          ${cities
            .map((city) => {
              const isSelected = city.key === active.key;
              return `<button
            type="button"
            class="city-tab${isSelected ? " is-active" : ""}"
            role="tab"
            id="tab-city-${escapeHtml(city.key)}"
            aria-selected="${isSelected ? "true" : "false"}"
            tabindex="${isSelected ? "0" : "-1"}"
            aria-controls="permit-panel"
            data-city="${escapeHtml(city.key)}"
          >${escapeHtml(city.name)}</button>`;
            })
            .join("\n          ")}
        </div>

        <div
          id="permit-panel"
          class="permit-result"
          role="tabpanel"
          aria-live="polite"
          aria-labelledby="tab-city-${escapeHtml(active.key)}"
        >
          <div>
            <${cityHeadingTag} id="permit-city" style="font-size:1.5rem;">${escapeHtml(active.fullName || `City of ${active.name}, ${active.state}`)}</${cityHeadingTag}>
            <div class="permit-facts">
              <div class="permit-fact">
                <span>Permit Requirement</span>
                <strong id="permit-req">${escapeHtml(active.permitSummary)}</strong>
              </div>
              <div class="permit-fact">
                <span>Side &amp; Rear Yard Max</span>
                <strong id="permit-rear">${escapeHtml(active.rearHeight)}</strong>
              </div>
              <div class="permit-fact">
                <span>Front Yard Limit</span>
                <strong id="permit-front">${escapeHtml(active.frontHeight)}</strong>
              </div>
              <div class="permit-fact">
                <span>Local Watchout / HOA</span>
                <strong id="permit-watchout">${escapeHtml(active.watchout)}</strong>
              </div>
            </div>
          </div>

          <div class="permit-callout">
            <${calloutHeadingTag}>How Upright Fence Helps Here</${calloutHeadingTag}>
            <p id="permit-tip">${escapeHtml(active.tip)}</p>
            <div style="display:flex; flex-wrap:wrap; gap:10px;">
              <a id="permit-city-link" href="${escapeHtml(basePath)}service-areas/${escapeHtml(active.slug)}/" class="btn btn-dark btn-sm">
                View Full ${escapeHtml(active.name)} Fence Guide &rarr;
              </a>
              <a href="${escapeHtml(basePath)}contact/?city=${encodeURIComponent(active.name)}" class="btn btn-secondary btn-sm">
                Ask About Your Address
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}
