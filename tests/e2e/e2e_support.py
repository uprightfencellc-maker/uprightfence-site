"""Shared opaque-box E2E test harness, server lifecycle, browser helpers, and parsers.

All heavy resources (``MockCrmCluster``, ``DevServerProcess``, Playwright headless
Chromium) are initialized strictly lazily via ``get_runtime()`` and NEVER at
module import time.
"""

from __future__ import annotations

import atexit
import contextlib
import io
import json
import os
import re
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Iterator

from PIL import Image

from mock_crm_servers import ALL_PROVIDERS, MockCrmCluster


# ---------------------------------------------------------------------------
# Canonical Site Constants (Derived from PROJECT.md §2–§4)
# ---------------------------------------------------------------------------

SITE_ROOT = Path(__file__).resolve().parents[2]
SITE_ORIGIN = "https://uprightfence.com"

GODADDY_7_PARITY_ROUTES: tuple[str, ...] = (
    "/",
    "/residential/",
    "/commercial/",
    "/gallery/",
    "/about/",
    "/contact/",
    "/privacy-policy/",
)

RESIDENTIAL_4_MATERIAL_ROUTES: tuple[str, ...] = (
    "/fences/wood-cedar/",
    "/fences/vinyl/",
    "/fences/aluminum-pool/",
    "/fences/chain-link/",
)

COMMERCIAL_3_SERVICE_ROUTES: tuple[str, ...] = (
    "/commercial/automatic-gates/",
    "/commercial/security-perimeter/",
    "/commercial/dumpster-enclosures/",
)

MATERIAL_7_ROUTES: tuple[str, ...] = (
    RESIDENTIAL_4_MATERIAL_ROUTES + COMMERCIAL_3_SERVICE_ROUTES
)

TOOL_4_ROUTES: tuple[str, ...] = (
    "/tools/fence-estimator/",
    "/tools/permit-checker/",
    "/tools/dayton-fence-cost-guide/",
    "/tools/faq-material-comparison/",
)


@dataclass(frozen=True)
class CitySpec:
    key: str
    slug: str
    route: str
    name: str
    county: str


CITY_11_SPECS: tuple[CitySpec, ...] = (
    CitySpec("dayton", "dayton-oh", "/service-areas/dayton-oh/", "Dayton", "Montgomery"),
    CitySpec("kettering", "kettering-oh", "/service-areas/kettering-oh/", "Kettering", "Montgomery"),
    CitySpec("beavercreek", "beavercreek-oh", "/service-areas/beavercreek-oh/", "Beavercreek", "Greene"),
    CitySpec("centerville", "centerville-oh", "/service-areas/centerville-oh/", "Centerville", "Montgomery"),
    CitySpec("oakwood", "oakwood-oh", "/service-areas/oakwood-oh/", "Oakwood", "Montgomery"),
    CitySpec("huber-heights", "huber-heights-oh", "/service-areas/huber-heights-oh/", "Huber Heights", "Montgomery"),
    CitySpec("vandalia", "vandalia-oh", "/service-areas/vandalia-oh/", "Vandalia", "Montgomery"),
    CitySpec("englewood", "englewood-oh", "/service-areas/englewood-oh/", "Englewood", "Montgomery"),
    CitySpec("bellbrook", "bellbrook-oh", "/service-areas/bellbrook-oh/", "Bellbrook", "Greene"),
    CitySpec("springboro", "springboro-oh", "/service-areas/springboro-oh/", "Springboro", "Warren"),
    CitySpec("springfield", "springfield-oh", "/service-areas/springfield-oh/", "Springfield", "Clark"),
)

