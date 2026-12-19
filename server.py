#!/usr/bin/env python3
"""Static server for csv.mybug.dev with privacy-first traffic logging.

Replaces `python3 -m http.server`, whose journal lines had no
User-Agent/referrer, so real visitors could not be separated from
our own verification sweeps and SiteWatch probes.

One JSON line per request on stdout (systemd journal):
  ts, method, path, status, ref_host, ua_class, visitor
- path: URL path only, plus utm_* params (campaign measurement);
  every other query value is dropped.
- ref_host: referrer hostname only, never the full referrer URL.
- ua_class: bot / self-probe / browser / other (no raw UA stored).
- visitor: first 12 hex of sha256(date + client IP); the raw IP is
  never logged, and the hash rotates daily so it cannot track a
  person across days. Behind cloudflared the client IP arrives in
  CF-Connecting-IP / X-Forwarded-For.
No cookies, no fingerprinting, no third-party analytics.
"""
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

BOT_MARKERS = (
    "bot", "crawl", "spider", "slurp", "bingpreview", "facebookexternalhit",
    "headless", "python-requests", "python-urllib", "curl/", "wget/",
    "go-http-client", "okhttp", "java/", "libwww", "scrapy", "httpclient",
)
SELF_MARKERS = ("sitewatch", "linh-reader", "linh-watchdog", "csv-doctor-probe")


def ua_class(ua: str) -> str:
    low = (ua or "").lower()
    if any(m in low for m in SELF_MARKERS):
        return "self-probe"
    if any(m in low for m in BOT_MARKERS):
        return "bot"
    if "mozilla/" in low:
        return "browser"
    return "other"


def clean_path(raw: str) -> str:
    parts = urlsplit(raw or "/")
    utm = [(k, v[:80]) for k, v in parse_qsl(parts.query)
           if k.startswith("utm_")]
    if utm:
        return parts.path + "?" + "&".join(f"{k}={v}" for k, v in utm)
    return parts.path


def ref_host(referrer: str) -> str:
    if not referrer:
        return ""
    try:
        return (urlsplit(referrer).hostname or "")[:100]
    except ValueError:
        return ""


def visitor_hash(ip: str, day: str) -> str:
    return hashlib.sha256(f"{day}:{ip}".encode()).hexdigest()[:12]


# Every page is self-contained (inline script/style, no third-party
# resources, tools run 100% in-browser), so the policy can stay tight:
# only inline script/style is allowed, plus data:/blob: for the
# download/preview features the tools generate locally.
CSP = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "media-src 'self' blob:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "frame-ancestors 'self'"
)


class Handler(SimpleHTTPRequestHandler):
    server_version = "CSVDoctor"
    sys_version = ""

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        super().end_headers()

    def log_message(self, fmt, *args):  # silence default access log
        pass

    def log_request(self, code="-", size="-"):
        now = datetime.now(timezone.utc)
        ip = (self.headers.get("CF-Connecting-IP")
              or (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
              or self.client_address[0])
        entry = {
            "ts": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "method": self.command,
            "path": clean_path(self.path),
            "status": int(code) if str(code).isdigit() else str(code),
            "ref_host": ref_host(self.headers.get("Referer", "")),
            "ua_class": ua_class(self.headers.get("User-Agent", "")),
            "visitor": visitor_hash(ip, now.strftime("%Y-%m-%d")),
        }
        print(json.dumps(entry, separators=(",", ":")), flush=True)


def main():
    port = int(os.environ.get("PORT", "8088"))
    bind = os.environ.get("BIND", "127.0.0.1")
    root = os.path.dirname(os.path.abspath(__file__))
    os.chdir(root)
    server = ThreadingHTTPServer((bind, port), Handler)
    print(f"csv-doctor serving {root} on {bind}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
