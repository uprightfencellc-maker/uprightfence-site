/**
 * JSON-LD Structured Data Builders for Upright Fence LLC (Dayton, OH)
 * Pure ESM functions with zero external dependencies.
 */

function normalizeSiteUrl(siteUrl = "https://uprightfence.com") {
  return String(siteUrl).replace(/\/+$/, "");
}

function toAbsoluteUrl(siteUrl, pathOrUrl = "/") {
  const base = normalizeSiteUrl(siteUrl);
  if (!pathOrUrl || pathOrUrl === "/") return `${base}/`;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const clean = String(pathOrUrl).replace(/^\/+/, "");
  return `${base}/${clean}`;
}

export function buildLocalBusinessSchema(business, cities = []) {
  const siteUrl = normalizeSiteUrl(business.siteUrl);
  const sameAs = [
    business.ratings?.bbbUrl,
    business.ratings?.angiUrl,
    business.ratings?.homeAdvisorUrl,
    business.social?.facebook,
    business.social?.instagram,
    business.social?.houzz,
  ].filter((u) => typeof u === "string" && u.trim().length > 0);

  const countyAreas = (business.serviceCounties || []).map((county) => ({
    "@type": "AdministrativeArea",
    name: county,
  }));

  const cityAreas = (cities || []).map((c) => ({
    "@type": "City",
    name: `${c.name}, ${c.state || "OH"}`,
    url: toAbsoluteUrl(siteUrl, c.route || `service-areas/${c.slug}/`),
  }));

  return {
    "@type": "HomeAndConstructionBusiness",
    "@id": `${siteUrl}/#business`,
    name: business.legalName || business.name,
    alternateName: business.alternateName || `${business.name} Dayton`,
    description:
      business.disambiguationNote ||
      `${business.legalName} — Residential, commercial, and automatic gate fence contractor serving Dayton and the Miami Valley since ${business.foundedYear || 2017}.`,
    url: `${siteUrl}/`,
    telephone: business.phoneE164 || business.phoneDisplay,
    email: business.email,
    foundingDate: business.foundedDate || "2017-01-01",
    priceRange: business.priceRange || "$$",
    image: `${siteUrl}/assets/img/og-cover.jpg`,
    logo: `${siteUrl}/assets/img/favicon.svg`,
    founder: {
      "@type": "Person",
      name: business.owner || "Mathew J. Gregg",
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: business.address.street,
      addressLocality: business.address.city,
      addressRegion: business.address.state,
      postalCode: business.address.zip,
      addressCountry: business.address.country || "US",
    },
    geo: business.geo
      ? {
          "@type": "GeoCoordinates",
          latitude: business.geo.latitude,
          longitude: business.geo.longitude,
        }
      : undefined,
    areaServed: [...countyAreas, ...cityAreas],
    openingHoursSpecification: (business.hours?.schema || []).map((slot) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: slot.dayOfWeek,
      opens: slot.opens,
      closes: slot.closes,
    })),
    aggregateRating: business.ratings
      ? {
          "@type": "AggregateRating",
          ratingValue: String(business.ratings.googleScore),
          reviewCount: String(business.ratings.googleCount),
          bestRating: "5",
          worstRating: "1",
        }
      : undefined,
    memberOf: {
      "@type": "Organization",
      name: "Fence Workers of America",
    },
    sameAs,
  };
}

export function buildWebsiteSchema(business) {
  const siteUrl = normalizeSiteUrl(business.siteUrl);
  return {
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    url: `${siteUrl}/`,
    name: `${business.name} — Dayton, OH`,
    publisher: {
      "@id": `${siteUrl}/#business`,
    },
  };
}

export function buildServiceSchema(service, business, opts = {}) {
  const siteUrl = normalizeSiteUrl(business.siteUrl);
  const serviceUrl = toAbsoluteUrl(siteUrl, service.route || "");

  const areaServed = opts.city
    ? {
        "@type": "City",
        name: `${opts.city.name}, ${opts.city.state || "OH"}`,
      }
    : (business.serviceCounties || ["Dayton, OH"]).map((name) => ({
        "@type": "AdministrativeArea",
        name,
      }));

  const schema = {
    "@type": "Service",
    "@id": `${serviceUrl}#service`,
    name: service.name,
    serviceType: service.shortName || service.name,
    description: service.summary,
    url: serviceUrl,
    provider: {
      "@id": `${siteUrl}/#business`,
    },
    areaServed,
  };

  if (typeof service.lowPerFt === "number" && typeof service.highPerFt === "number") {
    schema.offers = {
      "@type": "AggregateOffer",
      priceCurrency: "USD",
      lowPrice: String(service.lowPerFt),
      highPrice: String(service.highPerFt),
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        priceCurrency: "USD",
        unitText: "linear foot",
      },
    };
  }

  return schema;
}

export function buildBreadcrumbSchema(items = [], siteUrl = "https://uprightfence.com") {
  if (!Array.isArray(items) || items.length === 0) return null;
  const base = normalizeSiteUrl(siteUrl);

  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(base, item.path || item.route || "/"),
    })),
  };
}

export function buildFaqSchema(faqs = []) {
  const valid = (faqs || []).filter(
    (f) => f && typeof f.question === "string" && f.question.trim() && typeof f.answer === "string" && f.answer.trim()
  );
  if (valid.length === 0) return null;

  return {
    "@type": "FAQPage",
    mainEntity: valid.map((f) => ({
      "@type": "Question",
      name: f.question.trim(),
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer.trim(),
      },
    })),
  };
}

export function wrapSchemaGraph(nodes) {
  const list = Array.isArray(nodes) ? nodes : [nodes];
  const validNodes = list.filter((n) => n && typeof n === "object");
  if (validNodes.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@graph": validNodes,
  };
}

export function renderJsonLdScript(nodesOrGraph) {
  let payload = null;
  if (nodesOrGraph && typeof nodesOrGraph === "object" && !Array.isArray(nodesOrGraph) && nodesOrGraph["@context"]) {
    payload = nodesOrGraph;
  } else {
    payload = wrapSchemaGraph(nodesOrGraph);
  }
  if (!payload) return "";

  // Escape '<' as '\u003c' so embedded JSON can never close </script> prematurely while remaining 100% valid JSON.
  const safeJson = JSON.stringify(payload, null, 2).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${safeJson}\n</script>`;
}