CITY_EXTRA_10_SPECS: tuple[CitySpec, ...] = (
    CitySpec("miamisburg", "miamisburg-oh", "/service-areas/miamisburg-oh/", "Miamisburg", "Montgomery"),
    CitySpec("west-carrollton", "west-carrollton-oh", "/service-areas/west-carrollton-oh/", "West Carrollton", "Montgomery"),
    CitySpec("trotwood", "trotwood-oh", "/service-areas/trotwood-oh/", "Trotwood", "Montgomery"),
    CitySpec("brookville", "brookville-oh", "/service-areas/brookville-oh/", "Brookville", "Montgomery"),
    CitySpec("clayton", "clayton-oh", "/service-areas/clayton-oh/", "Clayton", "Montgomery"),
    CitySpec("tipp-city", "tipp-city-oh", "/service-areas/tipp-city-oh/", "Tipp City", "Miami"),
    CitySpec("troy", "troy-oh", "/service-areas/troy-oh/", "Troy", "Miami"),
    CitySpec("fairborn", "fairborn-oh", "/service-areas/fairborn-oh/", "Fairborn", "Greene"),
    CitySpec("xenia", "xenia-oh", "/service-areas/xenia-oh/", "Xenia", "Greene"),
    CitySpec("new-carlisle", "new-carlisle-oh", "/service-areas/new-carlisle-oh/", "New Carlisle", "Clark"),
)

CITY_11_ROUTES: tuple[str, ...] = tuple(c.route for c in CITY_11_SPECS)
CITY_21_ROUTES: tuple[str, ...] = tuple(c.route for c in (CITY_11_SPECS + CITY_EXTRA_10_SPECS))

CANONICAL_30_ROUTES: tuple[str, ...] = (
    GODADDY_7_PARITY_ROUTES
    + ("/financing/",)
    + MATERIAL_7_ROUTES
    + TOOL_4_ROUTES
    + ("/service-areas/",)
    + CITY_21_ROUTES
)

ALL_31_ROUTES: tuple[str, ...] = CANONICAL_30_ROUTES + ("/404.html",)

ALL_5_MATERIALS: tuple[str, ...] = (
    "cedar",
    "vinyl",
    "aluminum",
    "chainlink",
    "commercial",
)

GALLERY_5_CATEGORIES: tuple[str, ...] = (
    "wood",
    "vinyl",
    "aluminum",
    "chainlink",
    "commercial",
)

ROUTE_DEPTH_MAP: dict[str, int] = {
    "/": 0,
    "/404.html": 0,
    **{
        r: len([seg for seg in r.strip("/").split("/") if seg])
        for r in CANONICAL_30_ROUTES
        if r != "/"
    },
}

VIEWPORT_DESKTOP = (1440, 900)
VIEWPORT_ULTRAWIDE = (1920, 1080)
VIEWPORT_TABLET = (768, 1024)
VIEWPORT_MOBILE = (390, 844)
VIEWPORT_MOBILE_SMALL = (320, 568)

AMBIENT_CRM_ENV_VARS: tuple[str, ...] = (
    "CRM_PROVIDER",
    "FORMSPREE_FORM_ID",
    "FORMSPREE_ENDPOINT",
    "FORMSPREE_BASE_URL",
    "RESEND_API_KEY",
    "RESEND_FROM_EMAIL",
    "RESEND_TO_EMAIL",
    "RESEND_BASE_URL",
    "JOBBER_ACCESS_TOKEN",
    "JOBBER_GRAPHQL_URL",
    "JOBBER_WEBHOOK_URL",
    "HCP_API_KEY",
    "HCP_BASE_URL",
    "HCP_WEBHOOK_URL",
    "CRM_WEBHOOK_URL",
    "CRM_WEBHOOK_SECRET",
)

LEAD_ID_PATTERN = re.compile(r"^UF-\d{8}-[A-Za-z0-9]{4,}$")

FORBIDDEN_PLACEHOLDERS: tuple[str, ...] = (
    "Testimonial Slot",
    "Homeowner Review Slot",
    "Facility Manager Slot",
    "Lorem ipsum",
    "I If your project",
    "Follow me on Instagram",
)


# ---------------------------------------------------------------------------
# Network & HTTP Helpers
# ---------------------------------------------------------------------------


@dataclass
class HttpResponse:
    status: int
    headers: dict[str, str]
    body: bytes
    text: str
    json_data: Any


