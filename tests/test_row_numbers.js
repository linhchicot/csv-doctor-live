// Extracts the row-number tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'add-row-numbers-to-csv.html'), 'utf8');
const m = html.match(/\/\* ROW-NUMBERS-START \*\/([\s\S]*?)\/\* ROW-NUMBERS-END \*\//);
if (!m) { console.log('FAIL no row-numbers block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvRowNumbers;')();
const x = T.addRowNumbers;

// basic: header unnumbered, first column, leading zeros in data preserved
let r = x('name,code\nAna,00123\nBen,007\n', {});
eq('basic output', r.output, 'row_id,name,code\n1,Ana,00123\n2,Ben,007\n');
eq('basic numbered', r.stats.numbered, 2); eq('basic last', r.stats.last, '2');

// start/step/pad/prefix
r = x('name\nAna\nBen\nCid\n', { start: 100, step: 5, pad: 4, prefix: 'ROW-' });
eq('start step pad prefix', r.output, 'row_id,name\nROW-0100,Ana\nROW-0105,Ben\nROW-0110,Cid\n');
// pad narrower than number does not truncate; negative start pads digits not sign
r = x('name\nAna\nBen\n', { start: -1, pad: 3 });
eq('negative pad', r.output, 'row_id,name\n-001,Ana\n000,Ben\n');
// zero-based
r = x('name\nAna\nBen\n', { start: 0 });
has('zero based', r.output, '\n0,Ana\n1,Ben\n');

// last position + custom name
r = x('name,city\nAna,Hanoi\n', { position: 'last', newName: 'seq' });
eq('last position', r.output, 'name,city,seq\nAna,Hanoi,1\n');
// name collision renamed, existing column untouched
r = x('row_id,name\nX9,Ana\n', {});
eq('collision renamed', r.output, 'row_id_2,row_id,name\n1,X9,Ana\n');
has('collision warning', r.warnings.join(' '), 'already exists');

// semicolon + tab delimiters kept; quoted comma/newline survive
r = x('name;city\n"Ana, A";Hanoi\n', {});
eq('semicolon delim', r.stats.delimiter, ';'); has('quoted comma kept', r.output, 'Ana, A'); // semicolon file: comma needs no quoting
r = x('name\tcity\nAna\tHanoi\n', {});
eq('tab delim', r.stats.delimiter, '\t'); has('tab output', r.output, '1\tAna\tHanoi');
r = x('name,note\nAna,"line1\nline2"\nBen,ok\n', {});
has('quoted newline kept', r.output, '1,Ana,"line1\nline2"'); has('row after quoted newline is 2', r.output, '\n2,Ben,ok\n');

// blank rows: numbered by default; skipped (uncounted) on request
r = x('name,city\nAna,Hanoi\n,\nBen,Hue\n', {});
eq('blank numbered by default', r.output, 'row_id,name,city\n1,Ana,Hanoi\n2,,\n3,Ben,Hue\n');
r = x('name,city\nAna,Hanoi\n,\nBen,Hue\n', { skipBlank: true });
eq('blank skipped uncounted', r.output, 'row_id,name,city\n1,Ana,Hanoi\n,,\n2,Ben,Hue\n');
eq('blank skipped count', r.stats.blankSkipped, 1);

// no-header mode: numbers prepended, no header row invented
r = x('Ana,Hanoi\nBen,Hue\n', { header: false });
eq('no header', r.output, '1,Ana,Hanoi\n2,Ben,Hue\n');
// header only
r = x('name,city\n', {});
eq('header only output', r.output, 'row_id,name,city\n'); eq('header only numbered', r.stats.numbered, 0);
has('header only warning', r.warnings.join(' '), 'no data rows');

// BOM + ragged padded with warning
r = x('\uFEFFname,city\nAna\n', {});
has('bom ragged output', r.output, '1,Ana,\n'); has('ragged warning', r.warnings.join(' '), 'ragged');

// invalid options rejected, nothing emitted
r = x('name\nAna\n', { step: 0 });
eq('step zero empty', r.output, ''); has('step zero warning', r.warnings.join(' '), 'Step');
r = x('name\nAna\n', { start: 1.5 });
eq('fractional start empty', r.output, '');
r = x('name\nAna\n', { pad: 99 });
eq('pad too wide empty', r.output, '');
r = x('   \n', {});
eq('empty input empty', r.output, '');

console.log(`row-numbers: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
