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
const So = loadPure('tools/csv-sort-by-column.html', 'MicroCsvSort');
const Rp = loadPure('tools/csv-find-and-replace.html', 'MicroCsvReplace');
const Sq = loadPure('tools/csv-to-sql.html', 'MicroCsvSql');

// --- Sort ---
check('sort numeric desc: 100 > 20 > 9, blank last', () => {
  const r = So.sortCsv('city,orders\nHue,20\nHanoi,100\nDa Nang,9\nCan Tho,', { column: 'orders', direction: 'desc' });
  assert.strictEqual(r.type, 'number');
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['Hanoi', 'Hue', 'Da Nang', 'Can Tho']);
  assert.strictEqual(r.blankCount, 1);
});
check('sort numeric asc with currency/thousands, blank still last', () => {
  const r = So.sortCsv('id,amount\n1,"$1,200"\n2,95\n3,\n4,300', { column: 'amount', direction: 'asc' });
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['2', '4', '1', '3']);
});
check('sort ISO dates chronologically, invalid date forces text', () => {
  const r = So.sortCsv('id,joined\n1,2026-03-01\n2,2025-11-15\n3,2026-01-20', { column: 'joined' });
  assert.strictEqual(r.type, 'date');
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['2', '3', '1']);
  assert.strictEqual(So.parseIsoDate('2026-02-30'), null);
  assert.strictEqual(So.sortCsv('id,d\n1,2026-02-30\n2,2026-01-01', { column: 'd' }).type, 'text');
});
check('sort text case-insensitive + stable ties', () => {
  const r = So.sortCsv('id,city\n1,hue\n2,Hanoi\n3,Hue\n4,da nang', { column: 'city' });
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['4', '2', '1', '3']);
});
check('sort formula injection guarded, plain negatives kept', () => {
  const r = So.sortCsv('a,b\n=2+5,-5\n@SUM(A1),+3', { column: 'a' });
  assert.ok(r.csv.includes("'=2+5") && r.csv.includes("'@SUM(A1)"), r.csv);
  assert.ok(r.csv.includes(',-5') && !r.csv.includes("'-5"), r.csv);
});
check('sort errors: unknown column lists headers, header-only, row limit', () => {
  assert.ok(So.sortCsv('a,b\n1,2', { column: 'nope' }).error.includes('a, b'));
  assert.ok(So.sortCsv('a,b\n', { column: 'a' }).error);
  const big = 'a\n' + Array.from({ length: 5001 }, (_, i) => i).join('\n');
  assert.ok(So.sortCsv(big, { column: 'a' }).error.includes('5,000'));
});

// --- Find & replace ---
check('replace in one column only, case-insensitive, counted', () => {
  const r = Rp.replaceInCsv('id,status,city\n1,pending,Hanoi\n2,Pending,Hue\n3,paid,pending city',
    { find: 'pending', replace: 'paid', column: 'status' });
  assert.strictEqual(r.replacements, 2); assert.strictEqual(r.cellsChanged, 2);
  assert.deepStrictEqual(r.rows.map(x => x[1]), ['paid', 'paid', 'paid']);
  assert.strictEqual(r.rows[2][2], 'pending city'); // other column untouched
});
check('replace all columns, case-sensitive, headers untouched', () => {
  const r = Rp.replaceInCsv('pending,note\npending,Pending', { find: 'pending', replace: 'done', column: '__all__', caseSensitive: true });
  assert.strictEqual(r.replacements, 1);
  assert.deepStrictEqual(r.headers, ['pending', 'note']);
  assert.deepStrictEqual(r.rows[0], ['done', 'Pending']);
});
check('replace literal: dot is not regex, multiple hits per cell counted', () => {
  const r = Rp.replaceInCsv('email\na@example.com\nb@exampleXcom\nx.com x.com',
    { find: 'example.com', replace: 'example.org', column: '__all__' });
  assert.strictEqual(r.replacements, 1);
  const m = Rp.replaceInCsv('note\naa aa', { find: 'aa', replace: 'b' });
  assert.strictEqual(m.replacements, 2); assert.strictEqual(m.rows[0][0], 'b b');
});
check('replace empty replacement deletes; empty find errors; unknown column errors', () => {
  assert.strictEqual(Rp.replaceInCsv('sku\nA100-VN', { find: '-VN', replace: '' }).rows[0][0], 'A100');
  assert.ok(Rp.replaceInCsv('a\n1', { find: '', replace: 'x' }).error);
  assert.ok(Rp.replaceInCsv('a,b\n1,2', { find: '1', replace: '2', column: 'nope' }).error.includes('a, b'));
});
check('replace no-match reports zero, formula guard in output', () => {
  const r = Rp.replaceInCsv('a\n=2+5', { find: 'zzz', replace: 'q' });
  assert.strictEqual(r.replacements, 0);
  assert.ok(r.csv.includes("'=2+5"), r.csv);
});

