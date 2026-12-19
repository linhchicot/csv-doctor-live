#!/usr/bin/env python3
"""Tests for the free website checker SSRF guards. Run: python3 tests/test_site_checker.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from server import extract_title, is_public_ip, rate_limited, validate_url_syntax

checks=[]
def check(name, got, want): checks.append((name, got==want, got, want))
def rejects(name, url):
    try:
        validate_url_syntax(url); check(name, "accepted", "rejected")
    except ValueError:
        check(name, "rejected", "rejected")

check("bare domain defaults https", validate_url_syntax("example.com/x?a=1"),
      ("https","example.com",443,"/x?a=1"))
check("http standard port", validate_url_syntax("http://example.com:80/")[2], 80)
for name,url in [("localhost","http://localhost/"),("local suffix","https://box.local/"),
                 ("ftp scheme","ftp://example.com/"),("credentials","https://u:p@example.com/"),
                 ("nonstandard port","https://example.com:8443/"),("empty",""),
                 ("file scheme","file:///etc/passwd")]:
    rejects(name, url)
for ip,want in [("8.8.8.8",True),("127.0.0.1",False),("10.0.0.5",False),
                ("172.16.0.1",False),("192.168.1.1",False),("169.254.169.254",False),
                ("::1",False),("fe80::1",False),("not-an-ip",False)]:
    check(f"is_public_ip {ip}", is_public_ip(ip), want)
check("title extract", extract_title(b"<html><title> Hello <b>World</b> </title>"), "Hello World")
check("title missing", extract_title(b"<html></html>"), "")
check("rate limit allows", rate_limited("v1", now=1000.0, limit=2), False)
check("rate limit allows 2nd", rate_limited("v1", now=1001.0, limit=2), False)
check("rate limit blocks 3rd", rate_limited("v1", now=1002.0, limit=2), True)
check("rate limit window resets", rate_limited("v1", now=2000.0, limit=2), False)

failed=[c for c in checks if not c[1]]
for name,ok,got,want in checks:
    print(("PASS " if ok else "FAIL ")+name+("" if ok else f" got={got!r} want={want!r}"))
print(f"{len(checks)-len(failed)}/{len(checks)} passed")
sys.exit(1 if failed else 0)
