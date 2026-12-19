// Extracts the rename-columns tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'rename-csv-columns.html'), 'utf8');
const m = html.match(/\/\* RENAME-COLUMNS-START \*\/([\s\S]*?)\/\* RENAME-COLUMNS-END \*\//);
if (!m) { console.log('FAIL no rename-columns block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvRename;')();
const x = T.renameColumns;

// basic: typed names applied, blank keeps original, data untouched incl. leading zeros
let r = x('Email,First Name,code\nana@example.com,Ana,00123\n', ['email_address', '', '']);
eq('basic output', r.output, 'email_address,First Name,code\nana@example.com,Ana,00123\n');
eq('basic renamed', r.stats.renamed, 1); eq('basic rows', r.stats.rows, 1);

// snake_case all: spaces, punctuation, leading digit, blank header
r = x('First Name,Signup-Date,2026 Total,\nAna,2026-01-05,10,x\n', [], { snakeCase: true });
eq('snake output', r.output, 'first_name,signup_date,col_2026_total,column_4\nAna,2026-01-05,10,x\n');

// duplicate new names (case-insensitive) get suffix + warning, no silent collision
r = x('a,b,c\n1,2,3\n', ['id', 'ID', 'id']);
eq('dup output', r.output, 'id,ID_2,id_3\n1,2,3\n');
has('dup warning', r.warnings.join(' '), 'Duplicate header');

// blank original header named column_N with warning
r = x('name,\nAna,x\n', []);
eq('blank header output', r.output, 'name,column_2\nAna,x\n');
has('blank header warning', r.warnings.join(' '), 'blank header');

// formula-like new name guarded
r = x('a,b\n1,2\n', ['=SUM(A1:A2)', '@handle']);
has('formula guard', r.output, "'=SUM(A1:A2)");
has('formula warning', r.warnings.join(' '), 'formula');

// semicolon delimiter kept; quoted comma/newline in data survive; header with comma quoted
r = x('name;note\n"Ana, A";ok\n', ['full,name', '']);
eq('semicolon delim', r.stats.delimiter, ';');
has('comma needs no quoting in semicolon file', r.output, 'full,name;note\nAna, A;ok');
r = x('name,note\nAna,ok\n', ['full,name', '']);
has('quoted header in comma file', r.output, '"full,name",note');
r = x('name,note\nAna,"line1\nline2"\n', ['person', '']);
has('quoted newline kept', r.output, 'person,note\nAna,"line1\nline2"');

// ragged data row wider than header: extra column preserved + named, warning
r = x('a,b\n1,2,3\n', ['x']);
eq('ragged output', r.output, 'x,b,column_3\n1,2,3\n');
has('ragged warning', r.warnings.join(' '), 'ragged');

// BOM stripped; header only warns; extra names ignored with warning
r = x('\uFEFFa,b\n', ['x', 'y', 'z']);
eq('bom header only', r.output, 'x,y\n');
has('header only warning', r.warnings.join(' '), 'Header only');
has('extra names warning', r.warnings.join(' '), 'extra names were ignored');

// headersOf for the mapping UI, incl. width from ragged row
let h = T.headersOf('Email,First Name\nana@example.com,Ana,extra\n');
eq('headersOf', JSON.stringify(h.headers), JSON.stringify(['Email', 'First Name', '']));

// empty input rejected, nothing emitted
r = x('   \n', ['x']);
eq('empty output', r.output, '');
has('empty warning', r.warnings.join(' '), 'Paste some CSV');

console.log(`rename-columns: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
