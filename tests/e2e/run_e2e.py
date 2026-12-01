#!/usr/bin/env python3
"""Opaque-Box E2E Test Runner & Harness Self-Test CLI for uprightfence.com.

Usage:
    python3 tests/e2e/run_e2e.py                  # Run Tiers 1-4 (--all)
    python3 tests/e2e/run_e2e.py --tier 1 -v      # Run Tier 1 only
    python3 tests/e2e/run_e2e.py --tier 1 --tier 2
    python3 tests/e2e/run_e2e.py --self-test -v   # Self-verify harness & counts
"""

from __future__ import annotations

import argparse
import importlib
import importlib.metadata
import io
import json
import re
import sys
import threading
import time
import unittest
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

# Ensure tests/e2e/ is importable regardless of caller CWD
E2E_DIR = Path(__file__).resolve().parent
if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from PIL import Image

from e2e_support import (
    http_post_json,
    inspect_image_bytes,
    raw_http_get,
    shutdown_runtime,
)
from mock_crm_servers import JOBBER_REQUIRED_VERSION, MockCrmCluster


TIER_MODULES: dict[int, tuple[str, str]] = {
    1: ("test_tier1_features", "Tier 1: Feature Coverage (F01-F18)"),
    2: ("test_tier2_boundaries", "Tier 2: Boundary, Edge & Negative (F01-F18)"),
    3: ("test_tier3_combinations", "Tier 3: Cross-Feature Pairwise Combinations"),
    4: ("test_tier4_scenarios", "Tier 4: Real-World End-User Workloads (J1-J9)"),
}

TIER_MIN_THRESHOLDS: dict[int, int] = {
    1: 90,
    2: 90,
    3: 18,
    4: 9,
}

FEATURE_PREFIX_RE = re.compile(r"^test_f(\d{2})_")
ALL_18_FEATURES = tuple(f"F{i:02d}" for i in range(1, 19))


def _iter_test_methods(suite: unittest.TestSuite) -> list[str]:
    names: list[str] = []
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            names.extend(_iter_test_methods(item))
        else:
            names.append(getattr(item, "_testMethodName", str(item)))
    return names


