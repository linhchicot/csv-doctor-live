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
const J = loadPure('tools/csv-vlookup-join.html', 'MicroCsvJoin');
const C = loadPure('tools/csv-calculated-column.html', 'MicroCsvCalc');
const K = loadPure('tools/csv-change-case.html', 'MicroCsvCase');

// --- Join ---
check('join left: matched filled, unmatched kept blank + counted', () => {
  const r = J.joinCsv('order_id,customer_id,total\n1001,C-01,120\n1003,C-99,80',
    'customer_id,name,city\nC-01,Anna Example,Hanoi', { leftKey: 'customer_id', rightKey: 'customer_id' });
  assert.deepStrictEqual(r.headers, ['order_id', 'customer_id', 'total', 'name', 'city']);
  assert.deepStrictEqual(r.rows[0], ['1001', 'C-01', '120', 'Anna Example', 'Hanoi']);
  assert.deepStrictEqual(r.rows[1], ['1003', 'C-99', '80', '', '']);
  assert.strictEqual(r.matched, 1); assert.strictEqual(r.unmatched, 1);
});
check('join inner drops unmatched; keys trimmed/case-insensitive', () => {
  const r = J.joinCsv('id,v\n c-01 ,1\nC-02,2', 'id,name\nC-01,Anna', { leftKey: 'id', rightKey: 'id', mode: 'inner' });
  assert.strictEqual(r.rowCount, 1); assert.strictEqual(r.rows[0][2], 'Anna');
});
check('join duplicate right keys: first wins, counted; header collision suffixed', () => {
  const r = J.joinCsv('id,name\n1,Left', 'id,name\n1,First\n1,Second', { leftKey: 'id', rightKey: 'id' });
  assert.deepStrictEqual(r.headers, ['id', 'name', 'name_right']);
  assert.strictEqual(r.rows[0][2], 'First'); assert.strictEqual(r.duplicateRightKeys, 1);
});
check('join blank keys never match each other; unknown key lists headers', () => {
  const r = J.joinCsv('id,v\n,1', 'id,name\n,Ghost', { leftKey: 'id', rightKey: 'id' });
  assert.strictEqual(r.matched, 0); assert.strictEqual(r.blankRightKeys, 1);
  assert.ok(J.joinCsv('a,b\n1,2', 'a\n1', { leftKey: 'nope', rightKey: 'a' }).error.includes('a, b'));
});
check('join formula injection guarded in output', () => {
  const r = J.joinCsv('id\n1', 'id,note\n1,=2+5', { leftKey: 'id', rightKey: 'id' });
  assert.ok(r.csv.includes("'=2+5"), r.csv);
});

// --- Calculated column ---
check('calc price*qty with currency, blank qty stays blank', () => {
  const r = C.calcCsv('sku,price,qty\nA,12.50,4\nB,"$1,200",2\nC,9.99,',
    { columnA: 'price', operator: '*', columnB: 'qty', newColumn: 'line_total' });
  assert.deepStrictEqual(r.rows.map(x => x[3]), ['50', '2400', '']);
  assert.strictEqual(r.computed, 2); assert.strictEqual(r.skipped, 1);
  assert.strictEqual(r.headers[3], 'line_total');
});
check('calc constant tax x1.1 with 2 decimals', () => {
  const r = C.calcCsv('sku,price\nA,100\nB,9.99',
    { columnA: 'price', operator: '*', useConstant: true, constant: '1.1', newColumn: 'incl_tax', decimals: '2' });
  assert.deepStrictEqual(r.rows.map(x => x[2]), ['110.00', '10.99']);
});
check('calc divide by zero blank+counted; text never zero; name deduped', () => {
  const r = C.calcCsv('a,b,result\n10,0,x\nn/a,2,y\n10,4,z', { columnA: 'a', operator: '/', columnB: 'b', newColumn: 'result' });
  assert.deepStrictEqual(r.rows.map(x => x[3]), ['', '', '2.5']);
  assert.strictEqual(r.divZero, 1); assert.strictEqual(r.newColumn, 'result_2');
});
check('calc errors: bad constant, unknown column', () => {
  assert.ok(C.calcCsv('a\n1', { columnA: 'a', useConstant: true, constant: 'abc' }).error.includes('not a number'));
  assert.ok(C.calcCsv('a,b\n1,2', { columnA: 'nope', columnB: 'b' }).error.includes('a, b'));
});

