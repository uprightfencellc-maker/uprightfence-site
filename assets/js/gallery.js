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
  const verifiedReviews = Array.isArray(data.verifiedReviews)
    ? data.verifiedReviews
    : Array.isArray(window.UPRIGHT_DATA?.verifiedReviews)
      ? window.UPRIGHT_DATA.verifiedReviews
      : [];

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const reviewMap = new Map(verifiedReviews.map((r) => [r.id, r]));
  const lightbox = document.getElementById("project-lightbox");
  const lbDialog = lightbox?.querySelector(".lightbox-dialog");
  const lbClose = lightbox?.querySelector(".lightbox-close");
  const lbMedia = lightbox?.querySelector(".lightbox-media");
  const lbLoc = lightbox?.querySelector("[data-lb-loc]");
  const lbTitle = lightbox?.querySelector("[data-lb-title]");
  const lbSpecs = lightbox?.querySelector("[data-lb-specs]");
  const lbSummary = lightbox?.querySelector("[data-lb-summary]");
  const lbCaseStudy = lightbox?.querySelector("[data-lb-case-study]");
  const lbReview = lightbox?.querySelector("[data-lb-review]");
  const lbRequestLink = lightbox?.querySelector("[data-lb-request]");
  const lbServiceLink = lightbox?.querySelector("[data-lb-service]");

  let lastTriggerEl = null;

  function buildPhotoElement(src, alt, width, height) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = alt;
    if (width) img.width = Number(width);
    if (height) img.height = Number(height);
    return img;
  }

  function buildBeforeAfterSlider(project, basePath) {
    const wrap = document.createElement("div");
    wrap.className = "ba-slider";
    wrap.style.setProperty("--ba-pos", "50%");

    const afterSrc = `${basePath}${project.imageWebp || project.imageJpg}`;
    const beforeSrc = `${basePath}${project.beforeImageWebp || project.beforeImageJpg}`;

    const afterImg = buildPhotoElement(
      afterSrc,
      project.alt || `${project.title} — after installation`,
      project.width,
      project.heightPx
    );
    afterImg.className = "ba-img ba-after";
    wrap.appendChild(afterImg);

    const beforeLayer = document.createElement("div");
    beforeLayer.className = "ba-before-layer";
    const beforeImg = buildPhotoElement(
      beforeSrc,
      project.beforeAlt || `${project.title} — before installation`,
      project.width,
      project.heightPx
    );
    beforeImg.className = "ba-img ba-before";
    beforeLayer.appendChild(beforeImg);
    wrap.appendChild(beforeLayer);

    const divider = document.createElement("div");
    divider.className = "ba-divider";
    divider.setAttribute("aria-hidden", "true");
    wrap.appendChild(divider);

    const beforeBadge = document.createElement("span");
    beforeBadge.className = "ba-badge ba-badge-before";
    beforeBadge.textContent = "Before";
    wrap.appendChild(beforeBadge);

    const afterBadge = document.createElement("span");
    afterBadge.className = "ba-badge ba-badge-after";
    afterBadge.textContent = "After";
    wrap.appendChild(afterBadge);

    const range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = "100";
    range.value = "50";
    range.className = "ba-range";
    range.setAttribute("aria-label", `Compare before and after photo for ${project.title || "project"}`);
    range.addEventListener("input", () => {
      const pct = Math.min(100, Math.max(0, Number(range.value) || 50));
      wrap.style.setProperty("--ba-pos", `${pct}%`);
    });
    wrap.appendChild(range);

    return wrap;
  }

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
      const hasAfter = Boolean(project.imageJpg || project.imageWebp);
      const hasBefore = Boolean(project.beforeImageJpg || project.beforeImageWebp);
      if (hasAfter && hasBefore) {
        lbMedia.appendChild(buildBeforeAfterSlider(project, basePath));
      } else if (hasAfter) {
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
        const img = buildPhotoElement(
          `${basePath}${project.imageJpg || project.imageWebp}`,
          project.alt || project.title || "Upright Fence project",
          project.width,
          project.heightPx
        );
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

    if (lbCaseStudy) {
      lbCaseStudy.textContent = "";
      const hasChallenge = typeof project.challenge === "string" && project.challenge.trim().length > 0;
      const hasSolution = typeof project.solution === "string" && project.solution.trim().length > 0;
      if (hasChallenge || hasSolution) {
        if (hasChallenge) {
          const p = document.createElement("p");
          const strong = document.createElement("strong");
          strong.textContent = "Site Challenge: ";
          p.appendChild(strong);
          p.appendChild(document.createTextNode(project.challenge.trim()));
          lbCaseStudy.appendChild(p);
        }
        if (hasSolution) {
          const p = document.createElement("p");
          const strong = document.createElement("strong");
          strong.textContent = "Upright Build Solution: ";
          p.appendChild(strong);
          p.appendChild(document.createTextNode(project.solution.trim()));
          lbCaseStudy.appendChild(p);
        }
        lbCaseStudy.hidden = false;
      } else {
        lbCaseStudy.hidden = true;
      }
    }

    if (lbReview) {
      lbReview.textContent = "";
      const linked = project.reviewId ? reviewMap.get(project.reviewId) : null;
      if (linked && linked.text) {
        const q = document.createElement("p");
        q.textContent = `\u201C${linked.text}\u201D`;
        const cite = document.createElement("cite");
        cite.textContent = `\u2014 ${linked.author} (${linked.location || "Miami Valley, OH"} \u00b7 ${linked.source || "Verified"})`;
        lbReview.appendChild(q);
        lbReview.appendChild(cite);
        lbReview.hidden = false;
      } else {
        lbReview.hidden = true;
      }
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
