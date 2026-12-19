// Extracts the transpose tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'transpose-csv-online.html'), 'utf8');
const m = html.match(/\/\* TRANSPOSE-START \*\/([\s\S]*?)\/\* TRANSPOSE-END \*\//);
if (!m) { console.log('FAIL no transpose block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvTranspose;')();
const x = T.transposeCsv;

// basic report flip, header becomes first column
let r = x('metric,Jan,Feb\nsignups,120,150\nchurn,4,3\n', {});
eq('basic output', r.output, 'metric,signups,churn\nJan,120,4\nFeb,150,3\n');
eq('dims in', r.stats.rowsIn + 'x' + r.stats.colsIn, '3x3');
eq('dims out', r.stats.rowsOut + 'x' + r.stats.colsOut, '3x3');

// leading zeros / decimals preserved exactly, no reinterpretation
r = x('code,price\n00123,1.50\n', {});
eq('leading zeros kept', r.output, 'code,00123\nprice,1.50\n');

// quoted comma + quoted newline survive the flip
r = x('name,note\n"Ana, A","line1\nline2"\n', {});
eq('quoted cells', r.output, 'name,"Ana, A"\nnote,"line1\nline2"\n');

// semicolon + tab + pipe delimiters detected and kept
r = x('metric;Jan\nsignups;120\n', {});
eq('semicolon kept', r.output, 'metric;signups\nJan;120\n'); eq('semicolon stat', r.stats.delimiter, ';');
r = x('metric\tJan\nsignups\t120\n', {});
eq('tab kept', r.output, 'metric\tsignups\nJan\t120\n');
r = x('metric|Jan\nsignups|120\n', {});
eq('pipe kept', r.output, 'metric|signups\nJan|120\n');

// ragged rows padded and counted, nothing shifts
r = x('a,b,c\n1,2\n3,4,5\n', {});
eq('ragged padded', r.output, 'a,1,3\nb,2,4\nc,,5\n');
eq('ragged count', r.stats.raggedRows, 1); eq('padded cells', r.stats.paddedCells, 1);
has('ragged warning', r.warnings.join(' '), 'padded');

// formula guard: =/+/-/@ guarded, plain numbers untouched, can be disabled
r = x('label,value\n=SUM(A1:A2),-5\n@handle,+3.14\n', {});
has('equals guarded', r.output, "'=SUM(A1:A2)"); has('at guarded', r.output, "'@handle");
has('negative number plain', r.output, ',-5'); has('plus number plain', r.output, ',+3.14');
eq('guarded count', r.stats.guarded, 2);
r = x('label\n=SUM(A1:A2)\n', { guardFormulas: false });
eq('guard off exact', r.output, 'label,=SUM(A1:A2)\n');

// BOM stripped, CRLF handled, trailing newline not a phantom column
r = x('\uFEFFa,b\r\n1,2\r\n', {});
eq('bom crlf', r.output, 'a,1\nb,2\n');

// internal blank row kept in place as blank column, warned
r = x('a,b\n\n1,2\n', {});
eq('blank row kept', r.output, 'a,,1\nb,,2\n'); eq('blank counted', r.stats.blankRows, 1);

// single row / single column
r = x('a,b,c\n', {});
eq('single row', r.output, 'a\nb\nc\n');
r = x('a\n1\n2\n', {});
eq('single column', r.output, 'a,1,2\n');

// unclosed quote warned
r = x('a,b\n"oops,2\n', {});
has('unclosed warning', r.warnings.join(' '), 'never closed');

// very tall input warns about spreadsheet column limit
r = x('h\n' + '1\n'.repeat(17000), {});
has('wide warning', r.warnings.join(' '), '16,384');

// empty input rejected, nothing emitted
r = x('   \n', {});
eq('empty output', r.output, ''); has('empty warning', r.warnings.join(' '), 'empty');

console.log(`transpose: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
