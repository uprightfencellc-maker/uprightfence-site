import { escapeHtml } from "./visuals.mjs";

function parseFiniteNumber(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function formatUsdRounded(amount) {
  const safe = Math.max(0, parseFiniteNumber(amount, 0));
  const rounded = Math.round(safe / 50) * 50;
  return `$${rounded.toLocaleString("en-US")}`;
}

export function calculateEstimate(servicesData, state = {}) {
  const safeState = state && typeof state === "object" ? state : {};
  const defaults = servicesData.estimatorDefaults || {};
  const systems = servicesData.estimatorSystems || {};
  const rawMaterial = typeof safeState.material === "string" ? safeState.material : "";
  const defaultMat =
    typeof defaults.defaultMaterial === "string" && Object.hasOwn(systems, defaults.defaultMaterial)
      ? defaults.defaultMaterial
      : "cedar";
  const materialKey = Object.hasOwn(systems, rawMaterial) ? rawMaterial : defaultMat;
  const sys = systems[materialKey];

  const defaultFeet = Math.max(0, parseFiniteNumber(defaults.defaultFeet, 160));
  const defaultHeight = parseFiniteNumber(defaults.defaultHeight, 6);

  const feet = Math.max(0, parseFiniteNumber(safeState.feet, defaultFeet));
  const height = parseFiniteNumber(safeState.height, defaultHeight);
  const walkGates = Math.max(0, Math.floor(parseFiniteNumber(safeState.walkGates, 1)));
  const driveGates = Math.max(0, Math.floor(parseFiniteNumber(safeState.driveGates, 0)));
  const tearOut = Boolean(safeState.tearOut ?? false);

  const multipliers = sys.heightMultipliers || defaults.heightMultipliers || { "4": 0.88, "6": 1.0, "8": 1.24 };
  const heightKey = String(height);
  const rawHeightMult = Object.hasOwn(multipliers, heightKey) ? multipliers[heightKey] : 1.0;
  const hMult = Math.max(0, parseFiniteNumber(rawHeightMult, 1.0));
  const minJob = Math.max(0, parseFiniteNumber(sys.minJob, parseFiniteNumber(defaults.minJob, 1800)));
  const minSpread = Math.max(0, parseFiniteNumber(defaults.minSpread, 650));
  const tearOutRate = Math.max(0, parseFiniteNumber(sys.tearOutPerFt, parseFiniteNumber(defaults.tearOutPerFt, 6)));
  const tearOutHighMult = Math.max(1, parseFiniteNumber(defaults.tearOutHighMultiplier, 1));
  const gateHighMult = Math.max(1, parseFiniteNumber(defaults.gateHighMultiplier, 1));
  const lowPerFt = Math.max(0, parseFiniteNumber(sys.lowPerFt, 0));
  const highPerFt = Math.max(lowPerFt, parseFiniteNumber(sys.highPerFt, lowPerFt));
  const walkGateCost = Math.max(0, parseFiniteNumber(sys.walkGateCost, 0));
  const driveGateCost = Math.max(0, parseFiniteNumber(sys.driveGateCost, 0));

  const tearOutLow = tearOut ? feet * tearOutRate : 0;
  const tearOutHigh = tearOutLow * tearOutHighMult;
  const gatesLow = walkGates * walkGateCost + driveGates * driveGateCost;
  const gatesHigh = gatesLow * gateHighMult;

  const rawLow = feet * lowPerFt * hMult + gatesLow + tearOutLow;
  const low = Math.max(minJob, Number.isFinite(rawLow) ? rawLow : minJob);
  const rawHigh = feet * highPerFt * hMult + gatesHigh + tearOutHigh;
  const high = Math.max(low + minSpread, Number.isFinite(rawHigh) ? rawHigh : low + minSpread);

  return {
    materialKey,
    system: sys,
    feet,
    height,
    walkGates,
    driveGates,
    tearOut,
    low,
    high,
    rangeText: `${formatUsdRounded(low)} – ${formatUsdRounded(high)}`,
  };
}

export function renderEstimator({
  services,
  business,
  basePath = "./",
  defaultMaterial = "cedar",
  hasInlineEstimate = false,
  headingTag = "h2",
  sectionId = "estimator",
  title = "Estimate Your Dayton Fence Project in 30 Seconds",
  subtitle = "No phone-number gatekeeping. Dial in your material, approximate linear footage, height, and gates to see a realistic Miami Valley installed ballpark range right away.",
}) {
  const defaults = services.estimatorDefaults;
  const systems = services.estimatorSystems;
  const rawDefault = typeof defaultMaterial === "string" ? defaultMaterial : "";
  const fallbackMat =
    typeof defaults.defaultMaterial === "string" && Object.hasOwn(systems, defaults.defaultMaterial)
      ? defaults.defaultMaterial
      : "cedar";
  const activeKey = Object.hasOwn(systems, rawDefault) ? rawDefault : fallbackMat;
  const calc = calculateEstimate(services, {
    material: activeKey,
    feet: defaults.defaultFeet,
    height: defaults.defaultHeight,
    walkGates: 1,
    driveGates: 0,
    tearOut: false,
  });

  const tag = headingTag === "h1" ? "h1" : "h2";
  const systemOrder = ["cedar", "vinyl", "aluminum", "chainlink", "commercial"].filter((k) =>
    Object.hasOwn(systems, k)
  );

  let monthlyText = "Typical Miami Valley installed ballpark";
  if (business?.financing?.enabled) {
    const rawTerm = parseFiniteNumber(business.financing.defaultTermMonths, NaN);
    const term = Number.isFinite(rawTerm) && rawTerm > 0 ? Math.max(1, Math.round(rawTerm)) : 48;
    const avg = (calc.low + calc.high) / 2;
    const estMo = Math.round(avg / term);
    monthlyText = `Typical Miami Valley installed ballpark (~$${estMo}/mo over ${term} mos — illustrative)`;
  }

  const warningText = calc.system.zoningWarning || "";

  return `<section id="${escapeHtml(sectionId)}" class="section section-white">
    <div class="container">
      <div class="section-header">
        <span class="eyebrow">Instant Transparent Planning</span>
        <${tag}>${escapeHtml(title)}</${tag}>
        <p>${escapeHtml(subtitle)}</p>
      </div>

      <div
        class="estimator-shell"
        data-estimator
        data-default-material="${escapeHtml(activeKey)}"
        data-contact-url="${escapeHtml(basePath)}contact/"
        data-inline-quote="${hasInlineEstimate ? "true" : "false"}"
      >
        <div class="estimator-controls">
          <div class="control-group">
            <span class="group-label">1. Select Fence System</span>
            <div class="material-picker" role="group" aria-label="Select fence material">
              ${systemOrder
                .map((key) => {
                  const sys = systems[key];
                  const active = key === activeKey;
                  const spanStyle = key === "commercial" ? ' style="grid-column: 1 / -1;"' : "";
                  return `<button type="button" class="choice-btn${active ? " is-active" : ""}" data-est-material="${escapeHtml(key)}" aria-pressed="${active ? "true" : "false"}"${spanStyle}>
                <strong>${escapeHtml(sys.shortLabel)}</strong>
                <span>${escapeHtml(sys.subLabel)}</span>
              </button>`;
                })
                .join("\n              ")}
            </div>
          </div>

          <div class="control-group">
            <label class="group-label" for="est-feet">
              <span>2. Approximate Linear Footage</span>
              <span id="est-feet-value" class="control-readout">${escapeHtml(calc.feet)} linear ft</span>
            </label>
            <input
              id="est-feet"
              class="range-input"
              type="range"
              min="${escapeHtml(defaults.minFeet)}"
              max="${escapeHtml(defaults.maxFeet)}"
              step="${escapeHtml(defaults.stepFeet)}"
              value="${escapeHtml(calc.feet)}"
            />
            <div class="range-scale">
              <span>${escapeHtml(defaults.minFeet)} ft (small run)</span>
              <span>180 ft (avg backyard)</span>
              <span>${escapeHtml(defaults.maxFeet)} ft (large lot)</span>
            </div>

            <div class="map-estimator-toggle-row">
              <button
                id="est-open-map-btn"
                type="button"
                class="btn btn-outline btn-sm"
                aria-expanded="false"
                aria-controls="est-map-drawer"
              >
                Draw Fence on Satellite Map
              </button>
              <span class="map-estimator-hint">Trace your yard corners to auto-measure linear footage</span>
            </div>

            <div id="est-map-drawer" class="map-estimator-drawer" hidden>
              <div class="map-search-row">
                <label class="sr-only" for="est-map-address">Property street address</label>
                <input
                  id="est-map-address"
                  type="text"
                  placeholder="Enter your Dayton / Miami Valley address..."
                  autocomplete="street-address"
                />
                <button id="est-map-search-btn" type="button" class="btn btn-dark btn-sm">Find Property</button>
              </div>
              <div id="est-map-canvas" class="map-estimator-canvas" role="application" aria-label="Interactive satellite yard measurement map"></div>
              <div class="map-estimator-toolbar">
                <div id="est-map-readout" class="map-readout" aria-live="polite">
                  Click corners around your yard on the satellite map to measure linear footage
                </div>
                <div class="map-toolbar-actions">
                  <label class="map-loop-toggle" for="est-map-close-loop">
                    <input id="est-map-close-loop" type="checkbox" />
                    <span>Close loop</span>
                  </label>
                  <button id="est-map-undo-btn" type="button" class="btn btn-outline btn-sm" disabled>Undo</button>
                  <button id="est-map-clear-btn" type="button" class="btn btn-outline btn-sm" disabled>Clear</button>
                  <button id="est-map-apply-btn" type="button" class="btn btn-primary btn-sm" disabled>Use Measured Footage</button>
                </div>
              </div>
              <div id="est-map-status" class="map-status" role="status" aria-live="polite"></div>
            </div>
          </div>

          <div class="control-row-3">
            <div class="control-group">
              <span class="group-label">3. Height</span>
              <div class="pill-toggle-row" role="group" aria-label="Select fence height">
                ${[4, 6, 8]
                  .map((h) => {
                    const active = h === calc.height;
                    return `<button type="button" class="pill-opt${active ? " is-active" : ""}" data-est-height="${h}" aria-pressed="${active ? "true" : "false"}">${h}'</button>`;
                  })
                  .join("\n                ")}
              </div>
            </div>

            <div class="control-group">
              <span class="group-label">Walk Gates</span>
              <div class="stepper">
                <button id="est-walk-dec" type="button" aria-label="Decrease walk gates">&minus;</button>
                <span id="est-walk-val" aria-live="polite">${escapeHtml(calc.walkGates)}</span>
                <button id="est-walk-inc" type="button" aria-label="Increase walk gates">+</button>
              </div>
            </div>

            <div class="control-group">
              <span class="group-label">Drive / Double</span>
              <div class="stepper">
                <button id="est-drive-dec" type="button" aria-label="Decrease drive gates">&minus;</button>
                <span id="est-drive-val" aria-live="polite">${escapeHtml(calc.driveGates)}</span>
                <button id="est-drive-inc" type="button" aria-label="Increase drive gates">+</button>
              </div>
            </div>
          </div>

          <label class="checkbox-row" for="est-tearout">
            <input id="est-tearout" type="checkbox" />
            <span>Include old fence tear-out &amp; haul-away</span>
          </label>
        </div>

        <aside class="estimator-summary" aria-live="polite">
          <div>
            <div class="summary-label">Estimated Installed Range</div>
            <div id="est-range" class="estimate-range">${escapeHtml(calc.rangeText)}</div>
            <div id="est-monthly" class="estimate-sub">${escapeHtml(monthlyText)}</div>

            <div class="spec-breakdown">
              <div class="spec-row">
                <span>System</span>
                <strong id="spec-material">${escapeHtml(calc.system.name)}</strong>
              </div>
              <div class="spec-row">
                <span>Dimensions</span>
                <strong id="spec-size">${escapeHtml(calc.feet)} ft &middot; ${escapeHtml(calc.height)}' height</strong>
              </div>
              <div class="spec-row">
                <span>Gates</span>
                <strong id="spec-gates">${escapeHtml(calc.walkGates)} walk, ${escapeHtml(calc.driveGates)} drive/double</strong>
              </div>
              <div class="spec-row">
                <span>Typical Build Time</span>
                <strong id="est-timeline">${escapeHtml(calc.system.timeline)}</strong>
              </div>
            </div>

            <p id="est-note" class="estimate-note">${escapeHtml(calc.system.note)}</p>

            <div id="est-zoning-warning" class="zoning-warning" role="note"${warningText ? "" : " hidden"}>
              ${escapeHtml(warningText)}${
    warningText
      ? ` <a href="${escapeHtml(basePath)}tools/permit-checker/">Check your city rules &rarr;</a>`
      : ""
  }
            </div>
          </div>

          <div>
            <button id="send-est-to-quote" type="button" class="btn btn-primary" style="width:100%;">
              Lock In Exact On-Site Quote &rarr;
            </button>
            <p class="estimate-disclaimer">
              Ballpark includes materials, 30–36&quot;+ concrete footings, and installation ($1,800 minimum).
              Final written price is confirmed after a free on-site terrain &amp; property-line walkthrough.
            </p>
          </div>
        </aside>
      </div>
    </div>
  </section>`;
}
