// Tests pivot leading-zero near-key warning (00123 vs 123: warn, never merge groups).
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'tools', 'csv-pivot-table.html'), 'utf8');
const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
if (!m) { console.log('FAIL no PURE block'); process.exit(1); }
const M = new Function(m[1] + '; return MicroCsvPivot;')();
const run = (csv, opts) => M.pivotCsv(csv, Object.assign(
  { rowField: 'id', colField: 'month', valueField: 'amount', agg: 'sum' }, opts || {}));

let r = run('id,month,amount\n00123,Jan,10\n123,Jan,20\n124,Jan,5\n');
eq('both groups kept', r.rowKeys.join(','), '00123,123,124');
eq('one near group', r.nearKeyGroups.length, 1);
eq('near field', r.nearKeyGroups[0].field, 'id');
eq('near values', r.nearKeyGroups[0].values.join(','), '00123,123');
eq('sums not merged', r.csv.includes('00123,10,10') && r.csv.includes('123,20,20'), true);

r = run('id,month,amount\n007,Jan,1\n7,Jan,2\n07,Jan,3\n');
eq('007/7/07 one group', r.nearKeyGroups.length, 1);
eq('007/7/07 three values', r.nearKeyGroups[0].values.length, 3);
eq('007/7/07 all groups kept', r.rowKeys.length, 3);

r = run('id,month,amount\n0,Jan,1\n00,Jan,2\n');
eq('0 vs 00 warned', r.nearKeyGroups.length, 1);

r = run('id,month,amount\nC01,Jan,1\nC1,Jan,2\n');
eq('alphanumeric not warned', r.nearKeyGroups.length, 0);

r = run('id,month,amount\n,Jan,1\n00123,Jan,2\n');
eq('blank not warned', r.nearKeyGroups.length, 0);
eq('blank group kept', r.rowKeys.includes('(blank)'), true);

r = run('region,code,amount\nNorth,001,10\nNorth,1,20\nSouth,001,5\n',
  { rowField: 'region', colField: 'code' });
eq('column keys warned', r.nearKeyGroups.length, 1);
eq('column near field', r.nearKeyGroups[0].field, 'code');
eq('column groups kept', r.colKeys.join(','), '001,1');

r = run('id,month,amount\n00123,Jan,10\n123,Jan,20\n', { agg: 'count', valueField: '' });
eq('count mode still warns', r.nearKeyGroups.length, 1);
eq('count groups separate', r.rowKeys.length, 2);

r = run('region,month,revenue\nNorth,Jan,1200\nSouth,Feb,900\n',
  { rowField: 'region', colField: 'month', valueField: 'revenue' });
eq('normal pivot no warning', r.nearKeyGroups.length, 0);
eq('normal pivot totals', r.csv.includes('Total,900,1200,2100'), true);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
