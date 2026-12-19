// Extracts the dedupe tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'remove-duplicate-rows-csv-online.html'), 'utf8');
const m = html.match(/\/\* DEDUPE-START \*\/([\s\S]*?)\/\* DEDUPE-END \*\//);
if (!m) { console.log('FAIL no dedupe block'); process.exit(1); }
const D = new Function(m[1] + '; return MicroCsvDedupe;')();
const x = D.dedupeCsv;

// exact-row mode: identical rows dropped, differing rows kept, removed file auditable
let r = x('order_id,email,total\nA-101,ana@example.com,42\nA-101,ana@example.com,42\nA-102,ben@example.com,18\n', {});
eq('exact output', r.output, 'order_id,email,total\nA-101,ana@example.com,42\nA-102,ben@example.com,18\n');
eq('exact removed', r.removedOutput, 'order_id,email,total\nA-101,ana@example.com,42\n');
eq('exact stats', r.stats.removedRows + '/' + r.stats.duplicateGroups + '/' + r.stats.keptRows, '1/1/2');
eq('example rows', r.examples[0].removedRow + '/' + r.examples[0].keptRow, '2/1');

// leading zeros are text: 00123 never matches 123
r = x('id,v\n00123,a\n123,a\n00123,a\n', {});
eq('leading zero kept distinct', r.output, 'id,v\n00123,a\n123,a\n');
eq('leading zero removed 1', r.stats.removedRows, 1);

// key mode: one row per email even when other columns differ; keep first vs last position
r = x('email,name,total\nana@example.com,Ana,42\nana@example.com,Ana Corrected,43\nben@example.com,Ben,18\n', { keys: 'email' });
eq('key keep first', r.output, 'email,name,total\nana@example.com,Ana,42\nben@example.com,Ben,18\n');
r = x('email,name,total\nana@example.com,Ana,42\nben@example.com,Ben,18\nana@example.com,Ana Corrected,43\n', { keys: 'email', keep: 'last' });
eq('key keep last in place', r.output, 'email,name,total\nben@example.com,Ben,18\nana@example.com,Ana Corrected,43\n');
eq('keep last example', r.examples[0].removedRow + '/' + r.examples[0].keptRow, '1/3');

// composite key and #n addressing, case-insensitive header name
r = x('order_id,email\nA-1,ana@example.com\nA-1,ben@example.com\nA-1,ana@example.com\n', { keys: 'ORDER_ID, #2' });
eq('composite key', r.output, 'order_id,email\nA-1,ana@example.com\nA-1,ben@example.com\n');
eq('key names', r.stats.keyNames.join(','), 'order_id,email');

// blank keys never dedupe against each other
r = x('email,name\n,No Email One\n,No Email Two\nana@example.com,Ana\nana@example.com,Ana Again\n', { keys: 'email' });
eq('blank keys kept', r.output, 'email,name\n,No Email One\n,No Email Two\nana@example.com,Ana\n');
eq('blank key count', r.stats.blankKeyRows, 2);
has('blank key warning', r.warnings.join(' '), 'blank keys are never treated as duplicates');

// near-duplicates (case/space only) kept + reported; options make them duplicates
r = x('email,name\nAna@Example.com,Ana\nana@example.com ,Ana\n', { keys: 'email' });
eq('near kept both', r.stats.keptRows, 2);
eq('near group counted', r.stats.nearDuplicateGroups, 1);
has('near warning', r.warnings.join(' '), 'differ only by spaces or letter case');
r = x('email,name\nAna@Example.com,Ana\nana@example.com ,Ana\n', { keys: 'email', trimKeys: true, caseInsensitive: true });
eq('trim+case dedupes', r.output, 'email,name\nAna@Example.com,Ana\n');

// unknown key column rejected with the available list, no output
r = x('email,name\nana@example.com,Ana\n', { keys: 'phone' });
eq('unknown key empty', r.output, '');
has('unknown lists columns', r.warnings.join(' '), 'email, name');

// semicolon delimiter detected and preserved; quoted comma/newline survive
r = x('id;note\n1;"a,b"\n1;"a,b"\n2;"line1\nline2"\n', {});
eq('semicolon preserved', r.output, 'id;note\n1;a,b\n2;"line1\nline2"\n'); // comma needs no quoting in a ;-file
eq('delimiter stat', r.stats.delimiter, ';');

// blank rows removed by default, kept on request, counted separately
r = x('id,v\n1,a\n\n2,b\n\n', {});
eq('blanks removed', r.output, 'id,v\n1,a\n2,b\n');
eq('blank count', r.stats.blankRowsRemoved, 2);
eq('blanks not duplicates', r.stats.removedRows, 0);
r = x('id,v\n1,a\n\n2,b\n', { removeBlankRows: false });
eq('blanks kept on request', r.output, 'id,v\n1,a\n\n2,b\n');

// BOM + CRLF normalised; ragged rows warned and kept as-is
r = x('\uFEFFid,v\r\n1,a\r\n1,a\r\n2\r\n', {});
eq('bom crlf', r.output, 'id,v\n1,a\n2\n');
eq('ragged counted', r.stats.raggedRows, 1);

// formula-like cells guarded, plain negatives untouched; guard can be disabled
r = x('id,v\n1,=SUM(A1:A2)\n2,-5\n3,@handle\n', {});
eq('formula guarded', r.output, "id,v\n1,'=SUM(A1:A2)\n2,-5\n3,'@handle\n");
eq('guarded count', r.stats.guarded, 2);
r = x('id,v\n1,=SUM(A1:A2)\n', { guardFormula: false });
eq('guard off', r.output, 'id,v\n1,=SUM(A1:A2)\n');

// no-header mode dedupes from the first row, keys by position
r = x('a,1\na,1\nb,2\n', { header: false });
eq('no header', r.output, 'a,1\nb,2\n');
r = x('a,1\na,9\nb,2\n', { header: false, keys: '#1' });
eq('no header key', r.output, 'a,1\nb,2\n');

// empty / header-only input handled honestly
r = x('', {});
eq('empty output', r.output, '');
has('empty warning', r.warnings.join(' '), 'empty');
r = x('id,v\n', {});
eq('header only', r.output, 'id,v\n');
eq('header only kept', r.stats.keptRows, 0);

// unclosed quote warned
r = x('id,note\n1,"never closed\n2,x\n', {});
has('unclosed warning', r.warnings.join(' '), 'never closed');

// columnsOf for the Show columns button
eq('columnsOf', D.columnsOf('order_id,email,total\nA-1,a@b.c,1\n', true).join(','), 'order_id,email,total');

// page hygiene: no innerHTML, CTA + toolkit UTM present
eq('no innerHTML', html.includes('innerHTML'), false);
has('tool CTA', html, 'tools/duplicate-finder.html?utm_source=seo');
has('toolkit UTM', html, 'utm_campaign=toolkit_remove_duplicate_rows_csv_online');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
