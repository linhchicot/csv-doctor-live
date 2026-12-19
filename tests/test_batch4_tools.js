'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS', name); }
function loadPure(rel, globalName) {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
  assert.ok(m, rel + ' has PURE section');
  assert.ok(!html.includes('innerHTML'), rel + ' must not use innerHTML (XSS)');
  const mod = { exports: {} };
  new Function('module', 'exports', m[1] + '\nmodule.exports = ' + globalName + ';')(mod, mod.exports);
  return mod.exports;
}
const Sp = loadPure('tools/csv-splitter.html', 'MicroCsvSplitter');
const Dd = loadPure('tools/csv-dedupe-by-column.html', 'MicroCsvDedupe');
const Dt = loadPure('tools/csv-date-format-converter.html', 'MicroCsvDateFmt');

// --- Splitter ---
check('split basic: header in every part, counts reconcile', () => {
  const r = Sp.splitCsv('id,email\n1,a@x.io\n2,b@x.io\n3,c@x.io\n4,d@x.io\n5,e@x.io', 2);
  assert.strictEqual(r.partCount, 3);
  assert.deepStrictEqual(r.parts.map(p => p.rowCount), [2, 2, 1]);
  assert.deepStrictEqual(r.parts.map(p => p.name), ['part-001.csv', 'part-002.csv', 'part-003.csv']);
  r.parts.forEach(p => assert.ok(p.csv.startsWith('id,email\n'), p.name));
  assert.strictEqual(r.parts.reduce((s, p) => s + p.rowCount, 0), r.totalRows);
});
check('split exact multiple + chunk larger than file', () => {
  assert.strictEqual(Sp.splitCsv('a\n1\n2\n3\n4', 2).partCount, 2);
  const r = Sp.splitCsv('a\n1\n2', 1000);
  assert.strictEqual(r.partCount, 1); assert.strictEqual(r.parts[0].rowCount, 2);
});
check('split quoted commas/newlines stay in one row, semicolon detected', () => {
  const r = Sp.splitCsv('id,note\n1,"x, y"\n2,"line1\nline2"\n3,plain', 2);
  assert.strictEqual(r.totalRows, 3);
  assert.ok(r.parts[0].csv.includes('"x, y"'));
  const s = Sp.splitCsv('id;city\n1;Hanoi\n2;Hue', 1);
  assert.strictEqual(s.delimiter, ';'); assert.strictEqual(s.partCount, 2);
  assert.ok(s.parts[1].csv.startsWith('id,city\n2,Hue'));
});
check('split formula injection guarded in every part', () => {
  const r = Sp.splitCsv('a,b\n=2+5,@SUM(A1)\n+cmd,-5', 1);
  assert.ok(r.parts[0].csv.includes("'=2+5") && r.parts[0].csv.includes("'@SUM(A1)"), r.parts[0].csv);
  assert.ok(r.parts[1].csv.includes("'+cmd"), r.parts[1].csv);
  assert.ok(r.parts[1].csv.includes(',-5') && !r.parts[1].csv.includes("'-5"), r.parts[1].csv);
});
check('split errors: bad chunk sizes, header-only, row limit', () => {
  assert.ok(Sp.splitCsv('a\n1', 0).error);
  assert.ok(Sp.splitCsv('a\n1', -3).error);
  assert.ok(Sp.splitCsv('a\n1', 'x').error);
  assert.ok(Sp.splitCsv('a\n1', 5001).error);
  assert.ok(Sp.splitCsv('a,b\n', 2).error);
  const big = 'a\n' + Array.from({ length: 5001 }, (_, i) => i).join('\n');
  assert.ok(Sp.splitCsv(big, 100).error.includes('5,000'));
});

// --- Dedupe by column ---
const LIST = 'email,name,city\nanna@example.com,Anna,Hanoi\nben@example.com,Ben,Hue\nANNA@example.com,Anna N.,Hanoi\nchi@example.com,Chi,Da Nang\n,No Email,Can Tho\n,Also None,Hai Phong';
check('dedupe keep first, case-insensitive, blanks never removed', () => {
  const r = Dd.dedupeByColumn(LIST, { column: 'email', keep: 'first' });
  assert.strictEqual(r.kept, 5); assert.strictEqual(r.removed, 1);
  assert.strictEqual(r.blankKept, 2); assert.strictEqual(r.uniqueKeys, 3);
  assert.ok(r.csv.includes('anna@example.com,Anna,Hanoi'));
  assert.ok(!r.csv.includes('Anna N.'));
  assert.strictEqual(r.removedRows.length, 1);
});
check('dedupe keep last keeps freshest, order of survivors stable', () => {
  const r = Dd.dedupeByColumn(LIST, { column: 'email', keep: 'last' });
  assert.strictEqual(r.kept, 5); assert.strictEqual(r.removed, 1);
  assert.ok(r.csv.includes('ANNA@example.com,Anna N.,Hanoi'));
  assert.ok(!r.csv.includes('anna@example.com,Anna,Hanoi'));
  assert.deepStrictEqual(r.rows.slice(1).map(x => x[1]),
    ['Ben', 'Anna N.', 'Chi', 'No Email', 'Also None']);
});
check('dedupe case-sensitive mode + trim spaces in key', () => {
  const cs = Dd.dedupeByColumn(LIST, { column: 'email', caseInsensitive: false });
  assert.strictEqual(cs.removed, 0); assert.strictEqual(cs.uniqueKeys, 4);
  const tr = Dd.dedupeByColumn('id,v\n 7 ,a\n7,b\n8,c', { column: 'id' });
  assert.strictEqual(tr.removed, 1);
});
check('dedupe by numeric index, unknown column error lists headers', () => {
  assert.strictEqual(Dd.dedupeByColumn(LIST, { column: 0 }).removed, 1);
  const e = Dd.dedupeByColumn(LIST, { column: 'nope' });
  assert.ok(e.error.includes('email') && e.error.includes('city'));
});
check('dedupe formula guard + semicolon + row limit', () => {
  const r = Dd.dedupeByColumn('email,note\na@x.io,=2+5\na@x.io,dup', { column: 'email' });
  assert.ok(r.csv.includes("'=2+5"), r.csv);
  assert.strictEqual(Dd.dedupeByColumn('email;name\na@x.io;A\na@x.io;B', { column: 'email' }).removed, 1);
  const big = 'a\n' + Array.from({ length: 5001 }, () => 'x').join('\n');
  assert.ok(Dd.dedupeByColumn(big, { column: 'a' }).error.includes('5,000'));
});

