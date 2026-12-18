'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const CsvDoctor = require('../csv-doctor.js');

const samples = path.join(__dirname, '..', '..', 'oss-csv-cleanup', 'samples');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS', name); }
const read = f => fs.readFileSync(path.join(samples, f), 'utf8');
const norm = s => s.replace(/\r\n/g, '\n');

check('orders sample matches toolkit: 10→7, 3 rejected, $309.49', () => {
  const r = CsvDoctor.clean(read('orders_messy.csv'));
  assert.strictEqual(r.mode, 'orders');
  assert.strictEqual(r.input, 10);
  assert.strictEqual(r.clean.length, 7);
  assert.strictEqual(r.rejected.length, 3);
  assert.strictEqual(r.paidTotal, 309.49);
  assert.strictEqual(CsvDoctor.toCsv(r.headers, r.clean), norm(read('orders_clean.csv')));
  const reasons = r.rejected.map(x => x.label + ':' + x.reason).join('|');
  assert.ok(reasons.includes('A1002:duplicate'), reasons);
  assert.ok(reasons.includes('A1004:missing customer'), reasons);
  assert.ok(reasons.includes('A1005:invalid email'), reasons);
  assert.strictEqual(r.before.length, 10);
});

check('customers sample matches toolkit: 6→5, 1 rejected, 1 warning', () => {
  const r = CsvDoctor.clean(read('customers_messy.csv'));
  assert.strictEqual(r.mode, 'customers');
  assert.strictEqual(r.input, 6);
  assert.strictEqual(r.clean.length, 5);
  assert.strictEqual(r.rejected.length, 1);
  assert.strictEqual(r.warnings.length, 1);
  assert.ok(r.warnings[0].reason.includes('missing phone'));
  assert.strictEqual(CsvDoctor.toCsv(r.headers, r.clean), norm(read('customers_clean.csv')));
});

check('generic sample matches toolkit: 5→3', () => {
  const r = CsvDoctor.clean(read('generic_messy.csv'));
  assert.strictEqual(r.mode, 'generic');
  assert.strictEqual(r.clean.length, 3);
  assert.strictEqual(r.rejected.length, 2);
  assert.strictEqual(CsvDoctor.toCsv(r.headers, r.clean), norm(read('generic_clean.csv')));
});

check('1000-row limit enforced, 1000 allowed', () => {
  const mk = n => 'a,b\n' + Array.from({length: n}, (_, i) => i + ',x').join('\n');
  assert.ok(!CsvDoctor.clean(mk(1000)).error);
  const over = CsvDoctor.clean(mk(1001));
  assert.ok(over.error && over.error.includes('1,000'), over.error);
});

check('missing columns error names what is missing', () => {
  const r = CsvDoctor.clean('order_id,email\nA1,a@example.com\n');
  assert.ok(r.error && r.error.includes('customer') && r.error.includes('amount'), r.error);
});

check('quoted commas, CRLF, BOM', () => {
  const r = CsvDoctor.clean('\uFEFForder_id,customer,email,order_date,amount,status\r\nA1,"Nguyen, Alex",A@EXAMPLE.COM,2026/12/01,"$1,299.00", PAID \r\n');
  assert.strictEqual(r.clean.length, 1);
  assert.strictEqual(r.clean[0].customer, 'Nguyen, Alex');
  assert.strictEqual(r.clean[0].amount_usd, '1299.00');
  assert.strictEqual(r.paidTotal, 1299);
});

check('invalid calendar date rejected (30 Feb)', () => {
  const r = CsvDoctor.clean('order_id,customer,email,order_date,amount,status\nA1,Alex,a@example.com,2026-02-30,10,paid\n');
  assert.strictEqual(r.clean.length, 0);
  assert.ok(r.rejected[0].reason.includes('invalid date'));
});

check('formula injection escaped in download', () => {
  const csv = CsvDoctor.toCsv(['a'], [{a: '=2+5'}, {a: '@SUM(A1)'}]);
  assert.ok(csv.includes("'=2+5") && csv.includes("'@SUM(A1)"), csv);
});

check('header-only input errors helpfully', () => {
  assert.ok(CsvDoctor.clean('a,b,c\n').error);
});

check('report lists rejection reasons + paid total', () => {
  const rep = CsvDoctor.report(CsvDoctor.clean(read('orders_messy.csv')));
  assert.ok(rep.includes('Paid total (clean rows only): $309.49'));
  assert.ok(rep.includes('never invented'));
  const repC = CsvDoctor.report(CsvDoctor.clean(read('customers_messy.csv')));
  assert.ok(repC.includes('Warnings (row kept)'));
});


check('semicolon CSV (European Excel) parsed as orders, quoted ; kept', () => {
  const r = CsvDoctor.clean('order_id;customer;email;order_date;amount;status\nA1;"Nguyen; Alex";a@example.com;2026-12-01;10;paid\nA1;Dup;dup@example.com;2026-12-01;5;paid');
  assert.strictEqual(r.delimiter, ';');
  assert.strictEqual(r.mode, 'orders');
  assert.strictEqual(r.clean.length, 1);
  assert.strictEqual(r.clean[0].customer, 'Nguyen; Alex');
  assert.strictEqual(r.rejected.length, 1);
});

check('tab-separated paste parsed, comma still default', () => {
  const r = CsvDoctor.clean('name\tqty\nWidget\t3\nWidget\t3');
  assert.strictEqual(r.delimiter, '\t');
  assert.strictEqual(r.clean.length, 1);
  assert.strictEqual(r.rejected.length, 1);
  assert.strictEqual(CsvDoctor.detectDelimiter('a,b,c'), ',');
  assert.strictEqual(CsvDoctor.detectDelimiter('"a;b",c,d'), ',');
});

console.log(`\n${passed}/12 PASS — ALL TESTS PASSED`);
