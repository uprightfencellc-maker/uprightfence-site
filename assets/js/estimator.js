import { trackEvent } from "./analytics.js";
import { initMapEstimator } from "./map-estimator.js";

const SERVICE_SLUG_TO_ESTIMATOR_KEY = Object.freeze({
  cedar: "cedar",
  "wood-cedar": "cedar",
  wood: "cedar",
  vinyl: "vinyl",
  aluminum: "aluminum",
  "aluminum-pool": "aluminum",
  chainlink: "chainlink",
  "chain-link": "chainlink",
  commercial: "commercial",
  "automatic-gates": "commercial",
  "security-perimeter": "commercial",
  "dumpster-enclosures": "commercial",
});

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

export function resolveMaterialKey(rawKey, systems, fallbackKey = "cedar") {
  if (!systems || typeof systems !== "object") return fallbackKey;
  const normalized = String(rawKey || "")
    .trim()
    .toLowerCase();
  if (normalized && Object.hasOwn(systems, normalized)) {
    return normalized;
  }
  if (normalized && Object.hasOwn(SERVICE_SLUG_TO_ESTIMATOR_KEY, normalized)) {
    const mapped = SERVICE_SLUG_TO_ESTIMATOR_KEY[normalized];
    if (Object.hasOwn(systems, mapped)) {
      return mapped;
    }
  }
  if (Object.hasOwn(systems, fallbackKey)) {
    return fallbackKey;
  }
  const keys = Object.keys(systems);
  return keys.length > 0 ? keys[0] : "cedar";
}

/**
 * Exact parity with src/templates/partials/estimator.mjs calculateEstimate()
 */
export function calculateEstimate(servicesData, state = {}) {
  const safeState = state && typeof state === "object" ? state : {};
  const defaults = servicesData?.estimatorDefaults || {};
  const systems = servicesData?.estimatorSystems || {};
  const fallbackMaterial = Object.hasOwn(systems, defaults.defaultMaterial)
    ? defaults.defaultMaterial
    : "cedar";
  const materialKey = resolveMaterialKey(safeState.material, systems, fallbackMaterial);
  const sys = Object.hasOwn(systems, materialKey) ? systems[materialKey] : null;
  if (!sys) return null;

  const defaultFeet = Math.max(0, parseFiniteNumber(defaults.defaultFeet, 160));
  const defaultHeight = parseFiniteNumber(defaults.defaultHeight, 6);

  const feet = Math.max(0, parseFiniteNumber(safeState.feet, defaultFeet));
  const height = parseFiniteNumber(safeState.height, defaultHeight);
  const walkGates = Math.max(0, Math.floor(parseFiniteNumber(safeState.walkGates, 1)));
  const driveGates = Math.max(0, Math.floor(parseFiniteNumber(safeState.driveGates, 0)));
  const tearOut = Boolean(safeState.tearOut ?? false);

  const multipliers =
    sys.heightMultipliers || defaults.heightMultipliers || { "4": 0.88, "6": 1.0, "8": 1.24 };
  const hKey = String(height);
  const hMult = Object.hasOwn(multipliers, hKey)
    ? Math.max(0, parseFiniteNumber(multipliers[hKey], 1.0))
    : 1.0;

  const minJob = Math.max(0, parseFiniteNumber(sys.minJob, parseFiniteNumber(defaults.minJob, 1800)));
  const minSpread = Math.max(0, parseFiniteNumber(defaults.minSpread, 650));
  const tearOutRate = Math.max(
    0,
    parseFiniteNumber(sys.tearOutPerFt, parseFiniteNumber(defaults.tearOutPerFt, 6))
  );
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
    rangeText: `${formatUsdRounded(low)} \u2013 ${formatUsdRounded(high)}`,
  };
}

