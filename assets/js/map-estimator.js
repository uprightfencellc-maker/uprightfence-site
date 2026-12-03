/**
 * Upright Fence LLC — Satellite Map Yard-Drawing Fence Measurement Tool
 * - Lazy-loads Leaflet 1.9.4 + Esri World Imagery satellite tiles ONLY when the user opens the map drawer
 *   (zero initial page-load or Core Web Vitals impact).
 * - Pure haversine geometry computes accurate linear footage across clicked property corners.
 * - Dayton / Miami Valley biased address search via Nominatim (no paid API key required).
 */

import { trackEvent } from "./analytics.js";

const EARTH_RADIUS_FEET = 20_902_259.66; // 6,371,008.8 meters * 3.280839895013123
const DAYTON_CENTER = Object.freeze({ lat: 39.7589, lng: -84.1916 });
const LEAFLET_CSS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const ESRI_SATELLITE_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS_TILES =
  "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Haversine distance between two WGS84 coordinates in US feet.
 */
export function haversineFeet(lat1, lng1, lat2, lng2) {
  const coords = [lat1, lng1, lat2, lng2];
  if (!coords.every((n) => typeof n === "number" && Number.isFinite(n))) {
    return 0;
  }
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_FEET * c;
}

/**
 * Compute total linear footage, segment list, and center coordinates for a drawn fence path.
 * @param {Array<{ lat: number, lng: number }>} points
 * @param {boolean} [closedLoop]
 */
export function calculatePathFeet(points = [], closedLoop = false) {
  const valid = (Array.isArray(points) ? points : []).filter(
    (pt) =>
      pt &&
      typeof pt.lat === "number" &&
      typeof pt.lng === "number" &&
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng)
  );

  if (valid.length === 0) {
    return { totalFeet: 0, segments: [], segmentCount: 0, centerLat: null, centerLng: null };
  }

  const segments = [];
  let total = 0;
  for (let i = 1; i < valid.length; i += 1) {
    const segFt = haversineFeet(valid[i - 1].lat, valid[i - 1].lng, valid[i].lat, valid[i].lng);
    segments.push(Math.round(segFt));
    total += segFt;
  }

  if (closedLoop && valid.length >= 3) {
    const closeFt = haversineFeet(
      valid[valid.length - 1].lat,
      valid[valid.length - 1].lng,
      valid[0].lat,
      valid[0].lng
    );
    segments.push(Math.round(closeFt));
    total += closeFt;
  }

  let latSum = 0;
  let lngSum = 0;
  for (const pt of valid) {
    latSum += pt.lat;
    lngSum += pt.lng;
  }

  return {
    totalFeet: Math.round(total),
    segments,
    segmentCount: segments.length,
    centerLat: Number((latSum / valid.length).toFixed(6)),
    centerLng: Number((lngSum / valid.length).toFixed(6)),
  };
}

export function buildGoogleSatelliteLink(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
  return `https://www.google.com/maps/@${lat.toFixed(6)},${lng.toFixed(6)},19z/data=!3m1!1e3`;
}

let leafletLoadPromise = null;

