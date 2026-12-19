// Extracts the pivot builder shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-pivot-table-online.html'), 'utf8');
const m = html.match(/\/\* PIVOT-START \*\/([\s\S]*?)\/\* PIVOT-END \*\//);
if (!m) { console.log('FAIL no pivot block'); process.exit(1); }
const P = new Function(m[1] + '; return MicroCsvPivot;')();
const x = P.pivot;
const sales = 'region,month,revenue\nNorth,Jan,1200\nNorth,Jan,300\nSouth,Jan,900\nSouth,Feb,450\nNorth,Feb,50\n';

// basic sum with row/col/grand totals
let r = x(sales, { rowField: 'region', colField: 'month', valueField: 'revenue' });
eq('basic output', r.output, 'region \\ month,Jan,Feb,Total\nNorth,1500,50,1550\nSouth,900,450,1350\nTotal,2400,500,2900\n');
eq('basic stats', r.stats.rowGroups + '/' + r.stats.colGroups + '/' + r.stats.grandTotal, '2/2/2900');

// auto-pick fields when blank
r = x(sales, {});
eq('auto fields', r.stats.rowField + '/' + r.stats.colField + '/' + r.stats.valueField, 'region/month/revenue');
has('auto output', r.output, 'North,1500,50,1550');
eq('auto picked count', r.stats.autoPicked.length, 3);

// one-way summary with colField none
r = x(sales, { rowField: 'region', colField: 'none', valueField: 'revenue' });
eq('one-way', r.output, 'region,sum of revenue\nNorth,1550\nSouth,1350\nTotal,2900\n');

// count rows needs no numeric value
r = x('status,channel\npaid,web\npaid,store\npending,web\n', { rowField: 'status', colField: 'channel', agg: 'count' });
eq('count', r.output, 'status \\ channel,web,store,Total\npaid,1,1,2\npending,1,,1\nTotal,2,1,3\n');
eq('count grand', r.stats.grandTotal, 3);

// average totals are true averages, not average of cell averages
r = x('g,h,v\nA,X,10\nA,X,20\nA,Y,100\nB,X,5\n', { rowField: 'g', colField: 'h', valueField: 'v', agg: 'average' });
eq('average', r.output, 'g \\ h,X,Y,Total\nA,15,100,43.333333\nB,5,,5\nTotal,11.666667,100,33.75\n');

// min/max
r = x(sales, { rowField: 'region', colField: 'none', valueField: 'revenue', agg: 'min' });
has('min north', r.output, 'North,50');
r = x(sales, { rowField: 'region', colField: 'none', valueField: 'revenue', agg: 'max' });
has('max total is overall max', r.output, 'Total,1200');

// exact-text keys: 00123 never merges with 123; blanks group visibly
r = x('code,amt\n00123,10\n123,20\n00123,1\n,5\n', { rowField: 'code', colField: 'none', valueField: 'amt' });
eq('exact keys', r.output, 'code,sum of amt\n00123,11\n123,20\n(blank),5\nTotal,36\n');

// money / percent / accounting negatives; non-numeric skipped + counted
r = x('r,v\nA,"$1,200.50"\nA,45%\nA,(300)\nA,n/a\nA,\nB,10\n', { rowField: 'r', colField: 'none', valueField: 'v' });
has('money sum', r.output, 'A,945.5');
eq('skipped counted', r.stats.skippedNonNumeric, 1);
eq('blank counted', r.stats.blankValues, 1);
has('skip warning', r.warnings.join(' '), 'skipped (not treated as zero)');

// leading-zero values are ids, not numbers
eq('parseNumber leading zero', P.parseNumber('00123'), null);
eq('parseNumber money', P.parseNumber('$1,200.50'), 1200.5);
eq('parseNumber accounting', P.parseNumber('(300)'), -300);
eq('parseNumber percent', P.parseNumber('45%'), 45);
eq('parseNumber junk', P.parseNumber('n/a'), null);

// semicolon + quoted comma/newline + BOM
r = x('\uFEFFregion;note;revenue\n"North, West";"line1\nline2";100\n"North, West";x;50\n', { rowField: 'region', colField: 'none', valueField: 'revenue' });
eq('semicolon delim', r.stats.delimiter, ';');
has('quoted label escaped', r.output, '"North, West",150');

// fields by #n and case-insensitive name; unknown lists columns
r = x(sales, { rowField: '#1', colField: 'MONTH', valueField: '#3' });
has('by position/case', r.output, 'North,1500,50,1550');
r = x(sales, { rowField: 'country', colField: 'month', valueField: 'revenue' });
eq('unknown empty', r.output, '');
has('unknown lists', r.warnings.join(' '), 'region, month, revenue');

// sort rows by total desc and by label
r = x(sales, { rowField: 'region', colField: 'none', valueField: 'revenue', sort: 'total' });
eq('sort total', r.output.split('\n')[1], 'North,1550');
r = x('r,v\nbanana,1\nApple,2\ncherry,3\n', { rowField: 'r', colField: 'none', valueField: 'v', sort: 'value' });
eq('sort label', r.output.split('\n')[1], 'Apple,2');

// no numeric column + sum -> clear error; count still works
r = x('a,b\nx,y\nx,z\n', {});
eq('no numeric empty', r.output, '');
has('no numeric guidance', r.warnings.join(' '), 'count rows');
r = x('a,b\nx,y\nx,z\n', { agg: 'count' });
has('count auto', r.output, 'x,1,1,2');

// cardinality guard
let big = 'id,v\n'; for (let i = 0; i < 600; i++) big += 'id' + i + ',1\n';
r = x(big, { rowField: 'id', colField: 'none', valueField: 'v' });
eq('too wide empty', r.output, '');
has('too wide warning', r.warnings.join(' '), 'low-cardinality');

// formula guard on labels, opt-out
r = x('r,v\n=SUM(A1),5\n', { rowField: 'r', colField: 'none', valueField: 'v' });
has('formula guarded', r.output, "'=SUM(A1),5");
r = x('r,v\n=SUM(A1),5\n', { rowField: 'r', colField: 'none', valueField: 'v', guardFormula: false });
has('formula unguarded opt-out', r.output, '\n=SUM(A1),5');

// literal Total / (blank) collisions warned
r = x('r,v\nTotal,5\n(blank),1\n,2\n', { rowField: 'r', colField: 'none', valueField: 'v' });
has('total collision warning', r.warnings.join(' '), 'literally named "Total"');
has('blank collision warning', r.warnings.join(' '), 'separate groups');

// ragged rows + unclosed quote warned; empty input
r = x('a,b,v\nX,Y,10\nX\n', { rowField: 'a', colField: 'b', valueField: 'v' });
eq('ragged counted', r.stats.raggedRows, 1);
has('ragged warning', r.warnings.join(' '), 'different number of fields');
r = x('a,v\n"X,10\n', { rowField: 'a', colField: 'none', valueField: 'v' });
has('unclosed warning', r.warnings.join(' '), 'never closed');
r = x('   ', {});
eq('empty output', r.output, '');
has('empty warning', r.warnings.join(' '), 'input is empty');

// headerless mode
r = x('North,Jan,100\nNorth,Feb,50\n', { header: false, rowField: '#1', colField: '#2', valueField: '#3' });
eq('headerless', r.output, 'column_1 \\ column_2,Jan,Feb,Total\nNorth,100,50,150\nTotal,100,50,150\n');

// float artifacts trimmed
r = x('r,v\nA,0.1\nA,0.2\n', { rowField: 'r', colField: 'none', valueField: 'v' });
has('float clean', r.output, 'A,0.3');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