def allocate_free_port() -> int:
    """Ask the OS for a currently unused loopback TCP port."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def http_request(
    method: str,
    base_url: str,
    path: str,
    *,
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 10.0,
) -> HttpResponse:
    """Perform an HTTP request without raising on 4xx/5xx status codes."""
    url = base_url.rstrip("/") + (path if path.startswith("/") else "/" + path)
    req_headers = dict(headers or {})
    req = urllib.request.Request(url, data=body, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            status = int(resp.status)
    except urllib.error.HTTPError as err:
        raw = err.read() if err.fp is not None else b""
        resp_headers = {k.lower(): v for k, v in err.headers.items()} if err.headers else {}
        status = int(err.code)
    text = raw.decode("utf-8", errors="replace")
    parsed_json: Any = None
    if raw:
        try:
            parsed_json = json.loads(text)
        except Exception:
            parsed_json = None
    return HttpResponse(
        status=status,
        headers=resp_headers,
        body=raw,
        text=text,
        json_data=parsed_json,
    )


def http_get(
    base_url: str,
    path: str,
    *,
    headers: dict[str, str] | None = None,
    timeout: float = 10.0,
) -> HttpResponse:
    return http_request("GET", base_url, path, headers=headers, timeout=timeout)


def http_post_json(
    base_url: str,
    path: str,
    payload: Any,
    *,
    headers: dict[str, str] | None = None,
    timeout: float = 10.0,
) -> HttpResponse:
    req_headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = json.dumps(payload).encode("utf-8")
    return http_request("POST", base_url, path, body=data, headers=req_headers, timeout=timeout)


def http_post_raw(
    base_url: str,
    path: str,
    raw_bytes: bytes,
    *,
    content_type: str = "application/json",
    headers: dict[str, str] | None = None,
    timeout: float = 10.0,
) -> HttpResponse:
    req_headers = {"Content-Type": content_type}
    if headers:
        req_headers.update(headers)
    return http_request("POST", base_url, path, body=raw_bytes, headers=req_headers, timeout=timeout)


def raw_http_get(
    host: str,
    port: int,
    raw_path: str,
    *,
    timeout: float = 5.0,
) -> HttpResponse:
    """Send a verbatim HTTP/1.1 GET over a raw TCP socket.

    Unlike ``urllib`` or browser navigation, this NEVER normalizes dot segments
    (``..``), percent-encoded traversals (``%2e%2e``), backslashes, or null bytes.
    """
    wire = (
        f"GET {raw_path} HTTP/1.1\r\n"
        f"Host: {host}:{port}\r\n"
        f"Connection: close\r\n"
        f"\r\n"
    ).encode("latin-1")

    chunks: list[bytes] = []
    with socket.create_connection((host, port), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall(wire)
        while True:
            buf = sock.recv(65536)
            if not buf:
                break
            chunks.append(buf)

    raw_response = b"".join(chunks)
    header_bytes, sep, body = raw_response.partition(b"\r\n\r\n")
    if not sep:
        raise RuntimeError(f"Malformed raw HTTP response for {raw_path!r}: {raw_response[:200]!r}")

    lines = header_bytes.decode("latin-1", errors="replace").split("\r\n")
    status_line = lines[0]
    parts = status_line.split(" ", 2)
    status = int(parts[1]) if len(parts) >= 2 and parts[1].isdigit() else 0

    headers: dict[str, str] = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()

    # Decode chunked transfer encoding if present
    if "chunked" in headers.get("transfer-encoding", "").lower():
        decoded = bytearray()
        pos = 0
        while pos < len(body):
            crlf = body.find(b"\r\n", pos)
            if crlf == -1:
                break
            size_hex = body[pos:crlf].split(b";", 1)[0].strip()
            if not size_hex:
                break
            size = int(size_hex, 16)
            pos = crlf + 2
            if size == 0:
                break
            decoded.extend(body[pos : pos + size])
            pos += size + 2
        body = bytes(decoded)

    text = body.decode("utf-8", errors="replace")
    parsed_json: Any = None
    if body:
        try:
            parsed_json = json.loads(text)
        except Exception:
            parsed_json = None
    return HttpResponse(
        status=status,
        headers=headers,
        body=body,
        text=text,
        json_data=parsed_json,
    )


# ---------------------------------------------------------------------------
# Image, HTML, JSON-LD, Text & Data Helpers
# ---------------------------------------------------------------------------


def inspect_image_bytes(data: bytes) -> dict[str, Any]:
    """Decode image bytes via Pillow and return format, dimensions, and byte size."""
    if not data:
        raise ValueError("Empty image byte buffer")
    with Image.open(io.BytesIO(data)) as img:
        img.load()
        fmt = img.format or ""
        width, height = img.size
    return {
        "format": fmt,
        "width": int(width),
        "height": int(height),
        "size_bytes": len(data),
    }


class _JsonLdScriptExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._in_json_ld = False
        self._buf: list[str] = []
        self.blocks: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "script":
            attr_map = {k.lower(): (v or "").strip().lower() for k, v in attrs}
            if attr_map.get("type") == "application/ld+json":
                self._in_json_ld = True
                self._buf = []

    def handle_data(self, data: str) -> None:
        if self._in_json_ld:
            self._buf.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "script" and self._in_json_ld:
            self._in_json_ld = False
            content = "".join(self._buf).strip()
            if content:
                self.blocks.append(content)
            self._buf = []


def extract_json_ld(html_text: str) -> list[dict[str, Any]]:
    """Parse all ``<script type="application/ld+json">`` blocks into flat node dicts.

    Supports standalone JSON-LD objects, top-level JSON arrays, and ``@graph``
    containers. Raises ``ValueError`` if any JSON-LD script block contains
    invalid JSON.
    """
    parser = _JsonLdScriptExtractor()
    parser.feed(html_text)
    nodes: list[dict[str, Any]] = []

    def _collect(item: Any) -> None:
        if isinstance(item, list):
            for sub in item:
                _collect(sub)
        elif isinstance(item, dict):
            graph = item.get("@graph")
            if isinstance(graph, list):
                for sub in graph:
                    _collect(sub)
            if "@type" in item or not isinstance(graph, list):
                nodes.append(item)

    for idx, raw in enumerate(parser.blocks):
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON-LD in block #{idx + 1}: {exc}") from exc
        _collect(parsed)
    return nodes


def json_ld_has_type(nodes: list[dict[str, Any]], expected_type: str) -> bool:
    """Return True if any JSON-LD node carries ``expected_type`` in ``@type``."""
    for node in nodes:
        t = node.get("@type")
        if t == expected_type:
            return True
        if isinstance(t, list) and expected_type in t:
            return True
    return False


def json_ld_nodes_of_type(nodes: list[dict[str, Any]], expected_type: str) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for node in nodes:
        t = node.get("@type")
        if t == expected_type or (isinstance(t, list) and expected_type in t):
            result.append(node)
    return result


def normalize_typography(text: str) -> str:
    """Normalize smart quotes, dashes, non-breaking spaces, and whitespace."""
    replacements = {
        "\u201c": '"',
        "\u201d": '"',
        "\u2018": "'",
        "\u2019": "'",
        "\u2013": "-",
        "\u2014": "-",
        "\u2212": "-",
        "\u00a0": " ",
    }
    out = text
    for src, dst in replacements.items():
        out = out.replace(src, dst)
    return re.sub(r"\s+", " ", out).strip()


class _VisibleTextExtractor(HTMLParser):
    _SKIP_TAGS = frozenset({"script", "style", "noscript", "template"})

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in self._SKIP_TAGS:
            self._skip_depth += 1
        elif self._skip_depth == 0:
            self._parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in self._SKIP_TAGS:
            if self._skip_depth > 0:
                self._skip_depth -= 1
        elif self._skip_depth == 0:
            self._parts.append(" ")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0 and data:
            self._parts.append(data)


def visible_text_from_html(html_text: str) -> str:
    """Extract normalized visible text from HTML, skipping script/style/noscript/template."""
    parser = _VisibleTextExtractor()
    parser.feed(html_text)
    parser.close()
    return normalize_typography("".join(parser._parts))


def parse_price_range(text: str) -> tuple[int, int]:
    """Extract ``(low, high)`` integer dollar bounds from a formatted range string."""
    normalized = normalize_typography(text)
    matches = re.findall(r"\$([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)", normalized)
    if len(matches) < 2:
        raise ValueError(f"Could not parse USD price range from {text!r}")
    low = int(matches[0].replace(",", ""))
    high = int(matches[1].replace(",", ""))
    return low, high


def valid_lead_payload(**overrides: Any) -> dict[str, Any]:
    """Return a canonical valid ``LeadPayload`` matching ``PROJECT.md`` §4."""
    payload: dict[str, Any] = {
        "leadType": "residential",
        "name": "Jordan Miller",
        "phone": "(937) 555-0142",
        "email": "jordan.miller@example.com",
        "city": "Dayton",
        "company": "",
        "material": "cedar",
        "timeline": "30days",
        "notes": "180 ft cedar privacy fence with 1 walk gate",
        "website": "",
        "estimator": {
            "feet": 180,
            "height": 6,
            "walkGates": 1,
            "driveGates": 0,
            "tearOut": False,
            "range": "$6,000 – $8,000",
        },
        "source": {
            "pageUrl": "http://127.0.0.1/contact/",
            "pageTitle": "Contact | Upright Fence",
            "referrer": "",
            "utm": {},
        },
    }
    payload.update(overrides)
    return payload


def extract_estimator_services_map(services_data: Any) -> dict[str, dict[str, Any]]:
    """Normalize ``window.UPRIGHT_DATA.services`` into a ``{key: config}`` map.

    Supports list-of-dicts, direct map keyed by estimator key/slug, or nested
    ``{estimator: {...}}`` / ``{items: [...]}`` representations while strictly
    requiring real numeric pricing fields.
    """
    alias_to_est = {
        "cedar": "cedar",
        "wood-cedar": "cedar",
        "wood": "cedar",
        "vinyl": "vinyl",
        "aluminum": "aluminum",
        "aluminum-pool": "aluminum",
        "chainlink": "chainlink",
        "chain-link": "chainlink",
        "commercial": "commercial",
        "automatic-gates": "commercial",
        "security-perimeter": "commercial",
    }
    found: dict[str, dict[str, Any]] = {}

    def _visit(obj: Any, hint_key: str | None = None) -> None:
        if isinstance(obj, list):
            for item in obj:
                _visit(item)
        elif isinstance(obj, dict):
            # Is this dict itself a service record?
            if "lowPerFt" in obj and "highPerFt" in obj:
                raw_key = str(
                    obj.get("key")
                    or obj.get("estimatorKey")
                    or obj.get("slug")
                    or hint_key
                    or ""
                ).lower()
                if raw_key in alias_to_est:
                    est_key = alias_to_est[raw_key]
                    # Prefer exact estimator key match if already set
                    if est_key not in found or raw_key == est_key:
                        found[est_key] = obj
                return
            for k, v in obj.items():
                if isinstance(v, (dict, list)):
                    _visit(v, hint_key=k)

    _visit(services_data)
    return found


def extract_cities_list(cities_data: Any) -> list[dict[str, Any]]:
    """Normalize ``window.UPRIGHT_DATA.cities`` (list or dict) to a list of city dicts."""
    if isinstance(cities_data, list):
        return [c for c in cities_data if isinstance(c, dict)]
    if isinstance(cities_data, dict):
        return [v for v in cities_data.values() if isinstance(v, dict)]
    return []


def compute_expected_estimator_range(
    service_cfg: dict[str, Any],
    *,
    feet: int,
    height: int,
    walk_gates: int = 0,
    drive_gates: int = 0,
    tear_out: bool = False,
) -> tuple[float, float]:
    """Compute ballpark ``(low, high)`` dynamically from ``window.UPRIGHT_DATA.services``."""
    low_per_ft = float(service_cfg["lowPerFt"])
    high_per_ft = float(service_cfg["highPerFt"])
    walk_cost = float(service_cfg.get("walkGateCost", 0))
    drive_cost = float(service_cfg.get("driveGateCost", 0))
    tear_per_ft = float(service_cfg.get("tearOutPerFt", 0))
    min_job = float(service_cfg.get("minJob", 1800))

    mult_map = service_cfg.get("heightMultipliers") or {}
    mult = float(
        mult_map.get(str(height), mult_map.get(height, 1.0))
        if isinstance(mult_map, dict)
        else 1.0
    )

    extras = (
        walk_gates * walk_cost
        + drive_gates * drive_cost
        + (feet * tear_per_ft if tear_out else 0.0)
    )
    low = max(min_job, feet * low_per_ft * mult + extras)
    high = max(low + 200.0, feet * high_per_ft * mult + extras)
    return low, high


# ---------------------------------------------------------------------------
# Resilient Playwright UI Interaction Helpers
# ---------------------------------------------------------------------------


def click_stepper_times(page: Any, selector: str, count: int) -> int:
    """Click an estimator stepper button up to ``count`` times, stopping if disabled.

    Avoids 5000ms Playwright actionability timeouts when a WCAG-compliant
    estimator sets ``disabled`` on stepper buttons at min/max bounds. Still
    fails cleanly if ``selector`` is missing from the DOM.
    """
    btn = page.locator(selector)
    clicks = 0
    for _ in range(count):
        if btn.is_disabled():
            break
        btn.click()
        clicks += 1
    return clicks


def first_gallery_trigger(page: Any, category: str | None = None) -> Any:
    """Return the interactive lightbox trigger for the first matching gallery card.

    Avoids the CSS selector-union document-pre-order trap where
    ``[data-project-cat] button, [data-project-cat]`` always resolves ``.first``
    to the outer ancestor ``<article data-project-cat>`` instead of the inner
    interactive ``<button>``.
    """
    card_sel = f'[data-project-cat="{category}"]' if category else "[data-project-cat]"
    visible_cards = page.locator(f"{card_sel}:visible")
    card = visible_cards.first if visible_cards.count() > 0 else page.locator(card_sel).first

    explicit = card.locator("[data-lightbox-open]")
    if explicit.count() > 0:
        return explicit.first

    btn = card.locator("button, [role='button']")
    if btn.count() > 0:
        return btn.first

    return card


def lightbox_close_button(page: Any) -> Any:
    """Return the close button inside ``#project-lightbox``.

    Uses two-tier precedence so bare ``button`` never shadows an explicit close
    button earlier in DOM order.
    """
    lb = page.locator("#project-lightbox")
    explicit = lb.locator(
        "button[data-lightbox-close], [data-lightbox-close], "
        "button[aria-label*='close' i], [role='button'][aria-label*='close' i], "
        ".lightbox-close"
    )
    if explicit.count() > 0:
        return explicit.first
    return lb.locator("button").first


# ---------------------------------------------------------------------------
# Managed Dev Server Subprocess
# ---------------------------------------------------------------------------


class DevServerProcess:
    """Manages a ``node server/dev-server.mjs`` subprocess on an ephemeral port."""

    def __init__(
        self,
        crm_env: dict[str, str] | None = None,
        *,
        cwd: Path = SITE_ROOT,
        startup_timeout: float = 10.0,
    ) -> None:
        self.crm_env = dict(crm_env or {})
        self.cwd = cwd
        self.startup_timeout = startup_timeout
        self.host = "127.0.0.1"
        self.port: int = 0
        self.proc: subprocess.Popen[str] | None = None
        self._stdout_file: Any = None
        self._stderr_file: Any = None

    @property
    def base_url(self) -> str:
        if not self.port:
            raise RuntimeError("DevServerProcess is not started")
        return f"http://{self.host}:{self.port}"

    def _read_and_close_log_files(self) -> tuple[str, str]:
        out, err = "", ""
        try:
            if self._stdout_file is not None:
                self._stdout_file.flush()
                self._stdout_file.seek(0)
                out = self._stdout_file.read()
        except Exception:
            pass
        finally:
            if self._stdout_file is not None:
                try:
                    self._stdout_file.close()
                except Exception:
                    pass
                self._stdout_file = None

        try:
            if self._stderr_file is not None:
                self._stderr_file.flush()
                self._stderr_file.seek(0)
                err = self._stderr_file.read()
        except Exception:
            pass
        finally:
            if self._stderr_file is not None:
                try:
                    self._stderr_file.close()
                except Exception:
                    pass
                self._stderr_file = None
        return out, err

    def start(self) -> "DevServerProcess":
        if self.proc is not None and self.proc.poll() is None:
            return self

        self.port = allocate_free_port()
        env = os.environ.copy()
        for key in AMBIENT_CRM_ENV_VARS:
            env.pop(key, None)
        env["HOST"] = self.host
        env["PORT"] = str(self.port)
        env.update(self.crm_env)

        server_script = self.cwd / "server" / "dev-server.mjs"
        if not server_script.exists():
            raise RuntimeError(
                f"Cannot start dev server: {server_script} does not exist yet."
            )

        self._stdout_file = tempfile.TemporaryFile(mode="w+t", encoding="utf-8", errors="replace")
        self._stderr_file = tempfile.TemporaryFile(mode="w+t", encoding="utf-8", errors="replace")
        try:
            self.proc = subprocess.Popen(
                ["node", "server/dev-server.mjs"],
                cwd=str(self.cwd),
                env=env,
                stdout=self._stdout_file,
                stderr=self._stderr_file,
                text=True,
            )
        except Exception:
            self._read_and_close_log_files()
            raise

        deadline = time.monotonic() + self.startup_timeout
        last_error = ""
        while time.monotonic() < deadline:
            rc = self.proc.poll()
            if rc is not None:
                try:
                    self.proc.wait(timeout=2)
                except Exception:
                    pass
                self.proc = None
                out, err = self._read_and_close_log_files()
                raise RuntimeError(
                    f"dev-server.mjs exited early with code {rc}.\n"
                    f"STDOUT:\n{out}\nSTDERR:\n{err}"
                )
            try:
                resp = http_get(self.base_url, "/api/health", timeout=1.0)
                if (
                    resp.status == 200
                    and isinstance(resp.json_data, dict)
                    and resp.json_data.get("ok") is True
                    and resp.json_data.get("service") == "uprightfence-quote-api"
                ):
                    return self
                last_error = f"HTTP {resp.status}: {resp.text[:200]}"
            except Exception as exc:
                last_error = str(exc)
            time.sleep(0.05)

        out, err = self._stop_and_capture()
        raise RuntimeError(
            f"Timed out waiting for dev-server.mjs at {self.base_url}/api/health "
            f"after {self.startup_timeout}s. Last error: {last_error}\n"
            f"STDOUT:\n{out}\nSTDERR:\n{err}"
        )

    def _stop_and_capture(self) -> tuple[str, str]:
        if self.proc is None:
            return self._read_and_close_log_files()
        proc = self.proc
        self.proc = None
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=2)
            else:
                proc.wait(timeout=2)
        except Exception:
            try:
                proc.kill()
                proc.wait(timeout=2)
            except Exception:
                pass
        return self._read_and_close_log_files()

    def stop(self) -> None:
        self._stop_and_capture()

    def __enter__(self) -> "DevServerProcess":
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


# ---------------------------------------------------------------------------
# Playwright PageBundle & Shared Lazy Runtime Singleton
# ---------------------------------------------------------------------------


@dataclass
class PageBundle:
    """Isolated Playwright ``BrowserContext`` + ``Page`` with error collectors."""

    context: Any
    page: Any
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    failed_requests: list[str] = field(default_factory=list)

    def goto(
        self,
        url: str,
        *,
        wait_until: str = "load",
        expected_status: int | tuple[int, ...] | None = 200,
    ) -> Any:
        resp = self.page.goto(url, wait_until=wait_until)
        if expected_status is not None:
            if resp is None:
                raise AssertionError(
                    f"Navigation to {url!r} returned no HTTP response (expected {expected_status})"
                )
            allowed = (expected_status,) if isinstance(expected_status, int) else tuple(expected_status)
            if resp.status not in allowed:
                raise AssertionError(
                    f"Unexpected HTTP status {resp.status} navigating to {url!r} "
                    f"(expected {expected_status})"
                )
        return resp

    def assert_no_runtime_errors(self, test_case: unittest.TestCase) -> None:
        test_case.assertEqual(
            self.console_errors,
            [],
            f"Unexpected browser console errors: {self.console_errors}",
        )
        test_case.assertEqual(
            self.page_errors,
            [],
            f"Unexpected uncaught page errors: {self.page_errors}",
        )


class E2ESharedRuntime:
    """Process-wide lazy runtime sharing 1 MockCrmCluster, 1 DevServer, 1 Chromium."""

    def __init__(self) -> None:
        self._mock_crm: MockCrmCluster | None = None
        self._primary_server: DevServerProcess | None = None
        self._playwright: Any = None
        self._browser: Any = None

    @property
    def mock_crm(self) -> MockCrmCluster:
        if self._mock_crm is None:
            self._mock_crm = MockCrmCluster().start()
        return self._mock_crm

    @property
    def primary_server(self) -> DevServerProcess:
        if self._primary_server is None:
            env = self.mock_crm.env_vars(ALL_PROVIDERS)
            self._primary_server = DevServerProcess(env).start()
        return self._primary_server

    @property
    def base_url(self) -> str:
        return self.primary_server.base_url

    @property
    def browser(self) -> Any:
        if self._browser is None:
            from playwright.sync_api import sync_playwright

            self._playwright = sync_playwright().start()
            self._browser = self._playwright.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
        return self._browser

    @contextlib.contextmanager
    def new_page(
        self,
        *,
        viewport: tuple[int, int] = VIEWPORT_DESKTOP,
        ignore_http_error_console: bool = False,
    ) -> Iterator[PageBundle]:
        """Yield a fresh isolated BrowserContext + Page with error listeners."""
        width, height = viewport
        context = self.browser.new_context(viewport={"width": width, "height": height})
        page = context.new_page()
        page.set_default_navigation_timeout(10_000)
        page.set_default_timeout(5_000)

        bundle = PageBundle(context=context, page=page)

        def _on_console(msg: Any) -> None:
            if msg.type == "error":
                txt = msg.text
                if ignore_http_error_console and "status of 404" in txt:
                    return
                if ignore_http_error_console and "status of 503" in txt:
                    return
                if ignore_http_error_console and "status of 502" in txt:
                    return
                bundle.console_errors.append(txt)

        def _on_pageerror(exc: Any) -> None:
            bundle.page_errors.append(str(exc))

        def _on_req_failed(req: Any) -> None:
            failure = getattr(req, "failure", None)
            bundle.failed_requests.append(f"{req.method} {req.url} ({failure})")

        page.on("console", _on_console)
        page.on("pageerror", _on_pageerror)
        page.on("requestfailed", _on_req_failed)

        try:
            yield bundle
        finally:
            try:
                context.close()
            except Exception:
                pass

    @contextlib.contextmanager
    def temp_server(self, crm_env: dict[str, str] | None = None) -> Iterator[DevServerProcess]:
        """Spawn a short-lived isolated ``dev-server.mjs`` with custom CRM env vars."""
        srv = DevServerProcess(crm_env or {})
        srv.start()
        try:
            yield srv
        finally:
            srv.stop()

    def shutdown(self) -> None:
        if self._browser is not None:
            try:
                self._browser.close()
            except Exception:
                pass
            self._browser = None
        if self._playwright is not None:
            try:
                self._playwright.stop()
            except Exception:
                pass
            self._playwright = None
        if self._primary_server is not None:
            try:
                self._primary_server.stop()
            except Exception:
                pass
            self._primary_server = None
        if self._mock_crm is not None:
            try:
                self._mock_crm.stop()
            except Exception:
                pass
            self._mock_crm = None


_RUNTIME: E2ESharedRuntime | None = None


def get_runtime() -> E2ESharedRuntime:
    global _RUNTIME
    if _RUNTIME is None:
        _RUNTIME = E2ESharedRuntime()
    return _RUNTIME


def shutdown_runtime() -> None:
    global _RUNTIME
    if _RUNTIME is not None:
        _RUNTIME.shutdown()
        _RUNTIME = None


atexit.register(shutdown_runtime)


# ---------------------------------------------------------------------------
# Base Test Case Class (Strictly Lazy at Import Time)
# ---------------------------------------------------------------------------


class BaseE2ETestCase(unittest.TestCase):
    """Base class for E2E test suites; lazily acquires runtime and resets mocks."""

    runtime: E2ESharedRuntime

    def setUp(self) -> None:
        super().setUp()
        self.runtime = get_runtime()
        # Reset mock CRM logs and fault modes if already started (never forces
        # launching dev-server or Chromium for pure file/spec tests unless accessed).
        if self.runtime._mock_crm is not None:
            self.runtime._mock_crm.clear()

    @property
    def base_url(self) -> str:
        return self.runtime.base_url

    def url(self, route: str) -> str:
        if route.startswith("http://") or route.startswith("https://"):
            return route
        return self.base_url.rstrip("/") + (route if route.startswith("/") else "/" + route)