// --- Change case ---
check('case title one column, other column + headers untouched', () => {
  const r = K.changeCaseCsv('name,email\nANNA EXAMPLE,Anna@Example.COM\nben example,BEN@EXAMPLE.COM',
    { column: 'name', mode: 'title' });
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['Anna Example', 'Ben Example']);
  assert.strictEqual(r.rows[0][1], 'Anna@Example.COM');
  assert.deepStrictEqual(r.headers, ['name', 'email']);
});
check('case lower all columns; hyphen/apostrophe title; sentence', () => {
  const r = K.changeCaseCsv('name,city\nMARY-JANE X,HA NOI', { column: '__all__', mode: 'lower' });
  assert.deepStrictEqual(r.rows[0], ['mary-jane x', 'ha noi']);
  assert.strictEqual(K.applyCase("MARY-JANE O'BRIEN", 'title'), "Mary-Jane O'Brien");
  assert.strictEqual(K.applyCase('HELLO WORLD. BYE NOW', 'sentence'), 'Hello world. Bye now');
});
check('case trim collapses spaces; changed counted; unknown column errors', () => {
  const r = K.changeCaseCsv('name\n  Anna   Example  \nBen', { column: 'name', mode: 'trim' });
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['Anna Example', 'Ben']);
  assert.strictEqual(r.cellsChanged, 1);
  assert.ok(K.changeCaseCsv('a,b\n1,2', { column: 'nope' }).error.includes('a, b'));
});

// --- Site integrity ---
const NEW = ['tools/csv-vlookup-join.html', 'tools/csv-calculated-column.html', 'tools/csv-change-case.html',
  'csv-vlookup-online.html', 'join-two-csv-files-by-id.html', 'lookup-value-in-another-csv.html',
  'add-calculated-column-to-csv.html', 'multiply-two-columns-in-csv.html', 'add-percentage-column-csv.html',
  'change-case-in-csv-online.html', 'convert-csv-column-to-uppercase.html', 'title-case-csv-column.html',
  'lowercase-email-column-csv.html'];
check('sitemap >=101 unique URLs, files on disk, no orphans', () => {
  const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const urls = [...sm.matchAll(/<loc>https:\/\/csv\.mybug\.dev\/([^<]*)<\/loc>/g)].map(m => m[1]);
  assert.ok(urls.length >= 101, 'sitemap shrank: ' + urls.length);
  assert.strictEqual(new Set(urls).size, urls.length);
  NEW.forEach(u => assert.ok(urls.includes(u), 'sitemap missing ' + u));
  urls.forEach(u => { if (u) assert.ok(fs.existsSync(path.join(ROOT, u)), 'missing file ' + u); });
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  NEW.forEach(u => assert.ok(idx.includes('href="' + u + '"'), 'index hub missing ' + u));
});
check('new pages: canonical + CTA UTM + Gumroad toolkit link on tools', () => {
  NEW.forEach(u => {
    const html = fs.readFileSync(path.join(ROOT, u), 'utf8');
    assert.ok(html.includes('rel="canonical" href="https://csv.mybug.dev/' + u + '"'), u + ' canonical');
    assert.ok(html.includes('utm_campaign='), u + ' utm');
    assert.ok(!html.includes('innerHTML'), u + ' innerHTML');
  });
  NEW.slice(0, 3).forEach(u => {
    const html = fs.readFileSync(path.join(ROOT, u), 'utf8');
    assert.ok(html.includes('chicotlinh.gumroad.com/l/gjuflf'), u + ' toolkit CTA');
    assert.ok(html.includes('automation-recipes-complete'), u + ' recipes CTA');
  });
});

console.log('\n' + passed + '/' + passed + ' batch6 checks passed');
