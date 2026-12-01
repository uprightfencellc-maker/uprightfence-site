"""Tier 2 — Opaque-Box Boundary, Edge & Negative Cases (F01–F18).

Contains >= 90 genuine boundary, corner-case, security, and negative assertions
with >= 5 tests mapped to every single feature F01 through F18.
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from urllib.parse import urljoin

from e2e_support import (
    CANONICAL_30_ROUTES,
    CITY_11_SPECS,
    COMMERCIAL_3_SERVICE_ROUTES,
    FORBIDDEN_PLACEHOLDERS,
    GALLERY_5_CATEGORIES,
    RESIDENTIAL_4_MATERIAL_ROUTES,
    SITE_ORIGIN,
    SITE_ROOT,
    VIEWPORT_DESKTOP,
    VIEWPORT_MOBILE,
    VIEWPORT_MOBILE_SMALL,
    VIEWPORT_ULTRAWIDE,
    BaseE2ETestCase,
    click_stepper_times,
    extract_estimator_services_map,
    extract_json_ld,
    first_gallery_trigger,
    http_get,
    http_post_json,
    http_post_raw,
    inspect_image_bytes,
    json_ld_nodes_of_type,
    lightbox_close_button,
    normalize_typography,
    parse_price_range,
    raw_http_get,
    valid_lead_payload,
    visible_text_from_html,
)


class TestTier2Boundaries(BaseE2ETestCase):
    """Tier 2 boundary, edge, and negative tests across F01–F18."""

    # ======================================================================
    # F01: Static-First SSG & Single-Source Config (Boundaries/Negative)
    # ======================================================================

    def test_f01_unknown_nested_route_returns_404_with_branded_page(self) -> None:
        resp = http_get(self.base_url, "/fences/nonexistent-route-xyz/")
        self.assertEqual(resp.status, 404)
        text = normalize_typography(resp.text)
        self.assertIn("Upright Fence", text)
        self.assertIn("(937) 802-4080", text)

    def test_f01_depth_2_pages_have_zero_root_absolute_asset_links(self) -> None:
        for route in (
            "/fences/wood-cedar/",
            "/commercial/automatic-gates/",
            "/tools/fence-estimator/",
            "/service-areas/beavercreek-oh/",
        ):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            bad = re.findall(
                r'''(?:href|src)\s*=\s*["']/(?!/|api/)[^"']*["']''',
                resp.text,
                re.IGNORECASE,
            )
            for srcset_val in re.findall(
                r'''srcset\s*=\s*["']([^"']+)["']''',
                resp.text,
                re.IGNORECASE,
            ):
                for entry in srcset_val.split(","):
                    candidate = entry.strip().split()[0] if entry.strip() else ""
                    if candidate.startswith("/") and not candidate.startswith("//"):
                        bad.append(f'srcset="{candidate}"')
            self.assertEqual(bad, [], f"Depth-2 page {route} has root-absolute links: {bad}")

    def test_f01_site_data_js_leaks_zero_api_keys_or_secrets(self) -> None:
        resp = http_get(self.base_url, "/assets/js/site-data.js")
        self.assertEqual(resp.status, 200)
        body = resp.text
        forbidden_tokens = (
            "RESEND_API_KEY",
            "JOBBER_ACCESS_TOKEN",
            "HCP_API_KEY",
            "CRM_WEBHOOK_SECRET",
            self.runtime.mock_crm.resend_api_key,
            self.runtime.mock_crm.jobber_access_token,
            self.runtime.mock_crm.hcp_api_key,
            str(self.runtime.mock_crm.webhook_secret),
            "Bearer ",
            "Token ",
        )
        for token in forbidden_tokens:
            self.assertNotIn(token, body, f"Secret/token leaked in site-data.js: {token!r}")

    def test_f01_crm_json_contains_zero_secret_fields(self) -> None:
        crm = json.loads((SITE_ROOT / "src" / "data" / "crm.json").read_text(encoding="utf-8"))
        self.assertIsInstance(crm, dict)
        self.assertEqual(crm.get("endpoint"), "/api/quote")
        self.assertEqual(crm.get("fallbackEmail"), "estimates@uprightfence.com")
        self.assertEqual(crm.get("fallbackPhone"), "(937) 802-4080")
        self.assertEqual(crm.get("fallbackPhoneHref"), "tel:9378024080")
        secret_words = ("secret", "token", "apikey", "api_key", "password", "private")
        for key in crm.keys():
            self.assertFalse(
                any(w in key.lower() for w in secret_words),
                f"crm.json must not contain secret field {key!r}",
            )

    def test_f01_malformed_query_string_does_not_crash_page(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/?foo=bar&bad=%ZZ&material=&city="))
            self.assertEqual(resp.status, 200)
            self.assertEqual(pb.page.locator("h1").count(), 1)
            pb.assert_no_runtime_errors(self)

    # ======================================================================
    # F02: Architectural Craftsmanship Design System (Boundaries/Negative)
    # ======================================================================

    def test_f02_extreme_narrow_mobile_320x568_zero_overflow(self) -> None:
        for route in ("/", "/contact/", "/tools/fence-estimator/"):
            with self.runtime.new_page(viewport=VIEWPORT_MOBILE_SMALL) as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                metrics = pb.page.evaluate(
                    "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
                )
                self.assertLessEqual(
                    metrics["sw"],
                    metrics["iw"] + 1,
                    f"320x568 horizontal overflow on {route}: {metrics}",
                )

    def test_f02_ultrawide_1920x1080_clean_layout_bounds(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_ULTRAWIDE) as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            metrics = pb.page.evaluate(
                "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
            )
            self.assertLessEqual(metrics["sw"], metrics["iw"] + 1)
            pb.assert_no_runtime_errors(self)

    def test_f02_cost_guide_and_comparison_tables_no_mobile_page_overflow(self) -> None:
        for route in ("/tools/dayton-fence-cost-guide/", "/tools/faq-material-comparison/"):
            with self.runtime.new_page(viewport=VIEWPORT_MOBILE) as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                metrics = pb.page.evaluate(
                    "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
                )
                self.assertLessEqual(
                    metrics["sw"],
                    metrics["iw"] + 1,
                    f"Table page {route} overflows mobile viewport: {metrics}",
                )

    def test_f02_no_zero_px_font_or_collapsed_h1(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            info = pb.page.evaluate(
                """() => {
                    const h1 = document.querySelector('h1');
                    const p = document.querySelector('main p');
                    const h1s = getComputedStyle(h1);
                    const ps = getComputedStyle(p);
                    const r = h1.getBoundingClientRect();
                    return {
                        h1Font: parseFloat(h1s.fontSize),
                        pFont: parseFloat(ps.fontSize),
                        h1Width: r.width,
                        h1Height: r.height
                    };
                }"""
            )
            self.assertGreaterEqual(info["h1Font"], 24.0)
            self.assertGreaterEqual(info["pFont"], 13.0)
            self.assertGreater(info["h1Width"], 50)
            self.assertGreater(info["h1Height"], 20)

    def test_f02_gallery_lightbox_toggles_visibility_cleanly(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            lb = pb.page.locator("#project-lightbox")
            self.assertFalse(lb.is_visible(), "#project-lightbox must start hidden")
            first_gallery_trigger(pb.page).click()
            self.assertTrue(lb.is_visible(), "#project-lightbox must become visible")
            pb.page.keyboard.press("Escape")
            self.assertFalse(lb.is_visible(), "#project-lightbox must hide again")

    # ======================================================================
    # F03: Sticky Utility Bar, Dropdown Nav & Mobile Chrome (Boundaries)
    # ======================================================================

    def test_f03_escape_key_closes_open_desktop_dropdown(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            toggle = pb.page.locator("[data-dropdown-toggle]").first
            toggle.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
            pb.page.keyboard.press("Escape")
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")

    def test_f03_outside_click_closes_open_desktop_dropdown(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            pb.goto(self.url("/"))
            toggle = pb.page.locator("[data-dropdown-toggle]").first
            toggle.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
            pb.page.locator("main h1").first.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")

    def test_f03_escape_key_closes_mobile_drawer(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_MOBILE) as pb:
            pb.goto(self.url("/"))
            btn = pb.page.locator("#mobile-menu-btn")
            btn.click()
            self.assertEqual(btn.get_attribute("aria-expanded"), "true")
            self.assertTrue(pb.page.locator("#mobile-drawer").is_visible())
            pb.page.keyboard.press("Escape")
            self.assertEqual(btn.get_attribute("aria-expanded"), "false")
            self.assertFalse(pb.page.locator("#mobile-drawer").is_visible())

    def test_f03_desktop_hides_mobile_menu_btn_and_mobile_sticky_bar(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            menu_btn = pb.page.locator("#mobile-menu-btn")
            self.assertEqual(menu_btn.count(), 1, "Expected #mobile-menu-btn in DOM")
            self.assertFalse(
                menu_btn.is_visible(),
                "#mobile-menu-btn should be hidden on desktop 1440px",
            )
            tel_audit = pb.page.evaluate(
                """() => {
                    const links = Array.from(document.querySelectorAll('a[href^="tel:"]'));
                    const bottomSticky = links.some(a => {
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
                    return {telCount: links.length, bottomSticky};
                }"""
            )
            self.assertGreaterEqual(tel_audit["telCount"], 1, "Expected >= 1 tel: link in DOM")
            self.assertFalse(tel_audit["bottomSticky"], "Mobile sticky bottom CTA bar must be hidden on desktop")

    def test_f03_nav_links_have_no_empty_or_dead_hash_hrefs(self) -> None:
        with self.runtime.new_page(viewport=VIEWPORT_DESKTOP) as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            audit = pb.page.evaluate(
                """() => {
                    const links = Array.from(document.querySelectorAll('header nav a'));
                    const dead = links.map(a => a.getAttribute('href'))
                        .filter(h => !h || h.trim() === '' || h.trim() === '#' || h.trim().startsWith('javascript:'));
                    return {total: links.length, dead};
                }"""
            )
            self.assertGreaterEqual(audit["total"], 4, f"Expected >= 4 header nav links, found {audit['total']}")
            self.assertEqual(audit["dead"], [], f"Found dead nav hrefs: {audit['dead']}")

    # ======================================================================
    # F04: Homepage Hero, Trust Strip & Conversion Flow (Boundaries)
    # ======================================================================

    def test_f04_hero_no_duplicate_subtitle_glitch(self) -> None:
        resp = http_get(self.base_url, "/")
        self.assertEqual(resp.status, 200)
        count = resp.text.lower().count("your trusted fence experts")
        self.assertLessEqual(count, 1, "Legacy duplicate subtitle glitch detected")

    def test_f04_homepage_never_shows_stale_copyright_2025(self) -> None:
        resp = http_get(self.base_url, "/")
        self.assertEqual(resp.status, 200)
        self.assertIn("Upright Fence", resp.text)
        self.assertNotRegex(
            resp.text,
            re.compile(r"(?:©|&copy;|&#169;|copyright)\s*2025", re.IGNORECASE),
        )

    def test_f04_homepage_never_exposes_legacy_gmail_in_visible_nap(self) -> None:
        for route in ("/", "/contact/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                text = normalize_typography(pb.page.locator("body").inner_text())
                self.assertTrue(
                    "(937) 802-4080" in text or "estimates@uprightfence.com" in text.lower(),
                    f"{route} missing visible Upright Fence NAP",
                )
                self.assertNotIn("uprightfencellc@gmail.com", text.lower())

    def test_f04_hero_images_have_non_empty_descriptive_alt(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            alts = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('main img')).map(img => ({
                    src: img.getAttribute('src') || '',
                    alt: (img.getAttribute('alt') || '').trim()
                }))"""
            )
            self.assertGreater(len(alts), 0)
            for item in alts:
                self.assertGreater(len(item["alt"]), 3, f"Image missing descriptive alt: {item}")
                self.assertNotRegex(item["alt"].lower(), r"\.(jpg|jpeg|png|webp)$")

    def test_f04_hero_cta_targets_resolve_without_404(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            ctas = pb.page.evaluate(
                """() => {
                    const sec = document.querySelector('main section, .hero, [class*="hero"]');
                    if (!sec) return [];
                    return Array.from(sec.querySelectorAll('a[href]')).map(a => a.getAttribute('href'));
                }"""
            )
            self.assertGreater(len(ctas), 0)
            checked_internal = 0
            for href in ctas:
                if href.startswith(("tel:", "mailto:", "http://", "https://")):
                    continue
                if href.startswith("#"):
                    checked_internal += 1
                    target_id = href[1:]
                    exists = pb.page.evaluate("(id) => Boolean(document.getElementById(id))", target_id)
                    self.assertTrue(exists, f"Hero anchor {href!r} target missing in DOM")
                else:
                    checked_internal += 1
                    full = urljoin(self.url("/"), href)
                    path = full.replace(self.base_url, "")
                    r = http_get(self.base_url, path)
                    self.assertEqual(r.status, 200, f"Hero CTA {href!r} resolved to HTTP {r.status}")
            self.assertGreaterEqual(
                checked_internal,
                1,
                f"Expected >= 1 internal hero CTA target, found only: {ctas}",
            )

    # ======================================================================
    # F05: Warranty Terms & Craftsmanship Standards (Boundaries)
    # ======================================================================

    def test_f05_zero_fabricated_lifetime_workmanship_claims(self) -> None:
        biz_text = (SITE_ROOT / "src" / "data" / "business.json").read_text(encoding="utf-8").lower()
        self.assertGreater(len(biz_text.strip()), 20)
        for phrase in ("lifetime workmanship", "unconditional lifetime"):
            self.assertNotIn(phrase, biz_text)
        for route in ("/", "/about/", "/fences/wood-cedar/", "/fences/vinyl/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            low = resp.text.lower()
            for phrase in ("lifetime workmanship", "unconditional lifetime"):
                self.assertNotIn(phrase, low, f"{route} contains fabricated claim {phrase!r}")

    def test_f05_warranty_disclaimer_rendered_on_warranty_pages(self) -> None:
        for route in ("/about/", "/fences/wood-cedar/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            low = visible_text_from_html(resp.text).lower()
            self.assertRegex(
                low,
                r"\b(written|contract|agreement|proposal)\b",
                f"{route} warranty section missing written-agreement disclaimer",
            )

    def test_f05_privacy_policy_has_continuous_section_numbering(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/privacy-policy/"))
            self.assertEqual(resp.status, 200)
            headings = pb.page.evaluate(
                "() => Array.from(document.querySelectorAll('main h2, main h3')).map(h => h.innerText.trim())"
            )
            nums: list[int] = []
            for h in headings:
                m = re.match(r"^(?:Section\s+)?(\d+)[\.\):]", h, re.IGNORECASE)
                if m:
                    nums.append(int(m.group(1)))
            if len(nums) >= 2:
                expected_seq = list(range(nums[0], nums[0] + len(nums)))
                self.assertEqual(nums, expected_seq, f"Non-continuous privacy policy sections: {nums}")
            else:
                # Even if unnumbered headings are used, ensure substantial multi-section privacy policy
                self.assertGreaterEqual(len(headings), 4, f"Thin privacy policy headings: {headings}")

    def test_f05_business_json_warranty_materials_entries_well_formed(self) -> None:
        biz = json.loads((SITE_ROOT / "src" / "data" / "business.json").read_text(encoding="utf-8"))
        mats = biz.get("warranty", {}).get("materials", [])
        self.assertIsInstance(mats, list)
        self.assertGreaterEqual(len(mats), 2)
        for item in mats:
            self.assertTrue(bool(item), "Empty material warranty entry in business.json")

    def test_f05_frost_line_never_claims_shallow_sub_24_inch_depth(self) -> None:
        for route in ("/", "/about/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            low = visible_text_from_html(resp.text).lower()
            self.assertNotRegex(low, r'\b(12|18)(?:\s*"|\s*-?\s*inch|\s+in\.?\b)\s+frost')
            self.assertRegex(low, r'\b(30|36)(?:\s*"|\s*-?\s*inch|\s+in\.?\b)')

    # ======================================================================
    # F06: Config-Driven Pricing/ft Rates & Cost Tables (Boundaries)
    # ======================================================================

    def test_f06_cost_guide_contains_zero_nan_undefined_or_dollar_zero(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/tools/dayton-fence-cost-guide/"))
            self.assertEqual(resp.status, 200)
            text = pb.page.locator("main").inner_text()
            self.assertRegex(text, r"\$[1-9]\d*", "Cost guide missing rendered dollar pricing")
            self.assertNotRegex(text, r"\bNaN\b")
            self.assertNotRegex(text, r"\bundefined\b")
            self.assertNotRegex(text, r"\$0(?:\b|[^\d])")

    def test_f06_all_services_strictly_low_less_than_high_and_min_job_1800(self) -> None:
        raw = json.loads((SITE_ROOT / "src" / "data" / "services.json").read_text(encoding="utf-8"))
        smap = extract_estimator_services_map(raw)
        self.assertEqual(len(smap), 5)
        for key, cfg in smap.items():
            self.assertGreater(float(cfg["lowPerFt"]), 0, key)
            self.assertGreater(float(cfg["highPerFt"]), float(cfg["lowPerFt"]), key)
            self.assertGreaterEqual(float(cfg.get("minJob", 0)), 1800, key)

    def test_f06_financing_disclaimer_present_when_enabled(self) -> None:
        biz = json.loads((SITE_ROOT / "src" / "data" / "business.json").read_text(encoding="utf-8"))
        fin = biz.get("financing", {})
        self.assertIsInstance(fin, dict)
        self.assertIsInstance(fin.get("enabled"), bool)
        self.assertIsInstance(fin.get("disclaimer", ""), str)
        if fin["enabled"]:
            self.assertGreater(len(str(fin.get("disclaimer", "")).strip()), 10)
        else:
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url("/tools/fence-estimator/"))
                self.assertEqual(resp.status, 200)
                monthly_el = pb.page.locator("#est-monthly")
                self.assertEqual(monthly_el.count(), 1)
                monthly_text = normalize_typography(monthly_el.inner_text())
                self.assertNotRegex(monthly_text.lower(), r"\b(nan|undefined)\b")
                if monthly_el.is_visible():
                    self.assertNotRegex(monthly_text, r"\$[0-9,]+.*(mo|month)")

    def test_f06_negative_url_feet_param_clamps_safely_no_nan(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/?feet=-50"))
            rng_text = pb.page.locator("#est-range").inner_text()
            self.assertNotIn("NaN", rng_text)
            low, high = parse_price_range(rng_text)
            self.assertGreaterEqual(low, 1800)
            self.assertGreater(high, low)
            pb.assert_no_runtime_errors(self)

    def test_f06_extreme_500_ft_commercial_calculation_remains_valid_and_bounded(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator('[data-est-material="commercial"]').click()
            pb.page.locator("#est-feet").fill("500")
            pb.page.locator("#est-feet").dispatch_event("input")
            pb.page.locator('[data-est-height="8"]').click()
            click_stepper_times(pb.page, "#est-walk-inc", 1)
            click_stepper_times(pb.page, "#est-drive-inc", 1)
            pb.page.locator("#est-tearout").check()
            rng_text = pb.page.locator("#est-range").inner_text()
            self.assertNotIn("NaN", rng_text)
            low, high = parse_price_range(rng_text)
            self.assertGreater(low, 5000)
            self.assertGreater(high, low)

    # ======================================================================
    # F07: Visual Assets Optimization & Photo Manifest (Boundaries)
    # ======================================================================

    def test_f07_no_rendered_img_has_zero_natural_width_on_key_pages(self) -> None:
        total_imgs = 0
        for route in ("/", "/residential/", "/commercial/", "/gallery/", "/about/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                audit = pb.page.evaluate(
                    """() => {
                        const imgs = Array.from(document.querySelectorAll('img'));
                        const broken = imgs
                            .filter(img => !img.complete || img.naturalWidth === 0)
                            .map(img => img.getAttribute('src'));
                        return {imgCount: imgs.length, broken};
                    }"""
                )
                total_imgs += audit["imgCount"]
                if route == "/":
                    self.assertGreaterEqual(audit["imgCount"], 1, "Expected >= 1 <img> on homepage")
                self.assertEqual(audit["broken"], [], f"Broken <img> elements on {route}: {audit['broken']}")
        self.assertGreaterEqual(total_imgs, 1, "Expected >= 1 rendered <img> across key pages")

    def test_f07_zero_duplicate_dom_ids_on_svg_heavy_pages(self) -> None:
        for route in ("/", "/gallery/", "/about/", "/service-areas/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                audit = pb.page.evaluate(
                    """() => {
                        const seen = new Map();
                        const els = Array.from(document.querySelectorAll('[id]'));
                        els.forEach(el => {
                            seen.set(el.id, (seen.get(el.id) || 0) + 1);
                        });
                        const dups = Array.from(seen.entries()).filter(([, c]) => c > 1);
                        return {idCount: els.length, dups};
                    }"""
                )
                self.assertGreaterEqual(audit["idCount"], 1, f"Expected >= 1 [id] element on {route}")
                self.assertEqual(audit["dups"], [], f"Duplicate DOM IDs on {route}: {audit['dups']}")

    def test_f07_zero_cross_svg_dangling_url_references_on_service_pages(self) -> None:
        total_svgs = 0
        for route in ("/service-areas/", "/fences/wood-cedar/", "/commercial/automatic-gates/"):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                audit = pb.page.evaluate(
                    """() => {
                        const svgs = Array.from(document.querySelectorAll('svg'));
                        const issues = [];
                        svgs.forEach((svg, idx) => {
                            const localIds = new Set(Array.from(svg.querySelectorAll('[id]')).map(e => e.id));
                            const re = /url\\(#([^)]+)\\)/g;
                            let m;
                            while ((m = re.exec(svg.innerHTML)) !== null) {
                                if (!localIds.has(m[1])) issues.push(`svg[${idx}]:#${m[1]}`);
                            }
                        });
                        return {svgCount: svgs.length, issues};
                    }"""
                )
                total_svgs += audit["svgCount"]
                if route == "/service-areas/":
                    self.assertGreaterEqual(audit["svgCount"], 1, "Expected >= 1 inline <svg> on /service-areas/")
                self.assertEqual(audit["issues"], [], f"Dangling SVG url(#...) on {route}: {audit['issues']}")
        self.assertGreaterEqual(total_svgs, 1, "Expected >= 1 inline <svg> across service pages")

    def test_f07_optimized_jpeg_variants_are_valid_and_compressed(self) -> None:
        img_dir = SITE_ROOT / "assets" / "img"
        jpgs = list(img_dir.glob("*.jpg")) + list(img_dir.glob("*.jpeg"))
        self.assertGreaterEqual(len(jpgs), 2, "Expected optimized JPEGs in assets/img/")
        for jf in jpgs:
            info = inspect_image_bytes(jf.read_bytes())
            self.assertEqual(info["format"], "JPEG", jf.name)
            self.assertLess(
                info["size_bytes"],
                250_000,
                f"Optimized JPEG {jf.name} unexpectedly large ({info['size_bytes']} bytes)",
            )

    def test_f07_inline_svgs_have_accessibility_semantics(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            audit = pb.page.evaluate(
                """() => {
                    const svgs = Array.from(document.querySelectorAll('svg'));
                    const bad = svgs.filter(svg => {
                        const ariaHidden = svg.getAttribute('aria-hidden') === 'true';
                        const roleImg = svg.getAttribute('role') === 'img';
                        const ariaLabel = Boolean(svg.getAttribute('aria-label') || svg.getAttribute('aria-labelledby'));
                        const hasTitle = Boolean(svg.querySelector('title'));
                        return !(ariaHidden || roleImg || ariaLabel || hasTitle);
                    }).length;
                    return {total: svgs.length, bad};
                }"""
            )
            self.assertGreaterEqual(audit["total"], 1, "Expected >= 1 inline <svg> on homepage")
            self.assertEqual(
                audit["bad"],
                0,
                f"Found {audit['bad']} inline <svg> elements without aria-hidden/role/title/label",
            )

    # ======================================================================
    # F08: Authentic Google Reviews & BBB Social Proof (Boundaries)
    # ======================================================================

    def test_f08_zero_testimonial_slot_placeholders_across_all_30_pages(self) -> None:
        slots = ("Testimonial Slot", "Homeowner Review Slot", "Facility Manager Slot")
        for route in CANONICAL_30_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            for s in slots:
                self.assertNotIn(s, resp.text, f"Placeholder {s!r} leaked on {route}")

    def test_f08_zero_lorem_ipsum_or_template_residue_across_all_30_pages(self) -> None:
        for route in CANONICAL_30_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            for bad in FORBIDDEN_PLACEHOLDERS:
                self.assertNotIn(bad, resp.text, f"Forbidden string {bad!r} found on {route}")

    def test_f08_reviews_json_has_zero_unverified_placeholder_entries(self) -> None:
        raw_text = (SITE_ROOT / "src" / "data" / "reviews.json").read_text(encoding="utf-8")
        raw_low = raw_text.lower()
        self.assertNotIn("testimonial slot", raw_low)
        self.assertNotIn("lorem", raw_low)
        data = json.loads(raw_text)
        verified = data.get("verifiedReviews")
        self.assertIsInstance(verified, list)
        self.assertGreaterEqual(len(verified), 1, "reviews.json must contain >= 1 verified review")
        for rev in verified:
            self.assertTrue(rev.get("verified") is True, f"Unverified review entry: {rev}")
            blob = json.dumps(rev).lower()
            self.assertNotIn("slot", blob)
            self.assertNotIn("lorem", blob)

    def test_f08_ratings_never_contradict_5_0_and_54_plus(self) -> None:
        biz = json.loads((SITE_ROOT / "src" / "data" / "business.json").read_text(encoding="utf-8"))
        ratings = biz.get("ratings", {})
        self.assertEqual(str(ratings.get("bbbRating", "")).upper(), "A+")
        self.assertGreaterEqual(float(str(ratings.get("googleScore", "0")).replace("★", "").strip()), 4.9)
        self.assertGreaterEqual(int(re.sub(r"\D", "", str(ratings.get("googleCount", "0")))), 54)

    def test_f08_external_review_links_use_https_and_safe_rel(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            audit = pb.page.evaluate(
                """() => {
                    const links = Array.from(document.querySelectorAll('a[target="_blank"]'));
                    const unsafeRel = links
                        .filter(a => !(a.getAttribute('rel') || '').toLowerCase().includes('noopener'))
                        .map(a => a.href);
                    const nonHttps = links
                        .filter(a => !(a.href || '').toLowerCase().startsWith('https://'))
                        .map(a => a.href);
                    return {total: links.length, unsafeRel, nonHttps};
                }"""
            )
            self.assertGreaterEqual(audit["total"], 1, "Expected >= 1 external target=_blank link on homepage")
            self.assertEqual(
                audit["unsafeRel"],
                [],
                f"External target=_blank links missing rel=noopener: {audit['unsafeRel']}",
            )
            self.assertEqual(
                audit["nonHttps"],
                [],
                f"External target=_blank links not using https://: {audit['nonHttps']}",
            )

    # ======================================================================
    # F09: Interactive Instant Ballpark Fence Estimator (Boundaries)
    # ======================================================================

    def test_f09_1800_minimum_job_floor_holds_at_40ft_4ft_chainlink(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator('[data-est-material="chainlink"]').click()
            pb.page.locator("#est-feet").fill("40")
            pb.page.locator("#est-feet").dispatch_event("input")
            pb.page.locator('[data-est-height="4"]').click()
            click_stepper_times(pb.page, "#est-walk-dec", 5)
            click_stepper_times(pb.page, "#est-drive-dec", 5)
            if pb.page.locator("#est-tearout").is_checked():
                pb.page.locator("#est-tearout").uncheck()
            low, high = parse_price_range(pb.page.locator("#est-range").inner_text())
            self.assertGreaterEqual(low, 1800, f"$1,800 minimum floor violated: low={low}")
            self.assertGreater(high, low)

    def test_f09_walk_gate_stepper_clamps_at_zero_never_negative(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            click_stepper_times(pb.page, "#est-walk-dec", 6)
            val = int(pb.page.locator("#est-walk-val").inner_text().strip())
            self.assertEqual(val, 0)

    def test_f09_drive_gate_stepper_clamps_at_zero_never_negative(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            click_stepper_times(pb.page, "#est-drive-dec", 6)
            val = int(pb.page.locator("#est-drive-val").inner_text().strip())
            self.assertEqual(val, 0)

    def test_f09_gate_steppers_clamp_at_upper_bound(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            click_stepper_times(pb.page, "#est-walk-inc", 15)
            click_stepper_times(pb.page, "#est-drive-inc", 15)
            walk_val = int(pb.page.locator("#est-walk-val").inner_text().strip())
            drive_val = int(pb.page.locator("#est-drive-val").inner_text().strip())
            self.assertGreaterEqual(walk_val, 2)
            self.assertLessEqual(walk_val, 10, f"Walk gate upper bound unclamped: {walk_val}")
            self.assertGreaterEqual(drive_val, 1)
            self.assertLessEqual(drive_val, 10, f"Drive gate upper bound unclamped: {drive_val}")
            low, high = parse_price_range(pb.page.locator("#est-range").inner_text())
            self.assertGreater(high, low)

    def test_f09_chainlink_zoning_warning_shows_for_chainlink_and_hides_for_cedar(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/"))
            pb.page.locator('[data-est-material="chainlink"]').click()
            warn = pb.page.locator("#est-zoning-warning")
            self.assertTrue(warn.is_visible(), "#est-zoning-warning must be visible for chainlink")
            warn_text = normalize_typography(warn.inner_text()).lower()
            self.assertRegex(warn_text, r"(beavercreek|huber heights|kettering|chain[- ]link)")

            pb.page.locator('[data-est-material="cedar"]').click()
            is_hidden_or_empty = (
                not warn.is_visible() or normalize_typography(warn.inner_text()) == ""
            )
            self.assertTrue(is_hidden_or_empty, "#est-zoning-warning should hide/clear for cedar")

    def test_f09_invalid_url_material_param_gracefully_falls_back(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/fence-estimator/?material=invalid_xyz"))
            rng_text = pb.page.locator("#est-range").inner_text()
            low, high = parse_price_range(rng_text)
            self.assertGreaterEqual(low, 1800)
            self.assertGreater(high, low)
            pb.assert_no_runtime_errors(self)

    # ======================================================================
    # F10: Interactive 11-City Permit & HOA Quick-Checker (Boundaries)
    # ======================================================================

    def test_f10_invalid_url_city_param_gracefully_falls_back_to_default(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/?city=atlantis"))
            selected = pb.page.locator('[data-permit-checker] [role="tab"][aria-selected="true"]')
            self.assertEqual(selected.count(), 1)
            self.assertGreater(len(pb.page.locator("#permit-city").inner_text().strip()), 2)
            pb.assert_no_runtime_errors(self)

    def test_f10_arrow_boundary_navigation_at_first_and_last_tab(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            tabs = pb.page.locator('[data-permit-checker] [role="tab"][data-city]')
            tabs.nth(0).focus()
            pb.page.keyboard.press("ArrowLeft")
            self.assertEqual(
                pb.page.locator('[data-permit-checker] [role="tab"][aria-selected="true"]').count(),
                1,
            )
            tabs.nth(10).click()
            tabs.nth(10).focus()
            pb.page.keyboard.press("ArrowRight")
            self.assertEqual(
                pb.page.locator('[data-permit-checker] [role="tab"][aria-selected="true"]').count(),
                1,
            )
            pb.assert_no_runtime_errors(self)

    def test_f10_rapid_switching_all_11_cities_keeps_single_aria_selected(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            for spec in CITY_11_SPECS:
                tab = pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{spec.key}"]')
                tab.click()
                selected = pb.page.locator('[data-permit-checker] [role="tab"][aria-selected="true"]')
                self.assertEqual(selected.count(), 1)
                self.assertEqual(selected.first.get_attribute("data-city"), spec.key)

    def test_f10_springboro_and_huber_heights_canonical_keys_not_legacy_huber(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            self.assertEqual(pb.page.locator('[data-city="huber-heights"]').count(), 1)
            self.assertEqual(pb.page.locator('[data-city="springboro"]').count(), 1)
            self.assertEqual(pb.page.locator('[data-city="huber"]').count(), 0)

    def test_f10_beavercreek_and_huber_heights_watchouts_warn_about_chainlink(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/tools/permit-checker/"))
            for key in ("beavercreek", "huber-heights"):
                pb.page.locator(f'[data-permit-checker] [role="tab"][data-city="{key}"]').click()
                watchout = normalize_typography(pb.page.locator("#permit-watchout").inner_text()).lower()
                self.assertRegex(
                    watchout,
                    r"chain[- ]link",
                    f"{key} watchout must warn about chain-link restrictions: {watchout!r}",
                )

    # ======================================================================
    # F11: 4-Step Process & 6-Point "Built Upright" Standard (Boundaries)
    # ======================================================================

    def test_f11_process_section_has_all_4_distinct_steps(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            body = normalize_typography(pb.page.locator("main").inner_text())
            found = sum(1 for n in ("01", "02", "03", "04") if re.search(rf"\b{n}\b", body))
            if found < 4:
                found = sum(
                    1
                    for pat in (r"\bstep\s*1\b", r"\bstep\s*2\b", r"\bstep\s*3\b", r"\bstep\s*4\b")
                    if re.search(pat, body, re.IGNORECASE)
                )
            self.assertEqual(found, 4, "Expected all 4 numbered process steps on homepage")

    def test_f11_built_upright_checklist_has_all_6_distinct_points(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/"))
            count = pb.page.evaluate(
                """() => {
                    const lists = Array.from(document.querySelectorAll('main ul, main ol'));
                    return Math.max(0, ...lists.map(l => l.querySelectorAll(':scope > li').length));
                }"""
            )
            self.assertGreaterEqual(count, 6, f"Expected a 6-point checklist on homepage, max list len={count}")

    def test_f11_spec_uf_36c_svg_has_valid_viewbox_and_non_zero_box(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/about/"))
            ok = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('main svg')).some(svg => {
                    const vb = svg.getAttribute('viewBox') || '';
                    const r = svg.getBoundingClientRect();
                    return vb.split(/\\s+/).length === 4 && r.width > 80 && r.height > 80 && /UF-36C|36/i.test(svg.textContent || '');
                })"""
            )
            self.assertTrue(ok, "SPEC UF-36C SVG on /about/ missing valid viewBox or non-zero box")

    def test_f11_about_page_has_substantive_copy_and_zero_legacy_typos(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/about/"))
            text = normalize_typography(pb.page.locator("main").inner_text())
            self.assertGreater(len(text), 600, "/about/ copy is too thin")
            self.assertNotIn("I If your project", text)

    def test_f11_residential_page_has_zero_commercial_cross_contamination(self) -> None:
        resp = http_get(self.base_url, "/residential/")
        self.assertEqual(resp.status, 200)
        self.assertIn("residential", visible_text_from_html(resp.text).lower())
        self.assertNotIn("storage facilities and commercial yards", resp.text.lower())

    # ======================================================================
    # F12: Filterable Project Portfolio Gallery & Lightbox (Boundaries)
    # ======================================================================

    def test_f12_filtering_hides_all_non_matching_cards(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/gallery/"))
            self.assertEqual(resp.status, 200)
            pb.page.locator('[data-gallery] [data-filter="vinyl"]').click()
            audit = pb.page.evaluate(
                """() => {
                    const cards = Array.from(document.querySelectorAll('[data-project-cat]'));
                    const isVis = el => getComputedStyle(el).display !== 'none' && !el.hidden;
                    const vinylVisible = cards.filter(el => el.getAttribute('data-project-cat') === 'vinyl' && isVis(el)).length;
                    const nonVinylVisible = cards.filter(el => el.getAttribute('data-project-cat') !== 'vinyl' && isVis(el)).length;
                    return {total: cards.length, vinylVisible, nonVinylVisible};
                }"""
            )
            self.assertGreaterEqual(audit["total"], 2)
            self.assertGreaterEqual(audit["vinylVisible"], 1)
            self.assertEqual(audit["nonVinylVisible"], 0)

    def test_f12_switching_back_to_all_restores_full_card_count(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/gallery/"))
            self.assertEqual(resp.status, 200)
            initial = pb.page.locator("[data-project-cat]").count()
            self.assertGreaterEqual(initial, 5)
            pb.page.locator('[data-gallery] [data-filter="wood"]').click()
            wood_visible = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('[data-project-cat]'))
                    .filter(el => getComputedStyle(el).display !== 'none' && !el.hidden).length"""
            )
            self.assertGreater(wood_visible, 0)
            self.assertLess(wood_visible, initial)
            pb.page.locator('[data-gallery] [data-filter="all"]').click()
            visible_after = pb.page.evaluate(
                """() => Array.from(document.querySelectorAll('[data-project-cat]'))
                    .filter(el => getComputedStyle(el).display !== 'none' && !el.hidden).length"""
            )
            self.assertEqual(visible_after, initial)
            self.assertRegex(pb.page.locator("#gallery-count").inner_text(), rf"\b{initial}\b")

    def test_f12_escape_closes_lightbox_and_restores_focus_to_trigger(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            trigger = first_gallery_trigger(pb.page)
            trigger.focus()
            trigger.click()
            self.assertTrue(pb.page.locator("#project-lightbox").is_visible())
            pb.page.keyboard.press("Escape")
            self.assertFalse(pb.page.locator("#project-lightbox").is_visible())
            focus_restored = pb.page.evaluate(
                """() => {
                    const active = document.activeElement;
                    return Boolean(active && active !== document.body && active.closest('[data-project-cat]'));
                }"""
            )
            self.assertTrue(focus_restored, "Closing lightbox with Escape must restore focus to triggering project")

    def test_f12_close_button_closes_lightbox_cleanly(self) -> None:
        with self.runtime.new_page() as pb:
            pb.goto(self.url("/gallery/"))
            first_gallery_trigger(pb.page).click()
            lb = pb.page.locator("#project-lightbox")
            self.assertTrue(lb.is_visible())
            close_btn = lightbox_close_button(pb.page)
            close_btn.click()
            self.assertFalse(lb.is_visible())

    def test_f12_gallery_count_matches_visible_cards_for_every_filter(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/gallery/"))
            self.assertEqual(resp.status, 200)
            for flt in ("all",) + GALLERY_5_CATEGORIES:
                pb.page.locator(f'[data-gallery] [data-filter="{flt}"]').click()
                visible = pb.page.evaluate(
                    """() => Array.from(document.querySelectorAll('[data-project-cat]'))
                        .filter(el => getComputedStyle(el).display !== 'none' && !el.hidden).length"""
                )
                self.assertGreaterEqual(visible, 1, f"Filter {flt!r} displayed 0 cards")
                count_txt = pb.page.locator("#gallery-count").inner_text()
                nums = re.findall(r"\d+", count_txt)
                self.assertTrue(nums, f"#gallery-count missing number for {flt}: {count_txt!r}")
                self.assertEqual(int(nums[0]), visible, f"Count mismatch for filter {flt}")

    # ======================================================================
    # F13: Dedicated Material & Commercial Subpages (Boundaries)
    # ======================================================================

    def test_f13_invalid_material_route_returns_404(self) -> None:
        resp = http_get(self.base_url, "/fences/bamboo/")
        self.assertEqual(resp.status, 404)

    def test_f13_aluminum_pool_page_addresses_pool_code_safety(self) -> None:
        resp = http_get(self.base_url, "/fences/aluminum-pool/")
        self.assertEqual(resp.status, 200)
        low = visible_text_from_html(resp.text).lower()
        self.assertIn("pool", low)
        self.assertRegex(low, r"\b(self-closing|latch|code|safety)\b")

    def test_f13_automatic_gates_page_addresses_access_control_and_operators(self) -> None:
        resp = http_get(self.base_url, "/commercial/automatic-gates/")
        self.assertEqual(resp.status, 200)
        low = visible_text_from_html(resp.text).lower()
        self.assertRegex(low, r"\b(operator|operators|access control|keypad|cantilever|slide|sliding|swing)\b")

    def test_f13_commercial_pages_include_commercial_mode_quote_cta(self) -> None:
        for route in COMMERCIAL_3_SERVICE_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200)
            self.assertTrue(
                ("mode=commercial" in resp.text) or ('data-open-quote-mode="commercial"' in resp.text),
                f"{route} missing commercial mode quote CTA",
            )

    def test_f13_residential_material_pages_have_distinct_titles_and_h1s(self) -> None:
        titles: set[str] = set()
        h1s: set[str] = set()
        for route in RESIDENTIAL_4_MATERIAL_ROUTES:
            with self.runtime.new_page() as pb:
                pb.goto(self.url(route))
                titles.add(pb.page.title().strip())
                h1s.add(normalize_typography(pb.page.locator("h1").first.inner_text()))
        self.assertEqual(len(titles), 4)
        self.assertEqual(len(h1s), 4)

    # ======================================================================
    # F14: Top Dayton Suburb SEO Pages & Coverage Map (Boundaries)
    # ======================================================================

    def test_f14_invalid_westland_mi_city_route_returns_404(self) -> None:
        resp = http_get(self.base_url, "/service-areas/westland-mi/")
        self.assertEqual(resp.status, 404)

    def test_f14_all_11_city_pages_have_unique_titles_and_h1s(self) -> None:
        titles: set[str] = set()
        h1s: set[str] = set()
        for spec in CITY_11_SPECS:
            resp = http_get(self.base_url, spec.route)
            self.assertEqual(resp.status, 200)
            m_t = re.search(r"<title>(.*?)</title>", resp.text, re.IGNORECASE | re.DOTALL)
            m_h = re.search(r"<h1[^>]*>(.*?)</h1>", resp.text, re.IGNORECASE | re.DOTALL)
            self.assertIsNotNone(m_t, spec.route)
            self.assertIsNotNone(m_h, spec.route)
            titles.add(normalize_typography(re.sub(r"<[^>]+>", "", m_t.group(1))))
            h1s.add(normalize_typography(re.sub(r"<[^>]+>", "", m_h.group(1))))
        self.assertEqual(len(titles), 11, "Duplicate city page <title> detected")
        self.assertEqual(len(h1s), 11, "Duplicate city page <h1> detected")

    def test_f14_centerville_page_mentions_7_foot_privacy_allowance(self) -> None:
        resp = http_get(self.base_url, "/service-areas/centerville-oh/")
        self.assertEqual(resp.status, 200)
        self.assertRegex(visible_text_from_html(resp.text).lower(), r"\b7\s*(?:'|ft\.?\b|foot\b)")

    def test_f14_bellbrook_and_oakwood_pages_mention_local_nuances(self) -> None:
        bell_resp = http_get(self.base_url, "/service-areas/bellbrook-oh/")
        self.assertEqual(bell_resp.status, 200)
        bell = visible_text_from_html(bell_resp.text).lower()
        self.assertRegex(bell, r"\b(slope|sloped|terrain|rolling|clay|rack|racked|racking)\b")
        oak_resp = http_get(self.base_url, "/service-areas/oakwood-oh/")
        self.assertEqual(oak_resp.status, 200)
        oak = visible_text_from_html(oak_resp.text).lower()
        self.assertRegex(oak, r"\b(tree|trees|root|roots|architectural|front[- ]yard|historic)\b")

    def test_f14_city_pages_link_to_nearby_service_areas(self) -> None:
        for spec in CITY_11_SPECS[:5]:
            resp = http_get(self.base_url, spec.route)
            self.assertEqual(resp.status, 200, spec.route)
            other_slugs = [
                c.slug for c in CITY_11_SPECS if c.slug != spec.slug and f"service-areas/{c.slug}/" in resp.text
            ]
            self.assertGreaterEqual(
                len(other_slugs),
                1,
                f"{spec.route} should cross-link to nearby Miami Valley city pages",
            )

    # ======================================================================
    # F15: Live Backend & CRM Lead Capture Pipeline (Boundaries & Security)
    # ======================================================================

    def test_f15_honeypot_non_empty_returns_uf_ignored_with_zero_crm_calls(self) -> None:
        resp = http_post_json(
            self.base_url,
            "/api/quote",
            valid_lead_payload(website="https://spam-bot.example"),
        )
        self.assertEqual(resp.status, 200)
        self.assertTrue(resp.json_data["ok"])
        self.assertEqual(resp.json_data["leadId"], "UF-IGNORED")
        self.assertTrue(resp.json_data.get("accepted"))
        self.assertEqual(
            len(self.runtime.mock_crm.get_requests()),
            0,
            "Honeypot submission must trigger ZERO upstream CRM requests",
        )

    def test_f15_missing_required_fields_returns_400_validation_error(self) -> None:
        resp = http_post_json(
            self.base_url,
            "/api/quote",
            {"leadType": "residential", "name": "", "phone": "", "email": "", "city": "", "material": ""},
        )
        self.assertEqual(resp.status, 400)
        self.assertFalse(resp.json_data["ok"])
        self.assertEqual(resp.json_data["code"], "VALIDATION_ERROR")
        self.assertIsInstance(resp.json_data.get("errors"), dict)
        for field in ("name", "phone", "email", "city", "material"):
            self.assertIn(field, resp.json_data["errors"])
        self.assertEqual(len(self.runtime.mock_crm.get_requests()), 0)

    def test_f15_short_phone_and_invalid_email_return_400_validation_error(self) -> None:
        resp = http_post_json(
            self.base_url,
            "/api/quote",
            valid_lead_payload(phone="12345", email="not-an-email"),
        )
        self.assertEqual(resp.status, 400)
        self.assertFalse(resp.json_data["ok"])
        self.assertEqual(resp.json_data["code"], "VALIDATION_ERROR")
        errs = resp.json_data.get("errors", {})
        self.assertIn("phone", errs)
        self.assertIn("email", errs)
        self.assertEqual(len(self.runtime.mock_crm.get_requests()), 0)

    def test_f15_malformed_json_and_invalid_material_return_400(self) -> None:
        bad_json = http_post_raw(self.base_url, "/api/quote", b"{not valid json")
        self.assertEqual(bad_json.status, 400)
        self.assertIsInstance(bad_json.json_data, dict)
        self.assertFalse(bad_json.json_data["ok"])

        bad_mat = http_post_json(
            self.base_url,
            "/api/quote",
            valid_lead_payload(material="bamboo"),
        )
        self.assertEqual(bad_mat.status, 400)
        self.assertEqual(bad_mat.json_data["code"], "VALIDATION_ERROR")
        self.assertIn("material", bad_mat.json_data.get("errors", {}))
        self.assertEqual(len(self.runtime.mock_crm.get_requests()), 0)

    def test_f15_unconfigured_server_returns_503_not_configured_with_fallback_nap(self) -> None:
        with self.runtime.temp_server({}) as srv:
            health = http_get(srv.base_url, "/api/health")
            self.assertEqual(health.status, 200)
            self.assertEqual(health.json_data["configuredProviders"], [])

            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(resp.status, 503)
            self.assertFalse(resp.json_data["ok"])
            self.assertEqual(resp.json_data["code"], "NOT_CONFIGURED")
            fb = resp.json_data.get("fallback", {})
            self.assertEqual(fb.get("phone"), "(937) 802-4080")
            self.assertEqual(fb.get("email"), "estimates@uprightfence.com")

    def test_f15_all_providers_failing_returns_502_upstream_error(self) -> None:
        self.runtime.mock_crm.set_mode("resend", status=500)
        env = self.runtime.mock_crm.env_vars(["resend"])
        with self.runtime.temp_server(env) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(resp.status, 502)
            self.assertFalse(resp.json_data["ok"])
            self.assertEqual(resp.json_data["code"], "UPSTREAM_ERROR")
            self.assertIsInstance(resp.json_data.get("providers"), list)
            self.assertFalse(resp.json_data["providers"][0]["ok"])

    def test_f15_partial_fanout_promise_allsettled_returns_200_when_one_succeeds(self) -> None:
        self.runtime.mock_crm.set_mode("formspree", status=500)
        env = self.runtime.mock_crm.env_vars(["formspree", "resend"])
        with self.runtime.temp_server(env) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(resp.status, 200, resp.text)
            self.assertTrue(resp.json_data["ok"])
            pmap = {p["provider"]: p for p in resp.json_data["providers"]}
            self.assertFalse(pmap["formspree"]["ok"])
            self.assertTrue(pmap["resend"]["ok"])

    def test_f15_jobber_graphql_errors_and_user_errors_treated_as_failure(self) -> None:
        env = self.runtime.mock_crm.env_vars(["jobber"], jobber_mode="graphql")
        with self.runtime.temp_server(env) as srv:
            # 1) Top-level GraphQL `errors` with HTTP 200
            self.runtime.mock_crm.set_mode(
                "jobber",
                graphql_errors=[{"message": "Synthetic Jobber GraphQL top-level error"}],
            )
            r1 = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(r1.status, 502, f"Expected 502 on GraphQL errors, got {r1.status}: {r1.text}")
            self.assertEqual(r1.json_data["code"], "UPSTREAM_ERROR")

            # 2) Mutation `userErrors` with HTTP 200
            self.runtime.mock_crm.clear()
            self.runtime.mock_crm.set_mode(
                "jobber",
                user_errors={"clientCreate": [{"message": "Invalid phone", "path": ["input"]}]},
            )
            r2 = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(r2.status, 502, f"Expected 502 on Jobber userErrors, got {r2.status}: {r2.text}")
            self.assertEqual(r2.json_data["code"], "UPSTREAM_ERROR")

    def test_f15_housecallpro_mid_sequence_leads_failure_and_zero_v1_calls(self) -> None:
        self.runtime.mock_crm.set_mode("housecallpro", status=500, fail_on_path="/leads")
        env = self.runtime.mock_crm.env_vars(["housecallpro"], hcp_mode="rest")
        with self.runtime.temp_server(env) as srv:
            resp = http_post_json(srv.base_url, "/api/quote", valid_lead_payload())
            self.assertEqual(resp.status, 502, resp.text)
            reqs = self.runtime.mock_crm.get_requests("housecallpro")
            paths = [r.path for r in reqs]
            self.assertIn("/customers", paths)
            self.assertIn("/leads", paths)
            self.assertFalse(any(p.startswith("/v1") for p in paths))

    def test_f15_raw_socket_path_traversal_probes_rejected_without_leak(self) -> None:
        srv = self.runtime.primary_server
        probes = (
            "/../package.json",
            "/%2e%2e/package.json",
            "/../../etc/passwd",
            "/%2e%2e/%2e%2e/etc/passwd",
            "/assets/../../package.json",
        )
        for probe in probes:
            resp = raw_http_get(srv.host, srv.port, probe)
            self.assertIn(
                resp.status,
                (400, 403, 404),
                f"Traversal probe {probe!r} returned unexpected HTTP {resp.status}",
            )
            self.assertNotIn('"scripts"', resp.text, f"Traversal {probe!r} leaked package.json")
            self.assertNotIn("root:x:0:0", resp.text, f"Traversal {probe!r} leaked /etc/passwd")

    # ======================================================================
    # F16: GitHub Repository, CI/CD & One-Click Deploy (Boundaries)
    # ======================================================================

    def test_f16_env_example_contains_zero_real_secrets_or_live_keys(self) -> None:
        env_text = (SITE_ROOT / ".env.example").read_text(encoding="utf-8")
        self.assertGreater(len(env_text.strip()), 20)
        self.assertNotRegex(env_text, r"re_[a-zA-Z0-9]{20,}")
        self.assertNotRegex(env_text, r"sk_live_[a-zA-Z0-9]{12,}")
        self.assertNotRegex(env_text, r"ghp_[a-zA-Z0-9]{20,}")

    def test_f16_vercel_json_does_not_expose_env_or_secrets(self) -> None:
        raw = (SITE_ROOT / "vercel.json").read_text(encoding="utf-8")
        parsed = json.loads(raw)
        self.assertIsInstance(parsed, dict)
        self.assertGreater(len(parsed), 0)
        self.assertNotIn("RESEND_API_KEY", raw)
        self.assertNotIn("JOBBER_ACCESS_TOKEN", raw)
        self.assertNotIn("HCP_API_KEY", raw)

    def test_f16_netlify_toml_references_existing_functions_directory(self) -> None:
        toml_text = (SITE_ROOT / "netlify.toml").read_text(encoding="utf-8")
        self.assertIn("netlify/functions", toml_text)
        self.assertTrue((SITE_ROOT / "netlify" / "functions" / "quote.js").is_file())

    def test_f16_ci_workflow_does_not_skip_verify_or_test(self) -> None:
        ci_text = (SITE_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        self.assertIn("npm test", ci_text)
        self.assertIn("npm run verify", ci_text)
        self.assertNotIn("continue-on-error: true", ci_text)
        self.assertNotIn("npm test || true", ci_text)
        self.assertNotIn("npm run verify || true", ci_text)

    def test_f16_customization_md_references_actual_src_data_files(self) -> None:
        cust = (SITE_ROOT / "CUSTOMIZATION.md").read_text(encoding="utf-8")
        for fname in ("business.json", "services.json", "projects.json", "reviews.json"):
            self.assertIn(fname, cust, f"CUSTOMIZATION.md missing reference to {fname}")

    # ======================================================================
    # F17: Local SEO, Brand Disambiguation, Schema & Sitemap (Boundaries)
    # ======================================================================

    def test_f17_sitemap_has_zero_hash_fragments_and_excludes_404(self) -> None:
        resp = http_get(self.base_url, "/sitemap.xml")
        self.assertEqual(resp.status, 200)
        self.assertNotIn("#", resp.text)
        self.assertNotIn("404.html", resp.text)
        root = ET.fromstring(resp.text)
        locs = [el.text.strip() for el in root.iter() if el.tag.endswith("loc") and el.text]
        self.assertEqual(len(locs), len(set(locs)), "Duplicate URLs in sitemap.xml")

    def test_f17_404_page_excluded_from_sitemap_and_non_indexable(self) -> None:
        sm_resp = http_get(self.base_url, "/sitemap.xml")
        self.assertEqual(sm_resp.status, 200)
        self.assertIn("<urlset", sm_resp.text)
        self.assertNotIn("404.html", sm_resp.text)
        p404_resp = http_get(self.base_url, "/404.html")
        self.assertEqual(p404_resp.status, 200)
        self.assertIn("noindex", p404_resp.text.lower(), "404.html should declare meta robots noindex")

    def test_f17_zero_json_ld_parse_errors_across_all_30_pages(self) -> None:
        for route in CANONICAL_30_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            nodes = extract_json_ld(resp.text)
            self.assertGreaterEqual(len(nodes), 1, f"{route} missing JSON-LD structured data")

    def test_f17_json_ld_postal_address_never_lists_westland_mi(self) -> None:
        total_biz = 0
        for route in ("/", "/about/", "/contact/"):
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            nodes = extract_json_ld(resp.text)
            biz_nodes = json_ld_nodes_of_type(nodes, "HomeAndConstructionBusiness")
            if route == "/":
                self.assertGreaterEqual(
                    len(biz_nodes),
                    1,
                    "Homepage missing HomeAndConstructionBusiness JSON-LD",
                )
            total_biz += len(biz_nodes)
            for biz in biz_nodes:
                addr = biz.get("address", {})
                self.assertEqual(str(addr.get("addressLocality", "")), "Dayton")
                self.assertEqual(str(addr.get("addressRegion", "")).upper(), "OH")
                self.assertNotEqual(str(addr.get("addressLocality", "")).lower(), "westland")
                self.assertNotEqual(str(addr.get("addressRegion", "")).upper(), "MI")
        self.assertGreaterEqual(total_biz, 1, "Expected >= 1 HomeAndConstructionBusiness JSON-LD block")

    def test_f17_canonical_urls_never_point_to_localhost_or_127_0_0_1(self) -> None:
        for route in CANONICAL_30_ROUTES:
            resp = http_get(self.base_url, route)
            self.assertEqual(resp.status, 200, route)
            m = re.search(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)["\']', resp.text, re.IGNORECASE)
            if m is None:
                m = re.search(r'<link[^>]+href=["\']([^"\']+)["\'][^>]+rel=["\']canonical["\']', resp.text, re.IGNORECASE)
            self.assertIsNotNone(m, f"{route} missing <link rel='canonical'>")
            href = m.group(1)
            self.assertTrue(href.startswith(SITE_ORIGIN), f"{route} canonical not production origin: {href}")
            self.assertNotIn("localhost", href)
            self.assertNotIn("127.0.0.1", href)

    # ======================================================================
    # F18: Accessibility & Performance (Boundaries & Negative)
    # ======================================================================

    def test_f18_zero_console_errors_on_tools_gallery_contact_and_404(self) -> None:
        for route in (
            "/tools/fence-estimator/",
            "/tools/permit-checker/",
            "/gallery/",
            "/contact/",
            "/404.html",
        ):
            with self.runtime.new_page(ignore_http_error_console=(route == "/404.html")) as pb:
                if route == "/404.html":
                    resp = pb.goto(self.url(route), expected_status=(200, 404))
                    self.assertIn(resp.status, (200, 404), route)
                    self.assertGreater(len(pb.page.locator("body").inner_text().strip()), 20)
                else:
                    resp = pb.goto(self.url(route))
                    self.assertEqual(resp.status, 200, route)
                pb.assert_no_runtime_errors(self)

    def test_f18_empty_quote_form_submission_handled_without_crash_or_crm_call(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/contact/"))
            self.assertEqual(resp.status, 200)
            pb.page.locator('#quote-form button[type="submit"], #quote-form input[type="submit"]').first.click()
            pb.page.wait_for_timeout(300)
            self.assertFalse(pb.page.locator("#quote-success").is_visible())
            self.assertEqual(len(self.runtime.mock_crm.get_requests()), 0)
            pb.assert_no_runtime_errors(self)

    def test_f18_honeypot_input_in_dom_has_tabindex_minus_1_and_autocomplete_off(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/contact/"))
            self.assertEqual(resp.status, 200)
            hp = pb.page.locator('#quote-form input[name="website"]')
            self.assertEqual(hp.count(), 1)
            self.assertEqual(hp.get_attribute("tabindex"), "-1")
            self.assertEqual(hp.get_attribute("autocomplete"), "off")
            self.assertFalse(hp.is_disabled())

    def test_f18_keyboard_tab_reaches_skip_link_and_interactive_controls(self) -> None:
        with self.runtime.new_page() as pb:
            resp = pb.goto(self.url("/"))
            self.assertEqual(resp.status, 200)
            skip_stop = None
            for _ in range(2):
                pb.page.keyboard.press("Tab")
                active = pb.page.evaluate(
                    """() => {
                        const el = document.activeElement;
                        if (!el) return null;
                        const href = el.getAttribute('href') || '';
                        let validTarget = false;
                        if (href.startsWith('#main')) {
                            const target = document.getElementById(href.slice(1));
                            validTarget = Boolean(target && (target.tagName === 'MAIN' || target.closest('main')));
                        }
                        return {
                            tag: el.tagName,
                            href,
                            id: el.id || '',
                            text: (el.innerText || el.textContent || '').trim(),
                            validTarget,
                        };
                    }"""
                )
                if active and active["tag"] == "A" and active["href"].startswith("#main"):
                    skip_stop = active
                    break
            self.assertIsNotNone(
                skip_stop,
                "Pressing Tab (within 2 presses) must focus a skip link (<a href='#main...'>)",
            )
            self.assertTrue(
                skip_stop["validTarget"],
                f"Focused skip link target missing from <main>: {skip_stop}",
            )

            pb.page.keyboard.press("Tab")
            next_stop = pb.page.evaluate(
                """() => {
                    const el = document.activeElement;
                    if (!el) return null;
                    return {
                        tag: el.tagName,
                        href: el.getAttribute('href') || '',
                        id: el.id || '',
                        text: (el.innerText || el.textContent || '').trim(),
                    };
                }"""
            )
            self.assertIsNotNone(next_stop)
            self.assertIn(
                next_stop["tag"],
                ("A", "BUTTON", "INPUT", "SELECT"),
                f"Next Tab did not focus an interactive control: {next_stop}",
            )
            self.assertNotEqual(
                (next_stop["tag"], next_stop["href"], next_stop["id"], next_stop["text"]),
                (skip_stop["tag"], skip_stop["href"], skip_stop["id"], skip_stop["text"]),
                "Subsequent Tab must advance focus to a distinct interactive element",
            )

    def test_f18_zero_nan_or_undefined_in_visible_text_on_key_pages(self) -> None:
        for route in (
            "/",
            "/tools/fence-estimator/",
            "/tools/permit-checker/",
            "/tools/dayton-fence-cost-guide/",
            "/gallery/",
            "/contact/",
        ):
            with self.runtime.new_page() as pb:
                resp = pb.goto(self.url(route))
                self.assertEqual(resp.status, 200, route)
                visible = pb.page.locator("body").inner_text()
                self.assertGreater(len(visible.strip()), 50, f"Unexpectedly empty body text on {route}")
                self.assertNotRegex(visible, r"\bNaN\b", f"Visible NaN on {route}")
                self.assertNotRegex(visible, r"\bundefined\b", f"Visible undefined on {route}")
