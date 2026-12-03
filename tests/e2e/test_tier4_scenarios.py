"""Tier 4 — Real-World End-User Workload Scenarios (9 Multi-Step Chromium Journeys).

Implements all 9 end-to-end journeys J1–J9 from TEST_INFRA.md §3 in headless
Chromium against live ``node server/dev-server.mjs`` and live ``MockCrmCluster``
upstream servers.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from urllib.parse import urljoin, urlsplit

from e2e_support import (
    CANONICAL_30_ROUTES,
    SITE_ROOT,
    VIEWPORT_DESKTOP,
    VIEWPORT_MOBILE,
    BaseE2ETestCase,
    click_stepper_times,
    compute_expected_estimator_range,
    extract_estimator_services_map,
    extract_json_ld,
    first_gallery_trigger,
    http_get,
    json_ld_nodes_of_type,
    normalize_typography,
    parse_price_range,
)
from mock_crm_servers import JOBBER_REQUIRED_VERSION


class TestTier4Scenarios(BaseE2ETestCase):
    """Tier 4 multi-step end-user journeys J1–J9."""

    def test_j1_dayton_homeowner_cedar_research_and_multi_provider_quote(self) -> None:
        """J1: Home -> Wood Cedar -> Permit Checker -> Estimator -> /contact/ -> Resend + Jobber."""
        env = self.runtime.mock_crm.env_vars(["resend", "jobber"], jobber_mode="graphql")
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
                # 1. Land on / and verify trust strip + authentic Ryan R. review
                pb.goto(f"{srv.base_url}/")
                home_text = normalize_typography(pb.page.locator("main").inner_text())
                self.assertIn("Ryan R.", home_text)
                self.assertIn("BBB", home_text)
                self.assertIn("54+", home_text)
                self.assertNotIn("Testimonial Slot", home_text)

                # 2. Visit /fences/wood-cedar/ and verify warranty & 36" frost-line standard
                pb.goto(f"{srv.base_url}/fences/wood-cedar/")
                cedar_text = normalize_typography(pb.page.locator("main").inner_text()).lower()
                self.assertIn("warranty", cedar_text)
                self.assertRegex(cedar_text, r'\b36(?:\s*"|\s*-?\s*inch|\s+in\.?\b|c\b)')

                # 3. Check Dayton permit in Permit Checker
                pb.goto(f"{srv.base_url}/tools/permit-checker/")
                pb.page.locator('[data-permit-checker] [role="tab"][data-city="dayton"]').click()
                self.assertIn("Dayton", pb.page.locator("#permit-city").inner_text())
                self.assertTrue(len(pb.page.locator("#permit-req").inner_text().strip()) > 3)

                # 4. Use Estimator: 180 ft, 6' Cedar, 1 walk gate -> #send-est-to-quote -> /contact/
                pb.goto(f"{srv.base_url}/tools/fence-estimator/")
                pb.page.locator('[data-est-material="cedar"]').click()
                pb.page.locator("#est-feet").fill("180")
                pb.page.locator("#est-feet").dispatch_event("input")
                pb.page.locator('[data-est-height="6"]').click()
                click_stepper_times(pb.page, "#est-walk-dec", 5)
                click_stepper_times(pb.page, "#est-drive-dec", 5)
                pb.page.locator("#est-walk-inc").click()
                if pb.page.locator("#est-tearout").is_checked():
                    pb.page.locator("#est-tearout").uncheck()
                low, high = parse_price_range(pb.page.locator("#est-range").inner_text())
                self.assertGreaterEqual(low, 1800)
                self.assertGreater(high, low)

                pb.page.locator("#send-est-to-quote").click()
                pb.page.wait_for_url("**/contact/**")
                self.assertEqual(pb.page.locator("#quote-material").input_value(), "cedar")
                self.assertIn("180", pb.page.locator("#quote-notes").input_value())

                # 5. Submit live quote and verify #quote-success + Resend & Jobber payloads
                pb.page.locator("#quote-name").fill("Rachel Henderson")
                pb.page.locator("#quote-phone").fill("(937) 555-0188")
                pb.page.locator("#quote-email").fill("rachel.henderson@example.com")
                pb.page.locator("#quote-city").fill("Dayton")
                pb.page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()

                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                self.assertRegex(
                    pb.page.locator("#quote-success").inner_text(),
                    r"UF-\d{8}-[A-Za-z0-9]{4,}",
                )

                resend_reqs = self.runtime.mock_crm.get_requests("resend")
                jobber_reqs = self.runtime.mock_crm.get_requests("jobber")
                self.assertEqual(len(resend_reqs), 1)
                self.assertIn("Rachel Henderson", json.dumps(resend_reqs[0].json_body))
                self.assertGreaterEqual(len(jobber_reqs), 2)
                for jr in jobber_reqs:
                    self.assertEqual(jr.headers.get("x-jobber-graphql-version"), JOBBER_REQUIRED_VERSION)
                pb.assert_no_runtime_errors(self)

    def test_j2_beavercreek_chainlink_zoning_pivot_to_aluminum_formspree(self) -> None:
        """J2: Permit Checker (Beavercreek) -> City Page -> Chain-Link Warning -> Aluminum -> Formspree."""
        env = self.runtime.mock_crm.env_vars(["formspree"])
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
                pb.goto(f"{srv.base_url}/tools/permit-checker/?city=beavercreek")
                self.assertIn("Beavercreek", pb.page.locator("#permit-city").inner_text())
                watchout = normalize_typography(pb.page.locator("#permit-watchout").inner_text()).lower()
                self.assertRegex(watchout, r"chain[- ]link")

                # Follow #permit-city-link to /service-areas/beavercreek-oh/
                pb.page.locator("#permit-city-link").click()
                pb.page.wait_for_url("**/service-areas/beavercreek-oh/**")
                self.assertIn("Beavercreek", pb.page.locator("h1").first.inner_text())

                # Observe #est-zoning-warning for chainlink in Estimator
                pb.goto(f"{srv.base_url}/tools/fence-estimator/")
                pb.page.locator('[data-est-material="chainlink"]').click()
                warn = pb.page.locator("#est-zoning-warning")
                self.assertTrue(warn.is_visible())
                self.assertIn("beavercreek", normalize_typography(warn.inner_text()).lower())

                # Pivot to /fences/aluminum-pool/
                pb.goto(f"{srv.base_url}/fences/aluminum-pool/")
                self.assertIn("aluminum", pb.page.locator("h1").first.inner_text().lower())

                # Go to /contact/ pre-filled with Beavercreek & aluminum and submit
                pb.goto(f"{srv.base_url}/contact/?city=Beavercreek&material=aluminum")
                self.assertEqual(pb.page.locator("#quote-material").input_value(), "aluminum")
                self.assertIn("beavercreek", pb.page.locator("#quote-city").input_value().lower())

                pb.page.locator("#quote-name").fill("Kevin Morales")
                pb.page.locator("#quote-phone").fill("(937) 555-0194")
                pb.page.locator("#quote-email").fill("kevin.morales@example.com")
                pb.page.locator("#quote-notes").fill("Pivoting from chain-link to black aluminum pool fence")
                pb.page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()

                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                fs_reqs = self.runtime.mock_crm.get_requests("formspree")
                self.assertEqual(len(fs_reqs), 1)
                blob = json.dumps(fs_reqs[0].json_body)
                self.assertIn("Kevin Morales", blob)
                self.assertIn("Beavercreek", blob)
                pb.assert_no_runtime_errors(self)

    def test_j3_centerville_vinyl_privacy_tearout_cost_guide_and_webhook(self) -> None:
        """J3: Cost Guide -> Vinyl Estimator (220ft, 8', 1W, 1D, tear-out) -> /contact/ -> Webhook."""
        env = self.runtime.mock_crm.env_vars(["webhook"])
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
                pb.goto(f"{srv.base_url}/tools/dayton-fence-cost-guide/")
                smap = extract_estimator_services_map(
                    pb.page.evaluate("() => window.UPRIGHT_DATA.services")
                )
                guide_text = normalize_typography(pb.page.locator("main").inner_text())
                low_ft = int(round(float(smap["vinyl"]["lowPerFt"])))
                self.assertRegex(guide_text, rf"\${low_ft}(?!\d)")

                pb.goto(f"{srv.base_url}/tools/fence-estimator/?material=vinyl")
                pb.page.locator("#est-feet").fill("220")
                pb.page.locator("#est-feet").dispatch_event("input")
                pb.page.locator('[data-est-height="8"]').click()
                click_stepper_times(pb.page, "#est-walk-dec", 5)
                click_stepper_times(pb.page, "#est-drive-dec", 5)
                pb.page.locator("#est-walk-inc").click()
                pb.page.locator("#est-drive-inc").click()
                pb.page.locator("#est-tearout").check()

                actual_low, actual_high = parse_price_range(pb.page.locator("#est-range").inner_text())
                exp_low, exp_high = compute_expected_estimator_range(
                    smap["vinyl"], feet=220, height=8, walk_gates=1, drive_gates=1, tear_out=True
                )
                self.assertLessEqual(abs(actual_low - exp_low), 150)
                self.assertLessEqual(abs(actual_high - exp_high), 150)
                self.assertTrue(len(pb.page.locator("#est-timeline").inner_text().strip()) > 0)
                fin_enabled = bool(
                    pb.page.evaluate("() => Boolean(window.UPRIGHT_DATA?.business?.financing?.enabled)")
                )
                monthly_text = normalize_typography(pb.page.locator("#est-monthly").inner_text())
                if fin_enabled:
                    self.assertRegex(
                        monthly_text,
                        r"\$[0-9,]+.*(mo|month)",
                        f"Financing enabled but #est-monthly lacks monthly figure: {monthly_text!r}",
                    )
                else:
                    self.assertNotRegex(
                        monthly_text.lower(),
                        r"\b(nan|undefined)\b",
                        f"Broken #est-monthly text when financing disabled: {monthly_text!r}",
                    )

                pb.page.locator("#send-est-to-quote").click()
                pb.page.wait_for_url("**/contact/**")
                pb.page.locator("#quote-name").fill("Lauren Bishop")
                pb.page.locator("#quote-phone").fill("(937) 555-0166")
                pb.page.locator("#quote-email").fill("lauren.bishop@example.com")
                pb.page.locator("#quote-city").fill("Centerville")
                pb.page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()

                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                wh_reqs = self.runtime.mock_crm.get_requests("webhook")
                self.assertEqual(len(wh_reqs), 1)
                self.assertEqual(
                    wh_reqs[0].headers.get("x-webhook-secret"),
                    self.runtime.mock_crm.webhook_secret,
                )
                blob = json.dumps(wh_reqs[0].json_body)
                self.assertIn("Lauren Bishop", blob)
                self.assertIn("Centerville", blob)
                self.assertIn("220", blob)
                pb.assert_no_runtime_errors(self)

    def test_j4_commercial_facility_manager_auto_gate_bid_housecallpro(self) -> None:
        """J4: /commercial/ -> /commercial/automatic-gates/ & security-perimeter -> commercial bid -> HCP REST."""
        env = self.runtime.mock_crm.env_vars(["housecallpro"], hcp_mode="rest")
        with self.runtime.temp_server(env) as srv:
            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
                pb.goto(f"{srv.base_url}/commercial/")
                self.assertIn("commercial", pb.page.locator("h1").first.inner_text().lower())

                pb.goto(f"{srv.base_url}/commercial/security-perimeter/")
                self.assertEqual(pb.page.locator("h1").count(), 1)

                pb.goto(f"{srv.base_url}/commercial/automatic-gates/")
                pb.page.locator(
                    'a[href*="mode=commercial"]:visible, [data-open-quote-mode="commercial"]:visible'
                ).first.click()
                pb.page.wait_for_url("**/contact/**")
                self.assertTrue(pb.page.locator("#company-field").is_visible())

                pb.page.locator("#quote-name").fill("Derek Callahan")
                pb.page.locator("#quote-phone").fill("(937) 555-0177")
                pb.page.locator("#quote-email").fill("dcallahan@miamivalleyfreight.example")
                pb.page.locator("#quote-city").fill("Dayton")
                pb.page.locator("#quote-company").fill("Miami Valley Freight Terminal")
                pb.page.locator("#quote-material").select_option("commercial")
                if pb.page.locator("#quote-timeline").count() > 0:
                    pb.page.locator("#quote-timeline").select_option("bid")
                pb.page.locator("#quote-notes").fill("30 ft cantilever gate + 450 ft security perimeter")
                pb.page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()

                pb.page.locator("#quote-success").wait_for(state="visible", timeout=5000)
                hcp_reqs = self.runtime.mock_crm.get_requests("housecallpro")
                paths = [r.path for r in hcp_reqs]
                self.assertIn("/customers", paths)
                self.assertIn("/leads", paths)
                self.assertFalse(any(p.startswith("/v1") for p in paths))
                for r in hcp_reqs:
                    self.assertEqual(
                        r.headers.get("authorization"),
                        f"Token {self.runtime.mock_crm.hcp_api_key}",
                    )
                pb.assert_no_runtime_errors(self)

    def test_j5_mobile_390x844_kettering_seo_gallery_lightbox_sticky_cta(self) -> None:
        """J5: Mobile 390x844 -> Drawer -> Kettering SEO -> Gallery filter & lightbox Escape -> Contact."""
        with self.runtime.new_page(viewport=VIEWPORT_MOBILE) as pb:
            pb.goto(self.url("/"))
            metrics = pb.page.evaluate(
                "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
            )
            self.assertLessEqual(metrics["sw"], metrics["iw"] + 1)

            # Open mobile drawer and verify navigation
            pb.page.locator("#mobile-menu-btn").click()
            self.assertTrue(pb.page.locator("#mobile-drawer").is_visible())

            # Visit Kettering city page
            pb.goto(self.url("/service-areas/kettering-oh/"))
            self.assertIn("Kettering", pb.page.locator("h1").first.inner_text())
            m2 = pb.page.evaluate(
                "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
            )
            self.assertLessEqual(m2["sw"], m2["iw"] + 1)

            # Visit Gallery, filter wood -> commercial -> all
            pb.goto(self.url("/gallery/"))
            all_count = pb.page.locator("[data-project-cat]").count()
            self.assertGreaterEqual(all_count, 5, f"Expected >= 5 gallery cards, found {all_count}")
            for flt in ("wood", "commercial", "all"):
                pb.page.locator(f'[data-gallery] [data-filter="{flt}"]').click()
                visible = pb.page.evaluate(
                    """() => Array.from(document.querySelectorAll('[data-project-cat]'))
                        .filter(el => getComputedStyle(el).display !== 'none' && !el.hidden).length"""
                )
                self.assertGreaterEqual(visible, 1, f"Filter {flt!r} displayed 0 cards")
                self.assertRegex(pb.page.locator("#gallery-count").inner_text(), rf"\b{visible}\b")
                if flt == "all":
                    self.assertEqual(visible, all_count)

            # Open lightbox, close with Escape, verify focus restored
            trigger = first_gallery_trigger(pb.page)
            trigger.focus()
            trigger.click()
            lb = pb.page.locator("#project-lightbox")
            self.assertTrue(lb.is_visible())
            self.assertEqual(lb.get_attribute("aria-modal"), "true")
            pb.page.keyboard.press("Escape")
            self.assertFalse(lb.is_visible())
            restored = pb.page.evaluate(
                "() => Boolean(document.activeElement && document.activeElement.closest('[data-project-cat]'))"
            )
            self.assertTrue(restored)

            # Re-open lightbox and follow Request Similar Fence CTA into /contact/
            trigger.click()
            self.assertTrue(lb.is_visible())
            lb.locator('a[href*="contact"]').first.click()
            pb.page.wait_for_url("**/contact/**")
            self.assertEqual(pb.page.locator("#quote-form").count(), 1)
            pb.assert_no_runtime_errors(self)

    def test_j6_brand_disambiguation_and_trust_verification(self) -> None:
        """J6: Verify Dayton OH vs Westland MI disambiguation, NAP, Mathew J. Gregg, SPEC UF-36C & JSON-LD."""
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            combined_text = []
            for route in ("/", "/about/", "/contact/"):
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                combined_text.append(normalize_typography(pb.page.locator("body").inner_text()))
                pb.assert_no_runtime_errors(self)

            full = " ".join(combined_text)
            for fact in (
                "Mathew J. Gregg",
                "4231 Old Troy Pike",
                "Dayton, OH 45404",
                "(937) 802-4080",
                "2017",
                "SPEC UF-36C",
                "Ryan R.",
                "Westland",
            ):
                self.assertIn(fact, full, f"Trust/disambiguation journey missing {fact!r}")

            home_resp = http_get(self.base_url, "/")
            self.assertEqual(home_resp.status, 200, "/")
            home_nodes = extract_json_ld(home_resp.text)
            biz_nodes = json_ld_nodes_of_type(home_nodes, "HomeAndConstructionBusiness")
            self.assertGreaterEqual(
                len(biz_nodes),
                1,
                "Homepage missing HomeAndConstructionBusiness JSON-LD",
            )
            biz = biz_nodes[0]
            self.assertEqual(biz["address"]["addressLocality"], "Dayton")
            self.assertEqual(biz["address"]["addressRegion"], "OH")
            self.assertTrue(biz.get("areaServed"), "HomeAndConstructionBusiness missing areaServed")

    def test_j7_owner_single_source_config_consistency_across_pages(self) -> None:
        """J7: Verify single-source window.UPRIGHT_DATA alignment across 6 routes and zero secrets."""
        routes = (
            "/",
            "/tools/dayton-fence-cost-guide/",
            "/tools/fence-estimator/",
            "/fences/wood-cedar/",
            "/fences/vinyl/",
            "/about/",
        )
        snapshots: list[dict] = []
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            for route in routes:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                data = pb.page.evaluate("() => window.UPRIGHT_DATA")
                self.assertIsInstance(data, dict, route)
                snapshots.append(data)
                pb.assert_no_runtime_errors(self)

        baseline = snapshots[0]
        for idx, snap in enumerate(snapshots[1:], start=1):
            self.assertEqual(
                snap["business"]["phoneDisplay"],
                baseline["business"]["phoneDisplay"],
                f"Phone mismatch on {routes[idx]}",
            )
            self.assertEqual(
                snap["business"]["email"],
                baseline["business"]["email"],
                f"Email mismatch on {routes[idx]}",
            )
            self.assertEqual(
                snap["business"]["warranty"],
                baseline["business"]["warranty"],
                f"Warranty mismatch on {routes[idx]}",
            )
            self.assertEqual(
                snap["services"],
                baseline["services"],
                f"Services pricing mismatch on {routes[idx]}",
            )

        sd_resp = http_get(self.base_url, "/assets/js/site-data.js")
        self.assertEqual(sd_resp.status, 200, "/assets/js/site-data.js")
        self.assertIn("UPRIGHT_DATA", sd_resp.text)
        site_data_raw = sd_resp.text
        for secret in (
            self.runtime.mock_crm.resend_api_key,
            self.runtime.mock_crm.jobber_access_token,
            self.runtime.mock_crm.hcp_api_key,
            str(self.runtime.mock_crm.webhook_secret),
        ):
            self.assertNotIn(secret, site_data_raw)

    def test_j8_full_30_url_sitemap_crawl_accessibility_assets_schema_audit(self) -> None:
        """J8: Crawl all 30 sitemap.xml URLs in Chromium — 200, landmarks, H1, imgs, SVGs, JSON-LD, links."""
        sitemap_resp = http_get(self.base_url, "/sitemap.xml")
        self.assertEqual(sitemap_resp.status, 200)
        root = ET.fromstring(sitemap_resp.text)
        locs = [el.text.strip() for el in root.iter() if el.tag.endswith("loc") and el.text]
        self.assertEqual(len(locs), len(CANONICAL_30_ROUTES), f"Expected {len(CANONICAL_30_ROUTES)} sitemap URLs, got {len(locs)}")
        self.assertFalse(any("#" in u for u in locs))

        local_routes = [urlsplit(u).path for u in locs]
        self.assertEqual(set(local_routes), set(CANONICAL_30_ROUTES))

        checked_internal_targets: set[str] = set()
        total_imgs = 0
        total_svgs = 0
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            for route in local_routes:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, f"Sitemap route {route} returned {resp.status}")

                audit = pb.page.evaluate(
                    """() => {
                        const header = document.querySelectorAll('header').length;
                        const nav = document.querySelectorAll('nav').length;
                        const main = document.querySelectorAll('main').length;
                        const footer = document.querySelectorAll('footer').length;
                        const h1 = document.querySelectorAll('h1').length;
                        const skip = document.querySelector('a[href^="#main"]');
                        const skipOk = Boolean(skip && document.getElementById(skip.getAttribute('href').slice(1)));
                        const imgs = Array.from(document.querySelectorAll('img'));
                        const brokenImgs = imgs
                            .filter(i => !i.complete || i.naturalWidth === 0)
                            .map(i => i.getAttribute('src'));
                        const dupIds = [];
                        const idCounts = new Map();
                        document.querySelectorAll('[id]').forEach(el => {
                            idCounts.set(el.id, (idCounts.get(el.id) || 0) + 1);
                        });
                        idCounts.forEach((c, id) => { if (c > 1) dupIds.push(id); });
                        const svgs = Array.from(document.querySelectorAll('svg'));
                        const badSvgRefs = [];
                        svgs.forEach((svg, idx) => {
                            const localIds = new Set(Array.from(svg.querySelectorAll('[id]')).map(e => e.id));
                            const re = /url\\(#([^)]+)\\)/g;
                            let m;
                            while ((m = re.exec(svg.innerHTML)) !== null) {
                                if (!localIds.has(m[1])) badSvgRefs.push(`svg[${idx}]:#${m[1]}`);
                            }
                        });
                        const internalLinks = Array.from(document.querySelectorAll('a[href]'))
                            .map(a => a.getAttribute('href') || '')
                            .filter(h => h && !h.startsWith('#') && !h.startsWith('http://') && !h.startsWith('https://') && !h.startsWith('tel:') && !h.startsWith('mailto:'));
                        return {
                            header,
                            nav,
                            main,
                            footer,
                            h1,
                            skipOk,
                            imgCount: imgs.length,
                            brokenImgs,
                            dupIds,
                            svgCount: svgs.length,
                            badSvgRefs,
                            internalLinks,
                        };
                    }"""
                )
                total_imgs += audit["imgCount"]
                total_svgs += audit["svgCount"]
                self.assertGreaterEqual(audit["header"], 1, route)
                self.assertGreaterEqual(audit["nav"], 1, route)
                self.assertEqual(audit["main"], 1, route)
                self.assertGreaterEqual(audit["footer"], 1, route)
                self.assertEqual(audit["h1"], 1, f"{route} H1 count != 1")
                self.assertTrue(audit["skipOk"], f"{route} missing valid skip-link")
                self.assertEqual(audit["brokenImgs"], [], f"{route} broken images: {audit['brokenImgs']}")
                self.assertEqual(audit["dupIds"], [], f"{route} duplicate DOM IDs: {audit['dupIds']}")
                self.assertEqual(audit["badSvgRefs"], [], f"{route} broken SVG refs: {audit['badSvgRefs']}")

                html_content = pb.page.content()
                nodes = extract_json_ld(html_content)
                self.assertGreaterEqual(len(nodes), 1, f"{route} missing JSON-LD")

                for href in audit["internalLinks"]:
                    resolved = urljoin(self.url(route), href)
                    parsed = urlsplit(resolved)
                    target_path = parsed.path
                    if target_path not in checked_internal_targets:
                        checked_internal_targets.add(target_path)
                        r = http_get(self.base_url, target_path)
                        self.assertEqual(
                            r.status,
                            200,
                            f"Broken internal link on {route}: {href!r} -> {target_path} ({r.status})",
                        )

            self.assertGreaterEqual(total_imgs, 1, "Expected >= 1 rendered <img> across 30-route crawl")
            self.assertGreaterEqual(total_svgs, 1, "Expected >= 1 inline <svg> across 30-route crawl")
            self.assertGreaterEqual(
                len(checked_internal_targets),
                10,
                f"Expected >= 10 unique internal link targets checked, got {len(checked_internal_targets)}",
            )
            pb.assert_no_runtime_errors(self)

    def test_j9_subpath_hosting_deploy_configs_and_honest_static_fallback(self) -> None:
        """J9: Validate deploy configs, subpath relative links, and honest 503 static fallback in browser."""
        # 1. Validate deploy configs & docs
        for rel in (
            "vercel.json",
            "netlify.toml",
            "_redirects",
            ".github/workflows/ci.yml",
            ".github/workflows/deploy-pages.yml",
            "README.md",
            "CUSTOMIZATION.md",
            ".env.example",
        ):
            fpath = SITE_ROOT / rel
            self.assertTrue(fpath.is_file(), f"Missing deployment artifact: {rel}")
            self.assertGreater(len(fpath.read_text(encoding="utf-8").strip()), 0, rel)
        json.loads((SITE_ROOT / "vercel.json").read_text(encoding="utf-8"))

        # 2. Verify relative basePath links at depth 0, 1, 2
        for route, prefix in (("/", "./"), ("/about/", "../"), ("/fences/wood-cedar/", "../../")):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            html = resp.text
            self.assertIn(f"{prefix}assets/css/styles.css", html)
            self.assertIn(f"{prefix}assets/js/site-data.js", html)

        # 3. Fresh unconfigured dev-server -> 503 NOT_CONFIGURED -> honest #quote-fallback in browser
        with self.runtime.temp_server({}) as srv:
            health = http_get(srv.base_url, "/api/health")
            self.assertEqual(health.status, 200)
            self.assertEqual(health.json_data["configuredProviders"], [])

            with self.runtime.new_page(viewport=VIEWPORT_DESKTOP, ignore_http_error_console=True) as pb:
                pb.goto(f"{srv.base_url}/contact/")
                pb.page.locator("#quote-name").fill("Jordan Static")
                pb.page.locator("#quote-phone").fill("(937) 555-0199")
                pb.page.locator("#quote-email").fill("jordan.static@example.com")
                pb.page.locator("#quote-city").fill("Dayton")
                pb.page.locator("#quote-material").select_option("cedar")
                pb.page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()

                pb.page.locator("#quote-fallback").wait_for(state="visible", timeout=5000)
                self.assertFalse(pb.page.locator("#quote-success").is_visible())
                fb = pb.page.locator("#quote-fallback")
                self.assertGreater(fb.locator('a[href^="mailto:estimates@uprightfence.com"]').count(), 0)
                self.assertGreater(fb.locator('a[href*="9378024080"][href^="tel:"]').count(), 0)
                pb.assert_no_runtime_errors(self)
