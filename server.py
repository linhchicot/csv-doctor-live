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
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import sys
import threading
import time
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, unquote, urljoin, urlsplit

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


def is_blocked_dotfile_path(raw: str) -> bool:
    """True if any URL path segment is a dotfile/dot-directory.

    The web root is a git checkout, so /.git/config, /.env and friends
    must never be served. The path is URL-decoded repeatedly (encoded
    and double-encoded dots/slashes included) and backslashes are
    treated as separators before checking each segment. The sole
    exception is a leading .well-known segment (RFC 8615); dot
    segments nested under it are still blocked.
    """
    path = urlsplit(raw or "/").path
    for _ in range(3):
        decoded = unquote(path)
        if decoded == path:
            break
        path = decoded
    segments = [s for s in path.replace("\\", "/").split("/") if s]
    for index, segment in enumerate(segments):
        if segment.startswith("."):
            if index == 0 and segment == ".well-known":
                continue
            return True
    return False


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


# --- Free one-shot website checker (lead magnet for SiteWatch) ---
# SSRF-hardened: http/https on standard ports only, no credentials,
# every resolved address must be a public IP, and the connection is
# pinned to a validated IP (Host/SNI keep the real hostname), so DNS
# rebinding between validation and connect cannot reach private nets.
SECURITY_HEADERS = (
    "content-security-policy", "strict-transport-security",
    "x-frame-options", "x-content-type-options", "referrer-policy",
)
_CHECK_SEM = threading.BoundedSemaphore(4)
_RATE = {}
_RATE_LOCK = threading.Lock()


def is_public_ip(text):
    try:
        return ipaddress.ip_address(text).is_global
    except ValueError:
        return False


def validate_url_syntax(raw):
    """Return (scheme, host, port, path_query) or raise ValueError."""
    raw = (raw or "").strip()
    if not raw or len(raw) > 2048:
        raise ValueError("empty or too long URL")
    if "://" not in raw:
        raw = "https://" + raw
    parts = urlsplit(raw)
    if parts.scheme not in ("http", "https"):
        raise ValueError("only http/https URLs can be checked")
    if parts.username or parts.password:
        raise ValueError("URLs with credentials are not accepted")
    host = (parts.hostname or "").rstrip(".").lower()
    if not host or host == "localhost" or host.endswith(
            (".local", ".internal", ".lan", ".home")):
        raise ValueError("that host cannot be checked")
    try:
        host_ascii = host.encode("idna").decode("ascii")
    except (UnicodeError, ValueError):
        raise ValueError("invalid hostname")
    default_port = 443 if parts.scheme == "https" else 80
    try:
        port = parts.port or default_port
    except ValueError:
        raise ValueError("invalid port")
    if port != default_port:
        raise ValueError("only standard ports (80/443) can be checked")
    path = parts.path or "/"
    if parts.query:
        path += "?" + parts.query
    return parts.scheme, host_ascii, port, path


def resolve_public(host, port):
    infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    ips = []
    for info in infos:
        ip = info[4][0]
        if ip not in ips:
            ips.append(ip)
    if not ips or not all(is_public_ip(ip) for ip in ips):
        raise ValueError("that host does not resolve to a public address")
    return ips


def extract_title(body):
    m = re.search(rb"<title[^>]*>(.*?)</title>", body, re.I | re.S)
    if not m:
        return ""
    text = re.sub(rb"<[^>]+>", b"", m.group(1))
    return text.decode("utf-8", "replace").strip()[:200]


def _fetch_once(scheme, host, port, path):
    ip = resolve_public(host, port)[0]
    started = time.monotonic()
    cert_expiry = None
    if scheme == "https":
        ctx = ssl.create_default_context()
        raw_sock = socket.create_connection((ip, port), timeout=8)
        try:
            sock = ctx.wrap_socket(raw_sock, server_hostname=host)
        except Exception:
            raw_sock.close()
            raise
        cert = sock.getpeercert() or {}
        cert_expiry = cert.get("notAfter")
        conn = http.client.HTTPSConnection(host, port, timeout=8)
        conn.sock = sock
    else:
        conn = http.client.HTTPConnection(ip, port, timeout=8)
    try:
        conn.putrequest("GET", path, skip_host=True, skip_accept_encoding=True)
        conn.putheader("Host", host)
        conn.putheader("User-Agent",
                       "SiteWatch-Checker/1.0 (+https://csv.mybug.dev/sitewatch.html)")
        conn.putheader("Accept", "text/html,*/*;q=0.5")
        conn.putheader("Accept-Encoding", "identity")
        conn.putheader("Connection", "close")
        conn.endheaders()
        resp = conn.getresponse()
        body = resp.read(262144)
        headers = {k.lower(): v for k, v in resp.getheaders()}
        return {
            "status": resp.status,
            "headers": headers,
            "body": body,
            "latency_ms": round((time.monotonic() - started) * 1000),
            "cert_expiry": cert_expiry,
        }
    finally:
        conn.close()


