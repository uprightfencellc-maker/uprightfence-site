import { escapeHtml, renderBrandMark } from "./visuals.mjs";

function normalizeRoute(route = "/") {
  if (!route || route === "/") return "/";
  if (route === "/404.html" || route === "404.html") return "/404.html";
  const stripped = String(route).replace(/^\/+|\/+$/g, "");
  return `/${stripped}/`;
}

function isCurrent(currentRoute, targetRoute) {
  return normalizeRoute(currentRoute) === normalizeRoute(targetRoute);
}

function navHref(basePath, route) {
  const norm = normalizeRoute(route);
  if (norm === "/") return basePath;
  return `${basePath}${norm.replace(/^\/+/, "")}`;
}

function renderChevron() {
  return `<svg class="nav-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`;
}

export function renderHeader({ business, basePath = "./", currentRoute = "/" }) {
  const normCurrent = normalizeRoute(currentRoute);

  const residentialLinks = [
    { label: "Residential Fences Hub", route: "/residential/" },
    { label: "Wood & Western Red Cedar", route: "/fences/wood-cedar/" },
    { label: "Vinyl Privacy Fences", route: "/fences/vinyl/" },
    { label: "Aluminum & Pool Fences", route: "/fences/aluminum-pool/" },
    { label: "Chain-Link Fencing", route: "/fences/chain-link/" },
  ];

  const commercialLinks = [
    { label: "Commercial Fencing Hub", route: "/commercial/" },
    { label: "Automatic Gates & Access", route: "/commercial/automatic-gates/" },
    { label: "Security Perimeter Fencing", route: "/commercial/security-perimeter/" },
    { label: "Dumpster & Utility Enclosures", route: "/commercial/dumpster-enclosures/" },
  ];

  const toolsLinks = [
    { label: "Instant Fence Estimator", route: "/tools/fence-estimator/" },
    { label: "21-City Permit Checker", route: "/tools/permit-checker/" },
    { label: "Dayton Fence Cost Guide", route: "/tools/dayton-fence-cost-guide/" },
    { label: "FAQ & Material Comparison", route: "/tools/faq-material-comparison/" },
  ];

  const renderDropdownLinks = (links) =>
    links
      .map((item, idx) => {
        const currentAttr = isCurrent(normCurrent, item.route) ? ' aria-current="page"' : "";
        const divider = idx === 0 ? '<span class="nav-dropdown-divider" role="separator"></span>' : "";
        return `<a href="${escapeHtml(navHref(basePath, item.route))}"${currentAttr}>${escapeHtml(item.label)}</a>${divider}`;
      })
      .join("\n              ");

  const directLink = (label, route) => {
    const currentAttr = isCurrent(normCurrent, route) ? ' aria-current="page"' : "";
    return `<a href="${escapeHtml(navHref(basePath, route))}"${currentAttr}>${escapeHtml(label)}</a>`;
  };

  const renderMobileGroup = (title, links) => `<div class="mobile-drawer-group">
        <span class="mobile-drawer-label">${escapeHtml(title)}</span>
        ${links
          .map((item) => {
            const currentAttr = isCurrent(normCurrent, item.route) ? ' aria-current="page"' : "";
            return `<a href="${escapeHtml(navHref(basePath, item.route))}"${currentAttr}>${escapeHtml(item.label)}</a>`;
          })
          .join("\n        ")}
      </div>`;

  const googleUrl = business.ratings?.googleReviewUrl || "https://www.google.com/search?q=Upright+Fence+Dayton+OH+reviews";
  const bbbUrl = business.ratings?.bbbUrl || "";

  return `<a class="skip-link" href="#main-content">Skip to main content</a>

  <div class="utility-bar">
    <div class="container utility-inner">
      <div class="utility-left">
        <span>Dayton &amp; Miami Valley, OH</span>
        <span class="utility-divider" aria-hidden="true">|</span>
        <span>${escapeHtml(business.hours.display)}</span>
      </div>
      <div class="utility-right">
        ${
          bbbUrl
            ? `<a href="${escapeHtml(bbbUrl)}" target="_blank" rel="noopener noreferrer">BBB ${escapeHtml(business.ratings.bbbRating)} Accredited &middot; Est. ${escapeHtml(business.foundedYear)}</a>`
            : `<span>BBB ${escapeHtml(business.ratings.bbbRating)} Accredited &middot; Est. ${escapeHtml(business.foundedYear)}</span>`
        }
        <span class="utility-divider" aria-hidden="true">|</span>
        <a href="${escapeHtml(googleUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(business.ratings.googleScore)}&#9733; Google (${escapeHtml(business.ratings.googleCountDisplay)} Reviews)</a>
        <span class="utility-divider" aria-hidden="true">|</span>
        <a class="utility-phone" href="${escapeHtml(business.phoneHref)}">${escapeHtml(business.phoneDisplay)}</a>
      </div>
    </div>
  </div>

  <header class="site-header">
    <div class="container header-inner">
      <a href="${escapeHtml(basePath)}" class="brand" aria-label="${escapeHtml(business.name)} Dayton Home"${isCurrent(normCurrent, "/") ? ' aria-current="page"' : ""}>
        <span class="brand-mark" aria-hidden="true">${renderBrandMark({ size: 22 })}</span>
        <span class="brand-text">
          <span class="brand-name">UPRIGHT FENCE</span>
          <span class="brand-sub">Dayton, Ohio &middot; Est. ${escapeHtml(business.foundedYear)}</span>
        </span>
      </a>

      <nav class="main-nav" aria-label="Primary Navigation">
        <div class="nav-dropdown">
          <button type="button" class="nav-dropdown-trigger" data-dropdown-toggle="residential" aria-expanded="false" aria-controls="nav-dd-residential">
            Residential ${renderChevron()}
          </button>
          <div id="nav-dd-residential" class="nav-dropdown-menu" hidden>
            ${renderDropdownLinks(residentialLinks)}
          </div>
        </div>

        <div class="nav-dropdown">
          <button type="button" class="nav-dropdown-trigger" data-dropdown-toggle="commercial" aria-expanded="false" aria-controls="nav-dd-commercial">
            Commercial &amp; Gates ${renderChevron()}
          </button>
          <div id="nav-dd-commercial" class="nav-dropdown-menu" hidden>
            ${renderDropdownLinks(commercialLinks)}
          </div>
        </div>

        <div class="nav-dropdown">
          <button type="button" class="nav-dropdown-trigger" data-dropdown-toggle="tools" aria-expanded="false" aria-controls="nav-dd-tools">
            Tools &amp; Guides ${renderChevron()}
          </button>
          <div id="nav-dd-tools" class="nav-dropdown-menu" hidden>
            ${renderDropdownLinks(toolsLinks)}
          </div>
        </div>

        ${directLink("Service Areas", "/service-areas/")}
        ${directLink("Gallery", "/gallery/")}
        ${directLink("About", "/about/")}
      </nav>

      <div class="header-actions">
        <a href="${escapeHtml(business.phoneHref)}" class="btn btn-secondary btn-sm">${escapeHtml(business.phoneDisplay)}</a>
        <a href="${escapeHtml(navHref(basePath, "/contact/"))}" class="btn btn-primary btn-sm">Get Free Estimate</a>
      </div>

      <button id="mobile-menu-btn" class="mobile-menu-btn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-drawer">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
    </div>

    <div id="mobile-drawer" class="mobile-drawer">
      <nav aria-label="Mobile Navigation">
        ${renderMobileGroup("Residential Fences", residentialLinks)}
        ${renderMobileGroup("Commercial & Gates", commercialLinks)}
        ${renderMobileGroup("Planning Tools & Guides", toolsLinks)}
        ${renderMobileGroup("Local & Company", [
          { label: "Miami Valley Service Areas", route: "/service-areas/" },
          { label: "Project Gallery", route: "/gallery/" },
          { label: "About Upright Fence", route: "/about/" },
          { label: "Contact & Free Estimate", route: "/contact/" },
        ])}
      </nav>
    </div>
  </header>`;
}
