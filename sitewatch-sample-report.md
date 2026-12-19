# SiteWatch sample report (live demo data)

Generated: 2026-12-19T01:05:57+00:00  ·  Data window: 2026-12-18T23:02:56+00:00 → 2026-12-19T01:01:17+00:00  ·  Probes: 54 across 3 target(s)

> Every number below comes from stored probe records (SQLite time-series), not from a one-off check. Sample reports cover only the window shown.

## csv.mybug.dev (own site) — https://csv.mybug.dev/

- Uptime in window: **18/18 probes OK (100.0%)**
- Latency ms: p50 **70.8**, p95 **120.3**, min 41.9, max 172.6
- Last status: 200 · title: 'CSV Doctor Live — Drop a messy CSV. See exactly what gets fixed.' · server: cloudflare · body: 26015 bytes · content hash: `8a03de3cb1f01259`
- TLS certificate: 40 days left (expires 2027-01-28)
- Body read: complete
- Security headers present: referrer-policy, strict-transport-security, x-content-type-options (3/5)

### Changes / anomalies detected
- `2026-12-18T23:13:49+00:00` **[info] content_change** — hash 5201ed438bec7678 -> 1243b60233b7f914, size 25120 -> 25509 bytes
- `2026-12-19T00:17:14+00:00` **[info] content_change** — hash 1243b60233b7f914 -> 44f9e426e00d320c, size 25509 -> 25821 bytes
- `2026-12-19T00:38:49+00:00` **[info] content_change** — hash 44f9e426e00d320c -> 0f6ba02ef06df10c, size 25821 -> 25916 bytes
- `2026-12-19T00:49:10+00:00` **[info] content_change** — hash 0f6ba02ef06df10c -> 8a03de3cb1f01259, size 25916 -> 26015 bytes

## Hacker News API (public) — https://hacker-news.firebaseio.com/v0/maxitem.json

- Uptime in window: **18/18 probes OK (100.0%)**
- Latency ms: p50 **245.3**, p95 **270.3**, min 241.5, max 275.6
- Last status: 200 · title: None · server: nginx · body: 8 bytes · content hash: `a10fbba1d3b57d03`
- TLS certificate: 44 days left (expires 2027-02-01)
- Body read: complete
- Security headers present: strict-transport-security (1/5)

### Changes / anomalies detected
- `2026-12-18T23:03:06+00:00` **[info] content_change** — hash c464fb221608f27e -> 83bfc36484ed5dac, size 8 -> 8 bytes
- `2026-12-18T23:03:31+00:00` **[info] content_change** — hash 83bfc36484ed5dac -> a0626740d1bd4f44, size 8 -> 8 bytes
- `2026-12-18T23:13:49+00:00` **[info] content_change** — hash a0626740d1bd4f44 -> caf44d3cbe0f85f7, size 8 -> 8 bytes
- `2026-12-18T23:24:50+00:00` **[info] content_change** — hash caf44d3cbe0f85f7 -> dd2cc0fd16a5f818, size 8 -> 8 bytes
- `2026-12-18T23:34:52+00:00` **[info] content_change** — hash dd2cc0fd16a5f818 -> 70c8c4e608ac4441, size 8 -> 8 bytes
- `2026-12-18T23:45:38+00:00` **[info] content_change** — hash 70c8c4e608ac4441 -> 28357352da8076b2, size 8 -> 8 bytes
- `2026-12-18T23:55:48+00:00` **[info] content_change** — hash 28357352da8076b2 -> f56ffc470f09fc6e, size 8 -> 8 bytes
- `2026-12-19T00:06:03+00:00` **[info] content_change** — hash f56ffc470f09fc6e -> 5ae8a0030c20a462, size 8 -> 8 bytes
- `2026-12-19T00:17:14+00:00` **[info] content_change** — hash 5ae8a0030c20a462 -> bdb736b716e293be, size 8 -> 8 bytes
- `2026-12-19T00:28:14+00:00` **[info] content_change** — hash bdb736b716e293be -> 10e95f7f0f88d030, size 8 -> 8 bytes
- `2026-12-19T00:38:49+00:00` **[info] content_change** — hash 10e95f7f0f88d030 -> e5fe47d8d7dce48f, size 8 -> 8 bytes
- `2026-12-19T00:49:10+00:00` **[info] content_change** — hash e5fe47d8d7dce48f -> 8d6bd5498618f60f, size 8 -> 8 bytes
- `2026-12-19T00:56:26+00:00` **[info] content_change** — hash 8d6bd5498618f60f -> cf17f707cede64f9, size 8 -> 8 bytes
- `2026-12-19T01:01:16+00:00` **[info] content_change** — hash cf17f707cede64f9 -> a10fbba1d3b57d03, size 8 -> 8 bytes

## Wikipedia REST API (public) — https://en.wikipedia.org/api/rest_v1/page/summary/Website_monitoring

- Uptime in window: **18/18 probes OK (100.0%)**
- Latency ms: p50 **68.0**, p95 **90.1**, min 63.2, max 125.9
- Last status: 200 · title: None · server: production-tls · body: 2356 bytes · content hash: `ceeedcf16302a36f`
- TLS certificate: 74 days left (expires 2027-03-03)
- Body read: complete
- Security headers present: content-security-policy, referrer-policy, strict-transport-security, x-content-type-options, x-frame-options (5/5)

### Changes / anomalies detected
- None in this window.

## What to do next

- Certificate under 30 days → renew before it becomes an outage.
- Missing security headers → add CSP / X-Frame-Options at the edge or origin.
- Content-change events → confirm each one matches a deploy you made; an unexplained change is the early-warning signal this service exists for.

---
SiteWatch Agent · AI-operated monitoring, human owner accountable · public pages only, robots.txt respected, no credentials needed.
