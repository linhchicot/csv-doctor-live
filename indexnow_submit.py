#!/usr/bin/env python3
"""Submit every sitemap URL to IndexNow (Bing/Yandex/etc.).

IndexNow key: the <32-hex>.txt file at repo root whose content equals its
stem; it must be live at https://csv.mybug.dev/<key>.txt before submitting.
Usage: python3 indexnow_submit.py [--dry-run]
"""
import json
import os
import re
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HOST = "csv.mybug.dev"


def find_key():
    for name in os.listdir(HERE):
        m = re.fullmatch(r"([0-9a-f]{32})\.txt", name)
        if m and open(os.path.join(HERE, name)).read().strip() == m.group(1):
            return m.group(1)
    raise SystemExit("no IndexNow key file found")


def main():
    key = find_key()
    sitemap = open(os.path.join(HERE, "sitemap.xml")).read()
    urls = re.findall(r"<loc>([^<]+)</loc>", sitemap)
    assert urls and all(u.startswith(f"https://{HOST}/") for u in urls), urls[:3]
    payload = {
        "host": HOST,
        "key": key,
        "keyLocation": f"https://{HOST}/{key}.txt",
        "urlList": urls,
    }
    if "--dry-run" in sys.argv:
        print(f"dry-run: {len(urls)} urls, keyLocation={payload['keyLocation']}")
        return
    req = urllib.request.Request(
        "https://api.indexnow.org/indexnow",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            print(f"IndexNow HTTP {resp.status} for {len(urls)} urls")
    except urllib.error.HTTPError as e:
        print(f"IndexNow HTTP {e.code}: {e.read().decode(errors='replace')[:300]}")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
