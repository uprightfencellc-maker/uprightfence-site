import { escapeHtml } from "./visuals.mjs";

export function renderServiceAreaMap({
  cities,
  business,
  basePath = "./",
  currentSlug = "",
  sectionId = "service-areas-map",
  title = "",
  subtitle = "Based at 4231 Old Troy Pike in Dayton, OH — select any city on the map or directory below for local fence permit rules, soil guidance, and neighborhood service details.",
}) {
  const resolvedTitle = title || `Serving Dayton & All ${Array.isArray(cities) ? cities.length : 21} Miami Valley Communities`;
  const counties = business.serviceCounties || [];
  const secondary = business.secondaryCities || [];

  const labelOffsets = {
    dayton: { dx: -12, dy: -12, anchor: "end" },
    englewood: { dx: 0, dy: -12, anchor: "middle" },
    vandalia: { dx: 0, dy: -12, anchor: "middle" },
    "huber-heights": { dx: 10, dy: -10, anchor: "start" },
    springfield: { dx: -10, dy: 20, anchor: "end" },
    oakwood: { dx: -12, dy: 4, anchor: "end" },
    kettering: { dx: 12, dy: 4, anchor: "start" },
    beavercreek: { dx: 12, dy: 4, anchor: "start" },
    centerville: { dx: -12, dy: 6, anchor: "end" },
    bellbrook: { dx: 12, dy: 6, anchor: "start" },
    springboro: { dx: 12, dy: 5, anchor: "start" },
    miamisburg: { dx: -10, dy: 5, anchor: "end" },
    "west-carrollton": { dx: -10, dy: 4, anchor: "end" },
    trotwood: { dx: -10, dy: 4, anchor: "end" },
    brookville: { dx: 10, dy: 4, anchor: "start" },
    clayton: { dx: -10, dy: -8, anchor: "end" },
    "tipp-city": { dx: 10, dy: 4, anchor: "start" },
    troy: { dx: 10, dy: 4, anchor: "start" },
    fairborn: { dx: 10, dy: 4, anchor: "start" },
    xenia: { dx: 10, dy: 4, anchor: "start" },
    "new-carlisle": { dx: 10, dy: -8, anchor: "start" },
  };

  const mapNodes = cities.map((city) => {
    const coords = city.mapCoords || {};
    const rawX = coords.x !== undefined && coords.x !== null && coords.x !== "" ? Number(coords.x) : NaN;
    const rawY = coords.y !== undefined && coords.y !== null && coords.y !== "" ? Number(coords.y) : NaN;
    const cx = Number.isFinite(rawX) ? rawX : 230;
    const cy = Number.isFinite(rawY) ? rawY : 220;
    const off =
      typeof city.key === "string" && Object.hasOwn(labelOffsets, city.key)
        ? labelOffsets[city.key]
        : { dx: 12, dy: 4, anchor: "start" };
    const active = currentSlug === city.slug;
    const radius = city.key === "dayton" ? 8 : 6.5;
    const href = `${basePath}${city.route}`;
    return { city, cx, cy, off, active, radius, href };
  });

  return `<section id="${escapeHtml(sectionId)}" class="section">
    <div class="container">
      <div class="section-header">
        <span class="eyebrow">4-County Local Coverage</span>
        <h2>${escapeHtml(resolvedTitle)}</h2>
        <p>${escapeHtml(subtitle)}</p>
      </div>

      <div class="service-map-grid">
        <div class="service-map-frame">
          <div class="service-map-canvas">
            <svg
              class="service-map-svg"
              viewBox="0 0 560 440"
              width="560"
              height="440"
              role="img"
              aria-label="Interactive Miami Valley service area schematic map covering Dayton and 10 surrounding Ohio communities"
            >
              <rect width="560" height="440" rx="10" fill="#182229" />
              <!-- Subtle county grid lines -->
              <g stroke="#24333E" stroke-width="1">
                <line x1="0" y1="110" x2="560" y2="110" />
                <line x1="0" y1="220" x2="560" y2="220" />
                <line x1="0" y1="330" x2="560" y2="330" />
                <line x1="140" y1="0" x2="140" y2="440" />
                <line x1="280" y1="0" x2="280" y2="440" />
                <line x1="420" y1="0" x2="420" y2="440" />
              </g>

              <!-- Great Miami River schematic curve -->
              <path d="M 275 18 Q 255 120 222 215 T 160 422" fill="none" stroke="#2D4A5E" stroke-width="6" stroke-linecap="round" opacity="0.7" />

              <!-- Highway corridors: I-70, I-75, I-675 -->
              <path d="M 26 116 Q 230 112 536 92" fill="none" stroke="#3B4D59" stroke-width="3" stroke-dasharray="6 4" />
              <path d="M 226 18 L 228 220 L 200 424" fill="none" stroke="#3B4D59" stroke-width="3.5" stroke-dasharray="6 4" />
              <path d="M 290 112 Q 368 232 232 374" fill="none" stroke="#3B4D59" stroke-width="2.6" stroke-dasharray="5 4" />

              <!-- Corridor labels -->
              <g fill="#7F92A0" font-family="monospace" font-size="10" font-weight="700">
                <text x="42" y="106">I-70</text>
                <text x="236" y="42">I-75</text>
                <text x="368" y="205">I-675</text>
                <text x="40" y="32" fill="#9FB0BC">MONTGOMERY · GREENE · MIAMI · CLARK COUNTIES</text>
              </g>

              <!-- Service radius ring centered on Dayton -->
              <circle cx="230" cy="220" r="145" fill="none" stroke="#B66632" stroke-width="1.2" stroke-dasharray="4 6" opacity="0.55" />

              <!-- 11 City Map Nodes (visual markers inside role="img" SVG) -->
              ${mapNodes
                .map(
                  ({ city, cx, cy, off, active, radius }) => `<g class="map-city-node${active ? " is-current" : ""}">
                <circle class="node-dot" cx="${cx}" cy="${cy}" r="${radius}" />
                <text class="node-label" x="${cx + off.dx}" y="${cy + off.dy}" text-anchor="${escapeHtml(off.anchor)}">${escapeHtml(city.name)}</text>
              </g>`
                )
                .join("\n              ")}
            </svg>
            ${mapNodes
              .map(
                ({ city, cx, cy, active, href }) => `<a
              href="${escapeHtml(href)}"
              class="map-city-hotspot${active ? " is-current" : ""}"
              style="left:${((cx / 560) * 100).toFixed(2)}%;top:${((cy / 440) * 100).toFixed(2)}%;"
              aria-label="${escapeHtml(city.name)}, Ohio fence installation and permit guide"
              title="${escapeHtml(city.name)}, OH"
            ></a>`
              )
              .join("\n            ")}
          </div>

          <div class="service-map-legend">
            <span>HQ: ${escapeHtml(business.address.full)}</span>
            <span>Click any city to view local permit rules &amp; fence guide</span>
          </div>
        </div>

        <div>
          <div class="city-directory-grid">
            ${cities
              .map((city) => {
                const active = currentSlug === city.slug;
                const pillClass = city.permitRequired ? "city-permit-pill" : "city-permit-pill no-permit";
                const pillLabel = city.permitRequired ? "Permit Required" : "No City Permit ≤6'";
                return `<a href="${escapeHtml(basePath + city.route)}" class="city-dir-card${active ? " is-current" : ""}">
              <strong>${escapeHtml(city.name)}, ${escapeHtml(city.state)}</strong>
              <span>${escapeHtml(city.county)}</span>
              <span class="${pillClass}">${escapeHtml(pillLabel)}</span>
            </a>`;
              })
              .join("\n            ")}
          </div>

          <div class="warranty-disclaimer" style="margin-top:16px;">
            <strong>4-County Coverage:</strong> ${escapeHtml(counties.join(" · "))}.<br />
            <strong>Also Serving:</strong> ${escapeHtml(secondary.join(", "))} and surrounding Miami Valley townships.
          </div>
        </div>
      </div>
    </div>
  </section>`;
}