export function initEstimator({ data = {}, getBasePath } = {}) {
  const root = document.querySelector("[data-estimator]");
  if (!root) return;

  const servicesData = data.services || window.UPRIGHT_DATA?.services;
  const businessData = data.business || window.UPRIGHT_DATA?.business;
  if (!servicesData || !servicesData.estimatorSystems) return;

  const defaults = servicesData.estimatorDefaults || {};
  const systems = servicesData.estimatorSystems;
  const minFeet = Math.max(1, parseFiniteNumber(defaults.minFeet, 40));
  const maxFeet = Math.max(minFeet, parseFiniteNumber(defaults.maxFeet, 500));
  const walkGateMax = Math.max(0, Math.floor(parseFiniteNumber(defaults.walkGateMax, 4)));
  const driveGateMax = Math.max(0, Math.floor(parseFiniteNumber(defaults.driveGateMax, 3)));

  const basePath = typeof getBasePath === "function" ? getBasePath(root) : "./";
  const contactUrl = root.getAttribute("data-contact-url") || `${basePath}contact/`;
  const inlineQuoteFlag = root.getAttribute("data-inline-quote") === "true";

  const materialButtons = Array.from(root.querySelectorAll("[data-est-material]"));
  const heightButtons = Array.from(root.querySelectorAll("[data-est-height]"));
  const feetSlider = root.querySelector("#est-feet");
  const feetValueEl = root.querySelector("#est-feet-value");
  const walkDecBtn = root.querySelector("#est-walk-dec");
  const walkIncBtn = root.querySelector("#est-walk-inc");
  const walkValEl = root.querySelector("#est-walk-val");
  const driveDecBtn = root.querySelector("#est-drive-dec");
  const driveIncBtn = root.querySelector("#est-drive-inc");
  const driveValEl = root.querySelector("#est-drive-val");
  const tearoutInput = root.querySelector("#est-tearout");

  const rangeEl = root.querySelector("#est-range");
  const monthlyEl = root.querySelector("#est-monthly");
  const specMaterialEl = root.querySelector("#spec-material");
  const specSizeEl = root.querySelector("#spec-size");
  const specGatesEl = root.querySelector("#spec-gates");
  const timelineEl = root.querySelector("#est-timeline");
  const noteEl = root.querySelector("#est-note");
  const zoningWarningEl = root.querySelector("#est-zoning-warning");
  const sendBtn = root.querySelector("#send-est-to-quote");

  const params = new URLSearchParams(window.location.search);
  const queryMaterial = params.get("material");
  const attrMaterial = root.getAttribute("data-default-material");
  const initialMaterial = resolveMaterialKey(
    queryMaterial || attrMaterial || defaults.defaultMaterial || "cedar",
    systems,
    defaults.defaultMaterial || "cedar"
  );

  const queryFeet = parseFiniteNumber(params.get("feet"), NaN);
  const initialFeet = Number.isFinite(queryFeet)
    ? Math.min(maxFeet, Math.max(minFeet, Math.round(queryFeet)))
    : Math.min(maxFeet, Math.max(minFeet, parseFiniteNumber(feetSlider?.value, defaults.defaultFeet || 160)));

  const queryHeight = parseFiniteNumber(params.get("height"), NaN);
  const allowedHeights = new Set([4, 6, 8]);
  const initialHeight = allowedHeights.has(queryHeight)
    ? queryHeight
    : parseFiniteNumber(defaults.defaultHeight, 6);

  const queryWalk = parseFiniteNumber(params.get("walk"), NaN);
  const initialWalk = Number.isFinite(queryWalk)
    ? Math.min(walkGateMax, Math.max(0, Math.floor(queryWalk)))
    : 1;

  const queryDrive = parseFiniteNumber(params.get("drive"), NaN);
  const initialDrive = Number.isFinite(queryDrive)
    ? Math.min(driveGateMax, Math.max(0, Math.floor(queryDrive)))
    : 0;

  const queryTearout = params.get("tearout");
  const initialTearout = queryTearout === "1" || queryTearout === "true";

  const state = {
    material: initialMaterial,
    feet: initialFeet,
    height: initialHeight,
    walkGates: initialWalk,
    driveGates: initialDrive,
    tearOut: initialTearout,
  };

  if (feetSlider) feetSlider.value = String(state.feet);
  if (tearoutInput) tearoutInput.checked = state.tearOut;

  let latestCalc = null;

  function renderZoningWarning(warningText) {
    if (!zoningWarningEl) return;
    zoningWarningEl.textContent = "";
    if (!warningText) {
      zoningWarningEl.hidden = true;
      return;
    }
    zoningWarningEl.hidden = false;
    zoningWarningEl.appendChild(document.createTextNode(`${warningText} `));
    const link = document.createElement("a");
    link.href = `${basePath}tools/permit-checker/`;
    link.textContent = "Check your city rules \u2192";
    zoningWarningEl.appendChild(link);
  }

  function render() {
    const calc = calculateEstimate(servicesData, state);
    if (!calc) return;
    latestCalc = calc;

    for (const btn of materialButtons) {
      const key = btn.getAttribute("data-est-material");
      const active = key === calc.materialKey;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }

    for (const btn of heightButtons) {
      const h = parseFiniteNumber(btn.getAttribute("data-est-height"), NaN);
      const active = h === calc.height;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }

    if (feetSlider && Number(feetSlider.value) !== calc.feet) {
      feetSlider.value = String(calc.feet);
    }
    if (feetValueEl) {
      feetValueEl.textContent = `${calc.feet} linear ft`;
    }
    if (walkValEl) {
      walkValEl.textContent = String(calc.walkGates);
    }
    if (driveValEl) {
      driveValEl.textContent = String(calc.driveGates);
    }
    if (walkDecBtn) walkDecBtn.disabled = calc.walkGates <= 0;
    if (walkIncBtn) walkIncBtn.disabled = calc.walkGates >= walkGateMax;
    if (driveDecBtn) driveDecBtn.disabled = calc.driveGates <= 0;
    if (driveIncBtn) driveIncBtn.disabled = calc.driveGates >= driveGateMax;

    if (rangeEl) {
      rangeEl.textContent = calc.rangeText;
    }

    if (monthlyEl) {
      if (businessData?.financing?.enabled === true) {
        const rawTerm = parseFiniteNumber(businessData.financing.defaultTermMonths, NaN);
        const term = Number.isFinite(rawTerm) && rawTerm > 0 ? Math.max(1, Math.round(rawTerm)) : 48;
        const estMo = Math.round(((calc.low + calc.high) / 2) / term);
        monthlyEl.textContent = `Typical Miami Valley installed ballpark (~$${estMo}/mo over ${term} mos \u2014 illustrative)`;
      } else {
        monthlyEl.textContent = "Typical Miami Valley installed ballpark";
      }
      monthlyEl.hidden = false;
    }

    if (specMaterialEl) {
      specMaterialEl.textContent = calc.system.name;
    }
    if (specSizeEl) {
      specSizeEl.textContent = `${calc.feet} ft \u00b7 ${calc.height}' height`;
    }
    if (specGatesEl) {
      specGatesEl.textContent = `${calc.walkGates} walk, ${calc.driveGates} drive/double`;
    }
    if (timelineEl) {
      timelineEl.textContent = calc.system.timeline || "";
    }
    if (noteEl) {
      noteEl.textContent = calc.system.note || "";
    }

    renderZoningWarning(calc.system.zoningWarning || "");
  }

  for (const btn of materialButtons) {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-est-material");
      state.material = resolveMaterialKey(key, systems, state.material);
      render();
    });
  }

  for (const btn of heightButtons) {
    btn.addEventListener("click", () => {
      const h = parseFiniteNumber(btn.getAttribute("data-est-height"), NaN);
      if (allowedHeights.has(h)) {
        state.height = h;
        render();
      }
    });
  }

  let activeMapSummary = null;

  if (feetSlider) {
    feetSlider.addEventListener("input", () => {
      const sliderMax = Math.max(maxFeet, parseFiniteNumber(feetSlider.max, maxFeet));
      const nextFeet = parseFiniteNumber(feetSlider.value, state.feet);
      state.feet = Math.min(sliderMax, Math.max(minFeet, Math.round(nextFeet)));
      activeMapSummary = null;
      render();
    });
  }

  initMapEstimator({
    root,
    onApply: (summary) => {
      if (!summary || !Number.isFinite(summary.measuredFeet) || summary.measuredFeet <= 0) return;
      const clamped = Math.max(minFeet, Math.min(5000, Math.round(summary.measuredFeet)));
      if (feetSlider && clamped > parseFiniteNumber(feetSlider.max, maxFeet)) {
        feetSlider.max = String(clamped);
      }
      state.feet = clamped;
      activeMapSummary = summary;
      render();
    },
  });

  if (walkDecBtn) {
    walkDecBtn.addEventListener("click", () => {
      state.walkGates = Math.max(0, state.walkGates - 1);
      render();
    });
  }
  if (walkIncBtn) {
    walkIncBtn.addEventListener("click", () => {
      state.walkGates = Math.min(walkGateMax, state.walkGates + 1);
      render();
    });
  }
  if (driveDecBtn) {
    driveDecBtn.addEventListener("click", () => {
      state.driveGates = Math.max(0, state.driveGates - 1);
      render();
    });
  }
  if (driveIncBtn) {
    driveIncBtn.addEventListener("click", () => {
      state.driveGates = Math.min(driveGateMax, state.driveGates + 1);
      render();
    });
  }

  if (tearoutInput) {
    tearoutInput.addEventListener("change", () => {
      state.tearOut = Boolean(tearoutInput.checked);
      render();
    });
  }

  if (sendBtn) {
    sendBtn.addEventListener("click", () => {
      const calc = latestCalc || calculateEstimate(servicesData, state);
      if (!calc) return;

      const leadType = calc.materialKey === "commercial" ? "commercial" : "residential";
      const detail = {
        material: calc.materialKey,
        materialName: calc.system.name,
        feet: calc.feet,
        height: calc.height,
        walkGates: calc.walkGates,
        driveGates: calc.driveGates,
        tearOut: calc.tearOut,
        range: calc.rangeText,
        leadType,
        ...(activeMapSummary ? { mapSummary: activeMapSummary } : {}),
      };

      trackEvent("estimator_applied_to_quote", {
        material: calc.materialKey,
        feet: calc.feet,
        height: calc.height,
        leadType,
        hasMapMeasure: Boolean(activeMapSummary),
      });

      const inlineForm = document.getElementById("quote-form");
      if (inlineQuoteFlag && inlineForm) {
        document.dispatchEvent(new CustomEvent("upright:apply-estimate", { detail }));
        const estimateSection = document.getElementById("estimate") || inlineForm;
        estimateSection.scrollIntoView({ behavior: "smooth", block: "start" });
        const nameInput = document.getElementById("quote-name");
        if (nameInput instanceof HTMLElement) {
          setTimeout(() => nameInput.focus(), 250);
        }
        return;
      }

      const qs = new URLSearchParams();
      if (leadType === "commercial") qs.set("mode", "commercial");
      qs.set("material", calc.materialKey);
      qs.set("feet", String(calc.feet));
      qs.set("height", String(calc.height));
      qs.set("walk", String(calc.walkGates));
      qs.set("drive", String(calc.driveGates));
      qs.set("tearout", calc.tearOut ? "1" : "0");
      qs.set("range", calc.rangeText);
      if (activeMapSummary) {
        qs.set("mapFeet", String(activeMapSummary.measuredFeet));
        qs.set("mapSegments", String(activeMapSummary.segments));
        if (Number.isFinite(activeMapSummary.centerLat)) qs.set("mapLat", String(activeMapSummary.centerLat));
        if (Number.isFinite(activeMapSummary.centerLng)) qs.set("mapLng", String(activeMapSummary.centerLng));
        if (activeMapSummary.closedLoop) qs.set("mapLoop", "1");
      }

      window.location.href = `${contactUrl}?${qs.toString()}`;
    });
  }

  render();
}

