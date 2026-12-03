import { trackEvent } from "./analytics.js";

/**
 * Interactive 11-City Miami Valley Permit & Zoning Quick-Checker
 * Full WAI-ARIA tablist with roving tabindex, ArrowLeft/ArrowRight/Home/End,
 * ?city= query param hydration, and live panel updates.
 */
function findCity(cities, query) {
  if (!Array.isArray(cities) || cities.length === 0) return null;
  const raw = String(query || "")
    .trim()
    .toLowerCase();
  if (!raw) return null;

  return (
    cities.find((c) => String(c.key || "").toLowerCase() === raw) ||
    cities.find((c) => String(c.slug || "").toLowerCase() === raw) ||
    cities.find((c) => String(c.name || "").toLowerCase() === raw) ||
    cities.find((c) => `${String(c.name || "").toLowerCase()}, oh` === raw) ||
    null
  );
}

export function initPermits({ data = {}, getBasePath } = {}) {
  const root = document.querySelector("[data-permit-checker]");
  if (!root) return;

  const cities = Array.isArray(data.cities)
    ? data.cities
    : Array.isArray(window.UPRIGHT_DATA?.cities)
      ? window.UPRIGHT_DATA.cities
      : [];
  if (cities.length === 0) return;

  const basePath = typeof getBasePath === "function" ? getBasePath(root) : "./";
  const tabs = Array.from(root.querySelectorAll('[role="tab"][data-city]'));
  const panel = root.querySelector("#permit-panel");
  const cityTitleEl = root.querySelector("#permit-city");
  const reqEl = root.querySelector("#permit-req");
  const rearEl = root.querySelector("#permit-rear");
  const frontEl = root.querySelector("#permit-front");
  const watchoutEl = root.querySelector("#permit-watchout");
  const tipEl = root.querySelector("#permit-tip");
  const cityLinkEl = root.querySelector("#permit-city-link");
  const askAddressLink = panel ? panel.querySelector('a[href*="contact/"]') : null;

  function selectCity(cityKey, { focusTab = false, track = false } = {}) {
    const city =
      findCity(cities, cityKey) ||
      findCity(cities, "dayton") ||
      cities[0];
    if (!city) return;

    for (const tab of tabs) {
      const isSelected = tab.getAttribute("data-city") === city.key;
      tab.classList.toggle("is-active", isSelected);
      tab.setAttribute("aria-selected", String(isSelected));
      tab.setAttribute("tabindex", isSelected ? "0" : "-1");
      if (isSelected && focusTab) {
        tab.focus();
      }
    }

    if (panel) {
      panel.setAttribute("aria-labelledby", `tab-city-${city.key}`);
    }
    if (cityTitleEl) {
      cityTitleEl.textContent = city.fullName || `City of ${city.name}, ${city.state || "OH"}`;
    }
    if (reqEl) {
      reqEl.textContent = city.permitSummary || "";
    }
    if (rearEl) {
      rearEl.textContent = city.rearHeight || "";
    }
    if (frontEl) {
      frontEl.textContent = city.frontHeight || "";
    }
    if (watchoutEl) {
      watchoutEl.textContent = city.watchout || "";
    }
    if (tipEl) {
      tipEl.textContent = city.tip || "";
    }
    if (cityLinkEl) {
      cityLinkEl.setAttribute("href", `${basePath}service-areas/${city.slug}/`);
      cityLinkEl.textContent = `View Full ${city.name} Fence Guide \u2192`;
    }
    if (askAddressLink) {
      askAddressLink.setAttribute("href", `${basePath}contact/?city=${encodeURIComponent(city.name)}`);
    }
    if (track) {
      trackEvent("permit_city_checked", { city: city.key });
    }
  }

  for (let i = 0; i < tabs.length; i += 1) {
    const tab = tabs[i];
    tab.addEventListener("click", () => {
      const key = tab.getAttribute("data-city");
      selectCity(key, { focusTab: false, track: true });
    });

    tab.addEventListener("keydown", (event) => {
      let nextIndex = -1;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        nextIndex = (i + 1) % tabs.length;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        nextIndex = (i - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      }

      if (nextIndex >= 0) {
        event.preventDefault();
        const nextKey = tabs[nextIndex].getAttribute("data-city");
        selectCity(nextKey, { focusTab: true });
      }
    });
  }

  const params = new URLSearchParams(window.location.search);
  const queryCity = params.get("city");
  const defaultCity = root.getAttribute("data-default-city") || "dayton";

  const matchedQuery = queryCity ? findCity(cities, queryCity) : null;
  const initialCity = matchedQuery
    ? matchedQuery.key
    : findCity(cities, defaultCity)?.key || "dayton";

  selectCity(initialCity, { focusTab: false });
}
