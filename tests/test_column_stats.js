// Extracts the column profiler shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function near(name, got, want) {
  if (Math.abs(got - want) < 1e-9) pass++; else { fail++; console.log('FAIL', name, got, '!=~', want); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 300))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-column-statistics.html'), 'utf8');
const m = html.match(/\/\* COLUMN-STATS-START \*\/([\s\S]*?)\/\* COLUMN-STATS-END \*\//);
if (!m) { console.log('FAIL no profiler block'); process.exit(1); }
const P = new Function(m[1] + '; return MicroCsvColumnStats;')();
const p = P.profile;
const col = (r, i) => r.columns[i];

// basic integer column: exact stats by hand for 10,20,30,40
let r = p('amount\n10\n20\n30\n40\n');
eq('rows', r.stats.rows, 4);
eq('integer type', col(r, 0).type, 'integer');
eq('numeric count', col(r, 0).numeric.count, 4);
eq('min', col(r, 0).numeric.min, 10);
eq('max', col(r, 0).numeric.max, 40);
near('mean', col(r, 0).numeric.mean, 25);
near('median even count', col(r, 0).numeric.median, 25);
near('population stdev', col(r, 0).numeric.stdev, Math.sqrt(125)); // var=(225+25+25+225)/4
eq('sum', col(r, 0).numeric.sum, 100);
eq('distinct', col(r, 0).distinct, 4);
eq('blank zero', col(r, 0).blank, 0);

// decimal + odd median
r = p('price\n1.5\n2.5\n9\n');
eq('decimal type (int+decimal)', col(r, 0).type, 'decimal');
near('median odd count', col(r, 0).numeric.median, 2.5);

// leading-zero IDs: text, warning, NO average
r = p('id\n00123\n00456\n00789\n');
eq('00123 column is text', col(r, 0).type, 'text');
eq('leading-zero no numeric stats', col(r, 0).numeric, null);
eq('leading-zero flag count', col(r, 0).flags['leading-zero'], 3);
has('leading-zero warning names example', col(r, 0).warnings.join(' '), '00123');
// mixed leading-zero + plain integer still no average
r = p('id\n00123\n456\n');
eq('mixed id-like stays text', col(r, 0).type, 'text');
eq('mixed id-like no average', col(r, 0).numeric, null);

// >15 digit ID: text, no average; exactly 15 digits is a number
r = p('id\n1234567890123456\n1234567890123457\n');
eq('16-digit ID is text', col(r, 0).type, 'text');
eq('long-id flag', col(r, 0).flags['long-id'], 2);
eq('long-id no numeric', col(r, 0).numeric, null);
r = p('n\n123456789012345\n');
eq('15-digit is integer', col(r, 0).type, 'integer');

// distinct is exact: case and trailing space matter (the FAQ trap)
r = p('status\nPaid\npaid\n"PAID "\nPaid\n');
eq('Paid/paid/PAID-space distinct', col(r, 0).distinct, 3);
eq('top value Paid x2', col(r, 0).topValues[0].value + ':' + col(r, 0).topValues[0].count, 'Paid:2');
// top-values tie-break is first-seen order
r = p('s\nb\na\nb\na\nc\n');
eq('top tie-break first-seen', col(r, 0).topValues.map(t => t.value).join(','), 'b,a,c');
eq('top capped at 5', p('s\n' + Array.from({length: 9}, (_, i) => 'v' + i).join('\n') + '\n').columns[0].topValues.length, 5);

// blanks: count + %
r = p('a,b\n1,\n2,x\n3,\n4,y\n');
eq('blank count', col(r, 1).blank, 2);
eq('blank pct', col(r, 1).blankPct, 50);
eq('non-empty', col(r, 1).nonEmpty, 2);
// all-blank column
r = p('a,b\n1,\n2,\n');
eq('empty column type', col(r, 1).type, 'empty');
eq('empty column lengths null', col(r, 1).minLength, null);

// mixed numeric with n/a: reported mixed with %, example named, stats over numbers only
r = p('amount\n' + '10\n'.repeat(49) + 'n/a\n');
eq('98% numeric is mixed', col(r, 0).type, 'mixed');
has('mixed detail pct', col(r, 0).typeDetail, '98.0% numeric');
has('mixed detail names n/a', col(r, 0).typeDetail, '"n/a"');
eq('mixed numeric n', col(r, 0).numeric.count, 49);
near('mixed mean over numbers', col(r, 0).numeric.mean, 10);
// numeric minority in text: text, no stats
r = p('note\nhello\nworld\n42\nfoo\nbar\n');
eq('numeric minority is text', col(r, 0).type, 'text');
eq('numeric minority no stats', col(r, 0).numeric, null);

// European / thousands numbers: not guessed
r = p('betrag;name\n1.234,56;Anna\n2.345,67;Ben\n');
eq('semicolon detected', r.stats.delimiter, ';');
eq('1.234,56 is text', col(r, 0).type, 'text');
eq('ambiguous-number flag', col(r, 0).flags['ambiguous-number'], 2);
eq('ambiguous-number no stats', col(r, 0).numeric, null);
r = p('amount\n"1,234.56"\n"2,345.67"\n');
eq('1,234.56 ambiguous text', col(r, 0).type, 'text');
eq('thousands flag', col(r, 0).flags['ambiguous-number'], 2);

// scientific notation: number, but warned
r = p('n\n1e5\n2.5e3\n');
eq('scientific is number', col(r, 0).type, 'number');
eq('scientific stats count', col(r, 0).numeric.count, 2);
has('scientific warning', col(r, 0).warnings.join(' '), 'scientific notation');

// boolean only when every value is in the set
r = p('active\ntrue\nfalse\nYes\nno\nTRUE\n');
eq('boolean type', col(r, 0).type, 'boolean');
r = p('active\ntrue\nmaybe\nfalse\n');
eq('boolean+maybe not boolean', col(r, 0).type === 'boolean', false);

// ISO dates: real calendar only, min/max
r = p('joined\n2026-01-05\n2025-12-31\n2026-06-15\n');
eq('date type', col(r, 0).type, 'date');
eq('date min', col(r, 0).dateRange.min, '2025-12-31');
eq('date max', col(r, 0).dateRange.max, '2026-06-15');
r = p('d\n2024-02-29\n'); // leap year: real
eq('leap day valid', col(r, 0).type, 'date');
r = p('d\n2026-02-30\n2026-03-01\n');
eq('2026-02-30 not a date column', col(r, 0).type === 'date', false);
eq('invalid-date flag', col(r, 0).flags['invalid-date'], 1);
has('invalid-date warning', col(r, 0).warnings.join(' '), '2026-02-30');
// slash dates: ambiguous, never guessed
r = p('d\n03/04/2026\n05/06/2026\n');
eq('slash date is text', col(r, 0).type, 'text');
eq('ambiguous-date flag', col(r, 0).flags['ambiguous-date'], 2);
eq('slash date no range', col(r, 0).dateRange, null);

// email: all-email type; majority email-like reported with %
r = p('email\nanna@example.com\nben@example.org\n');
eq('email type', col(r, 0).type, 'email');
r = p('email\na@x.com\nb@x.com\nc@x.com\nnot-an-email\n');
eq('majority email mixed', col(r, 0).type, 'mixed');
eq('email pct', col(r, 0).emailPct, 75);
has('email mixed detail', col(r, 0).typeDetail, 'email-like');

// delimiter detection: tab, pipe; quoted delimiter does not fool it
eq('tab detected', p('a\tb\n1\t2\n').stats.delimiter, '\t');
eq('pipe detected', p('a|b\n1|2\n').stats.delimiter, '|');
r = p('name,note\n"Anna, A.","x;y;z"\n"Ben, B.","p;q;r"\n');
eq('quoted commas keep comma delimiter', r.stats.delimiter, ',');
eq('quoted comma value intact', col(r, 0).topValues[0].value, 'Anna, A.');

// quoted newline + escaped quotes + BOM
r = p('\uFEFFname,note\n"Anna","line one\nline two"\n"Ben","say ""hi"""\n');
eq('BOM header clean', col(r, 0).name, 'name');
eq('quoted newline rows', r.stats.rows, 2);
eq('quoted newline distinct', col(r, 1).distinct, 2);
has('escaped quotes value', col(r, 1).topValues.map(t => t.value).join('|'), 'say "hi"');
eq('text length of multiline', col(r, 1).maxLength, 'line one\nline two'.length);

// ragged rows: short = blank, long = extra column profiled, both warned
r = p('a,b\n1,2\n3\n4,5,6\n');
eq('ragged counted', r.stats.ragged, 2);
eq('short rows', r.stats.shortRows, 1);
eq('long rows', r.stats.longRows, 1);
eq('extra cells', r.stats.extraCells, 1);
eq('extra column profiled not dropped', r.stats.columns, 3);
eq('short row cell blank', col(r, 1).blank, 1);
eq('extra column value kept', col(r, 2).topValues[0].value, '6');
has('ragged warning', r.stats.warnings.join(' '), 'ragged');

// blank + duplicate headers: fallback names, nothing dropped
r = p('status,,status\npaid,x,pending\nfailed,y,paid\n');
eq('blank header fallback name', col(r, 1).name, 'column 2');
eq('duplicate header disambiguated', col(r, 2).name, 'status (2)');
eq('blankHeaders counted', r.stats.blankHeaders, 1);
eq('duplicateHeaders counted', r.stats.duplicateHeaders, 1);
eq('no column dropped', r.stats.columns, 3);

// header only + empty input + row limit
r = p('a,b,c\n');
eq('header only rows 0', r.stats.rows, 0);
eq('header only columns profiled', r.columns.length, 3);
has('header only warning', r.stats.warnings.join(' '), 'header only');
has('empty input error', p('  \n').error, 'empty');
has('row limit error', p('a\n1\n2\n3\n', { maxRows: 2 }).error, 'over the 2 row');
eq('MAX_ROWS sane', P.MAX_ROWS, 20000);

// blank lines skipped and counted, all-blank data row (,,) kept
r = p('a,b\n1,2\n\n3,4\n');
eq('blank line skipped', r.stats.blankRowsSkipped, 1);
eq('rows after blank skip', r.stats.rows, 2);
r = p('a,b\n,\n1,2\n');
eq('all-blank row kept as row', r.stats.rows, 2);
eq('all-blank row counts blanks', col(r, 0).blank, 1);

// report + preview: readable, markdown table, pipes escaped
r = p('name,amount\n"a|b",10\nc,20\n');
has('preview has type line', r.preview, 'amount — integer');
has('preview status summary', r.preview, 'Profiled 2 data row(s), 2 column(s)');
has('report is markdown table', r.report, '| # | Column | Type |');
has('report escapes pipe in value', r.report, 'a\\|b');
has('report says not uploaded', r.report, 'No data was uploaded');
has('preview numeric line', r.preview, 'stdev (population)');

console.log(`column-stats: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
