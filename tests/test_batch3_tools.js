'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS', name); }
function loadPure(rel) {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
  assert.ok(m, rel + ' has PURE section');
  assert.ok(!html.includes('innerHTML'), rel + ' must not use innerHTML (XSS)');
  const mod = { exports: {} };
  new Function('module', 'exports', m[1] + '\nmodule.exports = (typeof MicroCsvXml!=="undefined"?MicroCsvXml:typeof MicroCsvTranspose!=="undefined"?MicroCsvTranspose:MicroCsvPivot);')(mod, mod.exports);
  return mod.exports;
}
const Xml = loadPure('tools/csv-to-xml.html');
const Tr = loadPure('tools/transpose-csv.html');
const Pv = loadPure('tools/csv-pivot-table.html');

// --- CSV to XML ---
check('xml basic + declaration + empty cell self-closing', () => {
  const r = Xml.convertCsvToXml('id,name,note\n1,Anna,\n2,Ben,hi');
  assert.ok(r.xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(r.xml.includes('<note/>') && r.xml.includes('<name>Ben</name>'));
  assert.strictEqual(r.rowCount, 2);
});
check('xml escapes markup / XSS payload stays text', () => {
  const r = Xml.convertCsvToXml('id,note\n1,"<script>alert(1)</script> & ""x"""');
  assert.ok(!r.xml.includes('<script>'), r.xml);
  assert.ok(r.xml.includes('&lt;script&gt;') && r.xml.includes('&amp;') && r.xml.includes('&quot;x&quot;'));
});
check('xml invalid headers renamed + counted, duplicate tags deduped', () => {
  const r = Xml.convertCsvToXml('first name,123code,email,email\nAna,X,a@x.io,b@x.io');
  assert.deepStrictEqual(r.tags, ['first_name', 'column_2_123code', 'email', 'email_2']);
  assert.strictEqual(r.renamedTags, 2); // duplicate email already deduped to email_2 by parseTable
});
check('xml semicolon delimiter + custom root/record sanitised', () => {
  const r = Xml.convertCsvToXml('id;city\n1;Hanoi', { root: 'my feed!', record: '9row' });
  assert.ok(r.xml.includes('<my_feed_>') && r.xml.includes('<record_9row>'), r.xml);
  assert.strictEqual(r.delimiter, ';');
});
check('xml empty rows skipped, all-empty errors, row limit', () => {
  assert.strictEqual(Xml.convertCsvToXml('a,b\n1,2\n,\n3,4').skippedEmpty, 1);
  assert.ok(Xml.convertCsvToXml('a,b\n,\n,').error);
  const big = 'a\n' + Array.from({ length: 5001 }, (_, i) => i).join('\n');
  assert.ok(Xml.convertCsvToXml(big).error.includes('5,000'));
});
check('xml control chars stripped', () => {
  assert.strictEqual(Xml.xmlEscape('a\x01b\x7fc'), 'abc');
});

// --- Transpose ---
check('transpose basic metric/month flip', () => {
  const r = Tr.transposeCsv('metric,Jan,Feb\nsignups,120,150\nrevenue,3200,4100');
  assert.deepStrictEqual(r.rows, [['metric', 'signups', 'revenue'], ['Jan', '120', '3200'], ['Feb', '150', '4100']]);
  assert.strictEqual(r.inRows, 3); assert.strictEqual(r.outCols, 3);
});
check('transpose ragged rows padded, quoted commas survive', () => {
  const r = Tr.transposeCsv('a,b,c\n"x, y",2\n3,4,5');
  assert.deepStrictEqual(r.rows[1], ['b', '2', '4']);
  assert.deepStrictEqual(r.rows[2], ['c', '', '5']);
  assert.ok(r.csv.includes('"x, y"'));
});
check('transpose formula injection guarded in download', () => {
  const r = Tr.transposeCsv('a,b\n=2+5,@SUM(A1)\n+cmd,-cmd');
  assert.ok(r.csv.includes("'=2+5") && r.csv.includes("'@SUM(A1)"), r.csv);
  assert.ok(r.csv.includes("'+cmd") && r.csv.includes("'-cmd"), r.csv);
});
check('transpose plain negative numbers not mangled', () => {
  const r = Tr.transposeCsv('a,b\n-5,+3');
  assert.ok(r.csv.includes('-5') && !r.csv.includes("'-5"), r.csv);
});
check('transpose errors: header-only, too wide', () => {
  assert.ok(Tr.transposeCsv('a,b\n').error);
  const wide = Array.from({ length: 201 }, (_, i) => 'c' + i).join(',') + '\n' + Array(201).fill('1').join(',');
  assert.ok(Tr.transposeCsv(wide).error.includes('200'));
});

// --- Pivot ---
const SALES = 'region,month,revenue\nNorth,Jan,1200\nNorth,Feb,1500\nSouth,Jan,900\nSouth,Feb,1100\nNorth,Jan,300';
check('pivot sum with row/col/grand totals', () => {
  const r = Pv.pivotCsv(SALES, { rowField: 'region', colField: 'month', valueField: 'revenue', agg: 'sum' });
  assert.deepStrictEqual(r.rows[0], ['region', 'Feb', 'Jan', 'Total']);
  assert.deepStrictEqual(r.rows[1], ['North', '1500', '1500', '3000']);
  assert.deepStrictEqual(r.rows[3], ['Total', '2600', '2400', '5000']);
  assert.strictEqual(r.used, 5);
});
check('pivot count + average (true average totals)', () => {
  const c = Pv.pivotCsv(SALES, { rowField: 'region', colField: 'month', agg: 'count' });
  assert.deepStrictEqual(c.rows[1], ['North', '1', '2', '3']);
  const a = Pv.pivotCsv(SALES, { rowField: 'region', colField: 'month', valueField: 'revenue', agg: 'average' });
  assert.deepStrictEqual(a.rows[1], ['North', '1500', '750', '1000']);
});
check('pivot currency/thousands parsed, non-numeric skipped+counted', () => {
  const r = Pv.pivotCsv('r,m,v\nA,Jan,"$1,200.50"\nA,Jan,n/a\nA,Feb,', { rowField: 'r', colField: 'm', valueField: 'v', agg: 'sum' });
  assert.strictEqual(r.skipped, 2);
  assert.ok(r.rows[1].includes('1200.5'), JSON.stringify(r.rows));
});
check('pivot blank keys grouped, formula guard on labels', () => {
  const r = Pv.pivotCsv('r,m,v\n,Jan,5\n=evil,Jan,7', { rowField: 'r', colField: 'm', valueField: 'v', agg: 'sum' });
  assert.ok(r.rowKeys.includes('(blank)'));
  assert.ok(r.csv.includes("'=evil"), r.csv);
});
check('pivot errors: unknown field, no numeric, too wide', () => {
  assert.ok(Pv.pivotCsv(SALES, { rowField: 'nope', colField: 'month', valueField: 'revenue' }).error.includes('region'));
  assert.ok(Pv.pivotCsv('r,m,v\nA,Jan,x', { rowField: 'r', colField: 'm', valueField: 'v' }).error);
  const wide = 'r,m,v\n' + Array.from({ length: 101 }, (_, i) => `A,c${i},1`).join('\n');
  assert.ok(Pv.pivotCsv(wide, { rowField: 'r', colField: 'm', valueField: 'v' }).error.includes('too wide'));
});

// --- Pages / sitemap ---
const NEW_TOOLS = ['tools/csv-to-xml.html', 'tools/transpose-csv.html', 'tools/csv-pivot-table.html'];
const NEW_SEO = ['csv-to-xml-converter', 'transpose-csv-online', 'csv-pivot-table-online',
  'add-row-numbers-to-csv', 'csv-to-html-table', 'remove-line-breaks-from-csv',
  'csv-column-statistics', 'convert-csv-to-yaml', 'csv-file-too-large-to-open', 'fix-csv-column-shift']
  .map(s => s + '.html');
check('all 13 new pages exist with canonical + UTM CTA', () => {
  [...NEW_TOOLS, ...NEW_SEO].forEach(rel => {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(html.includes(`rel="canonical" href="https://csv.mybug.dev/${rel}"`), rel);
    assert.ok(html.includes('utm_source='), rel + ' UTM');
    assert.ok(!html.includes('innerHTML'), rel);
  });
});
check('SEO JSON-LD FAQ parses on all 10 pages', () => {
  NEW_SEO.forEach(rel => {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const ld = JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.strictEqual(ld['@type'], 'FAQPage');
    assert.strictEqual(ld.mainEntity.length, 3, rel);
  });
});
check('sitemap >=101 unique URLs incl. all new pages, files on disk', () => {
  const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const urls = [...sm.matchAll(/<loc>https:\/\/csv\.mybug\.dev\/([^<]*)<\/loc>/g)].map(m => m[1]);
  assert.ok(urls.length >= 101, 'sitemap shrank: ' + urls.length);
  assert.strictEqual(new Set(urls).size, urls.length);
  [...NEW_TOOLS, ...NEW_SEO].forEach(rel => assert.ok(urls.includes(rel), rel + ' in sitemap'));
  urls.filter(u => u).forEach(u => assert.ok(fs.existsSync(path.join(ROOT, u)), u + ' exists'));
});
console.log(`\nALL BATCH3 TESTS PASSED (${passed}/${passed})`);
