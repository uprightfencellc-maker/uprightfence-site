"""Tier 3 — Opaque-Box Cross-Feature Pairwise Combinations (>= 18 tests).

Exercises genuine interactions across 2+ features end-to-end in headless
Chromium and against live local mock CRM HTTP servers.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from urllib.parse import urljoin

from e2e_support import (
    CITY_11_SPECS,
    SITE_ORIGIN,
    VIEWPORT_DESKTOP,
    VIEWPORT_MOBILE,
    BaseE2ETestCase,
    click_stepper_times,
    compute_expected_estimator_range,
    extract_cities_list,
    extract_estimator_services_map,
    extract_json_ld,
    first_gallery_trigger,
    http_get,
    inspect_image_bytes,
    json_ld_has_type,
    json_ld_nodes_of_type,
    normalize_typography,
    parse_price_range,
)


def _fill_and_submit_quote(
    page,  # type: ignore[no-untyped-def]
    *,
    name: str = "Jordan Miller",
    phone: str = "(937) 555-0142",
    email: str = "jordan.miller@example.com",
    city: str | None = "Dayton",
    company: str | None = None,
    material: str | None = None,
    timeline: str | None = "30days",
    notes: str | None = None,
) -> None:
    page.locator("#quote-name").fill(name)
    page.locator("#quote-phone").fill(phone)
    page.locator("#quote-email").fill(email)
    if city is not None:
        page.locator("#quote-city").fill(city)
    if company is not None and page.locator("#quote-company").is_visible():
        page.locator("#quote-company").fill(company)
    if material is not None:
        page.locator("#quote-material").select_option(material)
    if timeline is not None and page.locator("#quote-timeline").count() > 0:
        page.locator("#quote-timeline").select_option(timeline)
    if notes is not None:
        page.locator("#quote-notes").fill(notes)
    page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()


class TestTier3Combinations(BaseE2ETestCase):
    """Tier 3 pairwise cross-feature combination tests (18 tests)."""

    def test_t3_01_f09_f15_estimator_handoff_to_contact_and_resend_crm(self) -> None:
        env = self.runtime.mock_crm.env_vars(["resend"])
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page() as pb:
                pb.goto(f"{srv.base_url}/tools/fence-estimator/")
                pb.page.locator('[data-est-material="cedar"]').click()
                pb.page.locator("#est-feet").fill("180")
                pb.page.locator("#est-feet").dispatch_event("input")
                pb.page.locator('[data-est-height="6"]').click()
                click_stepper_times(pb.page, "#est-walk-dec", 5)
                click_stepper_times(pb.page, "#est-drive-dec", 5)
                pb.page.locator("#est-walk-inc").click()
                pb.page.locator("#est-tearout").check()
                est_range = pb.page.locator("#est-range").inner_text().strip()

                pb.page.locator("#send-est-to-quote").click()
                pb.page.wait_for_url("**/contact/**")
                self.assertEqual(pb.page.locator("#quote-material").input_value(), "cedar")
                self.assertIn("180", pb.page.locator("#quote-notes").input_value())

                _fill_and_submit_quote(pb.page, name="Samira Patel", city="Dayton", material=None, notes=None)
                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                success_text = normalize_typography(pb.page.locator("#quote-success").inner_text())
                self.assertRegex(success_text, r"UF-\d{8}-[A-Za-z0-9]{4,}")

                reqs = self.runtime.mock_crm.get_requests("resend")
                self.assertEqual(len(reqs), 1)
                serialized = json.dumps(reqs[0].json_body)
                self.assertIn("Samira Patel", serialized)
                self.assertIn("180", serialized)
                est_low, _est_high = parse_price_range(est_range)
                self.assertIn("cedar", serialized.lower())
                self.assertTrue(
                    (f"{est_low:,}" in serialized)
                    or (str(est_low) in serialized)
                    or (est_range in serialized),
                    f"Resend payload missing estimator range figure ({est_range!r}): {serialized[:400]}",
                )
                pb.assert_no_runtime_errors(self)

    def test_t3_02_f09_f13_vinyl_page_cta_to_estimator_preselect_and_rates(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/fences/vinyl/"))
            smap = extract_estimator_services_map(
                pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            )
            est_cta = pb.page.locator('a[href*="fence-estimator"][href*="material=vinyl"]').first
            self.assertEqual(
                pb.page.locator('a[href*="fence-estimator"][href*="material=vinyl"]').count() > 0,
                True,
                "/fences/vinyl/ missing CTA linking to fence-estimator/?material=vinyl",
            )
            est_cta.click()
            pb.page.wait_for_url("**/tools/fence-estimator/**")
            self.assertIn("material=vinyl", pb.page.url)

            pb.page.locator("#est-feet").fill("150")
            pb.page.locator("#est-feet").dispatch_event("input")
            pb.page.locator('[data-est-height="6"]').click()
            click_stepper_times(pb.page, "#est-walk-dec", 5)
            click_stepper_times(pb.page, "#est-drive-dec", 5)
            if pb.page.locator("#est-tearout").is_checked():
                pb.page.locator("#est-tearout").uncheck()
            actual_low, actual_high = parse_price_range(pb.page.locator("#est-range").inner_text())
            exp_low, exp_high = compute_expected_estimator_range(smap["vinyl"], feet=150, height=6)
            self.assertLessEqual(abs(actual_low - exp_low), 150)
            self.assertLessEqual(abs(actual_high - exp_high), 150)
            pb.assert_no_runtime_errors(self)

    def test_t3_03_f10_f14_permit_checker_to_beavercreek_page_to_prefilled_quote(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/?city=beavercreek"))
            self.assertIn("Beavercreek", pb.page.locator("#permit-city").inner_text())
            pb.page.locator("#permit-city-link").click()
            pb.page.wait_for_url("**/service-areas/beavercreek-oh/**")
            self.assertIn("Beavercreek", pb.page.locator("h1").first.inner_text())

            quote_cta = pb.page.locator('a[href*="contact/"][href*="city="]').first
            quote_cta.click()
            pb.page.wait_for_url("**/contact/**")
            self.assertIn("beavercreek", pb.page.locator("#quote-city").input_value().lower())
            pb.assert_no_runtime_errors(self)

    def test_t3_04_f09_f10_beavercreek_chainlink_permit_correlates_with_estimator_warning(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            pb.page.locator('[data-permit-checker] [role="tab"][data-city="beavercreek"]').click()
            permit_warn = normalize_typography(pb.page.locator("#permit-watchout").inner_text()).lower()
            self.assertRegex(permit_warn, r"chain[- ]link")

            pb.page.locator('[data-estimator] [data-est-material="chainlink"]').click()
            est_warn = pb.page.locator("#est-zoning-warning")
            self.assertTrue(est_warn.is_visible())
            self.assertIn("beavercreek", normalize_typography(est_warn.inner_text()).lower())
            pb.assert_no_runtime_errors(self)

    def test_t3_05_f12_f15_gallery_commercial_lightbox_to_contact_and_webhook_crm(self) -> None:
        env = self.runtime.mock_crm.env_vars(["webhook"])
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page() as pb:
                pb.goto(f"{srv.base_url}/gallery/")
                pb.page.locator('[data-gallery] [data-filter="commercial"]').click()
                trigger = first_gallery_trigger(pb.page, category="commercial")
                self.assertTrue(trigger.is_visible())
                trigger.click()
                lb = pb.page.locator("#project-lightbox")
                self.assertTrue(lb.is_visible())
                lb.locator('a[href*="contact"]').first.click()
                pb.page.wait_for_url("**/contact/**")

                selected_mat = pb.page.locator("#quote-material").input_value()
                _fill_and_submit_quote(
                    pb.page,
                    name="Dana Morales",
                    city="Dayton",
                    company="Miami Logistics LLC",
                    material=None if selected_mat else "commercial",
                    notes=None,
                )
                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                reqs = self.runtime.mock_crm.get_requests("webhook")
                self.assertEqual(len(reqs), 1)
                self.assertEqual(
                    reqs[0].headers.get("x-webhook-secret"),
                    self.runtime.mock_crm.webhook_secret,
                )
                self.assertIn("Dana Morales", json.dumps(reqs[0].json_body))
                pb.assert_no_runtime_errors(self)

    def test_t3_06_f13_f15_automatic_gates_commercial_mode_to_housecallpro_crm(self) -> None:
        env = self.runtime.mock_crm.env_vars(["housecallpro"], hcp_mode="rest")
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page() as pb:
                pb.goto(f"{srv.base_url}/commercial/automatic-gates/")
                cta = pb.page.locator(
                    'a[href*="mode=commercial"]:visible, [data-open-quote-mode="commercial"]:visible'
                ).first
                cta.click()
                pb.page.wait_for_url("**/contact/**")
                self.assertTrue(
                    pb.page.locator("#company-field").is_visible(),
                    "#company-field must be visible in commercial mode",
                )
                self.assertEqual(
                    pb.page.locator('[data-quote-mode="commercial"]').first.get_attribute("aria-selected"),
                    "true",
                )
                _fill_and_submit_quote(
                    pb.page,
                    name="Marcus Vance",
                    city="Vandalia",
                    company="Dayton Distribution Park",
                    material="commercial",
                    timeline="bid",
                    notes="Dual cantilever slide gates with keypad access",
                )
                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                reqs = self.runtime.mock_crm.get_requests("housecallpro")
                paths = [r.path for r in reqs]
                self.assertIn("/customers", paths)
                self.assertIn("/leads", paths)
                self.assertFalse(any(p.startswith("/v1") for p in paths))
                for r in reqs:
                    self.assertEqual(
                        r.headers.get("authorization"),
                        f"Token {self.runtime.mock_crm.hcp_api_key}",
                    )
                pb.assert_no_runtime_errors(self)

    def test_t3_07_f06_f09_cost_guide_rates_agree_with_estimator_across_4_materials(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/dayton-fence-cost-guide/"))
            guide_text = normalize_typography(pb.page.locator("main").inner_text())
            smap = extract_estimator_services_map(
                pb.page.evaluate("() => window.UPRIGHT_DATA.services")
            )
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator("#est-feet").fill("200")
            pb.page.locator("#est-feet").dispatch_event("input")
            pb.page.locator('[data-est-height="6"]').click()
            click_stepper_times(pb.page, "#est-walk-dec", 5)
            click_stepper_times(pb.page, "#est-drive-dec", 5)
            if pb.page.locator("#est-tearout").is_checked():
                pb.page.locator("#est-tearout").uncheck()

            for mat in ("cedar", "vinyl", "aluminum", "chainlink"):
                low_ft = int(round(float(smap[mat]["lowPerFt"])))
                high_ft = int(round(float(smap[mat]["highPerFt"])))
                self.assertRegex(guide_text, rf"\${low_ft}(?!\d)")
                self.assertRegex(guide_text, rf"\${high_ft}(?!\d)")
                pb.page.locator(f'[data-est-material="{mat}"]').click()
                act_low, act_high = parse_price_range(pb.page.locator("#est-range").inner_text())
                exp_low, exp_high = compute_expected_estimator_range(smap[mat], feet=200, height=6)
                self.assertLessEqual(abs(act_low - exp_low), 150)
                self.assertLessEqual(abs(act_high - exp_high), 150)

    def test_t3_08_f01_f16_relative_basepath_resolution_across_depths_0_1_2(self) -> None:
        routes = [("/", "./"), ("/residential/", "../"), ("/service-areas/kettering-oh/", "../../")]
        for route, expected_prefix in routes:
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                assets = pb.page.evaluate(
                    """() => ({
                        css: document.querySelector('link[rel="stylesheet"][href*="styles.css"]')?.getAttribute('href') || '',
                        dataJs: document.querySelector('script[src*="site-data.js"]')?.getAttribute('src') || ''
                    })"""
                )
                self.assertTrue(assets["css"].startswith(expected_prefix), f"{route}: {assets}")
                self.assertTrue(assets["dataJs"].startswith(expected_prefix), f"{route}: {assets}")
                resolved_css = urljoin(self.url(route), assets["css"]).replace(self.base_url, "")
                resolved_js = urljoin(self.url(route), assets["dataJs"]).replace(self.base_url, "")
                self.assertEqual(http_get(self.base_url, resolved_css).status, 200)
                self.assertEqual(http_get(self.base_url, resolved_js).status, 200)

    def test_t3_09_f03_f12_f02_mobile_drawer_to_gallery_filter_lightbox_zero_overflow(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_MOBILE) as pb:
            pb.goto(self.url("/"))
            pb.page.locator("#mobile-menu-btn").click()
            drawer = pb.page.locator("#mobile-drawer")
            self.assertTrue(drawer.is_visible())
            drawer.locator('a[href*="gallery/"]').first.click()
            pb.page.wait_for_url("**/gallery/**")
            metrics = pb.page.evaluate(
                "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
            )
            self.assertLessEqual(metrics["sw"], metrics["iw"] + 1)

            pb.page.locator('[data-gallery] [data-filter="wood"]').click()
            first_gallery_trigger(pb.page, category="wood").click()
            self.assertTrue(pb.page.locator("#project-lightbox").is_visible())
            pb.page.keyboard.press("Escape")
            self.assertFalse(pb.page.locator("#project-lightbox").is_visible())
            pb.assert_no_runtime_errors(self)

    def test_t3_10_f05_f11_f13_warranty_and_spec_uf_36c_consistent_across_pages(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            warranty_headline = normalize_typography(
                str(pb.page.evaluate("() => window.UPRIGHT_DATA.business.warranty.headline"))
            )
            home_text = normalize_typography(pb.page.locator("main").inner_text())
            self.assertIn("SPEC UF-36C", home_text)
            self.assertIn("warranty", home_text.lower())

            pb.goto(self.url("/about/"))
            about_text = normalize_typography(pb.page.locator("main").inner_text())
            self.assertIn("SPEC UF-36C", about_text)
            self.assertIn("warranty", about_text.lower())

            pb.goto(self.url("/fences/wood-cedar/"))
            cedar_text = normalize_typography(pb.page.locator("main").inner_text())
            self.assertIn("warranty", cedar_text.lower())
            self.assertRegex(cedar_text, r'\b36(?:\s*"|\s*-?\s*inch|\s+in\.?\b|c\b)')
            self.assertIn("workmanship", cedar_text.lower())
            self.assertTrue(
                warranty_headline.lower() in home_text.lower()
                or warranty_headline.lower() in about_text.lower(),
                f"Warranty headline {warranty_headline!r} missing from both homepage and /about/",
            )

    def test_t3_11_f08_f17_social_proof_and_ryan_r_align_with_json_ld_rating(self) -> None:
        resp = http_get(self.base_url, "/")
        self.assertEqual(resp.status, 200)
        text = normalize_typography(resp.text)
        self.assertIn("Ryan R.", text)
        self.assertIn("5.0", text)
        self.assertIn("54+", text)
        nodes = extract_json_ld(resp.text)
        biz = json_ld_nodes_of_type(nodes, "HomeAndConstructionBusiness")[0]
        agg = biz.get("aggregateRating", {})
        self.assertGreaterEqual(float(str(agg.get("ratingValue", "0"))), 4.9)
        self.assertGreaterEqual(int(str(agg.get("reviewCount", "0")).replace("+", "")), 54)

    def test_t3_12_f15_f18_unconfigured_503_renders_accessible_quote_fallback(self) -> None:
        with self.runtime.temp_server({}) as srv:
            with self.runtime.new_page(ignore_http_error_console=True) as pb:
                pb.goto(f"{srv.base_url}/contact/")
                _fill_and_submit_quote(
                    pb.page,
                    name="Taylor Brooks",
                    city="Oakwood",
                    material="aluminum",
                    notes="Pool fence quote",
                )
                pb.page.locator("#quote-fallback").wait_for(state="visible", timeout=5000)
                self.assertFalse(
                    pb.page.locator("#quote-success").is_visible(),
                    "#quote-success must stay hidden on 503 NOT_CONFIGURED",
                )
                status_el = pb.page.locator("#quote-status")
                self.assertEqual(status_el.get_attribute("aria-live"), "polite")
                fb = pb.page.locator("#quote-fallback")
                mailto = fb.locator('a[href^="mailto:estimates@uprightfence.com"]')
                tel = fb.locator('a[href*="9378024080"][href^="tel:"]')
                self.assertGreater(mailto.count(), 0, "#quote-fallback missing pre-filled mailto link")
                self.assertGreater(tel.count(), 0, "#quote-fallback missing tel:9378024080 link")
                pb.assert_no_runtime_errors(self)

    def test_t3_13_f15_partial_fanout_jobber_user_errors_resend_succeeds_in_browser(self) -> None:
        self.runtime.mock_crm.set_mode(
            "jobber",
            user_errors={"clientCreate": [{"message": "Synthetic duplicate client", "path": ["input"]}]},
        )
        env = self.runtime.mock_crm.env_vars(["resend", "jobber"], jobber_mode="graphql")
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page() as pb:
                pb.goto(f"{srv.base_url}/contact/")
                _fill_and_submit_quote(pb.page, name="Elena Rostova", city="Kettering", material="cedar")
                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                self.assertRegex(
                    pb.page.locator("#quote-success").inner_text(),
                    r"UF-\d{8}-[A-Za-z0-9]{4,}",
                )
                self.assertEqual(len(self.runtime.mock_crm.get_requests("resend")), 1)
                self.assertGreaterEqual(len(self.runtime.mock_crm.get_requests("jobber")), 1)
                pb.assert_no_runtime_errors(self)

    def test_t3_14_f15_jobber_and_hcp_webhook_bridge_fanout_in_browser(self) -> None:
        env = self.runtime.mock_crm.env_vars(
            ["jobber", "housecallpro"],
            jobber_mode="webhook",
            hcp_mode="webhook",
        )
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page() as pb:
                pb.goto(f"{srv.base_url}/contact/")
                _fill_and_submit_quote(pb.page, name="Chris Alvarez", city="Englewood", material="vinyl")
                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                jb_reqs = self.runtime.mock_crm.get_requests("jobber")
                hcp_reqs = self.runtime.mock_crm.get_requests("housecallpro")
                self.assertEqual(len(jb_reqs), 1)
                self.assertEqual(jb_reqs[0].path, "/jobber-webhook")
                self.assertEqual(len(hcp_reqs), 1)
                self.assertEqual(hcp_reqs[0].path, "/hcp-webhook")
                pb.assert_no_runtime_errors(self)

    def test_t3_15_f03_f10_f18_keyboard_only_dropdown_escape_and_permit_tabs(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            toggle = pb.page.locator("[data-dropdown-toggle]").first
            toggle.focus()
            pb.page.keyboard.press("Enter")
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
            pb.page.keyboard.press("Escape")
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")

            tabs = pb.page.locator('[data-permit-checker] [role="tab"][data-city]')
            tabs.nth(0).focus()
            first_city = normalize_typography(pb.page.locator("#permit-city").inner_text())
            pb.page.keyboard.press("ArrowRight")
            second_city = normalize_typography(pb.page.locator("#permit-city").inner_text())
            self.assertNotEqual(first_city, second_city)
            pb.page.keyboard.press("ArrowLeft")
            back_city = normalize_typography(pb.page.locator("#permit-city").inner_text())
            self.assertEqual(back_city, first_city)
            pb.assert_no_runtime_errors(self)

    def test_t3_16_f07_f17_og_image_across_depths_matches_valid_1200x630_cover(self) -> None:
        og_resp = http_get(self.base_url, "/assets/img/og-cover.jpg")
        self.assertEqual(og_resp.status, 200)
        info = inspect_image_bytes(og_resp.body)
        self.assertEqual((info["format"], info["width"], info["height"]), ("JPEG", 1200, 630))

        expected_og = f"{SITE_ORIGIN}/assets/img/og-cover.jpg"
        for route in ("/", "/residential/", "/fences/wood-cedar/", "/service-areas/springboro-oh/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                og_img = pb.page.evaluate(
                    "() => (document.querySelector('meta[property=\"og:image\"]') || {}).content || ''"
                )
                self.assertEqual(og_img, expected_og, f"og:image mismatch on {route}")

    def test_t3_17_f01_f14_f17_all_11_cities_aligned_across_data_sitemap_pages_and_permit_tabs(self) -> None:
        sm_resp = http_get(self.base_url, "/sitemap.xml")
        self.assertEqual(sm_resp.status, 200)
        sitemap_root = ET.fromstring(sm_resp.text)
        sitemap_locs = {el.text.strip() for el in sitemap_root.iter() if el.tag.endswith("loc") and el.text}

        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            cities_data = extract_cities_list(pb.page.evaluate("() => window.UPRIGHT_DATA.cities"))
            self.assertEqual(len(cities_data), 11)
            data_keys = {str(c.get("key", "")) for c in cities_data}
            for spec in CITY_11_SPECS:
                self.assertIn(spec.key, data_keys)
                self.assertIn(f"{SITE_ORIGIN}{spec.route}", sitemap_locs)
                self.assertEqual(
                    pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{spec.key}"]').count(),
                    1,
                )
                resp = http_get(self.base_url, spec.route)
                self.assertEqual(resp.status, 200)
                self.assertTrue(json_ld_has_type(extract_json_ld(resp.text), "BreadcrumbList"))

    def test_t3_18_f04_f08_f09_f15_homepage_inline_funnel_to_formspree_crm(self) -> None:
        env = self.runtime.mock_crm.env_vars(["formspree"])
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page() as pb:
                pb.goto(f"{srv.base_url}/")
                home_text = normalize_typography(pb.page.locator("main").inner_text())
                self.assertIn("Ryan R.", home_text)
                self.assertIn("BBB", home_text)

                pb.page.locator('[data-estimator] [data-est-material="aluminum"]').click()
                pb.page.locator("#est-feet").fill("140")
                pb.page.locator("#est-feet").dispatch_event("input")
                pb.page.locator("#send-est-to-quote").click()

                # Inline funnel stays on / and populates #quote-form
                self.assertEqual(pb.page.locator("#quote-material").input_value(), "aluminum")
                self.assertIn("140", pb.page.locator("#quote-notes").input_value())

                _fill_and_submit_quote(
                    pb.page,
                    name="Priya Nair",
                    city="Springboro",
                    material=None,
                    notes=None,
                )
                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                self.assertRegex(
                    pb.page.locator("#quote-success").inner_text(),
                    r"UF-\d{8}-[A-Za-z0-9]{4,}",
                )
                reqs = self.runtime.mock_crm.get_requests("formspree")
                self.assertEqual(len(reqs), 1)
                self.assertIn("Priya Nair", json.dumps(reqs[0].json_body))
                pb.assert_no_runtime_errors(self)
