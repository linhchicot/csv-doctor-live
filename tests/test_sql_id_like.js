// Tests CSV->SQL ID-like numbers (00123 must stay quoted text, never become 123).
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'tools', 'csv-to-sql.html'), 'utf8');
const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
if (!m) { console.log('FAIL no PURE block'); process.exit(1); }
const M = new Function(m[1] + '; return MicroCsvSql;')();

eq('00123 quoted', M.sqlValue('00123'), "'00123'");
eq('123 plain number', M.sqlValue('123'), '123');
eq('0 plain number', M.sqlValue('0'), '0');
eq('0.50 plain number', M.sqlValue('0.50'), '0.50');
eq('00 quoted', M.sqlValue('00'), "'00'");
eq('-00123 quoted', M.sqlValue('-00123'), "'-00123'");
eq('16-digit integer quoted', M.sqlValue('1234567890123456'), "'1234567890123456'");
eq('15-digit integer plain', M.sqlValue('123456789012345'), '123456789012345');
eq('amount plain', M.sqlValue('1200.50'), '1200.50');
eq('blank NULL', M.sqlValue(''), 'NULL');
eq('bool unquoted', M.sqlValue('TRUE'), 'TRUE');
eq('text quoted+escaped', M.sqlValue("O'Neil"), "'O''Neil'");

let r = M.csvToSql('id,name,amount\n00123,Anna,10\n123,Ben,20\n007,Chi,30\n', { table: 'orders' });
eq('sql keeps 00123 quoted', r.sql.includes("('00123', 'Anna', 10)"), true);
eq('sql keeps 123 numeric', r.sql.includes("(123, 'Ben', 20)"), true);
eq('quotedIdCount', r.quotedIdCount, 2);

r = M.csvToSql('id,amount\n1,10\n2,20\n', { table: 'orders' });
eq('normal ids no count', r.quotedIdCount, 0);
eq('normal sql unchanged', r.sql.includes('(1, 10)'), true);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
