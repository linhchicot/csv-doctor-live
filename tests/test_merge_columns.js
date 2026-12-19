// Extracts the column merger shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'merge-two-columns-in-csv.html'), 'utf8');
const m = html.match(/\/\* MERGE-COLS-START \*\/([\s\S]*?)\/\* MERGE-COLS-END \*\//);
if (!m) { console.log('FAIL no merger block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvMergeColumns;')();
const x = T.mergeCsv;

// basic merge, blanks skipped, both blank stays blank, originals kept
let r = x('first,last,city\nAnna,Nguyen,Hanoi\nBen,,Hue\n,Le,Danang\n,,\n', { columns: ['first', 'last'], newName: 'full_name' });
eq('basic output', r.output,
  'first,last,city,full_name\nAnna,Nguyen,Hanoi,Anna Nguyen\nBen,,Hue,Ben\n,Le,Danang,Le\n,,,\n');
eq('merged count', r.stats.merged, 1); eq('one blank', r.stats.oneBlank, 2); eq('both blank', r.stats.bothBlank, 1);

// comma-space separator quotes the merged cell; leading zeros preserved
r = x('city,country,code\nHanoi,Vietnam,00123\n', { columns: ['city', 'country'], separator: ', ', newName: 'place' });
has('quoted merged', r.output, '"Hanoi, Vietnam"'); has('leading zeros kept', r.output, '00123');

// three columns, trim on; whitespace-only part skipped
r = x('a,b,c\n  Anna ,  , Nguyen \n', { columns: ['a', 'b', 'c'], separator: ' ' });
has('three-col trim', r.output, 'Anna Nguyen'); eq('three-col oneBlank', r.stats.oneBlank, 1);
// trim off keeps inner padding of non-blank parts
r = x('a,b\n Anna ,Nguyen\n', { columns: ['a', 'b'], trim: false });
has('trim off', r.output, '" Anna  Nguyen"');

// drop originals: merged takes first source position
r = x('id,first,last,email\n1,Anna,Nguyen,a@example.com\n', { columns: ['first', 'last'], newName: 'full_name', keepOriginals: false });
eq('drop originals', r.output, 'id,full_name,email\n1,Anna Nguyen,a@example.com\n');
// drop originals where sources are not adjacent
r = x('first,city,last\nAnna,Hanoi,Nguyen\n', { columns: ['last', 'first'], newName: 'full_name', keepOriginals: false });
eq('drop non-adjacent order follows listed columns', r.output, 'full_name,city\nNguyen Anna,Hanoi\n');

// auto-detect first two columns with warning; by number; case-insensitive name
r = x('first,last\nAnna,Nguyen\n', {});
has('auto first two', r.output, 'Anna Nguyen'); has('auto warning', r.warnings.join(' '), 'first two columns');
r = x('first,last\nAnna,Nguyen\n', { columns: ['2', '1'], separator: ', ' });
has('by number reversed', r.output, '"Nguyen, Anna"');
r = x('First,LAST\nAnna,Nguyen\n', { columns: ['first', 'last'] });
has('case-insensitive', r.output, 'Anna Nguyen');

// unknown / duplicate / single column handling
r = x('first,last\nAnna,Nguyen\n', { columns: ['first', 'nope'] });
eq('unknown empty', r.output, ''); has('unknown warns headers', r.warnings.join(' '), 'Headers seen: first, last');
r = x('first,last\nAnna,Nguyen\n', { columns: ['first', 'first'] });
eq('duplicate only empty', r.output, ''); has('duplicate warns', r.warnings.join(' '), 'listed twice');
r = x('only\nAnna\n', {});
eq('single column empty', r.output, ''); has('single warns', r.warnings.join(' '), 'only one column');

// semicolon delimiter kept; quoted comma inside a part survives and re-quotes
r = x('first;last\n"Anna, A";Nguyen\n', { columns: ['first', 'last'] });
eq('semicolon delimiter', r.stats.delimiter, ';');
has('quoted part merged', r.output, 'Anna, A Nguyen'); // semicolon file: comma needs no quoting
// tab delimiter
r = x('first\tlast\nAnna\tNguyen\n', { columns: ['first', 'last'] });
eq('tab delimiter', r.stats.delimiter, '\t'); has('tab output', r.output, 'Anna Nguyen');

// ragged row padded with warning; BOM stripped; quoted newline in a part
r = x('\uFEFFfirst,last,city\nAnna,Nguyen\n', { columns: ['first', 'last'] });
has('ragged merged', r.output, 'Anna Nguyen'); has('ragged warning', r.warnings.join(' '), 'ragged');
r = x('first,last\n"Anna\nA",Nguyen\n', { columns: ['first', 'last'] });
has('quoted newline kept', r.output, '"Anna\nA Nguyen"');

// new-name collision renamed, not clobbering
r = x('first,last,merged\nAnna,Nguyen,old\n', { columns: ['first', 'last'] });
has('collision renamed', r.output.split('\n')[0], 'merged_2'); has('collision warning', r.warnings.join(' '), 'already exists');

// formula-like merged cell counted + warned, value unchanged; plain negative number not flagged
r = x('a,b\n=SUM,A1\n-5,\n', { columns: ['a', 'b'], separator: '' });
eq('formula count', r.stats.formulaLike, 1); has('formula warning', r.warnings.join(' '), 'spreadsheet formula');
has('formula value kept', r.output, '=SUMA1');

// no-header mode
r = x('Anna,Nguyen\nBen,\n', { columns: ['1', '2'], header: false, newName: 'full_name' });
eq('no header', r.output, 'column_1,column_2,full_name\nAnna,Nguyen,Anna Nguyen\nBen,,Ben\n');

// empty input
r = x('   ', {});
eq('empty output', r.output, ''); has('empty warning', r.warnings.join(' '), 'Paste some CSV');

console.log(`merge-columns: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