def _self_test_mock_crm_cluster(verbose: bool) -> None:
    """Verify live localhost HTTP protocols and fault injection for all 5 mock CRM servers."""
    with MockCrmCluster() as mocks:
        # 1. Formspree
        fs_ok = http_post_json(
            mocks.formspree_base_url,
            f"/f/{mocks.formspree_form_id}",
            {"name": "Self Test", "email": "self@example.com"},
            headers={"Accept": "application/json"},
        )
        assert fs_ok.status == 200 and fs_ok.json_data["ok"] is True, fs_ok

        fs_bad_hdr = http_post_json(
            mocks.formspree_base_url,
            f"/f/{mocks.formspree_form_id}",
            {"name": "No Accept"},
            headers={"Accept": "text/plain"},
        )
        assert fs_bad_hdr.status == 400, fs_bad_hdr

        mocks.set_mode("formspree", status=500)
        fs_err = http_post_json(
            mocks.formspree_base_url,
            f"/f/{mocks.formspree_form_id}",
            {"name": "Injected 500"},
        )
        assert fs_err.status == 500, fs_err

        # 2. Resend
        re_ok = http_post_json(
            mocks.resend_base_url,
            "/emails",
            {
                "from": mocks.resend_from_email,
                "to": [mocks.resend_to_email],
                "subject": "New Fence Lead",
                "text": "Lead body",
            },
            headers={"Authorization": f"Bearer {mocks.resend_api_key}"},
        )
        assert re_ok.status == 200 and re_ok.json_data["id"].startswith("re_mock_"), re_ok

        re_unauth = http_post_json(
            mocks.resend_base_url,
            "/emails",
            {"from": "a@b.c", "to": "d@e.f", "subject": "x", "text": "y"},
            headers={"Authorization": "Bearer wrong_key"},
        )
        assert re_unauth.status == 401, re_unauth

        # 3. Jobber GraphQL + Version header + GraphQL errors + userErrors + Webhook
        jb_headers = {
            "Authorization": f"Bearer {mocks.jobber_access_token}",
            "X-JOBBER-GRAPHQL-VERSION": JOBBER_REQUIRED_VERSION,
        }
        jb_client = http_post_json(
            mocks.jobber_base_url,
            "/api/graphql",
            {"query": "mutation { clientCreate(input: {}) { client { id } userErrors { message } } }"},
            headers=jb_headers,
        )
        assert jb_client.status == 200
        assert jb_client.json_data["data"]["clientCreate"]["client"]["id"].startswith("gid://jobber/Client/")

        jb_req = http_post_json(
            mocks.jobber_base_url,
            "/api/graphql",
            {"query": "mutation { requestCreate(input: {}) { request { id } userErrors { message } } }"},
            headers=jb_headers,
        )
        assert jb_req.status == 200
        assert jb_req.json_data["data"]["requestCreate"]["request"]["id"].startswith("gid://jobber/Request/")

        jb_no_ver = http_post_json(
            mocks.jobber_base_url,
            "/api/graphql",
            {"query": "mutation { clientCreate(input: {}) { client { id } } }"},
            headers={"Authorization": f"Bearer {mocks.jobber_access_token}"},
        )
        assert jb_no_ver.status == 400, jb_no_ver

        mocks.set_mode("jobber", graphql_errors=[{"message": "Injected top-level GQL error"}])
        jb_gql_err = http_post_json(
            mocks.jobber_base_url,
            "/api/graphql",
            {"query": "mutation { clientCreate(input: {}) { client { id } } }"},
            headers=jb_headers,
        )
        assert jb_gql_err.status == 200 and jb_gql_err.json_data["errors"], jb_gql_err

        mocks.set_mode(
            "jobber",
            user_errors={"requestCreate": [{"message": "Bad request input", "path": ["input"]}]},
        )
        jb_uerr = http_post_json(
            mocks.jobber_base_url,
            "/api/graphql",
            {"query": "mutation { requestCreate(input: {}) { request { id } userErrors { message } } }"},
            headers=jb_headers,
        )
        assert jb_uerr.status == 200 and jb_uerr.json_data["data"]["requestCreate"]["userErrors"], jb_uerr

        mocks.set_mode("jobber", status=200)
        jb_wh = http_post_json(mocks.jobber_base_url, "/jobber-webhook", {"leadId": "UF-TEST"})
        assert jb_wh.status == 200 and jb_wh.json_data["provider"] == "jobber-webhook", jb_wh

        # 4. Housecall Pro REST + Token auth + /v1 404 + fail_on_path + Webhook
        hcp_headers = {"Authorization": f"Token {mocks.hcp_api_key}"}
        hcp_cus = http_post_json(mocks.hcp_base_url, "/customers", {"first_name": "Test"}, headers=hcp_headers)
        assert hcp_cus.status == 201 and hcp_cus.json_data["id"].startswith("cus_mock_"), hcp_cus

        hcp_lead = http_post_json(mocks.hcp_base_url, "/leads", {"customer_id": "cus_mock_0001"}, headers=hcp_headers)
        assert hcp_lead.status == 201 and hcp_lead.json_data["id"].startswith("lead_mock_"), hcp_lead

        hcp_bearer = http_post_json(
            mocks.hcp_base_url,
            "/customers",
            {"first_name": "BadAuth"},
            headers={"Authorization": f"Bearer {mocks.hcp_api_key}"},
        )
        assert hcp_bearer.status == 401, hcp_bearer

        hcp_v1 = http_post_json(mocks.hcp_base_url, "/v1/customers", {"first_name": "V1"}, headers=hcp_headers)
        assert hcp_v1.status == 404, hcp_v1
        assert any(r.path == "/v1/customers" and r.response_status == 404 for r in mocks.get_requests("housecallpro"))

        mocks.set_mode("housecallpro", status=500, fail_on_path="/leads")
        assert http_post_json(mocks.hcp_base_url, "/customers", {"first_name": "Ok"}, headers=hcp_headers).status == 201
        assert http_post_json(mocks.hcp_base_url, "/leads", {"customer_id": "c"}, headers=hcp_headers).status == 500

        mocks.set_mode("housecallpro", status=200)
        hcp_wh = http_post_json(mocks.hcp_base_url, "/hcp-webhook", {"leadId": "UF-TEST"})
        assert hcp_wh.status == 200 and hcp_wh.json_data["provider"] == "hcp-webhook", hcp_wh

        # 5. Generic Webhook + X-Webhook-Secret
        wh_ok = http_post_json(
            mocks.base_url("webhook"),
            "/webhook",
            {"leadId": "UF-TEST"},
            headers={"X-Webhook-Secret": str(mocks.webhook_secret)},
        )
        assert wh_ok.status == 200 and wh_ok.json_data["received"] is True, wh_ok

        wh_bad = http_post_json(
            mocks.base_url("webhook"),
            "/webhook",
            {"leadId": "UF-TEST"},
            headers={"X-Webhook-Secret": "wrong-secret"},
        )
        assert wh_bad.status == 401, wh_bad

        # 6. Verify clear() resets requests and fault modes
        assert len(mocks.get_requests()) >= 14
        mocks.clear()
        assert len(mocks.get_requests()) == 0
        fs_reset = http_post_json(
            mocks.formspree_base_url,
            f"/f/{mocks.formspree_form_id}",
            {"name": "After Clear"},
        )
        assert fs_reset.status == 200

    if verbose:
        print("  [PASS] MockCrmCluster: all 5 CRM providers, protocol checks, fault modes, and clear()")


