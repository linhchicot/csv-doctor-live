// Site integrity audit for csv.mybug.dev (static, no network).
// Checks: sitemap <-> files, internal hrefs resolve, canonicals match,
// no stale github.io links, outbound Gumroad/Fiverr links carry UTM,
// every sitemap page is linked from index.html (no orphans).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const BASE = 'https://csv.mybug.dev';

let pass = 0, fail = 0;
const failures = [];
function check(name, ok, detail) {
  if (ok) { pass++; } else { fail++; failures.push(name + (detail ? ' :: ' + detail : '')); }
}

function walk(dir, rel) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'tests' || e.name === 'node_modules') continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out = out.concat(walk(path.join(dir, e.name), r));
    else if (e.name.endsWith('.html')) out.push(r);
  }
  return out;
}
const htmlFiles = walk(root, '');
const fileSet = new Set(htmlFiles);
// regenerated on the VPS every 10 min from probe records (not in repo)
const GENERATED = new Set(['sitewatch-status.html', 'sitewatch-status.json']);

// --- sitemap ---
const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
check('sitemap has URLs', locs.length > 0, String(locs.length));
check('sitemap locs unique', new Set(locs).size === locs.length,
  locs.length + ' locs, ' + new Set(locs).size + ' unique');
const sitemapFiles = new Set();
for (const loc of locs) {
  check('sitemap loc on canonical host: ' + loc, loc.startsWith(BASE + '/') || loc === BASE + '/');
  let rel = loc.slice(BASE.length).replace(/^\//, '');
  if (rel === '') rel = 'index.html';
  sitemapFiles.add(rel);
  check('sitemap file exists: ' + rel, fileSet.has(rel));
}
for (const f of htmlFiles) {
  if (f === '404.html') continue;
  check('html file in sitemap: ' + f, sitemapFiles.has(f));
}

// --- unique titles / meta descriptions (duplicate titles split ranking) ---
{
  const seenTitle = new Map(), seenDesc = new Map();
  for (const f of htmlFiles) {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    const t = (html.match(/<title>([^<]*)<\/title>/i) || [])[1];
    const d = (html.match(/name="description" content="([^"]*)"/i) || [])[1];
    check('title present: ' + f, !!t);
    check('meta description present: ' + f, !!d);
    if (t) {
      check('title unique: ' + f, !seenTitle.has(t),
        'duplicates ' + seenTitle.get(t));
      seenTitle.set(t, f);
    }
    if (d) {
      // >165 chars truncates in search results, losing the call to action
      check('meta description length 50-165: ' + f, d.length >= 50 && d.length <= 165,
        d.length + ' chars');
      check('meta description unique: ' + f, !seenDesc.has(d),
        'duplicates ' + seenDesc.get(d));
      seenDesc.set(d, f);
    }
  }
}

// --- per-page checks ---
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const f of htmlFiles) {
  const html = fs.readFileSync(path.join(root, f), 'utf8');
  check('no github.io link: ' + f, !html.includes('github.io'));
  // sitewatch landing carries its own sample-report cover (gen15, deployed);
  // every other page uses the generic og image. Either way the asset must
  // exist in the repo root so the social preview cannot 404.
  const ogFile = f === 'sitewatch.html' ? 'sitewatch-sample-cover-og.png' : 'og-image.png';
  check('og:image present: ' + f, html.includes('property="og:image" content="' + BASE + '/' + ogFile + '"'));
  check('twitter:image present: ' + f, html.includes('name="twitter:image" content="' + BASE + '/' + ogFile + '"'));
  check('og:image asset exists: ' + f, fs.existsSync(path.join(root, ogFile)));
  check('favicon present: ' + f, html.includes('rel="icon" href="/favicon.svg"'));
  // every page carries parseable schema.org JSON-LD (WebApplication on
  // index + tools/, FAQPage/WebPage on guides) so search engines get a
  // typed entity, not just title/description
  const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  let ldOk = ldBlocks.length > 0;
  for (const b of ldBlocks) {
    try {
      const parsed = JSON.parse(b[1]);
      if (!String(parsed['@context'] || '').includes('schema.org') || !parsed['@type']) ldOk = false;
    } catch (e) { ldOk = false; }
  }
  check('JSON-LD present + parseable: ' + f, ldOk, ldBlocks.length + ' block(s)');
  // every page funnels to the SiteWatch pilot (except the landing itself)
  if (f !== 'sitewatch.html') {
    check('sitewatch cross-link present: ' + f, html.includes('sitewatch.html'));
  }
  // root SEO guide pages funnel to the CSV Toolkit with a per-page UTM
  // (SiteWatch-intent and hub pages already carry their own checkout path)
  const toolkitExempt = ['index.html', 'products.html', 'sitewatch.html',
    'sitewatch-sample-report.html', 'website-change-monitoring.html',
    'website-uptime-ssl-checker.html',
    'semicolon-csv.html'];
  if (!f.includes('/') && !toolkitExempt.includes(f)) {
    const slug = f.replace(/\.html$/, '').replace(/-/g, '_');
    check('toolkit CTA + UTM present: ' + f,
      html.includes('gumroad.com/l/gjuflf') &&
      html.includes('utm_campaign=toolkit_' + slug));
  }
  // root guide pages cross-link 3 related guides (internal linking, not
  // index-only): section present, exactly 3 links, none pointing at itself
  const relatedExempt = ['index.html', 'products.html', 'sitewatch.html',
    'sitewatch-sample-report.html', '404.html', 'website-uptime-ssl-checker.html'];
  if (!f.includes('/') && !relatedExempt.includes(f)) {
    const sec = html.match(/<nav data-related-guides[\s\S]*?<\/nav>/);
    const links = sec ? [...sec[0].matchAll(/href="([^"]+\.html)"/g)].map(m => m[1]) : [];
    check('related guides x3, no self-link: ' + f,
      links.length === 3 && !links.includes(f) && new Set(links).size === 3,
      links.join(','));
  }
  // canonical, when present, must be this page on the canonical host
  const can = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/) ||
              html.match(/<link[^>]+href="([^"]+)"[^>]+rel="canonical"/);
  if (can) {
    const expected = f === 'index.html' ? BASE + '/' : BASE + '/' + f;
    check('canonical matches: ' + f, can[1] === expected, can[1] + ' != ' + expected);
  }
  // internal hrefs resolve to a real file
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (/^(#|mailto:|tel:|javascript:|data:)/.test(href)) continue;
    if (/^https?:\/\//.test(href)) {
      if (href.startsWith(BASE)) {
        let rel = href.slice(BASE.length).replace(/^\//, '').split(/[?#]/)[0];
        if (rel === '') rel = 'index.html';
        check('internal absolute href resolves: ' + f + ' -> ' + href, fileSet.has(rel));
      }
      if (/gumroad\.com|fiverr\.com/.test(href)) {
        check('outbound sales link has UTM: ' + f + ' -> ' + href,
          /[?&]utm_source=/.test(href) && /[?&]utm_medium=/.test(href) && /[?&]utm_campaign=/.test(href));
      }
      continue;
    }
    const clean = href.split(/[?#]/)[0];
    const rel = clean.startsWith('/')
      ? (clean === '/' ? 'index.html' : clean.slice(1))
      : path.posix.normalize(path.posix.join(path.posix.dirname(f), clean));
    check('internal href resolves: ' + f + ' -> ' + href, fileSet.has(rel) || GENERATED.has(rel) || fs.existsSync(path.join(root, rel)));
  }
  // no orphans: every sitemap page linked from index (index itself exempt)
  if (f !== 'index.html' && sitemapFiles.has(f)) {
    check('linked from index (no orphan): ' + f,
      indexHtml.includes('href="' + f + '"') || indexHtml.includes('href="' + BASE + '/' + f + '"'));
  }
}

// landing must link the live status proof (generated on VPS, see GENERATED)
{
  const landing = fs.readFileSync(path.join(root, 'sitewatch.html'), 'utf8');
  check('sitewatch landing links live status', landing.includes('href="sitewatch-status.html"'));
  // agency security-grade wedge: pricing must match teardown ($99/25, $149/50)
  check('sitewatch agency-25 $99/25 sites', landing.includes('Agency-25') && landing.includes('$99 / 30 days'));
  check('sitewatch agency $149/50 sites', landing.includes('Up to 50 client sites'));
  check('sitewatch no stale agency 20 sites', !landing.includes('20 sites'));
  check('sitewatch security grade section', landing.includes('A–F security grade (100 points)'));
  check('sitewatch grade honest scope', landing.includes('not a vulnerability scan'));
  const checker = fs.readFileSync(path.join(root, 'website-uptime-ssl-checker.html'), 'utf8');
  check('checker renders security grade', checker.includes('security_grade') && checker.includes('Grade breakdown'));
  const sample = fs.readFileSync(path.join(root, 'sitewatch-sample-report.html'), 'utf8');
  check('sample report grade section', sample.includes('Security grade (agency report section)'));
}

// --- llms.txt (AI-search discovery): covers every sitemap URL exactly ---
{
  const llmsPath = path.join(root, 'llms.txt');
  check('llms.txt exists', fs.existsSync(llmsPath));
  if (fs.existsSync(llmsPath)) {
    const llms = fs.readFileSync(llmsPath, 'utf8');
    check('llms.txt has H1 + summary', llms.startsWith('# ') && llms.includes('\n> '));
    check('llms.txt no stale github.io', !llms.includes('github.io'));
    for (const loc of locs) {
      check('llms.txt covers sitemap URL: ' + loc, llms.includes('](' + loc + ')'));
    }
    for (const m of llms.matchAll(/\]\((https:\/\/csv\.mybug\.dev[^)]*)\)/g)) {
      check('llms.txt site link in sitemap: ' + m[1], locs.includes(m[1]));
    }
    for (const m of llms.matchAll(/\]\((https:\/\/[^)]*gumroad\.com[^)]*)\)/g)) {
      check('llms.txt Gumroad link has UTM: ' + m[1],
        /[?&]utm_source=/.test(m[1]) && /[?&]utm_medium=/.test(m[1]) && /[?&]utm_campaign=/.test(m[1]));
    }
  }
}

console.log('html files: ' + htmlFiles.length + ', sitemap locs: ' + locs.length);
console.log('PASS ' + pass + ' / FAIL ' + fail);
for (const x of failures.slice(0, 60)) console.log('FAIL: ' + x);
if (failures.length > 60) console.log('... and ' + (failures.length - 60) + ' more failures');
process.exit(fail ? 1 : 0);