def security_grade(scheme, headers, ssl_days):
    """Deterministic A-F grade from observable signals only (100 pts).

    Transport 20 + SSL window 15 + CSP 20 + HSTS 15 + framing 10 +
    nosniff 10 + referrer-policy 10. This is NOT a vulnerability scan:
    no CVE, DNS, or application testing. Plain HTTP caps the score at
    49 and an expired certificate at 39, whatever the headers say.
    Header values are never echoed back; details are static strings.
    """
    h = {k.lower(): (v or "") for k, v in (headers or {}).items()}
    https = scheme == "https"
    checks = []

    def add(cid, label, points, maximum, detail, fix):
        status = "pass" if points == maximum else ("warn" if points else "fail")
        checks.append({"id": cid, "label": label, "points": points,
                       "max": maximum, "status": status,
                       "detail": detail, "fix": fix})

    add("transport", "HTTPS transport", 20 if https else 0, 20,
        "Served over HTTPS." if https else "Served over plain HTTP.",
        "" if https else "Serve the page over HTTPS and redirect HTTP to it.")

    if not https:
        ssl_pts, ssl_detail = 0, "No TLS certificate on plain HTTP."
    elif ssl_days is None:
        ssl_pts, ssl_detail = 0, "Certificate expiry could not be read."
    elif ssl_days >= 30:
        ssl_pts, ssl_detail = 15, "Certificate valid for 30+ more days."
    elif ssl_days >= 14:
        ssl_pts, ssl_detail = 10, "Certificate expires within 30 days."
    elif ssl_days >= 1:
        ssl_pts, ssl_detail = 5, "Certificate expires within 14 days."
    else:
        ssl_pts, ssl_detail = 0, "Certificate is expired."
    add("ssl", "SSL certificate window", ssl_pts, 15, ssl_detail,
        "" if ssl_pts == 15 else "Renew the certificate and automate renewal.")

    csp = h.get("content-security-policy", "").lower()
    if not csp:
        add("csp", "Content-Security-Policy", 0, 20, "Header missing.",
            "Add a Content-Security-Policy header.")
    else:
        weak = [t for t in ("'unsafe-inline'", "'unsafe-eval'") if t in csp]
        scoped = "default-src" in csp or "script-src" in csp
        pts = 12 + (8 if scoped and not weak else 4 if scoped or not weak else 0)
        detail = ("Present, scoped, no unsafe-inline/eval." if pts == 20 else
                  "Present but weakened by " + ", ".join(weak) + "." if weak else
                  "Present but no default-src/script-src scope.")
        add("csp", "Content-Security-Policy", pts, 20, detail,
            "" if pts == 20 else "Scope CSP with default-src/script-src and drop unsafe-inline/eval where possible.")

    hsts = h.get("strict-transport-security", "").lower()
    if not https or not hsts:
        add("hsts", "Strict-Transport-Security", 0, 15,
            "Missing (or ignored on plain HTTP)." if https else "Ignored on plain HTTP.",
            "Add Strict-Transport-Security with max-age of at least 180 days.")
    else:
        m = re.search(r"max-age\s*=\s*(\d+)", hsts)
        age = int(m.group(1)) if m else 0
        pts = 8 + (4 if age >= 15552000 else 0) + (3 if "includesubdomains" in hsts else 0)
        add("hsts", "Strict-Transport-Security", pts, 15,
            "Present with max-age >= 180 days and includeSubDomains." if pts == 15
            else "Present but short max-age or no includeSubDomains.",
            "" if pts == 15 else "Raise max-age to at least 15552000 and add includeSubDomains.")

    framed = bool(h.get("x-frame-options")) or "frame-ancestors" in csp
    add("framing", "Clickjacking protection (X-Frame-Options / frame-ancestors)",
        10 if framed else 0, 10,
        "Framing is restricted." if framed else "No framing restriction found.",
        "" if framed else "Add X-Frame-Options or CSP frame-ancestors.")

    nosniff = h.get("x-content-type-options", "").strip().lower()
    add("nosniff", "X-Content-Type-Options",
        10 if nosniff == "nosniff" else 3 if nosniff else 0, 10,
        "Set to nosniff." if nosniff == "nosniff" else
        "Present but not nosniff." if nosniff else "Header missing.",
        "" if nosniff == "nosniff" else "Set X-Content-Type-Options: nosniff.")

    ref = h.get("referrer-policy", "").strip().lower()
    strong_ref = ("strict-origin-when-cross-origin", "strict-origin",
                  "same-origin", "no-referrer")
    ref_pts = 10 if ref in strong_ref else 3 if ref == "unsafe-url" else 7 if ref else 0
    add("referrer", "Referrer-Policy", ref_pts, 10,
        "Strong policy set." if ref_pts == 10 else
        "unsafe-url leaks full URLs cross-origin." if ref == "unsafe-url" else
        "Present; a stricter policy scores full points." if ref else "Header missing.",
        "" if ref_pts == 10 else "Set Referrer-Policy: strict-origin-when-cross-origin.")

    score = sum(c["points"] for c in checks)
    cap = None
    if not https:
        cap = 49
    if https and ssl_days is not None and ssl_days < 1:
        cap = 39
    if cap is not None:
        score = min(score, cap)
    grade = ("A" if score >= 90 else "B" if score >= 80 else "C" if score >= 70
             else "D" if score >= 60 else "E" if score >= 50 else "F")
    return {"grade": grade, "score": score, "max": 100, "cap": cap,
            "checks": checks,
            "method": "Observable signals only: HTTPS, SSL window, CSP, HSTS, "
                      "framing, nosniff, referrer-policy. Not a vulnerability scan."}


