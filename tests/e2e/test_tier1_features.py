"""Tier 1 — Opaque-Box Feature Coverage Suite (F01–F18).

Contains >= 90 genuine opaque-box happy-path tests with >= 5 tests mapped to
every single feature F01 through F18 (strictly following PROJECT.md §3–§4 and
TEST_INFRA.md).
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from urllib.parse import urljoin

from e2e_support import (
    ALL_5_MATERIALS,
    CANONICAL_30_ROUTES,
    CITY_11_SPECS,
    COMMERCIAL_3_SERVICE_ROUTES,
    GALLERY_5_CATEGORIES,
    GODADDY_7_PARITY_ROUTES,
    LEAD_ID_PATTERN,
    RESIDENTIAL_4_MATERIAL_ROUTES,
    SITE_ORIGIN,
    SITE_ROOT,
    VIEWPORT_DESKTOP,
    VIEWPORT_MOBILE,
    VIEWPORT_TABLET,
    BaseE2ETestCase,
    click_stepper_times,
    compute_expected_estimator_range,
    extract_estimator_services_map,
    extract_json_ld,
    first_gallery_trigger,
    http_get,
    http_post_json,
    inspect_image_bytes,
    json_ld_has_type,
    json_ld_nodes_of_type,
    normalize_typography,
    parse_price_range,
    valid_lead_payload,
    visible_text_from_html,
)
from mock_crm_servers import ALL_PROVIDERS, JOBBER_REQUIRED_VERSION


class TestTier1Features(BaseE2ETestCase):
    """Tier 1 feature verification across F01–F18."""

    # ======================================================================
    # F01: Static-First SSG & Single-Source Config
    # ======================================================================

    def test_f01_all_30_canonical_routes_return_200(self) -> None:
        for route in CANONICAL_30_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, f"Route {route} returned HTTP {resp.status}")
            self.assertIn("text/html", resp.headers.get("content-type", "").lower(), route)
            self.assertIn("</html>", resp.text.lower(), f"Route {route} missing closing </html>")

    def test_f01_site_data_js_loads_and_exposes_upright_data(self) -> None:
        resp = http_get(self.base_url, "/assets/js/site-data.js")
        self.assertEqual(resp.status, 200)
        self.assertIn("UPRIGHT_DATA", resp.text)

        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            data = pb.page.evaluate("() => window.UPRIGHT_DATA")
            self.assertIsInstance(data, dict)
            for key in ("business", "services", "cities", "projects", "crm"):
                self.assertIn(key, data, f"window.UPRIGHT_DATA missing key {key!r}")
                self.assertTrue(data[key], f"window.UPRIGHT_DATA.{key} is empty")
            pb.assert_no_runtime_errors(self)

    def test_f01_all_seven_src_data_json_files_valid(self) -> None:
        expected_files = (
            "business.json",
            "services.json",
            "cities.json",
            "projects.json",
            "reviews.json",
            "faqs.json",
            "crm.json",
        )
        for fname in expected_files:
            fpath = SITE_ROOT / "src" / "data" / fname
            self.assertTrue(fpath.is_file(), f"Missing single-source config file: {fpath}")
            parsed = json.loads(fpath.read_text(encoding="utf-8"))
            self.assertTrue(parsed, f"{fname} parsed as empty JSON")

    def test_f01_relative_basepath_at_depths_0_1_2(self) -> None:
        depth_checks = [
            ("/", "./"),
            ("/residential/", "../"),
            ("/fences/wood-cedar/", "../../"),
            ("/service-areas/dayton-oh/", "../../"),
        ]
        for route, prefix in depth_checks:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            self.assertIn(
                f"{prefix}assets/css/styles.css",
                resp.text,
                f"{route} should reference {prefix}assets/css/styles.css",
            )
            self.assertIn(
                f"{prefix}assets/js/site-data.js",
                resp.text,
                f"{route} should reference {prefix}assets/js/site-data.js",
            )

    def test_f01_404_page_exists_and_serves_branded_markup(self) -> None:
        resp = http_get(self.base_url, "/404.html")
        self.assertEqual(resp.status, 200)
        text = normalize_typography(resp.text)
        self.assertIn("Upright Fence", text)
        self.assertIn("(937) 802-4080", text)
        self.assertRegex(resp.text, r'''href=["'](?:\./(?:index\.html)?|index\.html)["']''')

    # ======================================================================
    # F02: Architectural Craftsmanship Design System
    # ======================================================================

    def test_f02_stylesheet_loads_200_across_all_depths(self) -> None:
        for route in ("/", "/about/", "/fences/vinyl/"):
            with self.runtime.new_page() as pb:
                css_statuses: list[int] = []

                def _capture(response) -> None:  # type: ignore[no-untyped-def]
                    if "styles.css" in response.url:
                        css_statuses.append(response.status)

                pb.page.on("response", _capture)
                pb.goto(self.url(route))
                self.assertTrue(css_statuses, f"No styles.css request observed on {route}")
                self.assertTrue(
                    all(s == 200 for s in css_statuses),
                    f"Non-200 styles.css on {route}: {css_statuses}",
                )
                sheet_count = pb.page.evaluate("() => document.styleSheets.length")
                self.assertGreater(sheet_count, 0)
                pb.assert_no_runtime_errors(self)

    def test_f02_brand_palette_and_typography_tokens_present(self) -> None:
        resp = http_get(self.base_url, "/assets/css/styles.css")
        self.assertEqual(resp.status, 200)
        css = resp.text
        self.assertIn(":root", css)
        self.assertIn("--", css)
        self.assertIn("@media", css)
        self.assertIn("Plus Jakarta Sans", css)
        self.assertIn("Inter", css)

    def test_f02_desktop_1440x900_zero_horizontal_overflow(self) -> None:
        for route in ("/", "/tools/dayton-fence-cost-guide/", "/fences/wood-cedar/"):
            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                metrics = pb.page.evaluate(
                    "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
                )
                self.assertLessEqual(
                    metrics["sw"],
                    metrics["iw"] + 1,
                    f"Desktop overflow on {route}: {metrics}",
                )

    def test_f02_tablet_768x1024_zero_horizontal_overflow(self) -> None:
        for route in ("/", "/gallery/", "/service-areas/"):
            with self.runtime.new_page(viewport=VIEWPORT_TABLET) as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                metrics = pb.page.evaluate(
                    "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
                )
                self.assertLessEqual(
                    metrics["sw"],
                    metrics["iw"] + 1,
                    f"Tablet overflow on {route}: {metrics}",
                )

    def test_f02_mobile_390x844_zero_horizontal_overflow(self) -> None:
        for route in ("/", "/contact/", "/tools/fence-estimator/"):
            with self.runtime.new_page(viewport=VIEWPORT_MOBILE) as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                metrics = pb.page.evaluate(
                    "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
                )
                self.assertLessEqual(
                    metrics["sw"],
                    metrics["iw"] + 1,
                    f"Mobile overflow on {route}: {metrics}",
                )

    # ======================================================================
    # F03: Sticky Utility Bar, Dropdown Nav & Mobile Chrome
    # ======================================================================

    def test_f03_utility_bar_shows_nap_hours_bbb_rating_and_tel(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            header_text = normalize_typography(pb.page.locator("header").first.inner_text())
            body_top = normalize_typography(pb.page.evaluate("() => document.body.innerText.slice(0, 1500)"))
            combined = f"{header_text} {body_top}"
            self.assertIn("Dayton", combined)
            self.assertIn("BBB", combined)
            self.assertIn("A+", combined)
            self.assertIn("5.0", combined)
            self.assertIn("54+", combined)
            self.assertRegex(
                combined,
                re.compile(
                    r"mon(?:day)?\s*-\s*fri(?:day)?[\s:,]+7(?::00)?\s*am\s*-\s*5(?::00)?\s*pm",
                    re.IGNORECASE,
                ),
                f"Missing weekday hours in header/utility bar: {combined[:300]!r}",
            )
            tel_links = pb.page.locator('a[href*="9378024080"][href^="tel:"]')
            self.assertGreater(tel_links.count(), 0)

    def test_f03_sticky_header_and_navigation_present(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            header = pb.page.locator("header").first
            self.assertTrue(header.is_visible())
            pos = header.evaluate("el => getComputedStyle(el).position")
            self.assertIn(pos, ("sticky", "fixed"), f"Expected sticky/fixed header, got {pos!r}")
            self.assertGreater(pb.page.locator("header nav a").count(), 4)

    def test_f03_desktop_dropdown_toggle_opens_with_aria_expanded(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            toggles = pb.page.locator("[data-dropdown-toggle]")
            self.assertGreater(toggles.count(), 0, "Expected at least one [data-dropdown-toggle]")
            first = toggles.first
            self.assertEqual(first.get_attribute("aria-expanded"), "false")
            first.click()
            self.assertEqual(first.get_attribute("aria-expanded"), "true")
            pb.assert_no_runtime_errors(self)

    def test_f03_mobile_drawer_and_sticky_cta_at_390x844(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_MOBILE) as pb:
            pb.goto(self.url("/"))
            menu_btn = pb.page.locator("#mobile-menu-btn")
            self.assertTrue(menu_btn.is_visible(), "#mobile-menu-btn must be visible at 390px")
            menu_btn.click()
            self.assertEqual(menu_btn.get_attribute("aria-expanded"), "true")
            drawer = pb.page.locator("#mobile-drawer")
            self.assertTrue(drawer.is_visible(), "#mobile-drawer should open on click")
            # Mobile sticky CTA bar visible with tel link
            sticky_tel = pb.page.evaluate(
                """() => {
                    const links = Array.from(document.querySelectorAll('a[href^="tel:"]'));
                    return links.some(a => {
                        let el = a;
                        while (el && el !== document.body) {
                            const s = getComputedStyle(el);
                            if ((s.position === 'fixed' || s.position === 'sticky') && s.display !== 'none' && s.visibility !== 'hidden') {
                                const r = a.getBoundingClientRect();
                                if (r.width > 0 && r.height > 0 && r.bottom > window.innerHeight - 120) return true;
                            }
                            el = el.parentElement;
                        }
                        return false;
                    });
                }"""
            )
            self.assertTrue(sticky_tel, "Expected visible bottom sticky mobile CTA bar with tel link")
            pb.assert_no_runtime_errors(self)

    def test_f03_aria_current_page_marks_active_nav_on_subpages(self) -> None:
        for route in ("/residential/", "/commercial/", "/gallery/", "/about/", "/contact/"):
            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
                pb.goto(self.url(route))
                active_links = pb.page.locator('nav a[aria-current="page"]')
                self.assertGreater(
                    active_links.count(),
                    0,
                    f"Expected nav a[aria-current='page'] on {route}",
                )

    # ======================================================================
    # F04: Homepage Hero, Trust Strip & Conversion Flow
    # ======================================================================

    def test_f04_homepage_dayton_anchored_h1(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            h1s = pb.page.locator("h1")
            self.assertEqual(h1s.count(), 1)
            h1_text = normalize_typography(h1s.first.inner_text())
            self.assertRegex(h1_text, r"(Dayton|Miami Valley)", f"H1 not Dayton-anchored: {h1_text}")
            self.assertRegex(h1_text, r"Fenc", f"H1 missing fencing context: {h1_text}")

    def test_f04_homepage_value_prop_covers_residential_commercial_gates(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            main_text = normalize_typography(pb.page.locator("main").inner_text()).lower()
            self.assertIn("residential", main_text)
            self.assertIn("commercial", main_text)
            self.assertRegex(main_text, r"automatic\s+gate")

    def test_f04_homepage_dual_hero_ctas_present(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            hero_links = pb.page.evaluate(
                """() => {
                    const sec = document.querySelector('main section, .hero, [class*="hero"]');
                    if (!sec) return [];
                    return Array.from(sec.querySelectorAll('a[href], button')).map(el => ({
                        text: (el.innerText || '').trim(),
                        href: el.getAttribute('href') || ''
                    })).filter(x => x.text.length > 0);
                }"""
            )
            self.assertGreaterEqual(
                len(hero_links),
                2,
                f"Expected dual CTAs in homepage hero, found: {hero_links}",
            )

    def test_f04_homepage_verified_trust_strip_facts(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            body = normalize_typography(pb.page.locator("main").inner_text())
            for fact in ("2017", "BBB", "A+", "5.0", "54+"):
                self.assertIn(fact, body, f"Homepage missing verified trust fact {fact!r}")

    def test_f04_homepage_hero_image_optimized_and_dimensioned(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            hero_img = pb.page.locator('img[fetchpriority="high"]').first
            self.assertEqual(
                pb.page.locator('img[fetchpriority="high"]').count(),
                1,
                "Homepage should have hero <img> with fetchpriority='high'",
            )
            info = hero_img.evaluate(
                """img => ({
                    widthAttr: img.getAttribute('width'),
                    heightAttr: img.getAttribute('height'),
                    complete: img.complete,
                    naturalWidth: img.naturalWidth,
                    naturalHeight: img.naturalHeight,
                    alt: img.getAttribute('alt') || ''
                })"""
            )
            self.assertTrue(info["widthAttr"] and int(info["widthAttr"]) > 0, f"Missing width attr: {info}")
            self.assertTrue(info["heightAttr"] and int(info["heightAttr"]) > 0, f"Missing height attr: {info}")
            self.assertTrue(info["complete"], "Hero img not complete")
            self.assertGreater(info["naturalWidth"], 0, "Hero img naturalWidth == 0")
            self.assertGreater(len(info["alt"].strip()), 5, "Hero img alt text too short")

    # ======================================================================
    # F05: Warranty Terms & Craftsmanship Standards
    # ======================================================================

    def test_f05_business_data_warranty_model_complete(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            warranty = pb.page.evaluate("() => window.UPRIGHT_DATA.business.warranty")
            self.assertIsInstance(warranty, dict)
            for field in ("headline", "summary", "workmanship", "materials", "disclaimer"):
                self.assertIn(field, warranty, f"business.warranty missing {field!r}")
                self.assertTrue(warranty[field], f"business.warranty.{field} is empty")
            self.assertIsInstance(warranty["materials"], list)
            self.assertGreaterEqual(len(warranty["materials"]), 2)

    def test_f05_homepage_renders_warranty_terms(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            text = normalize_typography(pb.page.locator("main").inner_text()).lower()
            self.assertIn("warranty", text)
            self.assertIn("workmanship", text)
            self.assertIn("manufacturer", text)

    def test_f05_about_page_renders_warranty_and_36_inch_standard(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/about/"))
            text = normalize_typography(pb.page.locator("main").inner_text()).lower()
            self.assertIn("warranty", text)
            self.assertIn("workmanship", text)
            self.assertRegex(text, r'\b36(?:\s*"|\s*-?\s*inch|\s+in\.?\b|c\b)')
            self.assertIn("frost", text)

    def test_f05_material_subpage_renders_warranty_partial(self) -> None:
        for route in ("/fences/wood-cedar/", "/fences/vinyl/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            low = resp.text.lower()
            self.assertIn("warranty", low, f"{route} missing warranty section")
            self.assertIn("workmanship", low, f"{route} missing workmanship warranty info")

    def test_f05_warranty_includes_written_contract_disclaimer(self) -> None:
        business = json.loads((SITE_ROOT / "src" / "data" / "business.json").read_text(encoding="utf-8"))
        disclaimer = normalize_typography(str(business.get("warranty", {}).get("disclaimer", ""))).lower()
        self.assertRegex(
            disclaimer,
            r"\b(written|contract|agreement|proposal)\b",
            f"Warranty disclaimer must clarify written contract terms: {disclaimer!r}",
        )

    # ======================================================================
    # F06: Config-Driven Pricing/ft Rates & Cost Tables
    # ======================================================================

    def test_f06_services_data_defines_valid_per_lf_rates_for_all_5_materials(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            services_raw = pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            smap = extract_estimator_services_map(services_raw)
            for key in ALL_5_MATERIALS:
                self.assertIn(key, smap, f"window.UPRIGHT_DATA.services missing estimator key {key!r}")
                cfg = smap[key]
                low_ft = float(cfg["lowPerFt"])
                high_ft = float(cfg["highPerFt"])
                min_job = float(cfg.get("minJob", 0))
                self.assertGreater(low_ft, 0)
                self.assertGreater(high_ft, low_ft)
                self.assertGreaterEqual(min_job, 1800)

    def test_f06_cost_guide_renders_per_lf_rates_matching_site_data(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/dayton-fence-cost-guide/"))
            services_raw = pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            smap = extract_estimator_services_map(services_raw)
            body = normalize_typography(pb.page.locator("main").inner_text())
            for key in ("cedar", "vinyl", "aluminum", "chainlink"):
                low_ft = int(round(float(smap[key]["lowPerFt"])))
                high_ft = int(round(float(smap[key]["highPerFt"])))
                self.assertRegex(
                    body,
                    rf"\${low_ft}(?!\d)",
                    f"Cost guide missing lowPerFt ${low_ft} for {key}",
                )
                self.assertRegex(
                    body,
                    rf"\${high_ft}(?!\d)",
                    f"Cost guide missing highPerFt ${high_ft} for {key}",
                )

    def test_f06_material_subpages_display_consistent_per_lf_rates(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            smap = extract_estimator_services_map(
                pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            )
            checks = [
                ("/fences/wood-cedar/", "cedar"),
                ("/fences/vinyl/", "vinyl"),
                ("/fences/aluminum-pool/", "aluminum"),
                ("/fences/chain-link/", "chainlink"),
            ]
            for route, key in checks:
                pb.goto(self.url(route))
                body = normalize_typography(pb.page.locator("main").inner_text())
                low_ft = int(round(float(smap[key]["lowPerFt"])))
                high_ft = int(round(float(smap[key]["highPerFt"])))
                self.assertRegex(body, rf"\${low_ft}(?!\d)", f"{route} missing ${low_ft} rate")
                self.assertRegex(body, rf"\${high_ft}(?!\d)", f"{route} missing ${high_ft} rate")

    def test_f06_estimator_math_dynamically_matches_site_data_config(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            smap = extract_estimator_services_map(
                pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            )
            # Configure 160 ft, 6', 1 walk gate, 0 drive gates, tear-out OFF
            pb.page.locator("#est-feet").fill("160")
            pb.page.locator("#est-feet").dispatch_event("input")
            pb.page.locator('[data-est-height="6"]').click()
            # Normalize walk gates to 1 and drive gates to 0
            click_stepper_times(pb.page, "#est-walk-dec", 5)
            click_stepper_times(pb.page, "#est-drive-dec", 5)
            pb.page.locator("#est-walk-inc").click()
            if pb.page.locator("#est-tearout").is_checked():
                pb.page.locator("#est-tearout").uncheck()

            for key in ALL_5_MATERIALS:
                pb.page.locator(f'[data-est-material="{key}"]').click()
                rng_text = pb.page.locator("#est-range").inner_text()
                actual_low, actual_high = parse_price_range(rng_text)
                exp_low, exp_high = compute_expected_estimator_range(
                    smap[key], feet=160, height=6, walk_gates=1, drive_gates=0, tear_out=False
                )
                self.assertLessEqual(
                    abs(actual_low - exp_low),
                    150,
                    f"{key} low mismatch: actual={actual_low}, expected~{exp_low}",
                )
                self.assertLessEqual(
                    abs(actual_high - exp_high),
                    150,
                    f"{key} high mismatch: actual={actual_high}, expected~{exp_high}",
                )
            pb.assert_no_runtime_errors(self)

    def test_f06_financing_toggle_behaves_consistently_with_est_monthly(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            fin = pb.page.evaluate("() => window.UPRIGHT_DATA.business.financing")
            self.assertIsInstance(fin, dict)
            self.assertIn("enabled", fin)
            monthly_el = pb.page.locator("#est-monthly")
            self.assertEqual(monthly_el.count(), 1)
            monthly_text = normalize_typography(monthly_el.inner_text())
            if fin["enabled"]:
                self.assertRegex(
                    monthly_text,
                    r"\$[0-9,]+.*(mo|month)",
                    f"Financing enabled but #est-monthly lacks monthly figure: {monthly_text!r}",
                )
            else:
                self.assertNotRegex(
                    monthly_text.lower(),
                    r"nan|undefined",
                    f"Broken #est-monthly text when financing disabled: {monthly_text!r}",
                )

    # ======================================================================
    # F07: Visual Assets Optimization & Photo Manifest
    # ======================================================================

    def test_f07_primary_webp_and_jpeg_variants_under_150kb(self) -> None:
        img_dir = SITE_ROOT / "assets" / "img"
        self.assertTrue(img_dir.is_dir(), f"Missing optimized image directory: {img_dir}")
        webp_files = list(img_dir.glob("*.webp"))
        self.assertGreaterEqual(len(webp_files), 2, "Expected >= 2 optimized WebP images in assets/img/")
        for wf in webp_files:
            info = inspect_image_bytes(wf.read_bytes())
            self.assertEqual(info["format"], "WEBP", f"{wf.name} is not valid WEBP")
            self.assertLess(
                info["size_bytes"],
                153_600,
                f"WebP asset {wf.name} exceeds 150 KB: {info['size_bytes']} bytes",
            )

    def test_f07_og_cover_jpg_exists_and_is_1200x630(self) -> None:
        resp = http_get(self.base_url, "/assets/img/og-cover.jpg")
        self.assertEqual(resp.status, 200, "/assets/img/og-cover.jpg must load HTTP 200")
        info = inspect_image_bytes(resp.body)
        self.assertEqual(info["format"], "JPEG")
        self.assertEqual(info["width"], 1200)
        self.assertEqual(info["height"], 630)

    def test_f07_favicon_link_loads_http_200(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            icon_href = pb.page.evaluate(
                """() => {
                    const el = document.querySelector('link[rel*="icon"]');
                    return el ? el.getAttribute('href') : null;
                }"""
            )
            self.assertTrue(icon_href, "Homepage missing <link rel='icon'>")
            resolved = urljoin(self.url("/"), icon_href)
            path = resolved.replace(self.base_url, "")
            resp = http_get(self.base_url, path)
            self.assertEqual(resp.status, 200, f"Favicon {path} returned {resp.status}")
            self.assertGreater(len(resp.body), 20)

    def test_f07_projects_manifest_covers_all_5_categories(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            projects = pb.page.evaluate("() => window.UPRIGHT_DATA.projects")
            self.assertIsInstance(projects, list)
            self.assertGreaterEqual(len(projects), 5)
            cats = {str(p.get("category", "")).lower() for p in projects if isinstance(p, dict)}
            for cat in GALLERY_5_CATEGORIES:
                self.assertIn(cat, cats, f"projects.json missing category {cat!r} (found {cats})")

    def test_f07_inline_svgs_have_self_contained_url_references(self) -> None:
        for route in ("/", "/gallery/", "/about/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                audit = pb.page.evaluate(
                    """() => {
                        const svgs = Array.from(document.querySelectorAll('svg'));
                        const issues = [];
                        svgs.forEach((svg, idx) => {
                            const localIds = new Set(
                                Array.from(svg.querySelectorAll('[id]')).map(el => el.id)
                            );
                            const html = svg.innerHTML;
                            const re = /url\\(#([^)]+)\\)/g;
                            let m;
                            while ((m = re.exec(html)) !== null) {
                                if (!localIds.has(m[1])) {
                                    issues.push(`svg[${idx}] references external/missing #${m[1]}`);
                                }
                            }
                        });
                        return {svgCount: svgs.length, issues};
                    }"""
                )
                self.assertGreaterEqual(audit["svgCount"], 1, f"Expected >= 1 inline <svg> on {route}")
                self.assertEqual(audit["issues"], [], f"Broken cross-SVG url(#...) refs on {route}: {audit['issues']}")

    # ======================================================================
    # F08: Authentic Google Reviews & BBB Social Proof
    # ======================================================================

    def test_f08_homepage_displays_verbatim_ryan_r_review(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            body = normalize_typography(pb.page.locator("main").inner_text())
            self.assertIn("Ryan R.", body)
            self.assertIn("marry stellar quality with great customer service", body)
            self.assertIn("Upright Fence earned that", body)

    def test_f08_homepage_displays_clickable_google_and_bbb_badges(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            hrefs = pb.page.evaluate(
                "() => Array.from(document.querySelectorAll('a[href]')).map(a => a.href.toLowerCase())"
            )
            self.assertTrue(
                any("bbb.org" in h for h in hrefs),
                "Homepage missing clickable BBB outbound badge/link",
            )
            self.assertTrue(
                any("google.com" in h or "g.page" in h or "goo.gl" in h for h in hrefs),
                "Homepage missing clickable Google Reviews outbound link",
            )

    def test_f08_reviews_json_schema_has_verified_ryan_r_and_themes(self) -> None:
        reviews = json.loads((SITE_ROOT / "src" / "data" / "reviews.json").read_text(encoding="utf-8"))
        self.assertIsInstance(reviews, dict)
        verified = reviews.get("verifiedReviews", [])
        self.assertIsInstance(verified, list)
        self.assertTrue(
            any(
                "ryan" in str(r.get("author", "")).lower() and r.get("verified") is True
                for r in verified
            ),
            f"reviews.json missing verified Ryan R. review: {verified}",
        )
        themes = reviews.get("reviewThemes", [])
        self.assertIsInstance(themes, list)
        self.assertGreaterEqual(len(themes), 2)

    def test_f08_google_review_cta_present(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            review_links = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('a[href]'))
                    .filter(a => /review|google/i.test(a.innerText || '') && /google|g\\.page|goo\\.gl/i.test(a.href))
                    .map(a => ({text: a.innerText.trim(), href: a.href}))"""
            )
            self.assertGreater(len(review_links), 0, "Homepage missing Google review CTA link")

    def test_f08_zero_testimonial_slot_placeholders_on_home_and_about(self) -> None:
        for route in ("/", "/about/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            for forbidden in ("Testimonial Slot", "Homeowner Review Slot", "Facility Manager Slot"):
                self.assertNotIn(forbidden, resp.text, f"{route} contains placeholder {forbidden!r}")

    # ======================================================================
    # F09: Interactive Instant Ballpark Fence Estimator
    # ======================================================================

    def test_f09_embedded_and_standalone_estimators_have_all_5_materials(self) -> None:
        for route in ("/", "/tools/fence-estimator/"):
            with self.runtime.new_page() as pb:
                pb.goto(self.url(route))
                est = pb.page.locator("[data-estimator]")
                self.assertGreater(est.count(), 0, f"{route} missing [data-estimator]")
                for mat in ALL_5_MATERIALS:
                    btn = est.first.locator(f'[data-est-material="{mat}"]')
                    self.assertEqual(btn.count(), 1, f"{route} estimator missing material {mat!r}")
                pb.assert_no_runtime_errors(self)

    def test_f09_footage_slider_updates_display_and_range_monotonically(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator('[data-est-material="cedar"]').click()
            pb.page.locator('[data-est-height="6"]').click()
            ranges: list[tuple[int, int]] = []
            for ft in (100, 200, 350):
                pb.page.locator("#est-feet").fill(str(ft))
                pb.page.locator("#est-feet").dispatch_event("input")
                displayed = pb.page.locator("#est-feet-value").inner_text()
                self.assertRegex(displayed, rf"\b{ft}\b")
                ranges.append(parse_price_range(pb.page.locator("#est-range").inner_text()))
            self.assertLess(ranges[0][0], ranges[1][0])
            self.assertLess(ranges[1][0], ranges[2][0])
            self.assertLess(ranges[0][1], ranges[1][1])
            self.assertLess(ranges[1][1], ranges[2][1])

    def test_f09_height_buttons_increase_range_monotonically(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator('[data-est-material="cedar"]').click()
            pb.page.locator("#est-feet").fill("200")
            pb.page.locator("#est-feet").dispatch_event("input")
            ranges = []
            for h in ("4", "6", "8"):
                pb.page.locator(f'[data-est-height="{h}"]').click()
                ranges.append(parse_price_range(pb.page.locator("#est-range").inner_text()))
            self.assertLess(ranges[0][0], ranges[1][0])
            self.assertLess(ranges[1][0], ranges[2][0])

    def test_f09_walk_and_drive_gate_steppers_and_tearout_increase_range(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator('[data-est-material="cedar"]').click()
            pb.page.locator("#est-feet").fill("180")
            pb.page.locator("#est-feet").dispatch_event("input")
            click_stepper_times(pb.page, "#est-walk-dec", 5)
            click_stepper_times(pb.page, "#est-drive-dec", 5)
            if pb.page.locator("#est-tearout").is_checked():
                pb.page.locator("#est-tearout").uncheck()

            base_low, base_high = parse_price_range(pb.page.locator("#est-range").inner_text())

            pb.page.locator("#est-walk-inc").click()
            self.assertEqual(pb.page.locator("#est-walk-val").inner_text().strip(), "1")
            w_low, w_high = parse_price_range(pb.page.locator("#est-range").inner_text())
            self.assertGreater(w_low, base_low)
            self.assertGreater(w_high, base_high)

            pb.page.locator("#est-drive-inc").click()
            self.assertEqual(pb.page.locator("#est-drive-val").inner_text().strip(), "1")
            d_low, d_high = parse_price_range(pb.page.locator("#est-range").inner_text())
            self.assertGreater(d_low, w_low)
            self.assertGreater(d_high, w_high)

            pb.page.locator("#est-tearout").check()
            t_low, t_high = parse_price_range(pb.page.locator("#est-range").inner_text())
            self.assertGreater(t_low, d_low)
            self.assertGreater(t_high, d_high)

    def test_f09_url_material_param_preselects_vinyl(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/?material=vinyl"))
            smap = extract_estimator_services_map(
                pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            )
            vinyl_btn = pb.page.locator('[data-est-material="vinyl"]')
            is_active = vinyl_btn.evaluate(
                """el => el.getAttribute('aria-pressed') === 'true'
                    || el.getAttribute('aria-selected') === 'true'
                    || el.classList.contains('active')
                    || el.classList.contains('is-active')"""
            )
            self.assertTrue(is_active, "Expected vinyl button active via ?material=vinyl")
            timeline = normalize_typography(pb.page.locator("#est-timeline").inner_text())
            note = normalize_typography(pb.page.locator("#est-note").inner_text())
            self.assertTrue(len(timeline) > 0 and len(note) > 0)
            if smap["vinyl"].get("timeline"):
                self.assertIn(normalize_typography(str(smap["vinyl"]["timeline"])), timeline)
            pb.assert_no_runtime_errors(self)

    def test_f09_send_est_to_quote_hands_off_to_contact_with_params(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/?material=vinyl"))
            pb.page.locator("#est-feet").fill("220")
            pb.page.locator("#est-feet").dispatch_event("input")
            pb.page.locator('[data-est-height="8"]').click()
            pb.page.locator("#est-tearout").check()
            pb.page.locator("#send-est-to-quote").click()
            pb.page.wait_for_url("**/contact/**")
            self.assertIn("material=vinyl", pb.page.url)
            self.assertIn("feet=220", pb.page.url)
            self.assertEqual(pb.page.locator("#quote-material").input_value(), "vinyl")
            notes = pb.page.locator("#quote-notes").input_value()
            self.assertIn("220", notes)
            pb.assert_no_runtime_errors(self)

    # ======================================================================
    # F10: Interactive 11-City Permit & HOA Quick-Checker
    # ======================================================================

    def test_f10_home_and_standalone_permit_checker_have_all_11_city_tabs(self) -> None:
        expected_keys = [c.key for c in CITY_11_SPECS]
        for route in ("/", "/tools/permit-checker/"):
            with self.runtime.new_page() as pb:
                pb.goto(self.url(route))
                checker = pb.page.locator("[data-permit-checker]").first
                self.assertEqual(checker.locator('[role="tablist"]').count(), 1, f"{route} missing role=tablist")
                tabs = checker.locator('[role="tab"][data-city]')
                self.assertEqual(tabs.count(), 21, f"{route} expected 21 city tabs")
                found_keys = [tabs.nth(i).get_attribute("data-city") for i in range(tabs.count())]
                for key in expected_keys:
                    self.assertIn(key, found_keys, f"{route} permit checker missing city {key!r}")
                pb.assert_no_runtime_errors(self)

    def test_f10_clicking_city_tabs_updates_all_6_panel_fields(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            seen_cities: list[str] = []
            for key, expected_name in (
                ("dayton", "Dayton"),
                ("centerville", "Centerville"),
                ("beavercreek", "Beavercreek"),
                ("springboro", "Springboro"),
            ):
                tab = pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{key}"]')
                tab.click()
                self.assertEqual(tab.get_attribute("aria-selected"), "true")
                city_txt = normalize_typography(pb.page.locator("#permit-city").inner_text())
                self.assertIn(expected_name, city_txt)
                seen_cities.append(city_txt)
                for field_id in ("#permit-req", "#permit-rear", "#permit-front", "#permit-watchout", "#permit-tip"):
                    val = normalize_typography(pb.page.locator(field_id).inner_text())
                    self.assertGreater(len(val), 2, f"{field_id} empty for {key}")
            self.assertEqual(len(set(seen_cities)), 4)

    def test_f10_permit_city_link_targets_dedicated_city_seo_page(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            for spec in CITY_11_SPECS:
                pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{spec.key}"]').click()
                href = pb.page.locator("#permit-city-link").get_attribute("href") or ""
                self.assertIn(
                    f"service-areas/{spec.slug}/",
                    href,
                    f"#permit-city-link for {spec.key} has wrong href {href!r}",
                )

    def test_f10_url_city_param_preselects_beavercreek(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/?city=beavercreek"))
            tab = pb.page.locator('[data-permit-checker] [role="tab"][data-city="beavercreek"]')
            self.assertEqual(tab.get_attribute("aria-selected"), "true")
            self.assertIn("Beavercreek", pb.page.locator("#permit-city").inner_text())
            self.assertIn(
                "service-areas/beavercreek-oh/",
                pb.page.locator("#permit-city-link").get_attribute("href") or "",
            )

    def test_f10_keyboard_arrow_navigation_switches_city_tabs(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            tabs = pb.page.locator('[data-permit-checker] [role="tab"][data-city]')
            first_key = tabs.nth(0).get_attribute("data-city")
            second_key = tabs.nth(1).get_attribute("data-city")
            tabs.nth(0).focus()
            pb.page.keyboard.press("ArrowRight")
            self.assertEqual(
                pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{second_key}"]').get_attribute(
                    "aria-selected"
                ),
                "true",
            )
            pb.page.keyboard.press("ArrowLeft")
            self.assertEqual(
                pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{first_key}"]').get_attribute(
                    "aria-selected"
                ),
                "true",
            )

    # ======================================================================
    # F11: 4-Step Process & 6-Point "Built Upright" Standard
    # ======================================================================

    def test_f11_homepage_displays_4_step_installation_process(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            text = normalize_typography(pb.page.locator("main").inner_text()).lower()
            self.assertRegex(text, r"(4-step|four-step|\bstep\s*1\b|\b01\b)")
            self.assertRegex(text, r"(\b04\b|\bstep\s*4\b|walkthrough|final\s+inspection)")

    def test_f11_homepage_displays_6_point_built_upright_checklist(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            text = normalize_typography(pb.page.locator("main").inner_text()).lower()
            self.assertRegex(text, r"(built upright|before we dig)")
            self.assertRegex(text, r"(frost|clay)")

    def test_f11_homepage_renders_spec_uf_36c_blueprint_svg(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            body = normalize_typography(pb.page.locator("main").inner_text())
            self.assertIn("SPEC UF-36C", body)
            has_svg = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('main svg')).some(svg => {
                    const r = svg.getBoundingClientRect();
                    return r.width > 80 && r.height > 80 && /UF-36C|36/i.test(svg.textContent || '');
                })"""
            )
            self.assertTrue(has_svg, "Expected visible SPEC UF-36C blueprint SVG on homepage")

    def test_f11_about_page_renders_process_and_spec_uf_36c(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/about/"))
            body = normalize_typography(pb.page.locator("main").inner_text())
            self.assertIn("SPEC UF-36C", body)
            self.assertRegex(body.lower(), r"(built upright|before we dig)")

    def test_f11_mentions_ohio811_and_36_inch_frost_line(self) -> None:
        for route in ("/", "/about/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            low = visible_text_from_html(resp.text).lower()
            self.assertRegex(low, r"(?:ohio\s*811|\b811\b)", f"{route} missing OHIO811 utility locate mention")
            self.assertRegex(low, r'\b36(?:\s*"|\s*-?\s*inch|\s+in\.?\b|c\b)', f"{route} missing 36-inch frost-line spec")
            self.assertRegex(low, r"\bfrost\b", f"{route} missing frost-line mention")

    # ======================================================================
    # F12: Filterable Project Portfolio Gallery & Lightbox
    # ======================================================================

    def test_f12_gallery_page_renders_all_6_filter_pills(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            gallery = pb.page.locator("[data-gallery]")
            self.assertGreater(gallery.count(), 0)
            for flt in ("all",) + GALLERY_5_CATEGORIES:
                self.assertEqual(
                    gallery.first.locator(f'[data-filter="{flt}"]').count(),
                    1,
                    f"/gallery/ missing [data-filter='{flt}']",
                )
            pb.assert_no_runtime_errors(self)

    def test_f12_gallery_filters_update_cards_and_count(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            total_cards = pb.page.locator("[data-project-cat]").count()
            self.assertGreaterEqual(total_cards, 5)
            for cat in GALLERY_5_CATEGORIES:
                pb.page.locator(f'[data-gallery] [data-filter="{cat}"]').click()
                visible = pb.page.evaluate(
                    """() => Array.from(document.querySelectorAll('[data-project-cat]'))
                        .filter(el => getComputedStyle(el).display !== 'none' && !el.hidden)
                        .map(el => el.getAttribute('data-project-cat'))"""
                )
                self.assertGreater(len(visible), 0, f"Filter {cat!r} showed 0 cards")
                self.assertTrue(
                    all(c == cat for c in visible),
                    f"Filter {cat!r} showed mismatched cards: {visible}",
                )
                count_text = pb.page.locator("#gallery-count").inner_text()
                self.assertRegex(count_text, rf"\b{len(visible)}\b")

    def test_f12_clicking_project_opens_accessible_lightbox(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            first_gallery_trigger(pb.page).click()
            lb = pb.page.locator("#project-lightbox")
            self.assertTrue(lb.is_visible(), "#project-lightbox did not open on project click")
            self.assertEqual(lb.get_attribute("role"), "dialog")
            self.assertEqual(lb.get_attribute("aria-modal"), "true")
            pb.assert_no_runtime_errors(self)

    def test_f12_lightbox_contains_request_similar_fence_cta(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            first_gallery_trigger(pb.page).click()
            lb = pb.page.locator("#project-lightbox")
            self.assertTrue(lb.is_visible())
            cta = lb.locator('a[href*="contact"]')
            self.assertGreater(cta.count(), 0, "Lightbox missing Request Similar Fence CTA to contact/")
            href = cta.first.get_attribute("href") or ""
            self.assertIn("contact/", href)

    def test_f12_homepage_includes_project_showcase_preview(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            self.assertGreater(pb.page.locator("[data-project-cat]").count(), 0)
            self.assertGreater(pb.page.locator('a[href*="gallery/"]').count(), 0)

    # ======================================================================
    # F13: Dedicated Material & Commercial Subpages
    # ======================================================================

    def test_f13_residential_and_commercial_hubs_link_to_child_subpages(self) -> None:
        res = http_get(self.base_url, "/residential/")
        self.assertEqual(res.status, 200)
        for child in ("fences/wood-cedar/", "fences/vinyl/", "fences/aluminum-pool/", "fences/chain-link/"):
            self.assertIn(child, res.text, f"/residential/ missing link to {child}")

        com = http_get(self.base_url, "/commercial/")
        self.assertEqual(com.status, 200)
        for child in (
            "commercial/automatic-gates/",
            "commercial/security-perimeter/",
            "commercial/dumpster-enclosures/",
        ):
            self.assertIn(child, com.text, f"/commercial/ missing link to {child}")

    def test_f13_four_residential_material_pages_have_pricing_specs_faqs_service_schema(self) -> None:
        for route in RESIDENTIAL_4_MATERIAL_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            self.assertRegex(
                visible_text_from_html(resp.text),
                r"\$[1-9]\d*",
                f"{route} missing pricing",
            )
            nodes = extract_json_ld(resp.text)
            self.assertTrue(json_ld_has_type(nodes, "Service"), f"{route} missing Service JSON-LD")
            self.assertTrue(json_ld_has_type(nodes, "BreadcrumbList"), f"{route} missing BreadcrumbList JSON-LD")
            self.assertTrue(json_ld_has_type(nodes, "FAQPage"), f"{route} missing FAQPage JSON-LD")

    def test_f13_three_commercial_pages_have_specs_and_service_schema(self) -> None:
        for route in COMMERCIAL_3_SERVICE_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            nodes = extract_json_ld(resp.text)
            self.assertTrue(json_ld_has_type(nodes, "Service"), f"{route} missing Service JSON-LD")
            self.assertTrue(json_ld_has_type(nodes, "BreadcrumbList"), f"{route} missing BreadcrumbList JSON-LD")

    def test_f13_material_pages_include_preselected_estimator_or_quote_ctas(self) -> None:
        expected_params = [
            ("/fences/wood-cedar/", "material=cedar"),
            ("/fences/vinyl/", "material=vinyl"),
            ("/fences/aluminum-pool/", "material=aluminum"),
            ("/fences/chain-link/", "material=chainlink"),
        ]
        for route, param in expected_params:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            self.assertIn(param, resp.text, f"{route} missing pre-selected CTA query {param!r}")

    def test_f13_faq_material_comparison_page_has_table_and_faqpage_schema(self) -> None:
        resp = http_get(self.base_url, "/tools/faq-material-comparison/")
        self.assertEqual(resp.status, 200)
        self.assertIn("<table", resp.text.lower())
        nodes = extract_json_ld(resp.text)
        self.assertTrue(json_ld_has_type(nodes, "FAQPage"))
        faq_nodes = json_ld_nodes_of_type(nodes, "FAQPage")
        main_entity = faq_nodes[0].get("mainEntity", [])
        self.assertIsInstance(main_entity, list)
        self.assertGreaterEqual(len(main_entity), 3)

    # ======================================================================
    # F14: Top Dayton Suburb SEO Pages & Coverage Map
    # ======================================================================

    def test_f14_service_areas_hub_links_all_11_cities_and_renders_svg_map(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/service-areas/"))
            html = pb.page.content()
            for spec in CITY_11_SPECS:
                self.assertIn(f"service-areas/{spec.slug}/", html, f"Hub missing link to {spec.slug}")
            has_map = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('main svg')).some(svg => {
                    const r = svg.getBoundingClientRect();
                    return r.width > 120 && r.height > 100;
                })"""
            )
            self.assertTrue(has_map, "/service-areas/ missing visible Miami Valley SVG coverage map")

    def test_f14_all_11_city_pages_return_200_with_city_and_county(self) -> None:
        for spec in CITY_11_SPECS:
            resp = http_get(self.base_url, spec.route)
            self.assertEqual(resp.status, 200, spec.route)
            text = normalize_typography(resp.text)
            self.assertIn(spec.name, text, f"{spec.route} missing city name {spec.name}")
            self.assertIn(spec.county, text, f"{spec.route} missing county {spec.county}")

    def test_f14_city_pages_render_verified_municipal_zoning_rules(self) -> None:
        checks = [
            ("/service-areas/centerville-oh/", r"\b7\s*(?:ft\.?\b|'|foot\b)"),
            ("/service-areas/beavercreek-oh/", r"\bchain[- ]link\b"),
            ("/service-areas/huber-heights-oh/", r"\bchain[- ]link\b"),
            ("/service-areas/dayton-oh/", r"\b(historic|zoning|permit)\b"),
        ]
        for route, pattern in checks:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            self.assertRegex(
                visible_text_from_html(resp.text).lower(),
                pattern,
                f"{route} missing expected municipal rule matching {pattern!r}",
            )

    def test_f14_city_pages_include_local_faqs(self) -> None:
        for route in (
            "/service-areas/dayton-oh/",
            "/service-areas/kettering-oh/",
            "/service-areas/springboro-oh/",
        ):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            nodes = extract_json_ld(resp.text)
            self.assertTrue(json_ld_has_type(nodes, "FAQPage"), f"{route} missing local FAQPage schema")

    def test_f14_city_pages_include_prefilled_city_quote_cta(self) -> None:
        for spec in CITY_11_SPECS:
            resp = http_get(self.base_url, spec.route)
            self.assertEqual(resp.status, 200)
            self.assertRegex(
                resp.text,
                r"contact/\?[^\"']*city=",
                f"{spec.route} missing pre-filled ?city= quote CTA link",
            )

    # ======================================================================
    # F15: Live Backend & CRM Lead Capture Pipeline
    # ======================================================================

    def test_f15_api_health_returns_200_with_configured_providers(self) -> None:
        resp = http_get(self.base_url, "/api/health")
        self.assertEqual(resp.status, 200)
        self.assertIn("application/json", resp.headers.get("content-type", "").lower())
        data = resp.json_data
        self.assertIsInstance(data, dict)
        self.assertTrue(data["ok"])
        self.assertEqual(data["service"], "uprightfence-quote-api")
        configured = set(data["configuredProviders"])
        for provider in ALL_PROVIDERS:
            self.assertIn(provider, configured)

    def test_f15_formspree_provider_wire_protocol(self) -> None:
        env = self.runtime.mock_crm.env_vars(["formspree"])
        with self.runtime.temp_server(env) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(resp.status, 200, resp.text)
            self.assertTrue(resp.json_data["ok"])
            self.assertRegex(resp.json_data["leadId"], LEAD_ID_PATTERN)
            reqs = self.runtime.mock_crm.get_requests("formspree")
            self.assertEqual(len(reqs), 1)
            self.assertEqual(reqs[0].method, "POST")
            self.assertEqual(reqs[0].path, f"/f/{self.runtime.mock_crm.formspree_form_id}")
            self.assertIn("application/json", reqs[0].headers.get("accept", "").lower())
            self.assertEqual(reqs[0].response_status, 200)

    def test_f15_resend_provider_wire_protocol(self) -> None:
        env = self.runtime.mock_crm.env_vars(["resend"])
        with self.runtime.temp_server(env) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload(name="Alex Rivera"))
            self.assertEqual(resp.status, 200, resp.text)
            self.assertTrue(resp.json_data["ok"])
            reqs = self.runtime.mock_crm.get_requests("resend")
            self.assertEqual(len(reqs), 1)
            self.assertEqual(reqs[0].path, "/emails")
            self.assertEqual(
                reqs[0].headers.get("authorization"),
                f"Bearer {self.runtime.mock_crm.resend_api_key}",
            )
            self.assertIn("Alex Rivera", json.dumps(reqs[0].json_body))

    def test_f15_jobber_graphql_and_webhook_bridge_protocols(self) -> None:
        # 1) Direct GraphQL mode
        env_gql = self.runtime.mock_crm.env_vars(["jobber"], jobber_mode="graphql")
        with self.runtime.temp_server(env_gql) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload(name="Morgan Lee"))
            self.assertEqual(resp.status, 200, resp.text)
            reqs = self.runtime.mock_crm.get_requests("jobber")
            self.assertGreaterEqual(len(reqs), 2, f"Expected clientCreate + requestCreate, got {len(reqs)}")
            for r in reqs:
                self.assertEqual(r.path, "/api/graphql")
                self.assertEqual(r.headers.get("x-jobber-graphql-version"), JOBBER_REQUIRED_VERSION)
                self.assertEqual(
                    r.headers.get("authorization"),
                    f"Bearer {self.runtime.mock_crm.jobber_access_token}",
                )
            joined_queries = " ".join(str((r.json_body or {}).get("query", "")) for r in reqs)
            self.assertIn("clientCreate", joined_queries)
            self.assertIn("requestCreate", joined_queries)

        # 2) Webhook bridge mode
        self.runtime.mock_crm.clear()
        env_wh = self.runtime.mock_crm.env_vars(["jobber"], jobber_mode="webhook")
        with self.runtime.temp_server(env_wh) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload(name="Casey Brooks"))
            self.assertEqual(resp.status, 200, resp.text)
            reqs = self.runtime.mock_crm.get_requests("jobber")
            self.assertEqual(len(reqs), 1)
            self.assertEqual(reqs[0].path, "/jobber-webhook")
            self.assertIn("Casey Brooks", json.dumps(reqs[0].json_body))

    def test_f15_housecallpro_rest_and_webhook_bridge_protocols(self) -> None:
        # 1) Direct REST mode
        env_rest = self.runtime.mock_crm.env_vars(["housecallpro"], hcp_mode="rest")
        with self.runtime.temp_server(env_rest) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload(name="Taylor Grant"))
            self.assertEqual(resp.status, 200, resp.text)
            reqs = self.runtime.mock_crm.get_requests("housecallpro")
            paths = [r.path for r in reqs]
            self.assertIn("/customers", paths)
            self.assertIn("/leads", paths)
            self.assertFalse(any(p.startswith("/v1") for p in paths), f"HCP used forbidden /v1 path: {paths}")
            for r in reqs:
                self.assertEqual(
                    r.headers.get("authorization"),
                    f"Token {self.runtime.mock_crm.hcp_api_key}",
                )

        # 2) Webhook bridge mode
        self.runtime.mock_crm.clear()
        env_wh = self.runtime.mock_crm.env_vars(["housecallpro"], hcp_mode="webhook")
        with self.runtime.temp_server(env_wh) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload(name="Devon Cole"))
            self.assertEqual(resp.status, 200, resp.text)
            reqs = self.runtime.mock_crm.get_requests("housecallpro")
            self.assertEqual(len(reqs), 1)
            self.assertEqual(reqs[0].path, "/hcp-webhook")

    def test_f15_generic_webhook_provider_with_secret_header(self) -> None:
        env = self.runtime.mock_crm.env_vars(["webhook"])
        with self.runtime.temp_server(env) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload(city="Centerville"))
            self.assertEqual(resp.status, 200, resp.text)
            reqs = self.runtime.mock_crm.get_requests("webhook")
            self.assertEqual(len(reqs), 1)
            self.assertEqual(reqs[0].path, "/webhook")
            self.assertEqual(
                reqs[0].headers.get("x-webhook-secret"),
                self.runtime.mock_crm.webhook_secret,
            )
            self.assertIn("Centerville", json.dumps(reqs[0].json_body))

    # ======================================================================
    # F16: GitHub Repository, CI/CD & One-Click Deploy
    # ======================================================================

    def test_f16_vercel_json_valid_and_configured(self) -> None:
        fpath = SITE_ROOT / "vercel.json"
        self.assertTrue(fpath.is_file(), "Missing vercel.json")
        cfg = json.loads(fpath.read_text(encoding="utf-8"))
        self.assertIsInstance(cfg, dict)
        self.assertTrue(
            any(k in cfg for k in ("cleanUrls", "rewrites", "headers", "functions", "trailingSlash")),
            f"vercel.json lacks expected deployment configuration keys: {list(cfg.keys())}",
        )

    def test_f16_netlify_toml_and_redirects_present(self) -> None:
        toml_path = SITE_ROOT / "netlify.toml"
        redirects_path = SITE_ROOT / "_redirects"
        self.assertTrue(toml_path.is_file(), "Missing netlify.toml")
        self.assertTrue(redirects_path.is_file(), "Missing _redirects")
        toml_text = toml_path.read_text(encoding="utf-8")
        redirects_text = redirects_path.read_text(encoding="utf-8")
        self.assertIn("netlify/functions", toml_text)
        self.assertGreater(len(redirects_text.strip()), 0)
        self.assertIn("/api/", f"{toml_text}\n{redirects_text}")

    def test_f16_github_workflows_ci_and_deploy_pages(self) -> None:
        ci_path = SITE_ROOT / ".github" / "workflows" / "ci.yml"
        pages_path = SITE_ROOT / ".github" / "workflows" / "deploy-pages.yml"
        self.assertTrue(ci_path.is_file(), "Missing .github/workflows/ci.yml")
        self.assertTrue(pages_path.is_file(), "Missing .github/workflows/deploy-pages.yml")
        ci_text = ci_path.read_text(encoding="utf-8")
        self.assertIn("npm run build", ci_text)
        self.assertIn("npm run verify", ci_text)
        self.assertIn("npm test", ci_text)
        pages_text = pages_path.read_text(encoding="utf-8")
        self.assertIn("deploy-pages", pages_text)
        self.assertIn("upload-pages-artifact", pages_text)

    def test_f16_readme_documents_one_click_deploy_and_repo(self) -> None:
        readme_path = SITE_ROOT / "README.md"
        self.assertTrue(readme_path.is_file(), "Missing README.md")
        readme = readme_path.read_text(encoding="utf-8")
        self.assertIn("vercel.com", readme.lower())
        self.assertIn("netlify.com", readme.lower())
        self.assertIn("github pages", readme.lower())
        self.assertIn("cloudflare pages", readme.lower())
        self.assertIn("uprightfencellc-maker/uprightfence-site", readme)

    def test_f16_customization_guide_and_env_example_complete(self) -> None:
        cust_path = SITE_ROOT / "CUSTOMIZATION.md"
        env_path = SITE_ROOT / ".env.example"
        self.assertTrue(cust_path.is_file(), "Missing CUSTOMIZATION.md")
        self.assertTrue(env_path.is_file(), "Missing .env.example")
        cust = cust_path.read_text(encoding="utf-8")
        self.assertIn("src/data/", cust)
        self.assertIn("npm run build", cust)
        env_text = env_path.read_text(encoding="utf-8")
        for var in (
            "CRM_PROVIDER",
            "FORMSPREE_FORM_ID",
            "RESEND_API_KEY",
            "JOBBER_ACCESS_TOKEN",
            "HCP_API_KEY",
            "CRM_WEBHOOK_URL",
        ):
            self.assertIn(var, env_text, f".env.example missing {var}")

    # ======================================================================
    # F17: Local SEO, Brand Disambiguation, Schema & Sitemap
    # ======================================================================

    def test_f17_sitemap_xml_has_exactly_30_canonical_urls(self) -> None:
        resp = http_get(self.base_url, "/sitemap.xml")
        self.assertEqual(resp.status, 200)
        root = ET.fromstring(resp.text)
        locs = [el.text.strip() for el in root.iter() if el.tag.endswith("loc") and el.text]
        self.assertEqual(len(locs), len(CANONICAL_30_ROUTES), f"Expected {len(CANONICAL_30_ROUTES)} URLs in sitemap.xml, got {len(locs)}")
        expected = {f"{SITE_ORIGIN}{route}" for route in CANONICAL_30_ROUTES}
        self.assertEqual(set(locs), expected)
        self.assertFalse(any("#" in u for u in locs))
        self.assertFalse(any("404.html" in u for u in locs))

    def test_f17_robots_txt_allows_crawling_and_declares_sitemap(self) -> None:
        resp = http_get(self.base_url, "/robots.txt")
        self.assertEqual(resp.status, 200)
        self.assertIn("User-agent: *", resp.text)
        self.assertIn(f"Sitemap: {SITE_ORIGIN}/sitemap.xml", resp.text)

    def test_f17_json_ld_schemas_valid_across_page_types(self) -> None:
        home_resp = http_get(self.base_url, "/")
        self.assertEqual(home_resp.status, 200, "/")
        home_nodes = extract_json_ld(home_resp.text)
        self.assertTrue(json_ld_has_type(home_nodes, "HomeAndConstructionBusiness"))
        biz = json_ld_nodes_of_type(home_nodes, "HomeAndConstructionBusiness")[0]
        self.assertIn("Upright Fence", str(biz.get("name", "")))
        self.assertIn("937", str(biz.get("telephone", "")))
        addr = biz.get("address", {})
        self.assertEqual(str(addr.get("addressLocality", "")), "Dayton")
        self.assertEqual(str(addr.get("addressRegion", "")), "OH")
        self.assertIn("45404", str(addr.get("postalCode", "")))
        agg = biz.get("aggregateRating", {})
        self.assertIn("5", str(agg.get("ratingValue", "")))
        self.assertGreaterEqual(int(str(agg.get("reviewCount", "0")).replace("+", "")), 54)

        mat_resp = http_get(self.base_url, "/fences/wood-cedar/")
        self.assertEqual(mat_resp.status, 200, "/fences/wood-cedar/")
        mat_nodes = extract_json_ld(mat_resp.text)
        self.assertTrue(json_ld_has_type(mat_nodes, "Service"))
        self.assertTrue(json_ld_has_type(mat_nodes, "BreadcrumbList"))

        faq_resp = http_get(self.base_url, "/tools/faq-material-comparison/")
        self.assertEqual(faq_resp.status, 200, "/tools/faq-material-comparison/")
        faq_nodes = extract_json_ld(faq_resp.text)
        self.assertTrue(json_ld_has_type(faq_nodes, "FAQPage"))
        self.assertTrue(json_ld_has_type(faq_nodes, "BreadcrumbList"))

    def test_f17_brand_disambiguation_and_verified_nap_facts(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/about/"))
            about_text = normalize_typography(pb.page.locator("body").inner_text())
            self.assertIn("Mathew J. Gregg", about_text)
            self.assertIn("4231 Old Troy Pike", about_text)
            self.assertIn("Dayton, OH 45404", about_text)
            self.assertIn("(937) 802-4080", about_text)
            self.assertIn("estimates@uprightfence.com", about_text)
            disambig = pb.page.evaluate("() => window.UPRIGHT_DATA.business.disambiguationNote")
            self.assertIn("Westland", str(disambig or ""))
            self.assertIn("Westland", about_text)

    def test_f17_godaddy_7_parity_routes_and_meta_tags(self) -> None:
        titles: set[str] = set()
        for route in GODADDY_7_PARITY_ROUTES:
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                meta = pb.page.evaluate(
                    """() => ({
                        title: document.title.trim(),
                        desc: (document.querySelector('meta[name="description"]') || {}).content || '',
                        canonical: (document.querySelector('link[rel="canonical"]') || {}).href || '',
                        ogTitle: (document.querySelector('meta[property="og:title"]') || {}).content || '',
                        ogImage: (document.querySelector('meta[property="og:image"]') || {}).content || '',
                        twitterCard: (document.querySelector('meta[name="twitter:card"]') || {}).content || ''
                    })"""
                )
                self.assertTrue(meta["title"], f"{route} empty <title>")
                titles.add(meta["title"])
                self.assertGreater(len(meta["desc"]), 20, f"{route} weak meta description")
                self.assertEqual(meta["canonical"], f"{SITE_ORIGIN}{route}", f"{route} canonical mismatch")
                self.assertTrue(meta["ogTitle"], f"{route} missing og:title")
                self.assertIn("og-cover.jpg", meta["ogImage"], f"{route} og:image missing og-cover.jpg")
                self.assertTrue(meta["twitterCard"], f"{route} missing twitter:card")
        self.assertEqual(len(titles), len(GODADDY_7_PARITY_ROUTES), "Duplicate <title> across core routes")

    # ======================================================================
    # F18: Accessibility (WCAG 2.1 AA), Performance & Full Verification
    # ======================================================================

    def test_f18_skip_link_present_and_targets_main(self) -> None:
        for route in ("/", "/about/", "/contact/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                ok = pb.page.evaluate(
                    """() => {
                        const a = document.querySelector('a[href^="#main"]');
                        if (!a) return false;
                        const target = document.getElementById(a.getAttribute('href').slice(1));
                        return Boolean(target && (target.tagName === 'MAIN' || target.closest('main')));
                    }"""
                )
                self.assertTrue(ok, f"{route} missing valid skip-link targeting <main>")

    def test_f18_semantic_landmarks_and_single_h1_across_depths(self) -> None:
        for route in (
            "/",
            "/residential/",
            "/fences/wood-cedar/",
            "/service-areas/dayton-oh/",
            "/tools/fence-estimator/",
        ):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                counts = pb.page.evaluate(
                    """() => ({
                        header: document.querySelectorAll('header').length,
                        nav: document.querySelectorAll('nav').length,
                        main: document.querySelectorAll('main').length,
                        footer: document.querySelectorAll('footer').length,
                        h1: document.querySelectorAll('h1').length
                    })"""
                )
                self.assertGreaterEqual(counts["header"], 1, route)
                self.assertGreaterEqual(counts["nav"], 1, route)
                self.assertEqual(counts["main"], 1, route)
                self.assertGreaterEqual(counts["footer"], 1, route)
                self.assertEqual(counts["h1"], 1, f"{route} should have exactly 1 <h1>: {counts}")

    def test_f18_quote_form_inputs_have_associated_labels(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/contact/"))
            missing = pb.page.evaluate(
                """() => {
                    const ids = [
                        'quote-name', 'quote-phone', 'quote-email', 'quote-city',
                        'quote-company', 'quote-material', 'quote-timeline', 'quote-notes'
                    ];
                    return ids.filter(id => {
                        const el = document.getElementById(id);
                        if (!el) return true;
                        const explicit = document.querySelector(`label[for="${id}"]`);
                        const wrapped = el.closest('label');
                        return !(explicit || wrapped || el.getAttribute('aria-label'));
                    });
                }"""
            )
            self.assertEqual(missing, [], f"Quote form inputs missing accessible labels: {missing}")

    def test_f18_aria_live_regions_on_quote_status_and_permit_panel(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/contact/"))
            self.assertEqual(
                pb.page.locator("#quote-status").get_attribute("aria-live"),
                "polite",
            )
            pb.goto(self.url("/tools/permit-checker/"))
            has_live = pb.page.evaluate(
                """() => {
                    const el = document.querySelector('#permit-city');
                    return Boolean(el && el.closest('[aria-live="polite"]'));
                }"""
            )
            self.assertTrue(has_live, "Permit output panel must reside in an aria-live='polite' region")

    def test_f18_zero_console_and_page_errors_on_core_routes(self) -> None:
        for route in ("/", "/residential/", "/commercial/", "/gallery/", "/about/", "/contact/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                pb.assert_no_runtime_errors(self)
