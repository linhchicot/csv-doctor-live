#!/usr/bin/env python3
"""Tests for the free website checker SSRF guards. Run: python3 tests/test_site_checker.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from server import extract_title, is_public_ip, rate_limited, security_grade, validate_url_syntax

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

STRONG={"content-security-policy":"default-src 'self'; frame-ancestors 'self'",
 "strict-transport-security":"max-age=31536000; includeSubDomains",
 "x-frame-options":"SAMEORIGIN","x-content-type-options":"nosniff",
 "referrer-policy":"strict-origin-when-cross-origin"}
g=security_grade("https",STRONG,60)
check("grade strong A/100",(g["grade"],g["score"],g["cap"]),("A",100,None))
check("grade checks sum to score",sum(c["points"] for c in g["checks"]),100)
check("grade check maxes sum 100",sum(c["max"] for c in g["checks"]),100)
g=security_grade("http",STRONG,None)
check("grade http capped F/49",(g["grade"],g["score"],g["cap"]),("F",49,49))
g=security_grade("https",STRONG,0)
check("grade expired capped F/39",(g["grade"],g["score"],g["cap"]),("F",39,39))
g=security_grade("https",{},10)
check("grade bare https expiring F/25",(g["grade"],g["score"]),("F",25))
weak=dict(STRONG); weak["content-security-policy"]="default-src * 'unsafe-inline' 'unsafe-eval'"
g=security_grade("https",weak,60)
check("grade unsafe csp loses points",[c["points"] for c in g["checks"] if c["id"]=="csp"],[16])
weak=dict(STRONG); weak["strict-transport-security"]="max-age=300"
g=security_grade("https",weak,60)
check("grade short hsts partial",[c["points"] for c in g["checks"] if c["id"]=="hsts"],[8])
g=security_grade("https",{"content-security-policy":"frame-ancestors 'none'"},90)
check("grade frame-ancestors counts as framing",
      [c["points"] for c in g["checks"] if c["id"]=="framing"],[10])
g=security_grade("https",{"referrer-policy":"unsafe-url","x-content-type-options":"sniff"},90)
check("grade unsafe-url partial",[c["points"] for c in g["checks"] if c["id"]=="referrer"],[3])
check("grade non-nosniff partial",[c["points"] for c in g["checks"] if c["id"]=="nosniff"],[3])
check("grade never echoes header values",
      "unsafe-url" in str(security_grade("https",{"x-custom":"<script>"},90)),False)
for days,want in [(30,15),(29,10),(14,10),(13,5),(1,5)]:
    g=security_grade("https",{},days)
    check(f"grade ssl window {days}d",[c["points"] for c in g["checks"] if c["id"]=="ssl"],[want])

failed=[c for c in checks if not c[1]]
for name,ok,got,want in checks:
    print(("PASS " if ok else "FAIL ")+name+("" if ok else f" got={got!r} want={want!r}"))
print(f"{len(checks)-len(failed)}/{len(checks)} passed")
sys.exit(1 if failed else 0)