function loadLeafletOnce() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Browser DOM unavailable"));
  }
  if (window.L && typeof window.L.map === "function") {
    return Promise.resolve(window.L);
  }
  if (leafletLoadPromise) {
    return leafletLoadPromise;
  }

  leafletLoadPromise = new Promise((resolve, reject) => {
    if (!document.getElementById("uf-leaflet-css")) {
      const link = document.createElement("link");
      link.id = "uf-leaflet-css";
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS_URL;
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById("uf-leaflet-js");
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(window.L), { once: true });
      existingScript.addEventListener("error", () => reject(new Error("Failed to load Leaflet")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = "uf-leaflet-js";
    script.src = LEAFLET_JS_URL;
    script.async = true;
    script.onload = () => {
      if (window.L && typeof window.L.map === "function") {
        resolve(window.L);
      } else {
        reject(new Error("Leaflet initialized without L.map"));
      }
    };
    script.onerror = () => {
      leafletLoadPromise = null;
      reject(new Error("Could not load satellite map library"));
    };
    document.head.appendChild(script);
  });

  return leafletLoadPromise;
}

export function initMapEstimator({ root, onApply } = {}) {
  const container = root || document.querySelector("[data-estimator]");
  if (!container) return null;

  const toggleBtn = container.querySelector("#est-open-map-btn");
  const drawer = container.querySelector("#est-map-drawer");
  const addressInput = container.querySelector("#est-map-address");
  const searchBtn = container.querySelector("#est-map-search-btn");
  const canvasEl = container.querySelector("#est-map-canvas");
  const statusEl = container.querySelector("#est-map-status");
  const readoutEl = container.querySelector("#est-map-readout");
  const undoBtn = container.querySelector("#est-map-undo-btn");
  const clearBtn = container.querySelector("#est-map-clear-btn");
  const closeLoopInput = container.querySelector("#est-map-close-loop");
  const applyBtn = container.querySelector("#est-map-apply-btn");

  if (!toggleBtn || !drawer || !canvasEl) return null;

  let points = [];
  let closedLoop = false;
  let mapInstance = null;
  let polylineLayer = null;
  let markerLayers = [];
  let mapInitializing = false;

  function setStatus(message, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.classList.toggle("is-error", Boolean(isError));
  }

  function redrawOverlays() {
    const calc = calculatePathFeet(points, closedLoop);

    if (readoutEl) {
      if (calc.totalFeet > 0) {
        readoutEl.textContent = `Measured: ${calc.totalFeet} linear ft (${calc.segmentCount} segment${calc.segmentCount === 1 ? "" : "s"}${closedLoop && points.length >= 3 ? ", closed loop" : ""})`;
      } else if (points.length === 1) {
        readoutEl.textContent = "1 corner placed — click the next fence corner on the satellite map";
      } else {
        readoutEl.textContent = "Click corners around your yard on the satellite map to measure linear footage";
      }
    }

    if (undoBtn) undoBtn.disabled = points.length === 0;
    if (clearBtn) clearBtn.disabled = points.length === 0;
    if (applyBtn) applyBtn.disabled = calc.totalFeet <= 0;

    if (!mapInstance || !window.L) return;

    for (const m of markerLayers) {
      mapInstance.removeLayer(m);
    }
    markerLayers = [];
    if (polylineLayer) {
      mapInstance.removeLayer(polylineLayer);
      polylineLayer = null;
    }

    const L = window.L;
    const latLngs = points.map((pt) => [pt.lat, pt.lng]);
    if (closedLoop && latLngs.length >= 3) {
      latLngs.push(latLngs[0]);
    }

    if (latLngs.length >= 2) {
      polylineLayer = L.polyline(latLngs, {
        color: "#CB7A43",
        weight: 4,
        opacity: 0.95,
      }).addTo(mapInstance);
    }

    points.forEach((pt, idx) => {
      const marker = L.circleMarker([pt.lat, pt.lng], {
        radius: 6,
        color: "#ffffff",
        weight: 2,
        fillColor: "#B66632",
        fillOpacity: 1,
      })
        .bindTooltip(`Corner ${idx + 1}`, { direction: "top" })
        .addTo(mapInstance);
      markerLayers.push(marker);
    });
  }

  function addPoint(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (points.length >= 60) {
      setStatus("Maximum of 60 corners reached — click Clear or Use Measured Footage.", true);
      return;
    }
    points.push({ lat, lng });
    setStatus("");
    redrawOverlays();
  }

  async function ensureMapInitialized() {
    if (mapInstance || mapInitializing) {
      if (mapInstance) {
        setTimeout(() => mapInstance.invalidateSize(), 60);
      }
      return;
    }
    mapInitializing = true;
    setStatus("Loading Dayton satellite imagery\u2026");

    try {
      const L = await loadLeafletOnce();
      mapInstance = L.map(canvasEl, {
        center: [DAYTON_CENTER.lat, DAYTON_CENTER.lng],
        zoom: 18,
        maxZoom: 20,
      });

      L.tileLayer(ESRI_SATELLITE_TILES, {
        maxZoom: 20,
        attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
      }).addTo(mapInstance);

      L.tileLayer(ESRI_LABELS_TILES, {
        maxZoom: 20,
        opacity: 0.85,
      }).addTo(mapInstance);

      mapInstance.on("click", (e) => {
        if (e?.latlng) {
          addPoint(e.latlng.lat, e.latlng.lng);
        }
      });

      setStatus("Search your Dayton / Miami Valley address above, then click each fence corner.");
      redrawOverlays();
      setTimeout(() => mapInstance?.invalidateSize(), 80);
    } catch {
      setStatus(
        "Satellite tiles could not be loaded on this connection. You can still use the linear-footage slider above.",
        true
      );
    } finally {
      mapInitializing = false;
    }
  }

  async function searchAddress() {
    const query = String(addressInput?.value || "").trim();
    if (!query) {
      setStatus("Enter a Dayton or Miami Valley street address to locate your yard.", true);
      return;
    }
    setStatus("Locating property\u2026");
    if (searchBtn) searchBtn.disabled = true;

    try {
      const biasedQuery = /ohio|\boh\b/i.test(query) ? query : `${query}, Dayton, OH`;
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-84.55,40.15,-83.65,39.45&q=${encodeURIComponent(biasedQuery)}`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("Geocode failed");
      const matches = await res.json();
      if (!Array.isArray(matches) || matches.length === 0) {
        setStatus("Address not found — try adding your city (e.g., 4231 Old Troy Pike, Dayton, OH).", true);
        return;
      }
      const lat = Number(matches[0].lat);
      const lng = Number(matches[0].lon);
      if (Number.isFinite(lat) && Number.isFinite(lng) && mapInstance) {
        mapInstance.setView([lat, lng], 19);
        setStatus("Property found! Click corners along your planned fence line to measure footage.");
      }
    } catch {
      setStatus("Address lookup unavailable right now — pan/zoom the satellite map manually to your property.", true);
    } finally {
      if (searchBtn) searchBtn.disabled = false;
    }
  }

  toggleBtn.addEventListener("click", () => {
    const willOpen = drawer.hidden;
    drawer.hidden = !willOpen;
    toggleBtn.setAttribute("aria-expanded", String(willOpen));
    toggleBtn.textContent = willOpen ? "Hide Satellite Yard Map" : "Draw Fence on Satellite Map";
    if (willOpen) {
      ensureMapInitialized();
    }
  });

  if (searchBtn) {
    searchBtn.addEventListener("click", searchAddress);
  }
  if (addressInput) {
    addressInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        searchAddress();
      }
    });
  }

  if (undoBtn) {
    undoBtn.addEventListener("click", () => {
      points.pop();
      redrawOverlays();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      points = [];
      redrawOverlays();
    });
  }

  if (closeLoopInput) {
    closeLoopInput.addEventListener("change", () => {
      closedLoop = Boolean(closeLoopInput.checked);
      redrawOverlays();
    });
  }

  if (applyBtn) {
    applyBtn.addEventListener("click", () => {
      const calc = calculatePathFeet(points, closedLoop);
      if (calc.totalFeet <= 0) return;

      const summary = {
        measuredFeet: calc.totalFeet,
        segments: calc.segmentCount,
        centerLat: calc.centerLat,
        centerLng: calc.centerLng,
        closedLoop: Boolean(closedLoop && points.length >= 3),
        mapUrl: buildGoogleSatelliteLink(calc.centerLat, calc.centerLng),
      };

      trackEvent("map_perimeter_measured", {
        feet: summary.measuredFeet,
        segments: summary.segments,
      });

      if (typeof onApply === "function") {
        onApply(summary);
      }
      document.dispatchEvent(new CustomEvent("upright:map-measured", { detail: summary }));
      setStatus(`Applied ${summary.measuredFeet} linear ft to your ballpark estimate above!`);
    });
  }

  redrawOverlays();

  const api = {
    addPoint,
    clear: () => {
      points = [];
      redrawOverlays();
    },
    setClosedLoop: (val) => {
      closedLoop = Boolean(val);
      if (closeLoopInput) closeLoopInput.checked = closedLoop;
      redrawOverlays();
    },
    getMeasurement: () => calculatePathFeet(points, closedLoop),
  };

  if (typeof window !== "undefined") {
    window.__UPRIGHT_MAP_ESTIMATOR__ = api;
  }

  return api;
}
