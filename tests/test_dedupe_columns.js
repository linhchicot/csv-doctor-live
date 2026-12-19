// Extracts the dedupe-columns tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 500))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'remove-duplicate-columns-csv.html'), 'utf8');
const m = html.match(/\/\* DEDUPE-COLUMNS-START \*\/([\s\S]*?)\/\* DEDUPE-COLUMNS-END \*\//);
if (!m) { console.log('FAIL no dedupe-columns block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvDedupeColumns;')();
const x = T.dedupeColumns;

// duplicate header keep first; leading zeros + quoted comma survive
let r = x('id,email,email,code\n1,"Anna, A","Anna, A",00123\n');
eq('basic', r.output, 'id,email,code\n1,"Anna, A",00123\n');
eq('basic dropped', r.stats.dropped.length, 1);
eq('basic cols', r.stats.columnsBefore + '>' + r.stats.columnsAfter, '4>3');

// case/space near-duplicate headers count; keep last keeps last position+values
r = x('id,Email, email ,status\n1,old@x.com,new@x.com,paid\n', { keep: 'last' });
eq('keep last', r.output, 'id," email ",status\n1,new@x.com,paid\n'); // space-padded header quoted so the padding survives
has('keep last diff warning', r.warnings.join(' '), 'disagrees with kept');

// differing duplicate reported with row numbers + blank counts, not silently dropped
r = x('email,email\nanna@x.com,anna@x.com\n,bea@x.com\ncy@x.com,cy2@x.com\n');
eq('diff output', r.output, 'email\nanna@x.com\n\ncy@x.com\n');
has('diff count', r.warnings.join(' '), 'disagrees with kept "email" (#1) in 2 of 3');
has('diff rows', r.warnings.join(' '), 'first at data row 2, 3');
has('diff blanks', r.warnings.join(' '), 'blanks: kept 1, dropped 0');

// blank headers never dropped by name
r = x('id,,note,\n1,a,x,b\n');
eq('blank headers kept', r.output, 'id,,note,\n1,a,x,b\n');
has('blank warning', r.warnings.join(' '), 'blank-header columns kept');

// identical content under different headers; 00123 vs 123 NOT identical
r = x('id,code,code_copy,code_num\n1,00123,00123,123\n2,00456,00456,456\n', { mode: 'content' });
eq('content', r.output, 'id,code,code_num\n1,00123,123\n2,00456,456\n');
has('content reason', r.stats.dropped[0].reason, 'identical contents to "code" (#2)');
// content mode keep last
r = x('a,b,c\n1,1,2\n3,3,4\n', { mode: 'content', keep: 'last' });
eq('content keep last', r.output, 'b,c\n1,2\n3,4\n');
// header-only: content dedupe skipped (everything would look identical)
r = x('a,b,c\n', { mode: 'content' });
eq('header only content', r.output, 'a,b,c\n');
has('header only warning', r.warnings.join(' '), 'identical-content dedupe skipped');
// single data row coincidence warned
r = x('a,b\npaid,paid\n', { mode: 'content' });
has('one row warning', r.warnings.join(' '), 'may be coincidence');
// all-blank identical columns in content mode, called out as blank
r = x('id,x,y\n1,,\n2,,\n', { mode: 'content' });
eq('blank content', r.output, 'id,x\n1,\n2,\n');
has('blank content warning', r.warnings.join(' '), 'entirely blank');

// either mode: header dup dropped first, then content dup of a kept column
r = x('email,email,backup\nanna@x.com,anna@x.com,anna@x.com\nbea@x.com,bea@x.com,bea@x.com\n', { mode: 'either' });
eq('either', r.output, 'email\nanna@x.com\nbea@x.com\n');
eq('either dropped', r.stats.dropped.length, 2);

// no duplicates: unchanged + said so; semicolon kept; ragged padded; BOM
r = x('a;b\n1;2\n');
eq('no dup semicolon', r.output, 'a;b\n1;2\n'); eq('delim', r.stats.delimiter, ';');
has('no dup warning', r.warnings.join(' '), 'No duplicate columns found');
r = x('\uFEFFa,a\n1,2,3\n');
eq('bom ragged', r.output, 'a,\n1,3\n'); has('ragged warning', r.warnings.join(' '), 'ragged');

// quoted newline cells compare exactly
r = x('note,note2\n"line1\nline2","line1\nline2"\n', { mode: 'content' });
eq('quoted newline content', r.output, 'note\n"line1\nline2"\n');

// empty input rejected
r = x('  \n');
eq('empty output', r.output, ''); has('empty warning', r.warnings.join(' '), 'Paste some CSV');

console.log(`dedupe-columns: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