// --- Date format converter ---
check('date auto converts unambiguous shapes to ISO', () => {
  const r = Dt.convertDateColumn(
    'id,d\n1,2026-01-05\n2,2026/02/14\n3,05 Mar 2026\n4,25/12/2026\n5,12/25/2026',
    { column: 'd', inputFormat: 'auto', outputFormat: 'iso' });
  assert.strictEqual(r.converted, 5);
  assert.deepStrictEqual(r.rows.slice(1).map(x => x[1]),
    ['2026-01-05', '2026-02-14', '2026-03-05', '2026-12-25', '2026-12-25']);
});
check('date auto flags ambiguous slash dates, never guesses', () => {
  const r = Dt.convertDateColumn('id,d\n1,03/04/2026\n2,2026-01-05',
    { column: 'd', inputFormat: 'auto', outputFormat: 'iso' });
  assert.strictEqual(r.ambiguous, 1); assert.strictEqual(r.converted, 1);
  assert.strictEqual(r.rows[1][1], '03/04/2026');
  const dmy = Dt.convertDateColumn('id,d\n1,03/04/2026',
    { column: 'd', inputFormat: 'dmy-slash', outputFormat: 'iso' });
  assert.strictEqual(dmy.rows[1][1], '2026-04-03');
  const mdy = Dt.convertDateColumn('id,d\n1,03/04/2026',
    { column: 'd', inputFormat: 'mdy-slash', outputFormat: 'iso' });
  assert.strictEqual(mdy.rows[1][1], '2026-03-04');
});
check('date invalid calendar dates left as-is + counted, empty counted', () => {
  const r = Dt.convertDateColumn('id,d\n1,2026-02-30\n2,2026-13-01\n3,\n4,not-a-date\n5,2024-02-29',
    { column: 'd', inputFormat: 'auto', outputFormat: 'iso' });
  assert.strictEqual(r.invalid, 3); assert.strictEqual(r.empty, 1); assert.strictEqual(r.converted, 1);
  assert.strictEqual(r.rows[1][1], '2026-02-30');
  assert.strictEqual(r.converted + r.invalid + r.empty + r.ambiguous, r.total);
});
check('date output formats incl. Mon DD, YYYY quoting + time preserved', () => {
  const base = 'id,d\n1,2026-01-05';
  assert.strictEqual(Dt.convertDateColumn(base, { column: 'd', outputFormat: 'dmy-slash' }).rows[1][1], '05/01/2026');
  assert.strictEqual(Dt.convertDateColumn(base, { column: 'd', outputFormat: 'dmony' }).rows[1][1], '05 Jan 2026');
  const mondy = Dt.convertDateColumn(base, { column: 'd', outputFormat: 'mondy' });
  assert.strictEqual(mondy.rows[1][1], 'Jan 05, 2026');
  assert.ok(mondy.csv.includes('"Jan 05, 2026"'), mondy.csv);
  const timed = Dt.convertDateColumn('id,d\n1,2026-01-05 09:30',
    { column: 'd', inputFormat: 'auto', outputFormat: 'dmy-slash' });
  assert.strictEqual(timed.rows[1][1], '05/01/2026 09:30');
});
check('date explicit input format rejects other shapes; unknown column error', () => {
  const r = Dt.convertDateColumn('id,d\n1,05/01/2026\n2,2026-01-05',
    { column: 'd', inputFormat: 'dmy-slash', outputFormat: 'iso' });
  assert.strictEqual(r.converted, 1); assert.strictEqual(r.invalid, 1);
  assert.ok(Dt.convertDateColumn('id,d\n1,2026-01-05', { column: 'nope' }).error.includes('id'));
  const big = 'd\n' + Array.from({ length: 5001 }, () => '2026-01-05').join('\n');
  assert.ok(Dt.convertDateColumn(big, { column: 'd' }).error.includes('5,000'));
});

// --- Pages / sitemap ---
const NEW_TOOLS = ['tools/csv-splitter.html', 'tools/csv-dedupe-by-column.html',
  'tools/csv-date-format-converter.html'];
const NEW_SEO = ['csv-splitter-online', 'remove-duplicates-by-column-csv',
  'csv-date-format-converter-online', 'csv-to-tsv-converter',
  'extract-unique-values-from-csv', 'reorder-csv-columns-online',
  'add-prefix-to-csv-column', 'convert-csv-to-ndjson',
  'fix-leading-zeros-in-csv', 'csv-to-vcard-converter'].map(s => s + '.html');
check('all 13 new pages exist with canonical + UTM CTA, no innerHTML', () => {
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
    assert.ok(ld.mainEntity.length >= 3, rel + ' FAQ count');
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
console.log(`\nALL BATCH4 TESTS PASSED (${passed}/${passed})`);
