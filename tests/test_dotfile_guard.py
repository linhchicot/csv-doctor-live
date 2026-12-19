#!/usr/bin/env python3
"""Tests for the dotfile guard in server.py.

The web root is a git checkout; /.git/config was publicly served (200)
before this guard. Run: python3 tests/test_dotfile_guard.py
"""
import http.client
import os
import sys
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from server import Handler, is_blocked_dotfile_path  # noqa: E402

checks = []


def check(name, got, want):
    checks.append((name, got == want, got, want))


# Unit: blocked
for path in (
    "/.git/config",
    "/.git/HEAD",
    "/.env",
    "/.hidden",
    "/%2egit/config",          # encoded dot
    "/.git%2fconfig",          # encoded slash
    "/%252egit/config",        # double-encoded dot
    "/tools/.hidden/file.txt",  # nested dot segment
    "/tools/%2eenv",           # nested encoded dot
    "/.well-known/.env",       # dot segment under .well-known
    "/x/.well-known/y",        # .well-known only allowed leading
    "/..%2f.git/config",
    "/.git\\config",           # backslash separator
):
    check(f"blocked {path}", is_blocked_dotfile_path(path), True)

# Unit: allowed
for path in (
    "/",
    "/index.html",
    "/.well-known/security.txt",
    "/.well-known",
    "/tools/csv-to-json.html",
    "/file.name.html",
    "/api/check?url=example.com",
):
    check(f"allowed {path}", is_blocked_dotfile_path(path), False)

# Integration: real HTTP GET/HEAD against a temp web root that contains
# the sensitive files, proving they are not served even when present.
with tempfile.TemporaryDirectory() as root:
    os.makedirs(os.path.join(root, ".git"))
    os.makedirs(os.path.join(root, ".well-known"))
    os.makedirs(os.path.join(root, "tools", ".hidden"))
    for rel, body in (
        ("index.html", "home"),
        (os.path.join(".git", "config"), "dummy-not-a-secret"),
        (".env", "dummy-not-a-secret"),
        (os.path.join(".well-known", "security.txt"), "Contact: mailto:x@y.z"),
        (os.path.join("tools", ".hidden", "file.txt"), "dummy-not-a-secret"),
    ):
        with open(os.path.join(root, rel), "w") as fh:
            fh.write(body)

    handler = partial(Handler, directory=root)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        def fetch(method, path):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            try:
                conn.request(method, path)
                resp = conn.getresponse()
                return resp.status, resp.read().decode("utf-8", "replace")
            finally:
                conn.close()

        for method in ("GET", "HEAD"):
            for path in ("/.git/config", "/.env", "/%2egit/config",
                         "/tools/.hidden/file.txt"):
                status, body = fetch(method, path)
                check(f"{method} {path} status", status, 404)
                check(f"{method} {path} no leak",
                      "dummy-not-a-secret" in body, False)
            status, _ = fetch(method, "/")
            check(f"{method} / homepage", status, 200)
            status, _ = fetch(method, "/.well-known/security.txt")
            check(f"{method} .well-known allowed", status, 200)
    finally:
        server.shutdown()
        server.server_close()

failed = [c for c in checks if not c[1]]
for name, ok, got, want in checks:
    print(("PASS " if ok else "FAIL ") + name +
          ("" if ok else f" got={got!r} want={want!r}"))
print(f"{len(checks) - len(failed)}/{len(checks)} PASS")
sys.exit(1 if failed else 0)
