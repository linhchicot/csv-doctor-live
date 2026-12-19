// Extracts the find-and-replace tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-find-and-replace-online.html'), 'utf8');
const m = html.match(/\/\* FR-START \*\/([\s\S]*?)\/\* FR-END \*\//);
if (!m) { console.log('FAIL no FR block'); process.exit(1); }
const F = new Function(m[1] + '; return MicroCsvFindReplace;')();
const x = F.findReplace;

// guide example: case-insensitive, one column, headers untouched
let r = x('id,status,city\n1,pending,Hanoi\n2,Pending,Hue\n', { find: 'pending', replacement: 'paid', column: 'status' });
eq('guide example', r.output, 'id,status,city\n1,paid,Hanoi\n2,paid,Hue\n');
eq('count 2', r.stats.replacements, 2); eq('cells 2', r.stats.cellsChanged, 2); eq('rows 2', r.stats.rowsChanged, 2);
has('preview', r.stats.preview.join(' '), 'row 2 status');

// scope protects other columns containing same text
r = x('id,note,status\npending,pending order,pending\n', { find: 'pending', replacement: 'paid', column: 'status' });
eq('scope column only', r.output, 'id,note,status\npending,pending order,paid\n');
// all columns deliberate
r = x('id,note,status\npending,pending order,pending\n', { find: 'pending', replacement: 'paid', scope: 'all' });
eq('scope all', r.output, 'id,note,status\npaid,paid order,paid\n'); eq('all count', r.stats.replacements, 3);
// header never searched even in all scope
r = x('pending,status\npending,pending\n', { find: 'pending', replacement: 'paid', scope: 'all' });
eq('header untouched', r.output, 'pending,status\npaid,paid\n');

// literal dot does not match exampleXcom
r = x('email\na@example.com\nb@exampleXcom\n', { find: 'example.com', replacement: 'example.org', column: 'email' });
eq('literal dot', r.output, 'email\na@example.org\nb@exampleXcom\n'); eq('literal count', r.stats.replacements, 1);
// case-sensitive
r = x('status\nPending\npending\n', { find: 'pending', replacement: 'paid', column: 'status', caseSensitive: true });
eq('case sensitive', r.output, 'status\nPending\npaid\n');
// empty replacement deletes
r = x('code\nSKU-00123\nSKU-00456\n', { find: 'SKU-', replacement: '', column: 'code' });
eq('delete prefix keeps zeros', r.output, 'code\n00123\n00456\n');
// whole cell only
r = x('status\npending\npending review\n', { find: 'pending', replacement: 'paid', column: 'status', wholeCell: true });
eq('whole cell', r.output, 'status\npaid\npending review\n');
// multiple hits in one cell counted
r = x('note\naa aa aa\n', { find: 'aa', replacement: 'b', column: 'note' });
eq('multi hit', r.output, 'note\nb b b\n'); eq('multi count', r.stats.replacements, 3); eq('multi cells', r.stats.cellsChanged, 1);
// column by position + unknown column error lists columns
r = x('id,status\n1,pending\n', { find: 'pending', replacement: 'paid', column: '#2' });
eq('by position', r.output, 'id,status\n1,paid\n');
r = x('id,status\n1,pending\n', { find: 'pending', replacement: 'paid', column: 'nope' });
eq('unknown empty', r.output, ''); has('unknown lists', r.warnings.join(' '), 'id, status');
r = x('id,status\n1,pending\n', { find: 'pending', replacement: 'paid' });
eq('missing column empty', r.output, '');
// empty find / empty input rejected
eq('empty find', x('a\nb\n', { find: '', column: 'a' }).output, '');
eq('empty input', x('', { find: 'b', column: 'a' }).output, '');
// no match warns, output unchanged
r = x('status\npaid\n', { find: 'pending', replacement: 'x', column: 'status' });
eq('no match output', r.output, 'status\npaid\n'); has('no match warn', r.warnings.join(' '), 'No matches');
// regex opt-in with $1, and bad regex rejected
r = x('date\n2026-12-19\n', { find: '(\\d{4})-(\\d{2})-(\\d{2})', replacement: '$3/$2/$1', column: 'date', regex: true });
eq('regex $1', r.output, 'date\n19/12/2026\n');
r = x('a\nb\n', { find: '(', replacement: 'x', column: 'a', regex: true });
eq('bad regex empty', r.output, ''); has('bad regex warn', r.warnings.join(' '), 'does not compile');
// semicolon delimiter detected and kept; quoted comma/newline survive
r = x('id;note\n1;"a,b pending"\n', { find: 'pending', replacement: 'paid', column: 'note' });
eq('semicolon kept', r.output, 'id;note\n1;a,b paid\n'); // comma needs no quoting in a ;-file eq('delim ;', r.stats.delimiter, ';');
r = x('id,note\n1,"line1\npending here"\n', { find: 'pending', replacement: 'paid', column: 'note' });
eq('quoted newline', r.output, 'id,note\n1,"line1\npaid here"\n');
// BOM + CRLF
r = x('\uFEFFstatus\r\npending\r\n', { find: 'pending', replacement: 'paid', column: 'status' });
eq('bom crlf', r.output, 'status\npaid\n');
// ragged padded with warning
r = x('id,status,note\n1,pending\n', { find: 'pending', replacement: 'paid', column: 'status' });
eq('ragged padded', r.output, 'id,status,note\n1,paid,\n'); has('ragged warn', r.warnings.join(' '), 'ragged');
// formula guard default on, off exact; negative number not guarded
r = x('note\n=SUM(A1:A2)\n-5\n', { find: 'SUM', replacement: 'TOTAL', column: 'note' });
eq('formula guarded', r.output, "note\n'=TOTAL(A1:A2)\n-5\n"); eq('guarded count', r.stats.guarded, 1);
r = x('note\n=SUM(A1:A2)\n', { find: 'SUM', replacement: 'TOTAL', column: 'note', guardFormulas: false });
eq('guard off', r.output, 'note\n=TOTAL(A1:A2)\n');
// replacement containing delimiter gets quoted
r = x('city\nHanoi\n', { find: 'Hanoi', replacement: 'Ha Noi, VN', column: 'city' });
eq('repl comma quoted', r.output, 'city\n"Ha Noi, VN"\n');
// no-header mode searches first row too
r = x('pending,x\npending,y\n', { find: 'pending', replacement: 'paid', column: '#1', hasHeader: false });
eq('no header', r.output, 'paid,x\npaid,y\n');
// listColumns
eq('listColumns', F.listColumns('id,status\n1,pending\n', true).join('|'), '#1 id|#2 status');

console.log(pass + '/' + (pass + fail) + ' PASS');
process.exit(fail ? 1 : 0);
