"""Opaque-box End-to-End (E2E) test suite for uprightfence.com.

Modules in this package are strictly lazy at import time so unittest discovery
and ``run_e2e.py --self-test`` execute without launching the site dev server
or headless Chromium prematurely.
"""