// --- CSV to SQL ---
check('sql basic: quoting, NULL blank, numbers unquoted, apostrophe doubled', () => {
  const r = Sq.csvToSql("id,name,amount,note\n1,Anna A,1200.50,first\n2,Ben O'Neil,,",
    { table: 'orders', batchSize: 100 });
  assert.strictEqual(r.statements, 1); assert.strictEqual(r.rowCount, 2);
  assert.ok(r.sql.includes('INSERT INTO "orders" ("id", "name", "amount", "note") VALUES'), r.sql);
  assert.ok(r.sql.includes("(1, 'Anna A', 1200.50, 'first')"), r.sql);
  assert.ok(r.sql.includes("(2, 'Ben O''Neil', NULL, NULL)"), r.sql);
});
check('sql batching + schema.table + booleans', () => {
  const r = Sq.csvToSql('id,active\n1,true\n2,FALSE\n3,true', { table: 'public.users', batchSize: 2 });
  assert.strictEqual(r.statements, 2);
  assert.ok(r.sql.includes('INSERT INTO "public"."users"'), r.sql);
  assert.ok(r.sql.includes('(1, TRUE)') && r.sql.includes('(2, FALSE)'), r.sql);
});
check('sql injection-looking value stays escaped string', () => {
  const r = Sq.csvToSql("id,name\n1,\"x'); DROP TABLE users; --\"", { table: 't' });
  assert.ok(r.sql.includes("'x''); DROP TABLE users; --'"), r.sql);
  assert.ok(!r.sql.includes("\nDROP"), r.sql);
});
check('sql errors: bad table names, bad batch, header-only', () => {
  assert.ok(Sq.csvToSql('a\n1', { table: 'x; DROP TABLE y' }).error);
  assert.ok(Sq.csvToSql('a\n1', { table: '9lives' }).error);
  assert.ok(Sq.csvToSql('a\n1', { table: 'ok', batchSize: 0 }).error);
  assert.ok(Sq.csvToSql('a\n1', { table: 'ok', batchSize: 1001 }).error);
  assert.ok(Sq.csvToSql('a,b\n', { table: 'ok' }).error);
});
check('sql semicolon delimiter + duplicate headers deduped', () => {
  const r = Sq.csvToSql('id;email;email\n1;a@x.io;b@x.io', { table: 't' });
  assert.deepStrictEqual(r.headers, ['id', 'email', 'email_2']);
  assert.strictEqual(r.delimiter, ';');
});

// --- Pages / sitemap / hub ---
const NEW_TOOLS = ['tools/csv-sort-by-column.html', 'tools/csv-find-and-replace.html', 'tools/csv-to-sql.html'];
const NEW_SEO = ['csv-sorter-online', 'csv-find-and-replace-online', 'csv-to-sql-insert-generator',
  'remove-duplicate-columns-csv', 'count-unique-values-in-csv', 'extract-column-from-csv',
  'merge-two-columns-in-csv', 'csv-to-fixed-width-text', 'add-suffix-to-csv-column',
  'split-full-name-in-csv'].map(s => s + '.html');
check('all 13 new pages exist with canonical + UTM CTA, linked from index hub', () => {
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  [...NEW_TOOLS, ...NEW_SEO].forEach(rel => {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(html.includes(`rel="canonical" href="https://csv.mybug.dev/${rel}"`), rel);
    assert.ok(html.includes('utm_source='), rel + ' UTM');
    assert.ok(!html.includes('innerHTML'), rel);
    assert.ok(idx.includes(`href="${rel}"`), rel + ' in index hub');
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
check('sitemap >=101 unique URLs, files on disk, no orphans', () => {
  const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const urls = [...sm.matchAll(/<loc>https:\/\/csv\.mybug\.dev\/([^<]*)<\/loc>/g)].map(m => m[1]);
  assert.ok(urls.length >= 101, 'sitemap shrank: ' + urls.length);
  assert.strictEqual(new Set(urls).size, urls.length);
  [...NEW_TOOLS, ...NEW_SEO].forEach(rel => assert.ok(urls.includes(rel), rel + ' in sitemap'));
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  urls.filter(u => u).forEach(u => {
    assert.ok(fs.existsSync(path.join(ROOT, u)), u + ' exists');
    assert.ok(idx.includes(`href="${u}"`), u + ' linked from index (no orphan)');
  });
});
console.log(`\nALL BATCH5 TESTS PASSED (${passed}/${passed})`);
