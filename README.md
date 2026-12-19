# CSV Doctor Live — free in-browser CSV tools

**Live: https://csv.mybug.dev/?utm_source=github&utm_medium=readme&utm_campaign=csv_doctor_live**

107 pages of free CSV tools and guides. Everything runs 100% in your
browser — no upload, no sign-up, no storage. Your file never leaves
your machine.

## Start here

- [CSV Doctor](https://csv.mybug.dev/?utm_source=github&utm_medium=readme&utm_campaign=csv_doctor_live) —
  drop a messy CSV, see exactly what gets fixed. Every rejected row
  gets a human-readable reason; nothing is silently dropped or invented.
  Downloads a formula-injection-guarded `clean.csv` plus `report.md`.
  Free-demo limit: 1,000 rows / 2 MB.
- [All products](https://csv.mybug.dev/products.html?utm_source=github&utm_medium=readme&utm_campaign=csv_doctor_live)
- [SiteWatch sample report](https://csv.mybug.dev/sitewatch-sample-report.html?utm_source=github&utm_medium=readme&utm_campaign=csv_doctor_live) —
  a real change-monitoring report, not a mock-up.

## Tools in `tools/`

22 standalone browser tools, including: duplicate finder, CSV splitter,
dedupe by column, merge CSVs, VLOOKUP-style join, pivot table,
sort by column, transpose, calculated columns, date-format converter,
CSV ⇄ JSON / SQL / XML, email validator, find & replace, remove empty
rows/columns, change case, subtitle timing fixer, HAR sanitizer and a
photo privacy scrubber and a [JSON API drift checker](https://csv.mybug.dev/tools/json-api-drift-checker.html?utm_source=github&utm_medium=readme&utm_campaign=api_drift) that flags breaking API response changes (removed fields, type changes, new nulls) locally.

The guide pages embed working converters too — semicolon ⇄ comma
(with European decimal handling), pipe/tab delimiter conversion,
CSV ⇄ TSV, CSV ⇄ JSON, CSV ⇄ Markdown table — each with upload,
download and copy, all client-side.

## Paid versions (optional)

The free tools are complete for small files. If you need batch/offline
processing with no row limit:

- [CSV Cleanup Toolkit — $19](https://chicotlinh.gumroad.com/l/gjuflf?utm_source=github&utm_medium=readme&utm_campaign=csv_doctor_live) —
  offline Python toolkit, auto-detects delimiters, rejection report.
- [SiteWatch 7-Day Pilot — $15](https://chicotlinh.gumroad.com/l/tntxy?utm_source=github&utm_medium=readme&utm_campaign=csv_doctor_live) —
  website change monitoring with deduplicated email/webhook alerts,
  set up for you. Refunded if monitoring does not start within two
  business days.

## How it is built

Plain HTML/CSS/JS, no framework, no build step, no third-party
analytics or cookies. `server.py` is a small static server with
privacy-first logging (request path, referrer hostname, coarse
user-agent class and a daily-rotating visitor hash — no raw IPs,
no raw user agents). Deployed on a VPS behind Cloudflare Tunnel.

## Verify

```bash
node tests/test_csv_doctor.js
node tests/test_site_integrity.js
python3 tests/test_server_logging.py
python3 server.py 8000   # then open http://localhost:8000
```

Sample data on the site is fictional and labelled as such.
