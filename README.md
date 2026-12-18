# CSV Doctor Live — static demo (local only, NOT deployed)

Built 2026-12-18 (Asia/Dubai). **Not deployed public, no DNS changed.**
Deploy is a Boss gate.

## What it is

One static page: "Your CSV is lying to you. Find out where."
Runs 100% in the browser — no upload, no sign-up, no storage.

- Drag-drop / click-to-choose a CSV, or run 3 fictional samples
  (Orders, Customers, Any CSV).
- Auto-detects mode from headers; mirrors the Python toolkit rules:
  dedupe first-wins, email/amount/date validation, ISO dates,
  paid total on clean rows only, missing phone flagged not invented.
- Before table (file as-is) → After table (clean rows),
  rejected rows each with a human-readable reason, warnings kept separate.
- Downloads: `clean.csv` (formula-injection guarded) + `report.md`.
- Free-demo limits, stated on the page: **1,000 rows / 2 MB**.
  Over-limit message points to the $19 offline Toolkit (no limit).
- CTA: Gumroad CSV Cleanup Toolkit $19, Fiverr spreadsheet-cleanup
  and Python-automation gigs.

## Files

- `index.html` — page + UI (samples embedded, labelled fictional)
- `csv-doctor.js` — core logic, UMD (browser global + Node require)
- `tests/test_csv_doctor.js` — output matches Python toolkit samples

## Verify

```bash
node tests/test_csv_doctor.js
# 10/10 PASS — orders 10→7 / 3 rejected / $309.49,
# customers 6→5 / 1 rejected / 1 warning, generic 5→3,
# 1000-row limit, formula guard, invalid-date rejection
python3 -m http.server 8000   # then open http://localhost:8000
```

Note: a parallel earlier build (orders+generic only) exists at
`../departments/dev/csv-doctor-live/`; this folder is the fuller version
(customers mode, limits, before/after). Pick one canonical home before deploy.
