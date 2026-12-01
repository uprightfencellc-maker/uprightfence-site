"""Genuine multi-threaded local HTTP mock servers for all 5 CRM providers.

Each provider runs on its own dedicated ``ThreadingHTTPServer`` bound to
``("127.0.0.1", 0)`` (OS-assigned ephemeral loopback port) and enforces the
exact upstream wire protocol specified in ``PROJECT.md`` §4:

1. Formspree: ``POST /f/{formId}`` (``Accept: application/json``, JSON body)
2. Resend: ``POST /emails`` (``Authorization: Bearer <key>``, JSON email body)
3. Jobber:
   - Direct GraphQL ``POST /api/graphql`` (``Authorization: Bearer <token>``,
     ``X-JOBBER-GRAPHQL-VERSION: 2025-04-16``, ``clientCreate`` / ``requestCreate``
     mutations, HTTP error / GraphQL ``errors`` / ``userErrors`` fault injection)
   - Webhook bridge ``POST /jobber-webhook``
4. Housecall Pro:
   - Direct REST ``POST /customers`` and ``POST /leads``
     (``Authorization: Token <key>`` — rejects ``Bearer`` with 401; explicitly
     rejects any ``/v1/*`` path with 404; supports ``fail_on_path`` fault injection)
   - Webhook bridge ``POST /hcp-webhook``
5. Generic Webhook:
   - ``POST /webhook`` (records and optionally validates ``X-Webhook-Secret``)

Every inbound HTTP request is recorded under a ``threading.Lock`` BEFORE the
response is returned, ensuring rejected probes (such as ``/v1/*`` or bad auth)
remain inspectable via ``get_requests()``.
"""

from __future__ import annotations

import itertools
import json
import threading
import time
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlsplit


JOBBER_REQUIRED_VERSION = "2025-04-16"
ALL_PROVIDERS = ("formspree", "resend", "jobber", "housecallpro", "webhook")


@dataclass(frozen=True)
class RecordedRequest:
    """Immutable snapshot of an inbound HTTP request handled by a mock server."""

    provider: str
    method: str
    path: str
    headers: dict[str, str]
    raw_body: bytes
    json_body: Any
    response_status: int
    response_body: Any
    timestamp: float


@dataclass
class ProviderConfig:
    """Mutable fault-injection and validation state for a single mock provider."""

    status: int = 200
    fail_on_path: str | None = None
    delay_sec: float = 0.0
    response_body: Any = None
    graphql_errors: list[dict[str, Any]] | None = None
    user_errors: dict[str, list[dict[str, Any]]] | None = None
    strict_auth: bool = True


