import { escapeHtml } from "./partials/visuals.mjs";
import { renderHeader } from "./partials/header.mjs";
import { renderFooter } from "./partials/footer.mjs";
import { renderJsonLdScript } from "./schema.mjs";

export { escapeHtml };

/**
 * Compute relative basePath from a route string or numeric depth.
 * Depth 0 ("/", "/404.html", 0) -> "./"
 * Depth 1 ("/about/", "/residential/", 1) -> "../"
 * Depth 2 ("/fences/wood-cedar/", "/service-areas/dayton-oh/", 2) -> "../../"
 */
export function computeBasePath(routeOrDepth = "/") {
  if (typeof routeOrDepth === "number") {
    if (!Number.isFinite(routeOrDepth) || routeOrDepth <= 0) {
      return "./";
    }
    return "../".repeat(Math.floor(routeOrDepth));
  }

  const raw = String(routeOrDepth || "/").trim().split(/[?#]/)[0].trim();
  if (!raw || raw === "/" || raw === ".") {
    return "./";
  }

  const normalized = raw.replace(/\\+/g, "/").replace(/\/+/g, "/");
  const isIndexFile = /(?:^|\/)index\.html$/i.test(normalized);
  const isHtmlFile = /\.html$/i.test(normalized);
  const withoutIndex = normalized
    .replace(/\/index\.html$/i, "")
    .replace(/^index\.html$/i, "");

  const segments = withoutIndex
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .filter((seg) => seg && seg !== ".");

  if (segments.length === 0) return "./";

  const depth = !isIndexFile && isHtmlFile ? Math.max(0, segments.length - 1) : segments.length;
  return depth === 0 ? "./" : "../".repeat(depth);
}

export function renderBreadcrumbs(items = [], basePath = "./") {
  if (!Array.isArray(items) || items.length === 0) return "";
  return `<nav class="breadcrumb-nav" aria-label="Breadcrumb">
    <div class="container">
      <ol class="breadcrumb-list">
        ${items
          .map((item, idx) => {
            const isLast = idx === items.length - 1;
            if (isLast) {
              return `<li aria-current="page"><span class="breadcrumb-current">${escapeHtml(item.name)}</span></li>`;
            }
            const rawPath = String(item.path || "/").replace(/^\/+/, "");
            const href = rawPath ? `${basePath}${rawPath}` : basePath;
            return `<li><a href="${escapeHtml(href)}">${escapeHtml(item.name)}</a></li>`;
          })
          .join("\n        ")}
      </ol>
    </div>
  </nav>`;
}

export function renderPage({
  route = "/",
  title,
  description,
  canonicalPath,
  noindex = false,
  mainHtml = "",
  breadcrumbs = [],
  jsonLd = null,
  hasInlineEstimate = false,
  data,
}) {
  const business = data.business;
  const siteUrl = String(business.siteUrl || "https://uprightfence.com").replace(/\/+$/, "");
  const basePath = computeBasePath(route);

  const normalizedCanonical = (() => {
    const p = canonicalPath ?? route ?? "/";
    if (p === "/" || p === "") return `${siteUrl}/`;
    const stripped = String(p).replace(/^\/+/, "");
    return `${siteUrl}/${stripped}`;
  })();

  const ogImageUrl = `${siteUrl}/assets/img/og-cover.jpg`;
  const robotsMeta = noindex
    ? '<meta name="robots" content="noindex, follow" />'
    : '<meta name="robots" content="index, follow" />';
  const jsonLdHtml = jsonLd ? renderJsonLdScript(jsonLd) : "";
  const breadcrumbHtml = breadcrumbs.length > 0 ? renderBreadcrumbs(breadcrumbs, basePath) : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  ${robotsMeta}
  <link rel="canonical" href="${escapeHtml(normalizedCanonical)}" />

  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${escapeHtml(business.legalName)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(normalizedCanonical)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />

  <link rel="icon" type="image/svg+xml" href="${escapeHtml(basePath)}assets/img/favicon.svg" />
  <link rel="apple-touch-icon" sizes="180x180" href="${escapeHtml(basePath)}assets/img/apple-touch-icon.png" />

  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,500&family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
    rel="stylesheet"
  />

  <link rel="stylesheet" href="${escapeHtml(basePath)}assets/css/styles.css" />
  ${jsonLdHtml}
</head>
<body>
  ${renderHeader({ business, basePath, currentRoute: route })}
  ${breadcrumbHtml}
  <main id="main-content">
${mainHtml}
  </main>
  ${renderFooter({
    business,
    services: data.services,
    cities: data.cities,
    basePath,
    hasInlineEstimate,
  })}
  <script src="${escapeHtml(basePath)}assets/js/site-data.js" defer></script>
  <script type="module" src="${escapeHtml(basePath)}assets/js/main.js"></script>
</body>
</html>
`;
}
