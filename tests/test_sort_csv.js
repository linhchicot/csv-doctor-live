// Extracts the sorter tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'sort-csv-by-column-online.html'), 'utf8');
const m = html.match(/\/\* SORT-START \*\/([\s\S]*?)\/\* SORT-END \*\//);
if (!m) { console.log('FAIL no sort block'); process.exit(1); }
const S = new Function(m[1] + '; return MicroCsvSort;')();
const x = S.sortCsv;

// auto numeric: 100 after 20, header pinned, whole rows move
let r = x('name,score\nAna,100\nBen,20\nCara,9\n', { column: 'score' });
eq('numeric asc', r.output, 'name,score\nCara,9\nBen,20\nAna,100\n');
eq('type number', r.stats.typeUsed, 'number');
r = x('name,score\nAna,100\nBen,20\nCara,9\n', { column: 'score', direction: 'desc' });
eq('numeric desc', r.output, 'name,score\nAna,100\nBen,20\nCara,9\n');

// column by position and case-insensitive name; unknown column rejected with list
r = x('name,score\nAna,100\nBen,20\n', { column: '#2' });
eq('by position', r.output, 'name,score\nBen,20\nAna,100\n');
r = x('name,score\nAna,100\nBen,20\n', { column: 'SCORE' });
eq('case-insensitive name', r.output, 'name,score\nBen,20\nAna,100\n');
r = x('name,score\nAna,100\n', { column: 'nope' });
eq('unknown column empty', r.output, ''); has('unknown lists columns', r.warnings.join(' '), 'name, score');

// natural text: item2 before item10, case-insensitive
r = x('label\nitem10\nItem2\nitem1\n', {});
eq('natural text', r.output, 'label\nitem1\nItem2\nitem10\n');
eq('type text', r.stats.typeUsed, 'text');

// ISO dates chronological, incl. time; non-ISO in date mode goes last
r = x('event,when\nb,2026-12-19\n a,2026-01-05\n'.replace(' a', 'a'), { column: 'when' });
eq('iso date', r.output, 'event,when\na,2026-01-05\nb,2026-12-19\n');
eq('type date', r.stats.typeUsed, 'date');
r = x('event,when\nx,19/12/2026\ny,2026-01-05\n', { column: 'when', type: 'date' });
eq('non-iso last', r.output, 'event,when\ny,2026-01-05\nx,19/12/2026\n');
eq('invalid counted', r.stats.invalidKeys, 1);

// money / grouped / percent count as numbers, text preserved
r = x('item,price\na,"$1,200"\nb,$900\nc,"2,500"\n', { column: 'price' });
eq('money numeric', r.output, 'item,price\nb,$900\na,"$1,200"\nc,"2,500"\n');
r = x('item,share\na,45%\nb,9%\n', { column: 'share' });
eq('percent numeric', r.output, 'item,share\nb,9%\na,45%\n');

// blanks last by default even descending; blanks first on request
r = x('name,score\nAna,\nBen,20\nCara,9\n', { column: 'score', direction: 'desc' });
eq('blanks last desc', r.output, 'name,score\nBen,20\nCara,9\nAna,\n');
eq('blank counted', r.stats.blankKeys, 1);
r = x('name,score\nAna,\nBen,20\n', { column: 'score', blanks: 'first' });
eq('blanks first', r.output, 'name,score\nAna,\nBen,20\n');

// secondary column breaks ties with its own direction; full ties stable
r = x('team,name,score\nred,Ana,10\nblue,Ben,10\nred,Cara,10\n', { column: 'score', column2: 'team', direction2: 'desc' });
eq('secondary desc', r.output, 'team,name,score\nred,Ana,10\nred,Cara,10\nblue,Ben,10\n');
r = x('k,v\na,first\na,second\na,third\n', { column: 'k' });
eq('stable ties', r.output, 'k,v\na,first\na,second\na,third\n');

// leading zeros preserved; long IDs compared exactly, not via float
r = x('code\n00123\n00099\n', {});
eq('leading zeros kept', r.output, 'code\n00099\n00123\n');
r = x('id\n9007199254740993\n9007199254740992\n', {});
eq('bigint ids', r.output, 'id\n9007199254740992\n9007199254740993\n');

// mixed number+text: auto warns and uses text; forced number pushes text last
r = x('v\n10\nabc\n9\n', {});
has('mixed warning', r.warnings.join(' '), 'mixes numbers with text');
r = x('v\n10\nabc\n9\n', { type: 'number' });
eq('forced number', r.output, 'v\n9\n10\nabc\n');
eq('forced invalid counted', r.stats.invalidKeys, 1);

// delimiters detected and kept; quoted comma/newline survive; BOM/CRLF
r = x('name;score\nAna;100\nBen;20\n', { column: 'score' });
eq('semicolon kept', r.output, 'name;score\nBen;20\nAna;100\n');
r = x('name,note\n"Zed, Z","line1\nline2"\nAna,ok\n', { column: 'name' });
eq('quoted cells', r.output, 'name,note\nAna,ok\n"Zed, Z","line1\nline2"\n');
r = x('﻿name,score\r\nAna,100\r\nBen,20\r\n', { column: 'score' });
eq('bom crlf', r.output, 'name,score\nBen,20\nAna,100\n');

// ragged padded + counted; blank rows to the end; no-header mode
r = x('a,b,c\nx,2\ny,1,9\n', { column: 'b' });
eq('ragged padded', r.output, 'a,b,c\ny,1,9\nx,2,\n'); eq('ragged counted', r.stats.raggedRows, 1);
r = x('a,b\nx,2\n\ny,1\n', { column: 'b' });
eq('blank row end', r.output, 'a,b\ny,1\nx,2\n,\n'); eq('blank rows counted', r.stats.blankRows, 1);
r = x('Ana,100\nBen,20\n', { column: '#2', hasHeader: false });
eq('no header', r.output, 'Ben,20\nAna,100\n');

// formula guard on by default, plain negatives untouched, can disable
r = x('label,value\n=SUM(A1:A2),2\nplain,-5\n', { column: 'label' });
has('formula guarded', r.output, "'=SUM(A1:A2)"); has('negative plain', r.output, ',-5');
r = x('label\n=SUM(A1:A2)\n', { guardFormulas: false });
eq('guard off', r.output, 'label\n=SUM(A1:A2)\n');

// listColumns + empty input
eq('list columns', S.listColumns('name,score\nAna,1\n', true).join('|'), '#1 name|#2 score');
r = x('   \n', {});
eq('empty output', r.output, ''); has('empty warning', r.warnings.join(' '), 'empty');

console.log(`sort: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