class _QuietThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class MockCrmCluster:
    """Manages 5 dedicated loopback HTTP mock servers with thread-safe recording."""

    def __init__(
        self,
        *,
        formspree_form_id: str = "ufmock01",
        resend_api_key: str = "re_test_mock_key_99",
        resend_from_email: str = "leads@uprightfence.com",
        resend_to_email: str = "estimates@uprightfence.com",
        jobber_access_token: str = "jb_test_mock_token_99",
        hcp_api_key: str = "hcp_test_mock_key_99",
        webhook_secret: str | None = "uf-test-webhook-secret",
    ) -> None:
        self.formspree_form_id = formspree_form_id
        self.resend_api_key = resend_api_key
        self.resend_from_email = resend_from_email
        self.resend_to_email = resend_to_email
        self.jobber_access_token = jobber_access_token
        self.hcp_api_key = hcp_api_key
        self.webhook_secret = webhook_secret

        self._lock = threading.Lock()
        self._id_counter = itertools.count(1)
        self._requests: list[RecordedRequest] = []
        self._modes: dict[str, ProviderConfig] = {
            name: ProviderConfig() for name in ALL_PROVIDERS
        }
        self._servers: dict[str, _QuietThreadingHTTPServer] = {}
        self._threads: dict[str, threading.Thread] = {}
        self._started = False

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def start(self) -> "MockCrmCluster":
        """Bind and start all 5 mock CRM servers on ephemeral 127.0.0.1 ports."""
        if self._started:
            return self
        try:
            for provider in ALL_PROVIDERS:
                handler_cls = self._make_handler(provider)
                srv = _QuietThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
                th = threading.Thread(
                    target=srv.serve_forever,
                    kwargs={"poll_interval": 0.05},
                    name=f"mock-crm-{provider}",
                    daemon=True,
                )
                th.start()
                self._servers[provider] = srv
                self._threads[provider] = th
            self._started = True
            return self
        except Exception:
            self.stop()
            raise

    def stop(self) -> None:
        """Gracefully shut down all running mock CRM servers and join threads."""
        for provider, srv in list(self._servers.items()):
            try:
                srv.shutdown()
            except Exception:
                pass
            try:
                srv.server_close()
            except Exception:
                pass
        for provider, th in list(self._threads.items()):
            try:
                th.join(timeout=2.0)
            except Exception:
                pass
        self._servers.clear()
        self._threads.clear()
        self._started = False

    def __enter__(self) -> "MockCrmCluster":
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()

    # ------------------------------------------------------------------
    # Origin URLs & Environment Variable Helpers
    # ------------------------------------------------------------------

    def base_url(self, provider: str) -> str:
        """Return ``http://127.0.0.1:<port>`` for the requested mock provider."""
        if provider not in self._servers:
            raise RuntimeError(f"Mock CRM server for {provider!r} is not started")
        host, port = self._servers[provider].server_address[:2]
        return f"http://{host}:{port}"

    @property
    def formspree_base_url(self) -> str:
        return self.base_url("formspree")

    @property
    def resend_base_url(self) -> str:
        return self.base_url("resend")

    @property
    def jobber_base_url(self) -> str:
        return self.base_url("jobber")

    @property
    def jobber_graphql_url(self) -> str:
        return f"{self.jobber_base_url}/api/graphql"

    @property
    def jobber_webhook_url(self) -> str:
        return f"{self.jobber_base_url}/jobber-webhook"

    @property
    def hcp_base_url(self) -> str:
        return self.base_url("housecallpro")

    @property
    def hcp_webhook_url(self) -> str:
        return f"{self.hcp_base_url}/hcp-webhook"

    @property
    def webhook_url(self) -> str:
        return f"{self.base_url('webhook')}/webhook"

    def env_vars(
        self,
        providers: list[str] | tuple[str, ...] | None = None,
        *,
        jobber_mode: str = "graphql",
        hcp_mode: str = "rest",
        webhook_secret: str | None = ...,  # type: ignore[assignment]
        set_crm_provider_var: bool = True,
    ) -> dict[str, str]:
        """Build the exact CRM environment variable dict for ``dev-server.mjs``.

        Args:
            providers: Subset of providers to configure (default: all 5).
            jobber_mode: ``"graphql"`` (default) or ``"webhook"``.
            hcp_mode: ``"rest"`` (default) or ``"webhook"``.
            webhook_secret: Override ``CRM_WEBHOOK_SECRET``; pass ``None`` to omit.
            set_crm_provider_var: If True, also set ``CRM_PROVIDER`` CSV list.
        """
        selected = list(ALL_PROVIDERS if providers is None else providers)
        for p in selected:
            if p not in ALL_PROVIDERS:
                raise ValueError(f"Unknown CRM provider: {p!r}")
        if jobber_mode not in ("graphql", "webhook"):
            raise ValueError(f"Invalid jobber_mode: {jobber_mode!r}")
        if hcp_mode not in ("rest", "webhook"):
            raise ValueError(f"Invalid hcp_mode: {hcp_mode!r}")

        env: dict[str, str] = {}
        if set_crm_provider_var and selected:
            env["CRM_PROVIDER"] = ",".join(selected)

        if "formspree" in selected:
            env["FORMSPREE_FORM_ID"] = self.formspree_form_id
            env["FORMSPREE_BASE_URL"] = self.formspree_base_url

        if "resend" in selected:
            env["RESEND_API_KEY"] = self.resend_api_key
            env["RESEND_FROM_EMAIL"] = self.resend_from_email
            env["RESEND_TO_EMAIL"] = self.resend_to_email
            env["RESEND_BASE_URL"] = self.resend_base_url

        if "jobber" in selected:
            if jobber_mode == "graphql":
                env["JOBBER_ACCESS_TOKEN"] = self.jobber_access_token
                env["JOBBER_GRAPHQL_URL"] = self.jobber_graphql_url
            else:
                env["JOBBER_WEBHOOK_URL"] = self.jobber_webhook_url

        if "housecallpro" in selected:
            if hcp_mode == "rest":
                env["HCP_API_KEY"] = self.hcp_api_key
                env["HCP_BASE_URL"] = self.hcp_base_url
            else:
                env["HCP_WEBHOOK_URL"] = self.hcp_webhook_url

        if "webhook" in selected:
            env["CRM_WEBHOOK_URL"] = self.webhook_url
            effective_secret = (
                self.webhook_secret if webhook_secret is ... else webhook_secret
            )
            if effective_secret is not None:
                env["CRM_WEBHOOK_SECRET"] = effective_secret

        return env

    # ------------------------------------------------------------------
    # Control & Inspection API
    # ------------------------------------------------------------------

    def clear(self) -> None:
        """Clear all recorded requests AND reset all provider modes to healthy."""
        with self._lock:
            self._requests.clear()
            for name in ALL_PROVIDERS:
                self._modes[name] = ProviderConfig()

    def clear_requests(self) -> None:
        """Clear recorded requests while keeping active fault-injection modes."""
        with self._lock:
            self._requests.clear()

    def get_requests(self, provider: str | None = None) -> list[RecordedRequest]:
        """Return a thread-safe snapshot of recorded requests (optionally filtered)."""
        with self._lock:
            if provider is None:
                return list(self._requests)
            return [r for r in self._requests if r.provider == provider]

    def set_mode(
        self,
        provider: str,
        *,
        status: int = 200,
        fail_on_path: str | None = None,
        delay_sec: float = 0.0,
        response_body: Any = None,
        graphql_errors: list[dict[str, Any]] | None = None,
        user_errors: dict[str, list[dict[str, Any]]] | None = None,
        strict_auth: bool = True,
    ) -> None:
        """Configure deterministic fault injection and auth validation for a provider."""
        if provider not in ALL_PROVIDERS:
            raise ValueError(f"Unknown CRM provider: {provider!r}")
        with self._lock:
            self._modes[provider] = ProviderConfig(
                status=status,
                fail_on_path=fail_on_path,
                delay_sec=delay_sec,
                response_body=response_body,
                graphql_errors=graphql_errors,
                user_errors=user_errors,
                strict_auth=strict_auth,
            )

    def _get_mode(self, provider: str) -> ProviderConfig:
        with self._lock:
            cfg = self._modes[provider]
            return ProviderConfig(
                status=cfg.status,
                fail_on_path=cfg.fail_on_path,
                delay_sec=cfg.delay_sec,
                response_body=cfg.response_body,
                graphql_errors=list(cfg.graphql_errors) if cfg.graphql_errors else None,
                user_errors=(
                    {k: list(v) for k, v in cfg.user_errors.items()}
                    if cfg.user_errors
                    else None
                ),
                strict_auth=cfg.strict_auth,
            )

    def _next_id(self) -> int:
        with self._lock:
            return next(self._id_counter)

    def _record(
        self,
        *,
        provider: str,
        method: str,
        path: str,
        headers: dict[str, str],
        raw_body: bytes,
        json_body: Any,
        response_status: int,
        response_body: Any,
    ) -> None:
        entry = RecordedRequest(
            provider=provider,
            method=method,
            path=path,
            headers=headers,
            raw_body=raw_body,
            json_body=json_body,
            response_status=response_status,
            response_body=response_body,
            timestamp=time.time(),
        )
        with self._lock:
            self._requests.append(entry)

    # ------------------------------------------------------------------
    # Per-Provider Protocol Dispatch
    # ------------------------------------------------------------------

    def _dispatch(
        self,
        provider: str,
        method: str,
        raw_path: str,
        headers: dict[str, str],
        raw_body: bytes,
    ) -> tuple[int, Any]:
        mode = self._get_mode(provider)
        if mode.delay_sec > 0:
            time.sleep(mode.delay_sec)

        path = urlsplit(raw_path).path
        json_body: Any = None
        json_valid = False
        if raw_body:
            try:
                json_body = json.loads(raw_body.decode("utf-8"))
                json_valid = True
            except Exception:
                json_valid = False

        if provider == "formspree":
            status, body = self._handle_formspree(
                method, path, headers, json_body, json_valid, mode
            )
        elif provider == "resend":
            status, body = self._handle_resend(
                method, path, headers, json_body, json_valid, mode
            )
        elif provider == "jobber":
            status, body = self._handle_jobber(
                method, path, headers, json_body, json_valid, mode
            )
        elif provider == "housecallpro":
            status, body = self._handle_housecallpro(
                method, path, headers, json_body, json_valid, mode
            )
        elif provider == "webhook":
            status, body = self._handle_webhook(
                method, path, headers, json_body, json_valid, mode
            )
        else:
            status, body = 404, {"error": f"Unknown provider {provider}"}

        # Record BEFORE returning the HTTP response so every probe is inspectable.
        self._record(
            provider=provider,
            method=method,
            path=raw_path,
            headers=headers,
            raw_body=raw_body,
            json_body=json_body,
            response_status=status,
            response_body=body,
        )
        return status, body

    def _should_inject_http_failure(self, path: str, mode: ProviderConfig) -> bool:
        if mode.status >= 400:
            if mode.fail_on_path is None:
                return True
            return path == mode.fail_on_path
        return False

    def _handle_formspree(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        json_body: Any,
        json_valid: bool,
        mode: ProviderConfig,
    ) -> tuple[int, Any]:
        if method != "POST":
            return 405, {"error": "Method not allowed"}
        if not path.startswith("/f/") or len(path) <= 3 or "/" in path[3:]:
            return 404, {"error": "Formspree endpoint must be /f/{formId}"}
        accept = headers.get("accept", "").lower()
        if "application/json" not in accept:
            return 400, {"error": "Formspree requires Accept: application/json"}
        ctype = headers.get("content-type", "").lower()
        if "application/json" not in ctype or not json_valid or not isinstance(json_body, dict):
            return 400, {"error": "Formspree requires valid JSON object body"}
        if self._should_inject_http_failure(path, mode):
            body = mode.response_body if mode.response_body is not None else {
                "error": "Injected Formspree error"
            }
            return mode.status, body
        body = mode.response_body if mode.response_body is not None else {
            "ok": True,
            "next": "/thanks",
        }
        healthy_status = mode.status if 200 <= mode.status < 400 else 200
        return healthy_status, body

    def _handle_resend(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        json_body: Any,
        json_valid: bool,
        mode: ProviderConfig,
    ) -> tuple[int, Any]:
        if method != "POST":
            return 405, {"error": "Method not allowed"}
        if path != "/emails":
            return 404, {"error": "Resend endpoint must be /emails"}
        if mode.strict_auth:
            auth = headers.get("authorization", "")
            if auth != f"Bearer {self.resend_api_key}":
                return 401, {"name": "validation_error", "message": "Invalid Bearer token"}
        ctype = headers.get("content-type", "").lower()
        if "application/json" not in ctype or not json_valid or not isinstance(json_body, dict):
            return 400, {"message": "Resend requires valid JSON body"}
        required_keys = ("from", "to", "subject")
        missing = [k for k in required_keys if not json_body.get(k)]
        if missing or not (json_body.get("html") or json_body.get("text")):
            return 422, {
                "message": "Resend requires from, to, subject, and html or text",
                "missing": missing,
            }
        if self._should_inject_http_failure(path, mode):
            body = mode.response_body if mode.response_body is not None else {
                "message": "Injected Resend failure"
            }
            return mode.status, body
        body = mode.response_body if mode.response_body is not None else {
            "id": f"re_mock_{self._next_id():04d}",
        }
        healthy_status = mode.status if 200 <= mode.status < 400 else 200
        return healthy_status, body

    def _handle_jobber(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        json_body: Any,
        json_valid: bool,
        mode: ProviderConfig,
    ) -> tuple[int, Any]:
        if method != "POST":
            return 405, {"error": "Method not allowed"}

        # Webhook bridge mode
        if path == "/jobber-webhook":
            ctype = headers.get("content-type", "").lower()
            if "application/json" not in ctype or not json_valid:
                return 400, {"error": "Jobber webhook requires valid JSON body"}
            if self._should_inject_http_failure(path, mode):
                body = mode.response_body if mode.response_body is not None else {
                    "error": "Injected Jobber webhook failure"
                }
                return mode.status, body
            body = mode.response_body if mode.response_body is not None else {
                "ok": True,
                "provider": "jobber-webhook",
            }
            healthy_status = mode.status if 200 <= mode.status < 400 else 200
            return healthy_status, body

        # Direct GraphQL mode
        if path != "/api/graphql":
            return 404, {"error": "Jobber GraphQL endpoint must be /api/graphql"}

        if mode.strict_auth:
            auth = headers.get("authorization", "")
            if auth != f"Bearer {self.jobber_access_token}":
                return 401, {"errors": [{"message": "Unauthorized Jobber token"}]}

        version = headers.get("x-jobber-graphql-version", "")
        if version != JOBBER_REQUIRED_VERSION:
            return 400, {
                "errors": [
                    {
                        "message": (
                            f"Missing or invalid X-JOBBER-GRAPHQL-VERSION header "
                            f"(expected {JOBBER_REQUIRED_VERSION}, got {version!r})"
                        )
                    }
                ]
            }

        ctype = headers.get("content-type", "").lower()
        if (
            "application/json" not in ctype
            or not json_valid
            or not isinstance(json_body, dict)
            or not isinstance(json_body.get("query"), str)
        ):
            return 400, {"errors": [{"message": "Jobber GraphQL requires JSON {query}"}]}

        if self._should_inject_http_failure(path, mode):
            body = mode.response_body if mode.response_body is not None else {
                "errors": [{"message": "Injected Jobber HTTP failure"}]
            }
            return mode.status, body

        if mode.graphql_errors:
            return 200, {"data": None, "errors": mode.graphql_errors}

        query = json_body["query"]
        data: dict[str, Any] = {}
        user_errors_cfg = mode.user_errors or {}

        if "clientCreate" in query:
            uerrs = user_errors_cfg.get("clientCreate", [])
            data["clientCreate"] = {
                "client": None if uerrs else {"id": f"gid://jobber/Client/{self._next_id():04d}"},
                "userErrors": uerrs,
            }
        if "requestCreate" in query:
            uerrs = user_errors_cfg.get("requestCreate", [])
            data["requestCreate"] = {
                "request": None if uerrs else {"id": f"gid://jobber/Request/{self._next_id():04d}"},
                "userErrors": uerrs,
            }
        if not data:
            return 400, {
                "errors": [
                    {"message": "Unsupported Jobber mutation; expected clientCreate or requestCreate"}
                ]
            }

        body = mode.response_body if mode.response_body is not None else {"data": data}
        return 200, body

    def _handle_housecallpro(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        json_body: Any,
        json_valid: bool,
        mode: ProviderConfig,
    ) -> tuple[int, Any]:
        if method != "POST":
            return 405, {"error": "Method not allowed"}

        # CRITICAL wire rule: Housecall Pro API has NO /v1 prefix!
        if path == "/v1" or path.startswith("/v1/"):
            return 404, {"error": "Housecall Pro API has no /v1 prefix"}

        # Webhook bridge mode
        if path == "/hcp-webhook":
            ctype = headers.get("content-type", "").lower()
            if "application/json" not in ctype or not json_valid:
                return 400, {"error": "Housecall Pro webhook requires valid JSON body"}
            if self._should_inject_http_failure(path, mode):
                body = mode.response_body if mode.response_body is not None else {
                    "error": "Injected HCP webhook failure"
                }
                return mode.status, body
            body = mode.response_body if mode.response_body is not None else {
                "ok": True,
                "provider": "hcp-webhook",
            }
            healthy_status = mode.status if 200 <= mode.status < 400 else 200
            return healthy_status, body

        # Direct REST mode: POST /customers and POST /leads
        if path not in ("/customers", "/leads"):
            return 404, {"error": f"Unknown Housecall Pro endpoint: {path}"}

        if mode.strict_auth:
            auth = headers.get("authorization", "")
            # Explicitly reject Bearer auth; HCP requires `Token <key>`.
            if auth.lower().startswith("bearer "):
                return 401, {"error": "Housecall Pro requires 'Authorization: Token <key>', not Bearer"}
            if auth != f"Token {self.hcp_api_key}":
                return 401, {"error": "Invalid Housecall Pro Authorization Token"}

        ctype = headers.get("content-type", "").lower()
        if "application/json" not in ctype or not json_valid or not isinstance(json_body, dict):
            return 400, {"error": "Housecall Pro requires valid JSON object body"}

        if self._should_inject_http_failure(path, mode):
            body = mode.response_body if mode.response_body is not None else {
                "error": f"Injected Housecall Pro failure on {path}"
            }
            return mode.status, body

        healthy_status = mode.status if (200 <= mode.status < 400 and mode.status != 200) else 201
        if path == "/customers":
            body = mode.response_body if mode.response_body is not None else {
                "id": f"cus_mock_{self._next_id():04d}",
            }
            return healthy_status, body

        body = mode.response_body if mode.response_body is not None else {
            "id": f"lead_mock_{self._next_id():04d}",
        }
        return healthy_status, body

    def _handle_webhook(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        json_body: Any,
        json_valid: bool,
        mode: ProviderConfig,
    ) -> tuple[int, Any]:
        if method != "POST":
            return 405, {"error": "Method not allowed"}
        if path != "/webhook":
            return 404, {"error": "Generic webhook endpoint must be /webhook"}
        ctype = headers.get("content-type", "").lower()
        if "application/json" not in ctype or not json_valid:
            return 400, {"error": "Generic webhook requires valid JSON body"}
        if mode.strict_auth and self.webhook_secret:
            sent_secret = headers.get("x-webhook-secret", "")
            if sent_secret != self.webhook_secret:
                return 401, {"error": "Missing or invalid X-Webhook-Secret"}
        if self._should_inject_http_failure(path, mode):
            body = mode.response_body if mode.response_body is not None else {
                "error": "Injected webhook failure"
            }
            return mode.status, body
        body = mode.response_body if mode.response_body is not None else {
            "ok": True,
            "received": True,
        }
        healthy_status = mode.status if 200 <= mode.status < 400 else 200
        return healthy_status, body

    def _make_handler(self, provider: str) -> type[BaseHTTPRequestHandler]:
        cluster = self

        class _ProviderHandler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                return

            def _handle_any(self) -> None:
                length_hdr = self.headers.get("Content-Length")
                length = int(length_hdr) if length_hdr and length_hdr.isdigit() else 0
                raw_body = self.rfile.read(length) if length > 0 else b""
                headers = {k.lower(): v for k, v in self.headers.items()}
                status, resp_body = cluster._dispatch(
                    provider=provider,
                    method=self.command,
                    raw_path=self.path,
                    headers=headers,
                    raw_body=raw_body,
                )
                payload = json.dumps(resp_body).encode("utf-8")
                try:
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Length", str(len(payload)))
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.wfile.write(payload)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def do_POST(self) -> None:  # noqa: N802
                self._handle_any()

            def do_GET(self) -> None:  # noqa: N802
                self._handle_any()

            def do_PUT(self) -> None:  # noqa: N802
                self._handle_any()

            def do_DELETE(self) -> None:  # noqa: N802
                self._handle_any()

        return _ProviderHandler