def _self_test_raw_http_get(verbose: bool) -> None:
    """Verify raw_http_get preserves /../ and /%2e%2e/ verbatim on the wire."""
    observed_paths: list[str] = []

    class _EchoHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_GET(self) -> None:  # noqa: N802
            observed_paths.append(self.path)
            payload = json.dumps({"raw_path": self.path}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(payload)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), _EchoHandler)
    th = threading.Thread(target=srv.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    th.start()
    try:
        host, port = srv.server_address[:2]
        for probe in ("/../package.json", "/%2e%2e/package.json"):
            resp = raw_http_get(host, port, probe)
            assert resp.status == 200 and resp.json_data["raw_path"] == probe, (probe, resp)
        assert observed_paths == ["/../package.json", "/%2e%2e/package.json"], observed_paths
    finally:
        srv.shutdown()
        srv.server_close()
        th.join(timeout=2.0)

    if verbose:
        print("  [PASS] raw_http_get: verbatim wire preservation for /../package.json and /%2e%2e/package.json")


def _self_test_pillow_image_inspector(verbose: bool) -> None:
    """Verify inspect_image_bytes on Pillow-generated WebP and 1200x630 JPEG bytes."""
    buf_webp = io.BytesIO()
    Image.new("RGB", (640, 360), color=(42, 67, 54)).save(buf_webp, format="WEBP", quality=80)
    webp_info = inspect_image_bytes(buf_webp.getvalue())
    assert webp_info["format"] == "WEBP" and webp_info["width"] == 640 and webp_info["height"] == 360, webp_info

    buf_jpg = io.BytesIO()
    Image.new("RGB", (1200, 630), color=(27, 38, 44)).save(buf_jpg, format="JPEG", quality=85)
    jpg_info = inspect_image_bytes(buf_jpg.getvalue())
    assert jpg_info["format"] == "JPEG" and jpg_info["width"] == 1200 and jpg_info["height"] == 630, jpg_info

    if verbose:
        print("  [PASS] inspect_image_bytes: Pillow WebP (640x360) and OG JPEG (1200x630) decoded")


def _self_test_playwright_chromium(verbose: bool) -> None:
    """Verify headless Chromium launch, DOM query, console error capture, and clean teardown."""
    from playwright.sync_api import sync_playwright

    pw_ver = importlib.metadata.version("playwright")

    html_fixture = (
        "<!doctype html><html><head><title>Self-Test Fixture</title></head>"
        "<body><main><h1 id='fixture-h1'>Upright Fence E2E Self-Test</h1>"
        "<button id='err-btn' onclick=\"console.error('synthetic-console-error')\">Trigger</button>"
        "</main></body></html>"
    ).encode("utf-8")

    class _FixtureHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_GET(self) -> None:  # noqa: N802
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html_fixture)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(html_fixture)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), _FixtureHandler)
    th = threading.Thread(target=srv.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    th.start()
    try:
        host, port = srv.server_address[:2]
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
            try:
                chrome_ver = browser.version
                ctx = browser.new_context(viewport={"width": 1280, "height": 720})
                page = ctx.new_page()
                captured_errors: list[str] = []
                page.on("console", lambda m: captured_errors.append(m.text) if m.type == "error" else None)
                page.goto(f"http://{host}:{port}/", wait_until="load")
                assert page.locator("#fixture-h1").inner_text() == "Upright Fence E2E Self-Test"
                assert captured_errors == []
                page.locator("#err-btn").click()
                assert "synthetic-console-error" in captured_errors
                ctx.close()
            finally:
                browser.close()
    finally:
        srv.shutdown()
        srv.server_close()
        th.join(timeout=2.0)

    if verbose:
        print(
            f"  [PASS] Playwright {pw_ver} + Headless Chromium {chrome_ver}: "
            "DOM query, console error capture, and clean teardown"
        )


def _self_test_discovery_and_counts(verbose: bool) -> dict[int, int]:
    """Discover all tests across Tiers 1-4 and enforce exact count & F01-F18 coverage thresholds."""
    loader = unittest.TestLoader()
    tier_counts: dict[int, int] = {}
    total = 0

    for tier_num, (mod_name, label) in TIER_MODULES.items():
        mod = importlib.import_module(mod_name)
        suite = loader.loadTestsFromModule(mod)
        methods = _iter_test_methods(suite)
        count = len(methods)
        tier_counts[tier_num] = count
        total += count
        min_req = TIER_MIN_THRESHOLDS[tier_num]
        assert count >= min_req, f"{label}: discovered {count} tests, required >= {min_req}"

        if tier_num in (1, 2):
            feat_counts: Counter[str] = Counter()
            for name in methods:
                m = FEATURE_PREFIX_RE.match(name)
                if m:
                    feat_counts[f"F{int(m.group(1)):02d}"] += 1
            missing = [f for f in ALL_18_FEATURES if feat_counts[f] < 5]
            assert not missing, (
                f"Tier {tier_num} has < 5 tests for features: {missing} "
                f"(counts={dict(sorted(feat_counts.items()))})"
            )
            if verbose:
                summary_str = " ".join(f"{f}:{feat_counts[f]}" for f in ALL_18_FEATURES)
                print(f"  [PASS] Tier {tier_num} discovered {count} tests (>= {min_req}) | {summary_str}")
        elif verbose:
            print(f"  [PASS] Tier {tier_num} discovered {count} tests (>= {min_req})")

    assert total >= 207, f"Total discovered E2E tests = {total}, required >= 207"
    if verbose:
        print(f"  [PASS] Total discovered opaque-box E2E tests: {total} (>= 207)")
    return tier_counts


def run_self_test(verbose: bool) -> int:
    start = time.monotonic()
    print("=== Upright Fence E2E Harness Self-Test ===")
    try:
        _self_test_mock_crm_cluster(verbose)
        _self_test_raw_http_get(verbose)
        _self_test_pillow_image_inspector(verbose)
        _self_test_playwright_chromium(verbose)
        tier_counts = _self_test_discovery_and_counts(verbose)
    except Exception as exc:
        import traceback

        traceback.print_exc(file=sys.stderr)
        print(f"\n[FAIL] Self-test failed: {exc!r}", file=sys.stderr)
        return 1
    elapsed = time.monotonic() - start
    total = sum(tier_counts.values())
    print("\n--- Self-Test Summary ---")
    print(f"{'Tier':<8} {'Discovered':>10} {'Required':>10} {'Status':>10}")
    for tier_num in (1, 2, 3, 4):
        print(
            f"Tier {tier_num:<3} {tier_counts[tier_num]:>10} {TIER_MIN_THRESHOLDS[tier_num]:>10} {'PASS':>10}"
        )
    print(f"{'TOTAL':<8} {total:>10} {207:>10} {'PASS':>10}")
    print(f"Elapsed: {elapsed:.2f}s — ALL SELF-TEST CHECKS PASSED")
    return 0


def run_tiers(selected_tiers: list[int], verbose: bool) -> int:
    loader = unittest.TestLoader()
    verbosity = 2 if verbose else 1
    rows: list[tuple[int, int, int, int, int, int, float]] = []
    overall_ok = True

    try:
        for tier_num in selected_tiers:
            mod_name, label = TIER_MODULES[tier_num]
            print(f"\n=== Running {label} ===")
            mod = importlib.import_module(mod_name)
            suite = loader.loadTestsFromModule(mod)
            t0 = time.monotonic()
            runner = unittest.TextTestRunner(verbosity=verbosity, stream=sys.stdout)
            result = runner.run(suite)
            dt = time.monotonic() - t0

            total = result.testsRun
            failures = len(result.failures)
            errors = len(result.errors)
            skipped = len(result.skipped)
            expected_failures = len(result.expectedFailures)
            unexpected_successes = len(result.unexpectedSuccesses)
            passed = max(
                0,
                total - failures - errors - skipped - expected_failures - unexpected_successes,
            )
            rows.append((tier_num, total, passed, failures, errors, skipped, dt))
            if (
                not result.wasSuccessful()
                or failures > 0
                or errors > 0
                or skipped > 0
                or expected_failures > 0
                or unexpected_successes > 0
                or total == 0
            ):
                overall_ok = False
    finally:
        shutdown_runtime()

    print("\n================ E2E Test Summary ================")
    print(f"{'Tier':<8} {'Tests':>7} {'Passed':>7} {'Failed':>7} {'Errors':>7} {'Skip':>6} {'Time':>8}")
    print("-" * 56)
    tot_tests = tot_passed = tot_fail = tot_err = tot_skip = 0
    tot_time = 0.0
    for tier_num, total, passed, failures, errors, skipped, dt in rows:
        tot_tests += total
        tot_passed += passed
        tot_fail += failures
        tot_err += errors
        tot_skip += skipped
        tot_time += dt
        print(
            f"Tier {tier_num:<3} {total:>7} {passed:>7} {failures:>7} {errors:>7} {skipped:>6} {dt:>7.2f}s"
        )
    print("-" * 56)
    print(
        f"{'TOTAL':<8} {tot_tests:>7} {tot_passed:>7} {tot_fail:>7} {tot_err:>7} {tot_skip:>6} {tot_time:>7.2f}s"
    )
    print("==================================================")
    return 0 if overall_ok else 1


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Upright Fence Opaque-Box E2E Test Runner")
    parser.add_argument(
        "--all",
        action="store_true",
        help="Run all 4 tiers sequentially (default if --tier and --self-test are omitted).",
    )
    parser.add_argument(
        "--tier",
        action="append",
        type=int,
        choices=[1, 2, 3, 4],
        help="Run specific tier(s); may be repeated (e.g. --tier 1 --tier 2).",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Verify mock CRM servers, raw HTTP client, Pillow, Chromium, and test discovery counts.",
    )
    parser.add_argument(
        "-v",
        "--verbose",
        action="store_true",
        help="Enable verbose output.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.self_test:
        return run_self_test(verbose=args.verbose)
    if args.tier:
        # Preserve order, deduplicate
        selected = list(dict.fromkeys(args.tier))
    else:
        selected = [1, 2, 3, 4]
    return run_tiers(selected, verbose=args.verbose)


if __name__ == "__main__":
    sys.exit(main())
