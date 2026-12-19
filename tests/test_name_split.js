// Extracts the name splitter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'split-full-name-in-csv.html'), 'utf8');
const m = html.match(/\/\* NAME-SPLIT-START \*\/([\s\S]*?)\/\* NAME-SPLIT-END \*\//);
if (!m) { console.log('FAIL no splitter block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvNameSplit;')();
const x = T.splitCsv, n = T.splitName;

// default: middle stays with last, original columns kept, single flagged
let r = x('full_name,email\nAnna Van Nguyen,anna@example.com\nBen,ben@example.com\n  Chi   Le ,chi@example.com\n', {});
eq('default output', r.output,
  'full_name,email,title,first_name,middle_name,last_name,suffix,name_status\n' +
  'Anna Van Nguyen,anna@example.com,,Anna,,Van Nguyen,,ok\n' +
  'Ben,ben@example.com,,Ben,,,,single_name\n' +
  '  Chi   Le ,chi@example.com,,Chi,,Le,,ok\n');
eq('split count', r.stats.split, 2); eq('single count', r.stats.single, 1);
has('single warning', r.warnings.join(' '), 'single-token');

// separate middle + particles keep surname together
let s = n('Anna Maria de la Cruz', { middle: 'separate' });
eq('particle first', s.first, 'Anna'); eq('particle middle', s.middle, 'Maria'); eq('particle last', s.last, 'de la Cruz');
s = n('Ludwig van Beethoven', { middle: 'separate' });
eq('van middle empty', s.middle, ''); eq('van last', s.last, 'van Beethoven');
// with_first keeps middle with first, particle surname still intact
s = n('Anna Maria de la Cruz', { middle: 'with_first' });
eq('with_first first', s.first, 'Anna Maria'); eq('with_first last', s.last, 'de la Cruz');
s = n('Anna Maria Nguyen', { middle: 'with_first' });
eq('with_first plain', s.first + '|' + s.last, 'Anna Maria|Nguyen');

// titles and suffixes get their own columns, casing preserved
s = n('Dr. Anna McDonald PhD', {});
eq('title', s.title, 'Dr.'); eq('suffix', s.suffix, 'PhD');
eq('casing kept', s.first + ' ' + s.last, 'Anna McDonald');
has('title status', s.status.join(';'), 'title_removed');
s = n('John Smith Jr.', {});
eq('jr suffix', s.suffix, 'Jr.'); eq('jr last', s.last, 'Smith');
// weak credential that is also a surname is not stripped from a 2-token name
s = n('Anna Do', {});
eq('Do surname kept', s.last, 'Do'); eq('Do not suffix', s.suffix, '');
s = n('John Smith DO', {});
eq('DO suffix on 3 tokens', s.suffix, 'DO');

// comma formats
s = n('Smith, Anna Van', {});
eq('comma last', s.last, 'Smith'); eq('comma first', s.first, 'Anna'); eq('comma middle', s.middle, 'Van');
has('comma status', s.status.join(';'), 'comma_format');
s = n('John Smith, Jr.', {});
eq('comma suffix first', s.first, 'John'); eq('comma suffix last', s.last, 'Smith'); eq('comma suffix', s.suffix, 'Jr.');
s = n('Smith, John, Jr.', {});
eq('comma both last', s.last, 'Smith'); eq('comma both first', s.first, 'John'); eq('comma both suffix', s.suffix, 'Jr.');
s = n('Smith, Dr. Anna', {});
eq('comma title', s.title, 'Dr.'); eq('comma title first', s.first, 'Anna');

// family-first order (Vietnamese): first token is the family name
s = n('Nguyen Van Anna', { order: 'family_first', middle: 'separate' });
eq('family last', s.last, 'Nguyen'); eq('family middle', s.middle, 'Van'); eq('family first', s.first, 'Anna');
s = n('Nguyen Anna', { order: 'family_first' });
eq('family two tokens', s.last + '|' + s.first, 'Nguyen|Anna');

// initials flagged, hyphen/apostrophe untouched, blank/title-only honest
s = n('J. R. R. Tolkien', { middle: 'separate' });
eq('initial first', s.first, 'J.'); eq('initial middle', s.middle, 'R. R.'); eq('initial last', s.last, 'Tolkien');
has('initial flagged', s.status.join(';'), 'initial_first');
s = n("Mary-Jane O'Brien", {});
eq('hyphen first', s.first, 'Mary-Jane'); eq('apostrophe last', s.last, "O'Brien");
s = n('   ', {}); eq('blank status', s.status.join(';'), 'blank');
s = n('Dr.', {}); has('title only', s.status.join(';'), 'title_only'); eq('title only first', s.first, '');

// column auto-detect variants, explicit column, unknown column
r = x('email,Customer Name\nanna@example.com,Anna Nguyen\n', {});
has('auto customer name', r.output, 'Anna,'); eq('auto column name', r.stats.column, 'Customer Name');
r = x('a,b\nAnna Nguyen,x\n', { column: '1' });
has('column by number', r.output, ',Anna,,Nguyen,');
r = x('a,b\nAnna Nguyen,x\n', {});
eq('no name column empty', r.output, '');
has('no name column warns', r.warnings.join(' '), 'Headers seen: a, b');
r = x('full_name\nAnna Nguyen\n', { column: 'nope' });
eq('unknown column empty', r.output, '');
has('unknown column warns', r.warnings.join(' '), 'not found');

// semicolon file keeps delimiter; quoted comma name; ragged padded; BOM
r = x('full_name;city\nAnna Nguyen;Hanoi\nBen\n', {});
eq('semicolon delimiter', r.stats.delimiter, ';');
has('semicolon output', r.output, 'Anna Nguyen;Hanoi;;Anna;;Nguyen;;ok');
has('ragged warning', r.warnings.join(' '), 'ragged');
r = x('\uFEFFfull_name\n"Smith, Anna"\n', {});
has('quoted comma + bom', r.output, '"Smith, Anna",,Anna,,Smith,,comma_format');

// existing first_name header is not clobbered
r = x('full_name,first_name\nAnna Nguyen,Old\n', {});
has('collision renamed', r.output.split('\n')[0], 'first_name_split');

// no-header mode
r = x('Anna Nguyen\nBen\n', { header: false });
has('no header output', r.output, 'column_1,title,first_name');
has('no header single', r.output, 'Ben,,Ben,,,,single_name');

// empty input
r = x('   ', {});
eq('empty output', r.output, '');
has('empty warning', r.warnings.join(' '), 'Paste some CSV');

console.log(`name-split: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
