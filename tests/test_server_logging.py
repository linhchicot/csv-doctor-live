#!/usr/bin/env python3
"""Tests for server.py privacy-first logging helpers. Run: python3 tests/test_server_logging.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from server import CSP, clean_path, ref_host, ua_class, visitor_hash  # noqa: E402

checks = []


def check(name, got, want):
    checks.append((name, got == want, got, want))


check("browser UA", ua_class("Mozilla/5.0 (Windows NT 10.0) Chrome/130"), "browser")
check("googlebot", ua_class("Mozilla/5.0 (compatible; Googlebot/2.1)"), "bot")
check("curl", ua_class("curl/8.0"), "bot")
check("sitewatch probe", ua_class("SiteWatch/1.0 (+https://csv.mybug.dev/sitewatch.html)"), "self-probe")
check("empty UA", ua_class(""), "other")
check("path drops non-utm query", clean_path("/x.html?email=a@b.c&token=secret"), "/x.html")
check("path keeps utm", clean_path("/x.html?utm_source=dev.to&utm_campaign=pilot&x=1"),
      "/x.html?utm_source=dev.to&utm_campaign=pilot")
check("ref host only", ref_host("https://dev.to/linhchicot/some-post?x=1"), "dev.to")
check("ref empty", ref_host(""), "")
check("visitor hash stable same day", visitor_hash("1.2.3.4", "2026-12-19"),
      visitor_hash("1.2.3.4", "2026-12-19"))
check("visitor hash rotates daily",
      visitor_hash("1.2.3.4", "2026-12-19") == visitor_hash("1.2.3.4", "2026-12-20"), False)
check("visitor hash hides IP", "1.2.3.4" in visitor_hash("1.2.3.4", "2026-12-19"), False)

check("csp default self", "default-src 'self'" in CSP, True)
check("csp blocks objects", "object-src 'none'" in CSP, True)
check("csp frame ancestors self", "frame-ancestors 'self'" in CSP, True)
check("csp no wildcard host", "*" in CSP, False)
check("csp no external scheme", "http:" in CSP or "https:" in CSP, False)
check("csp allows local blob downloads", "blob:" in CSP, True)

failed = [c for c in checks if not c[1]]
for name, ok, got, want in checks:
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" got={got!r} want={want!r}"))
print(f"{len(checks) - len(failed)}/{len(checks)} PASS")
sys.exit(1 if failed else 0)
