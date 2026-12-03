import { trackEvent } from "./analytics.js";

/**
 * Filterable Project Portfolio Gallery & Accessible Lightbox Modal
 * - Toggles BOTH .is-active and aria-pressed on [data-filter] buttons
 * - Toggles BOTH .is-hidden and hidden on [data-project-cat] cards
 * - Updates #gallery-count and #gallery-empty
 * - Opens #project-lightbox with safe DOM cloning, Escape/backdrop/close handling & focus restore
 */
function findServiceRoute(servicesData, serviceSlug) {
  const list = Array.isArray(servicesData?.services) ? servicesData.services : [];
  const found = list.find((s) => s.slug === serviceSlug);
  return found?.route || "residential/";
}

export function initGallery({ data = {}, getBasePath } = {}) {
  const galleries = Array.from(document.querySelectorAll("[data-gallery]"));
  if (galleries.length === 0) return;

  const projects = Array.isArray(data.projects)
    ? data.projects
    : Array.isArray(window.UPRIGHT_DATA?.projects)
      ? window.UPRIGHT_DATA.projects
      : [];
  const servicesData = data.services || window.UPRIGHT_DATA?.services || {};

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const lightbox = document.getElementById("project-lightbox");
  const lbDialog = lightbox?.querySelector(".lightbox-dialog");
  const lbClose = lightbox?.querySelector(".lightbox-close");
  const lbMedia = lightbox?.querySelector(".lightbox-media");
  const lbLoc = lightbox?.querySelector("[data-lb-loc]");
  const lbTitle = lightbox?.querySelector("[data-lb-title]");
  const lbSpecs = lightbox?.querySelector("[data-lb-specs]");
  const lbSummary = lightbox?.querySelector("[data-lb-summary]");
  const lbRequestLink = lightbox?.querySelector("[data-lb-request]");
  const lbServiceLink = lightbox?.querySelector("[data-lb-service]");

  let lastTriggerEl = null;

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.style.overflow = "";
    if (lastTriggerEl instanceof HTMLElement) {
      lastTriggerEl.focus();
    }
    lastTriggerEl = null;
  }

  function openLightbox(projectId, cardEl, triggerEl, basePath) {
    if (!lightbox) return;
    const project = projectMap.get(projectId);
    if (!project) return;

    lastTriggerEl = triggerEl instanceof HTMLElement ? triggerEl : document.activeElement;

    if (lbMedia) {
      lbMedia.textContent = "";
      if (project.imageJpg || project.imageWebp) {
        const picture = document.createElement("picture");
        if (project.imageWebp) {
          const source = document.createElement("source");
          source.type = "image/webp";
          source.srcset = project.imageWebpSm
            ? `${basePath}${project.imageWebpSm} 800w, ${basePath}${project.imageWebp} ${project.width || 960}w`
            : `${basePath}${project.imageWebp}`;
          source.sizes = "(max-width: 820px) 100vw, 820px";
          picture.appendChild(source);
        }
        const img = document.createElement("img");
        img.src = `${basePath}${project.imageJpg || project.imageWebp}`;
        img.alt = project.alt || project.title || "Upright Fence project";
        if (project.width) img.width = Number(project.width);
        if (project.heightPx) img.height = Number(project.heightPx);
        picture.appendChild(img);
        lbMedia.appendChild(picture);
      } else {
        const existingSvg = cardEl?.querySelector(".project-thumb svg");
        if (existingSvg) {
          const clone = existingSvg.cloneNode(true);
          // Re-namespace all local IDs and url(#...)/href="#..." references safely without selector interpolation
          const idMap = new Map();
          const elementsWithId = clone.querySelectorAll("[id]");
          for (const el of elementsWithId) {
            const oldId = el.getAttribute("id");
            if (!oldId) continue;
            const newId = `${oldId}-lb`;
            el.setAttribute("id", newId);
            idMap.set(oldId, newId);
          }
          if (idMap.size > 0) {
            const urlAttrs = [
              "fill",
              "stroke",
              "clip-path",
              "mask",
              "filter",
              "marker-start",
              "marker-mid",
              "marker-end",
              "style",
            ];
            const hrefAttrs = ["href", "xlink:href"];
            const allNodes = [clone, ...clone.querySelectorAll("*")];
            for (const node of allNodes) {
              for (const attr of urlAttrs) {
                const val = node.getAttribute(attr);
                if (!val || !val.includes("url(")) continue;
                const updated = val.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (match, quote, refId) => {
                  const mapped = idMap.get(refId);
                  return mapped ? `url(${quote}#${mapped}${quote})` : match;
                });
                if (updated !== val) {
                  node.setAttribute(attr, updated);
                }
              }
              for (const attr of hrefAttrs) {
                const val = node.getAttribute(attr);
                if (!val || !val.startsWith("#")) continue;
                const mapped = idMap.get(val.slice(1));
                if (mapped) {
                  node.setAttribute(attr, `#${mapped}`);
                }
              }
            }
          }
          lbMedia.appendChild(clone);
        }
      }
    }

    if (lbLoc) {
      lbLoc.textContent = `${project.city} \u00b7 ${project.categoryLabel}`;
    }
    if (lbTitle) {
      lbTitle.textContent = project.title || "";
    }
    if (lbSpecs) {
      lbSpecs.textContent = project.specs || "";
    }
    if (lbSummary) {
      lbSummary.textContent = project.summary || "";
    }

    if (lbRequestLink) {
      const qs = new URLSearchParams();
      if (project.category === "commercial") qs.set("mode", "commercial");
      if (project.materialKey) qs.set("material", project.materialKey);
      if (project.city) qs.set("city", project.city);
      if (project.title) qs.set("project", project.title);
      lbRequestLink.setAttribute("href", `${basePath}contact/?${qs.toString()}`);
    }

    if (lbServiceLink) {
      const route = findServiceRoute(servicesData, project.serviceSlug);
      lbServiceLink.setAttribute("href", `${basePath}${route}`);
    }

    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
    if (lbClose instanceof HTMLElement) {
      lbClose.focus();
    } else if (lbDialog instanceof HTMLElement) {
      lbDialog.focus();
    }
  }

  if (lightbox && !lightbox.dataset.bound) {
    lightbox.dataset.bound = "true";

    if (lbClose) {
      lbClose.addEventListener("click", closeLightbox);
    }

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) {
        closeLightbox();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (lightbox.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
        return;
      }
      // Keep keyboard Tab focus trapped inside the open lightbox dialog
      if (event.key === "Tab" && lbDialog) {
        const focusables = Array.from(
          lbDialog.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter((el) => el instanceof HTMLElement && !el.hidden);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        const inside = Boolean(active && lbDialog.contains(active));
        if (event.shiftKey && (!inside || active === first || active === lbDialog)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (!inside || active === last)) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  for (const galleryEl of galleries) {
    const basePath = typeof getBasePath === "function" ? getBasePath(galleryEl) : "./";
    const filterButtons = Array.from(galleryEl.querySelectorAll("[data-filter]"));
    const cards = Array.from(galleryEl.querySelectorAll("[data-project-cat]"));
    const countEl = galleryEl.querySelector("#gallery-count");
    const emptyEl = galleryEl.querySelector("#gallery-empty");
    const total = cards.length;

    function applyFilter(category) {
      const selected = String(category || "all").trim().toLowerCase();
      let visibleCount = 0;

      for (const btn of filterButtons) {
        const isMatch = String(btn.getAttribute("data-filter") || "").toLowerCase() === selected;
        btn.classList.toggle("is-active", isMatch);
        btn.setAttribute("aria-pressed", String(isMatch));
      }

      for (const card of cards) {
        const cat = String(card.getAttribute("data-project-cat") || "").toLowerCase();
        const show = selected === "all" || cat === selected;
        card.classList.toggle("is-hidden", !show);
        card.hidden = !show;
        if (show) visibleCount += 1;
      }

      if (countEl) {
        countEl.textContent = `Showing ${visibleCount} of ${total} project${total === 1 ? "" : "s"}`;
      }
      if (emptyEl) {
        emptyEl.hidden = visibleCount > 0;
      }
    }

    for (const btn of filterButtons) {
      btn.addEventListener("click", () => {
        const category = btn.getAttribute("data-filter") || "all";
        applyFilter(category);
        trackEvent("gallery_filtered", { category });
      });
    }

    for (const card of cards) {
      const projectId = card.getAttribute("data-project-id");
      const trigger = card.querySelector("[data-project-open]") || card;
      if (!projectId || !trigger) continue;

      trigger.addEventListener("click", (event) => {
        // Don't hijack direct anchor clicks if any exist inside card
        if (event.target instanceof Element && event.target.closest("a[href]")) {
          return;
        }
        openLightbox(projectId, card, trigger, basePath);
      });
    }

    // Check URL ?category= filter if provided on gallery page
    const params = new URLSearchParams(window.location.search);
    const queryCat = (params.get("category") || "").trim().toLowerCase();
    const hasFilterBtn =
      Boolean(queryCat) &&
      filterButtons.some((b) => String(b.getAttribute("data-filter") || "").toLowerCase() === queryCat);
    applyFilter(hasFilterBtn ? queryCat : "all");
  }
}