def check_website(raw_url):
    scheme, host, port, path = validate_url_syntax(raw_url)
    url = f"{scheme}://{host}{path}"
    redirects = []
    for _ in range(4):
        result = _fetch_once(scheme, host, port, path)
        location = result["headers"].get("location", "")
        if result["status"] in (301, 302, 303, 307, 308) and location:
            redirects.append({"url": url, "status": result["status"]})
            url = urljoin(url, location)
            scheme, host, port, path = validate_url_syntax(url)
            continue
        break
    headers = result["headers"]
    present = [h for h in SECURITY_HEADERS if h in headers]
    ssl_days = None
    if result["cert_expiry"]:
        try:
            expiry = datetime.strptime(
                result["cert_expiry"], "%b %d %H:%M:%S %Y %Z"
            ).replace(tzinfo=timezone.utc)
            ssl_days = (expiry - datetime.now(timezone.utc)).days
        except ValueError:
            ssl_days = None
    return {
        "url": url,
        "status": result["status"],
        "ok": 200 <= result["status"] < 400,
        "latency_ms": result["latency_ms"],
        "title": extract_title(result["body"]),
        "redirects": redirects,
        "security_headers": {
            "present": present,
            "missing": [h for h in SECURITY_HEADERS if h not in headers],
            "score": f"{len(present)}/{len(SECURITY_HEADERS)}",
        },
        "ssl_days_left": ssl_days,
        "security_grade": security_grade(scheme, headers, ssl_days),
        "server": headers.get("server", "")[:80],
    }


def rate_limited(visitor, now=None, limit=12, window=60):
    now = time.time() if now is None else now
    with _RATE_LOCK:
        hits = [t for t in _RATE.get(visitor, []) if now - t < window]
        if len(hits) >= limit:
            _RATE[visitor] = hits
            return True
        hits.append(now)
        _RATE[visitor] = hits
        return False


class Handler(SimpleHTTPRequestHandler):
    server_version = "CSVDoctor"
    sys_version = ""

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        super().end_headers()


    def _blocked_dotfile(self):
        if not is_blocked_dotfile_path(self.path):
            return False
        body = b"404 Not Found\n"
        self.send_response(404)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return True

    def do_GET(self):
        if self._blocked_dotfile():
            return
        if urlsplit(self.path).path == "/api/check":
            self.handle_check()
            return
        super().do_GET()

    def do_HEAD(self):
        if self._blocked_dotfile():
            return
        super().do_HEAD()

    def _send_json(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def handle_check(self):
        now = datetime.now(timezone.utc)
        ip = (self.headers.get("CF-Connecting-IP")
              or (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
              or self.client_address[0])
        visitor = visitor_hash(ip, now.strftime("%Y-%m-%d"))
        if rate_limited(visitor):
            self._send_json(429, {"error": "Too many checks - wait a minute and retry."})
            return
        params = dict(parse_qsl(urlsplit(self.path).query))
        if not _CHECK_SEM.acquire(blocking=False):
            self._send_json(429, {"error": "Checker is busy - retry in a few seconds."})
            return
        try:
            self._send_json(200, check_website(params.get("url", "")))
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})
        except (OSError, ssl.SSLError, http.client.HTTPException):
            self._send_json(502, {"error": "Could not reach that site (DNS, TLS or timeout)."})
        finally:
            _CHECK_SEM.release()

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
