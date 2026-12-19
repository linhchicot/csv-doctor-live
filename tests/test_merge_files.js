// Extracts the multi-file CSV merger shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 500))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'merge-csv-files-online.html'), 'utf8');
const m = html.match(/\/\* MERGE-START \*\/([\s\S]*?)\/\* MERGE-END \*\//);
if (!m) { console.log('FAIL no merge block'); process.exit(1); }
const M = new Function(m[1] + '; return MicroCsvMerge;')();
const x = M.mergeFiles;

// align by header name, not position; source column first
let r = x([
  { name: 'jan.csv', text: 'id,name,total\n00123,Ana,10\n' },
  { name: 'feb.csv', text: 'id,total,name\n00124,20,Ben\n' },
], { source: true });
eq('align by header', r.output, 'source_file,id,name,total\njan.csv,00123,Ana,10\nfeb.csv,00124,Ben,20\n');
eq('rows', r.stats.rowsIn + '/' + r.stats.rowsOut, '2/2');

// union: extra column joins, missing cells blank + warned
r = x([
  { name: 'a.csv', text: 'id,email\n1,a@x.io\n' },
  { name: 'b.csv', text: 'id,email,phone\n2,b@x.io,555\n' },
], {});
eq('union', r.output, 'id,email,phone\n1,a@x.io,\n2,b@x.io,555\n');
has('missing warned', r.warnings.join(' '), 'a.csv has no phone');
eq('perFile missing', r.stats.perFile[0].missing.join(','), 'phone');

// common mode drops non-shared, reports them
r = x([
  { name: 'a.csv', text: 'id,email\n1,a@x.io\n' },
  { name: 'b.csv', text: 'id,email,phone\n2,b@x.io,555\n' },
], { mode: 'common' });
eq('common', r.output, 'id,email\n1,a@x.io\n2,b@x.io\n');
has('common dropped warned', r.warnings.join(' '), 'dropped: phone');

// first-file mode
r = x([
  { name: 'a.csv', text: 'id,email\n1,a@x.io\n' },
  { name: 'b.csv', text: 'id,phone\n2,555\n' },
], { mode: 'first' });
eq('first mode', r.output, 'id,email\n1,a@x.io\n2,\n');
has('first dropped warned', r.warnings.join(' '), 'dropped columns not in a.csv: phone');

// no common column -> empty output + explanation, not a blank file pretending success
r = x([{ name: 'a.csv', text: 'id\n1\n' }, { name: 'b.csv', text: 'sku\n9\n' }], { mode: 'common' });
eq('no common empty', r.output, '');
has('no common warned', r.warnings.join(' '), 'No column is present in every file');

// case/space header variants merge into one column, reported
r = x([
  { name: 'a.csv', text: 'ID,Email\n1,a@x.io\n' },
  { name: 'b.csv', text: 'id, email \n2,b@x.io\n' },
], {});
eq('variant merge', r.output, 'ID,Email\n1,a@x.io\n2,b@x.io\n');
has('variant warned', r.warnings.join(' '), 'differ only by case or spaces');

// lookalike headers are NOT merged, only flagged
r = x([
  { name: 'a.csv', text: 'id,email\n1,a@x.io\n' },
  { name: 'b.csv', text: 'id,e-mail\n2,b@x.io\n' },
], {});
eq('lookalike kept separate', r.output, 'id,email,e-mail\n1,a@x.io,\n2,,b@x.io\n');
has('lookalike flagged', r.warnings.join(' '), 'were NOT merged');

// per-file delimiter detection: semicolon + tab files merge with comma file
r = x([
  { name: 'a.csv', text: 'id;name\n1;Ana\n' },
  { name: 'b.tsv', text: 'id\tname\n2\tBen\n' },
  { name: 'c.csv', text: 'id,name\n3,Cid\n' },
], {});
eq('mixed delimiters', r.output, 'id,name\n1,Ana\n2,Ben\n3,Cid\n');
eq('delims reported', r.stats.perFile.map(f => f.delimiter).join('|'), ';|\t|,');

// quoted comma/newline survive; BOM stripped
r = x([
  { name: 'a.csv', text: '\uFEFFid,note\n1,"hi, there"\n' },
  { name: 'b.csv', text: 'id,note\n2,"line1\nline2"\n' },
], {});
eq('quoted survive', r.output, 'id,note\n1,"hi, there"\n2,"line1\nline2"\n');

// duplicate + blank headers inside one file kept, named, warned
r = x([
  { name: 'a.csv', text: 'id,,id\n1,x,9\n' },
  { name: 'b.csv', text: 'id\n2\n' },
], {});
eq('dup/blank headers', r.output, 'id,column_2,id_2\n1,x,9\n2,,\n');
has('blank header warned', r.warnings.join(' '), 'blank header at position 2');
has('dup header warned', r.warnings.join(' '), 'duplicate header "id"');

// ragged: extra cells get column_N, short rows padded
r = x([
  { name: 'a.csv', text: 'id,name\n1,Ana,extra\n2\n' },
  { name: 'b.csv', text: 'id,name\n3,Ben\n' },
], {});
eq('ragged', r.output, 'id,name,column_3\n1,Ana,extra\n2,,\n3,Ben,\n');
has('ragged warned', r.warnings.join(' '), 'more cells than the header');

// blank rows skipped + counted; header-only file still contributes columns
r = x([
  { name: 'a.csv', text: 'id,name\n1,Ana\n\n,\n' },
  { name: 'b.csv', text: 'id,name,phone\n' },
], {});
eq('blank rows', r.output, 'id,name,phone\n1,Ana,\n');
eq('blank counted', r.stats.blankRows, 2);
has('header-only warned', r.warnings.join(' '), 'header only');

// dedupe opt-in compares data columns only (source differs, still a duplicate)
r = x([
  { name: 'a.csv', text: 'id,name\n1,Ana\n1,Ana\n' },
  { name: 'b.csv', text: 'id,name\n1,Ana\n2,Ben\n' },
], { source: true, dedupe: true });
eq('dedupe', r.output, 'source_file,id,name\n' + 'a.csv,1,Ana\nb.csv,2,Ben\n');
eq('dedupe counted', r.stats.duplicatesRemoved, 2);
// default keeps duplicates
r = x([{ name: 'a.csv', text: 'id\n1\n1\n' }, { name: 'b.csv', text: 'id\n1\n' }], {});
eq('no dedupe by default', r.stats.rowsOut, 3);

// source_file collision renamed
r = x([
  { name: 'a.csv', text: 'id,source_file\n1,x\n' },
  { name: 'b.csv', text: 'id,source_file\n2,y\n' },
], { source: true });
eq('source collision', r.output.split('\n')[0], 'source_file_2,id,source_file');
has('source collision warned', r.warnings.join(' '), 'origin column is named source_file_2');

// formula guard: =cmd guarded, plain negative number untouched
r = x([
  { name: 'a.csv', text: 'id,note\n1,=2+2\n2,-5\n' },
  { name: 'b.csv', text: 'id,note\n3,@handle\n' },
], { guard: true });
eq('guard', r.output, "id,note\n1,'=2+2\n2,-5\n3,'@handle\n");
eq('guard counted', r.stats.guarded, 2);

// no-header mode merges by position under column_N
r = x([
  { name: 'a.csv', text: '1,Ana\n' },
  { name: 'b.csv', text: '2,Ben,555\n' },
], { hasHeader: false });
eq('no header', r.output, 'column_1,column_2,column_3\n1,Ana,\n2,Ben,555\n');

// empty + single file handling
r = x([{ name: 'a.csv', text: '  \n' }], {});
eq('empty output', r.output, '');
has('empty warned', r.warnings.join(' '), 'empty file(s) skipped');
r = x([{ name: 'a.csv', text: 'id\n1\n' }], {});
eq('single output', r.output, 'id\n1\n');
has('single warned', r.warnings.join(' '), 'Only one file added');

// unclosed quote warned
r = x([{ name: 'a.csv', text: 'id,note\n1,"never closed\n' }, { name: 'b.csv', text: 'id,note\n2,ok\n' }], {});
has('unclosed warned', r.warnings.join(' '), 'never closed');

// page wiring present, no innerHTML in the shipped script
has('multi file input', html, 'data-mg-files type="file" multiple');
has('no-upload faq', html, 'Are my files uploaded anywhere?');
eq('no innerHTML', html.includes('innerHTML'), false);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
