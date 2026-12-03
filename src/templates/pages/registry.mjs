import { renderHomePage } from "./home.mjs";
import { renderResidentialHubPage } from "./residential-hub.mjs";
import { renderCommercialHubPage } from "./commercial-hub.mjs";
import { renderGalleryPage } from "./gallery-page.mjs";
import { renderAboutPage } from "./about-page.mjs";
import { renderContactPage } from "./contact-page.mjs";
import { renderPrivacyPolicyPage } from "./privacy-policy.mjs";
import { renderServiceDetailPage } from "./service-detail.mjs";
import { renderFenceEstimatorPage } from "./fence-estimator-page.mjs";
import { renderPermitCheckerPage } from "./permit-checker-page.mjs";
import { renderCostGuidePage } from "./cost-guide.mjs";
import { renderFaqComparisonPage } from "./faq-comparison.mjs";
import { renderServiceAreasHubPage } from "./service-areas-hub.mjs";
import { renderCityDetailPage } from "./city-detail.mjs";
import { renderFinancingPage } from "./financing-page.mjs";
import { renderNotFoundPage } from "./not-found.mjs";

/**
 * Returns all canonical static routes (all indexable pages + /404.html).
 */
export function getRoutes(data) {
  const servicesList = Array.isArray(data?.services?.services) ? data.services.services : [];
  const citiesList = Array.isArray(data?.cities) ? data.cities : [];

  const coreRoutes = [
    {
      route: "/",
      outputFile: "index.html",
      indexable: true,
      changefreq: "weekly",
      priority: "1.0",
      render: renderHomePage,
    },
    {
      route: "/residential/",
      outputFile: "residential/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: renderResidentialHubPage,
    },
    {
      route: "/commercial/",
      outputFile: "commercial/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: renderCommercialHubPage,
    },
    {
      route: "/gallery/",
      outputFile: "gallery/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.8",
      render: renderGalleryPage,
    },
    {
      route: "/about/",
      outputFile: "about/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.8",
      render: renderAboutPage,
    },
    {
      route: "/contact/",
      outputFile: "contact/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: renderContactPage,
    },
    {
      route: "/financing/",
      outputFile: "financing/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.8",
      render: renderFinancingPage,
    },
    {
      route: "/privacy-policy/",
      outputFile: "privacy-policy/index.html",
      indexable: true,
      changefreq: "yearly",
      priority: "0.3",
      render: renderPrivacyPolicyPage,
    },
  ];

  // 7 dedicated material & commercial subpages
  const serviceRoutes = servicesList.map((service) => {
    const cleanRoute = String(service.route || "").replace(/^\/+|\/+$/g, "");
    return {
      route: `/${cleanRoute}/`,
      outputFile: `${cleanRoute}/index.html`,
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: (ctx) => renderServiceDetailPage(service, ctx),
    };
  });

  // 4 interactive tools & guides
  const toolRoutes = [
    {
      route: "/tools/fence-estimator/",
      outputFile: "tools/fence-estimator/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: renderFenceEstimatorPage,
    },
    {
      route: "/tools/permit-checker/",
      outputFile: "tools/permit-checker/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: renderPermitCheckerPage,
    },
    {
      route: "/tools/dayton-fence-cost-guide/",
      outputFile: "tools/dayton-fence-cost-guide/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.9",
      render: renderCostGuidePage,
    },
    {
      route: "/tools/faq-material-comparison/",
      outputFile: "tools/faq-material-comparison/index.html",
      indexable: true,
      changefreq: "monthly",
      priority: "0.8",
      render: renderFaqComparisonPage,
    },
  ];

  // Service Areas hub + 11 localized Miami Valley city SEO pages
  const serviceAreaHubRoute = {
    route: "/service-areas/",
    outputFile: "service-areas/index.html",
    indexable: true,
    changefreq: "monthly",
    priority: "0.9",
    render: renderServiceAreasHubPage,
  };

  const cityRoutes = citiesList.map((city) => {
    const cleanRoute = String(city.route || "").replace(/^\/+|\/+$/g, "");
    return {
      route: `/${cleanRoute}/`,
      outputFile: `${cleanRoute}/index.html`,
      indexable: true,
      changefreq: "monthly",
      priority: "0.8",
      render: (ctx) => renderCityDetailPage(city, ctx),
    };
  });

  // Branded 404 error page (excluded from sitemap.xml)
  const errorRoute = {
    route: "/404.html",
    outputFile: "404.html",
    indexable: false,
    render: renderNotFoundPage,
  };

  return [
    ...coreRoutes,
    ...serviceRoutes,
    ...toolRoutes,
    serviceAreaHubRoute,
    ...cityRoutes,
    errorRoute,
  ];
}
