// Extracts the reorder-columns tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'reorder-csv-columns-online.html'), 'utf8');
const m = html.match(/\/\* REORDER-COLUMNS-START \*\/([\s\S]*?)\/\* REORDER-COLUMNS-END \*\//);
if (!m) { console.log('FAIL no reorder-columns block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvReorder;')();
const x = T.reorderColumns;

// basic reorder, leading zeros + quoted comma survive byte for byte
let r = x('phone,name,email,code\n0901,"Anna, A",anna@example.com,00123\n', ['email', 'name', 'phone', 'code']);
eq('basic', r.output, 'email,name,phone,code\nanna@example.com,"Anna, A",0901,00123\n');
eq('basic dropped', r.stats.dropped, 0); eq('basic rows', r.stats.rows, 1);

// unlisted dropped by default, kept at end with keepUnlisted
r = x('a,b,c\n1,2,3\n', ['c', 'a']);
eq('drop unlisted', r.output, 'c,a\n3,1\n'); eq('dropped count', r.stats.dropped, 1);
has('drop warning', r.warnings.join(' '), 'dropped');
r = x('a,b,c\n1,2,3\n', ['c'], { keepUnlisted: true });
eq('keep unlisted', r.output, 'c,a,b\n3,1,2\n'); eq('keep dropped', r.stats.dropped, 0);
has('keep warning', r.warnings.join(' '), 'kept at the end');

// unknown name becomes empty column in position (template wants a missing field)
r = x('name,email\nAnna,anna@example.com\n', ['email', 'company', 'name']);
eq('added empty', r.output, 'email,company,name\nanna@example.com,,Anna\n');
eq('added count', r.stats.added, 1); has('added warning', r.warnings.join(' '), 'empty column');

// duplicate headers match occurrences in order; #n picks exact column incl. blank
r = x('id,id,note\n001,002,x\n', ['note', 'id', 'id']);
eq('dup order', r.output, 'note,id,id\nx,001,002\n');
has('dup warning', r.warnings.join(' '), 'Duplicate header');
r = x('id,,note\n001,secret,x\n', ['#2', 'id']);
eq('position blank header', r.output, ',id\nsecret,001\n');
r = x('a,b\n1,2\n', ['#9', 'a']);
eq('out of range skipped', r.output, 'a\n1\n'); has('range warning', r.warnings.join(' '), 'out of range');

// listing same column twice copies it, with warning
r = x('a,b\n1,2\n', ['a', 'a', 'b']);
eq('copy column', r.output, 'a,a,b\n1,1,2\n'); has('copy warning', r.warnings.join(' '), 'more times than it appears');
r = x('a,b\n1,2\n', ['#1', '#1']);
eq('copy by position', r.output, 'a,a\n1,1\n'); has('copy pos warning', r.warnings.join(' '), 'copied');

// semicolon delimiter kept; quoted newline survives; header name with comma via exact match
r = x('name;note\n"Ana, A";ok\n', ['note', 'name']);
eq('semicolon', r.output, 'note;name\nok;Ana, A\n'); eq('semicolon delim', r.stats.delimiter, ';');
r = x('"full,name",note\n"Ana, A","line1\nline2"\n', ['note', 'full,name']);
has('comma header', r.output, 'note,"full,name"');
has('quoted newline', r.output, '"line1\nline2","Ana, A"');

// ragged row padded, extra column addressable by position; BOM; header only
r = x('a,b\n1,2,3\n', ['#3', 'a']);
eq('ragged', r.output, ',a\n3,1\n'); has('ragged warning', r.warnings.join(' '), 'ragged');
r = x('\uFEFFa,b\n', ['b', 'a']);
eq('bom header only', r.output, 'b,a\n'); has('header only warning', r.warnings.join(' '), 'Header only');

// empty order / empty input rejected, nothing emitted
r = x('a,b\n1,2\n', ['', '  ']);
eq('empty order output', r.output, ''); has('empty order warning', r.warnings.join(' '), 'at least one column');
r = x('   \n', ['a']);
eq('empty input output', r.output, ''); has('empty input warning', r.warnings.join(' '), 'Paste some CSV');

// headersOf incl. ragged width
let h = T.headersOf('phone,name\n0901,Anna,extra\n');
eq('headersOf', JSON.stringify(h.headers), JSON.stringify(['phone', 'name', '']));

console.log(`reorder-columns: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
