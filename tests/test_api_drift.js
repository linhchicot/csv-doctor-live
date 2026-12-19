'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS', name); }
const html = fs.readFileSync(path.join(ROOT, 'tools/json-api-drift-checker.html'), 'utf8');
assert.ok(!html.includes('innerHTML'), 'must not use innerHTML (XSS)');
const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
assert.ok(m, 'PURE section exists');
const mod = { exports: {} };
new Function('module', 'exports', m[1] + '\nmodule.exports = ApiDrift;')(mod, mod.exports);
const A = mod.exports;
const kinds = r => r.changes.map(c => c.severity + ':' + c.path + ':' + c.kind);

check('identical shape, different values = compatible', () => {
  const r = A.compare({ id: 1, total: 10, name: 'a' }, { id: 2, total: 99, name: 'b' });
  assert.strictEqual(r.verdict, 'compatible'); assert.strictEqual(r.changes.length, 0);
});
check('removed field + type change + became null = breaking', () => {
  const r = A.compare({ id: 1, total: 5, email: 'a@example.com' }, { id: '1', email: null });
  assert.strictEqual(r.verdict, 'breaking'); assert.strictEqual(r.counts.breaking, 3);
  assert.ok(kinds(r).includes('breaking:$.total:removed-field'));
  assert.ok(kinds(r).includes('breaking:$.id:type-change'));
  assert.ok(kinds(r).includes('breaking:$.email:became-null'));
});
check('added field is info only', () => {
  const r = A.compare({ a: 1 }, { a: 1, b: 'x' });
  assert.strictEqual(r.verdict, 'compatible'); assert.strictEqual(r.counts.info, 1);
});
check('array item field removed / became optional', () => {
  const r = A.compare(
    { items: [{ sku: 'A', qty: 1, price: 2 }, { sku: 'B', qty: 1, price: 3 }] },
    { items: [{ sku: 'A', price: 2 }, { sku: 'B', qty: 1, price: 3 }] });
  assert.ok(kinds(r).includes('breaking:$.items[].qty:became-optional'), kinds(r).join(','));
  const r2 = A.compare({ items: [{ sku: 'A', qty: 1 }] }, { items: [{ sku: 'A' }] });
  assert.ok(kinds(r2).includes('breaking:$.items[].qty:removed-field'));
});
check('array now empty = warning, object->array = breaking', () => {
  assert.strictEqual(A.compare({ items: [1] }, { items: [] }).verdict, 'warning');
  assert.strictEqual(A.compare({ a: {} }, { a: [] }).verdict, 'breaking');
});
check('format drift + enum change = warning', () => {
  const r = A.compare(
    { id: '9f1c2a44-3b7e-4c1a-9d2f-0123456789ab', status: 'paid', at: '2026-12-18T10:00:00Z' },
    { id: 'cust_1', status: 'completed', at: '2026-12-19T10:00:00Z' });
  assert.strictEqual(r.verdict, 'warning');
  assert.ok(kinds(r).includes('warning:$.id:format-change'));
  assert.ok(kinds(r).includes('warning:$.status:enum-value-change'));
  assert.ok(!kinds(r).some(k => k.includes('$.at')), 'same-format date change ignored');
});
check('ignore paths: exact, prefix, any-depth', () => {
  const r = A.compare(
    { meta: { request_id: 'a', ts: 1 }, user: { timestamp: 1 }, total: 5 },
    { meta: { request_id: 'b' }, user: {}, total: 5 },
    { ignore: '$.meta.*, *.timestamp' });
  assert.strictEqual(r.changes.length, 0, kinds(r).join(','));
});
check('nested + root type change + invalid JSON', () => {
  assert.strictEqual(A.compare({ a: { b: 1 } }, { a: { b: '1' } }).counts.breaking, 1);
  assert.strictEqual(A.compare([1], { a: 1 }).verdict, 'breaking');
  assert.ok(A.compareText('{bad', '{}').error.includes('Before'));
  assert.ok(A.compareText('{}', '{bad').error.includes('After'));
});
check('sample from page yields breaking with report', () => {
  const r = A.compareText(
    JSON.stringify({ id: 123, total: 49.5, status: 'paid' }),
    JSON.stringify({ id: '123', status: 'completed', discount: 5 }));
  assert.strictEqual(r.verdict, 'breaking');
  assert.ok(r.report.includes('BREAKING') && r.report.includes('$.total'));
});
console.log(passed + ' api-drift tests PASS');
