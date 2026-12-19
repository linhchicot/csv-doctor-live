// Extracts the HTML-table converter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
function hasNot(name, hay, needle) {
  if (!String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'must not contain', JSON.stringify(needle)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-to-html-table.html'), 'utf8');
const m = html.match(/\/\* HTML-TABLE-START \*\/([\s\S]*?)\/\* HTML-TABLE-END \*\//);
if (!m) { console.log('FAIL no converter block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvHtmlTable;')();
const c = T.convert;

// basic: header th scope, numeric marked, leading-zero ID stays text
let r = c('name,amount,id\nAna,1200,00123\nBen,-4.5,00456\n', { tableClass: 'csv-table' });
has('table class', r.html, '<table class="csv-table">');
has('th scope', r.html, '<th scope="col">name</th>');
has('numeric num class', r.html, '<td class="num">1200</td>');
has('negative numeric', r.html, '<td class="num">-4.5</td>');
has('00123 not numeric', r.html, '<td>00123</td>');
eq('rows', r.stats.rows, 2); eq('cols', r.stats.cols, 3); eq('numericCells', r.stats.numericCells, 2);

// XSS: script / event handler / quotes escaped, never raw
r = c('note\n"<script>alert(1)</script>"\n"<img src=x onerror=alert(1)>"\n"a & b ""quoted"""\n', {});
hasNot('no raw script tag from data', r.html, '<script>alert');
has('script escaped', r.html, '&lt;script&gt;alert(1)&lt;/script&gt;');
hasNot('no raw img tag from data', r.html, '<img');
has('ampersand escaped', r.html, 'a &amp; b &quot;quoted&quot;');
eq('escapedCells counted', r.stats.escapedCells, 3);
has('warning names escaping', r.warnings.join(' '), 'escaped to text');

// caption + class sanitisation: attribute breakout impossible
r = c('a\n1\n', { caption: 'x"><script>bad</script>', tableClass: 'ok bad"onclick="x 9bad -fine _also' });
has('caption escaped', r.html, '<caption>x&quot;&gt;&lt;script&gt;bad&lt;/script&gt;</caption>');
hasNot('no attr breakout', r.html, 'onclick');
has('class tokens cleaned', r.html, 'class="ok -fine _also"');

// semicolon + decimal comma stays text; quoted delimiter/newline honoured
r = c('name;note\nAna;"a;b\nsecond line"\n', {});
eq('semicolon detected', r.stats.delimiter, ';');
has('quoted semicolon kept', r.html, 'a;b<br>second line');
eq('multiline counted', r.stats.multilineCells, 1);

// tab + pipe detection
eq('tab detected', c('a\tb\n1\t2\n', {}).stats.delimiter, '\t');
eq('pipe detected', c('a|b\n1|2\n', {}).stats.delimiter, '|');
// commas inside quotes must not flip detection to comma for a semicolon file
eq('quoted commas ignored in detection', c('a;b\n"x,y,z";2\n', {}).stats.delimiter, ';');

// ragged padded + blank rows skipped, both warned
r = c('a,b,c\n1,2\n\n3,4,5,6\n', {});
eq('ragged counted', r.stats.ragged, 2);
eq('blank counted', r.stats.blankRows, 1);
eq('cols = max', r.stats.cols, 4);
has('padded empty cell', r.html, '<td class="num">2</td><td></td><td></td>');

// no-header mode: everything in tbody, no thead
r = c('1,2\n3,4\n', { header: false });
hasNot('no thead', r.html, '<thead>');
eq('all rows are data', r.stats.rows, 2);

// wrap toggle
has('wrap div', c('a\n1\n', { wrap: true }).html, '<div class="table-wrap"');
hasNot('no wrap div', c('a\n1\n', { wrap: false }).html, 'table-wrap');

// numeric honesty: long ID, phone-like, percent, currency, date are not plain numbers
['1234567890123456', '+84901234567', '12%', '$5', '2026-01-05', '1,200', 'n/a', ''].forEach(v =>
  eq('not numeric: ' + JSON.stringify(v), T.isPlainNumber(v), false));
['0', '0.5', '.5', '-0', '1e3', '+42'].forEach(v =>
  eq('numeric: ' + v, T.isPlainNumber(v), true));
// markNumeric off
hasNot('num marking off', c('a\n5\n', { markNumeric: false }).html, 'class="num"');

// BOM + CRLF
r = c('\uFEFFa,b\r\n1,2\r\n', {});
has('BOM stripped from header', r.html, '<th scope="col">a</th>');
eq('CRLF rows', r.stats.rows, 1);

// unclosed quote warned, not silently swallowed
r = c('a,b\n"oops,2\n', {});
has('unclosed warned', r.warnings.join(' '), 'never closed');

// empty + oversize refused with reason, no partial table
eq('empty html', c('  \n', {}).html, '');
has('empty warned', c('', {}).warnings.join(' '), 'empty');
const big = 'a\n' + '1\n'.repeat(20001);
r = c(big, {});
eq('oversize refused', r.html, '');
has('oversize reason', r.warnings.join(' '), 'pagination');

// single column, header only
r = c('only\n', {});
eq('header-only rows', r.stats.rows, 0);
has('empty tbody present', r.html, '<tbody>');

console.log(`html-table converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