export function initFinancingCalc() {
  const root = document.querySelector("[data-financing-calc]");
  if (!root) return;

  const amountSlider = root.querySelector("#fin-amount");
  const amountValEl = root.querySelector("#fin-amount-value");
  const termBtns = Array.from(root.querySelectorAll("[data-fin-term]"));
  const monthlyEl = root.querySelector("#fin-monthly");
  const metaEl = root.querySelector("#fin-meta");

  const apr = Math.max(0, parseFiniteNumber(root.getAttribute("data-default-apr"), 9.99));
  let term = Math.max(6, Math.round(parseFiniteNumber(root.getAttribute("data-default-term"), 48)));
  let amount = Math.max(500, Math.round(parseFiniteNumber(amountSlider?.value, 7500)));

  function update() {
    const r = apr / 100 / 12;
    const monthly =
      r > 0
        ? Math.round((amount * (r * Math.pow(1 + r, term))) / (Math.pow(1 + r, term) - 1))
        : Math.round(amount / term);
    if (amountValEl) amountValEl.textContent = `$${amount.toLocaleString("en-US")}`;
    if (monthlyEl) monthlyEl.textContent = `~$${monthly.toLocaleString("en-US")}/mo`;
    if (metaEl) metaEl.textContent = `${term} months \u00b7 ${apr}% illustrative APR`;

    for (const btn of termBtns) {
      const active = Math.round(parseFiniteNumber(btn.getAttribute("data-fin-term"), 0)) === term;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  if (amountSlider) {
    amountSlider.addEventListener("input", () => {
      amount = Math.max(500, Math.round(parseFiniteNumber(amountSlider.value, amount)));
      update();
    });
  }
  for (const btn of termBtns) {
    btn.addEventListener("click", () => {
      const next = Math.round(parseFiniteNumber(btn.getAttribute("data-fin-term"), term));
      if (next > 0) {
        term = next;
        update();
      }
    });
  }

  update();
}
