// Extracts the unique counter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'count-unique-values-in-csv.html'), 'utf8');
const m = html.match(/\/\* UNIQUE-START \*\/([\s\S]*?)\/\* UNIQUE-END \*\//);
if (!m) { console.log('FAIL no unique block'); process.exit(1); }
const U = new Function(m[1] + '; return MicroCsvUnique;')();
const x = U.countUnique;

// basic frequencies, blanks separate, share + first-seen row
let r = x('city\nHanoi\nHue\nHanoi\nDa Nang\n\n', { column: 'city' });
eq('basic output', r.output, 'value,count,share_percent,first_seen_row\nHanoi,2,40.00,1\nHue,1,20.00,2\nDa Nang,1,20.00,4\n');
eq('basic stats', r.stats.distinct + '/' + r.stats.blankCount + '/' + r.stats.singletonCount + '/' + r.stats.inputRows, '3/1/2/5');
eq('top', r.stats.topValue + 'x' + r.stats.topCount, 'Hanoix2');
eq('singletons', r.singletons.join(','), 'Hue,Da Nang');
has('blank warning', r.warnings.join(' '), 'reported separately');

// include blanks as a value on request
r = x('city\nHanoi\n\nHanoi\n', { column: 'city', includeBlanks: true });
eq('blanks included', r.output, 'value,count,share_percent,first_seen_row\nHanoi,2,66.67,1\n,1,33.33,\n');
eq('blanks distinct', r.stats.distinct, 2);

// exact text: 00123 never merges with 123
r = x('id\n00123\n123\n00123\n', { column: 'id' });
eq('leading zeros distinct', r.stats.distinct, 2);
has('leading zero row', r.output, '00123,2,66.67,1');

// case/space variants kept + reported; trim+case merges with first-seen spelling
r = x('city\nHanoi\nhanoi \nHUE\n', { column: 'city' });
eq('near kept distinct', r.stats.distinct, 3);
eq('near groups', r.stats.nearDuplicateGroups, 1);
has('near warning', r.warnings.join(' '), 'differ only by spaces or letter case');
r = x('city\nHanoi\nhanoi \nHUE\n', { column: 'city', trim: true, caseInsensitive: true });
eq('trim+case merges', r.output, 'value,count,share_percent,first_seen_row\nHanoi,2,66.67,1\nHUE,1,33.33,3\n');
eq('trim+case no near', r.stats.nearDuplicateGroups, 0);

// whitespace-only cell is blank only when trimming
r = x('city\nHanoi\n   \nHue\n', { column: 'city' });
eq('spaces are a value by default', r.stats.distinct + '/' + r.stats.blankCount, '3/0');
r = x('city\nHanoi\n   \nHue\n', { column: 'city', trim: true });
eq('spaces blank when trimmed', r.stats.distinct + '/' + r.stats.blankCount, '2/1');

// column by #n and case-insensitive name; unknown column lists what exists
r = x('city,status\nHanoi,paid\nHue,paid\nHanoi,pending\n', { column: '#2' });
eq('by position', r.stats.columnName + '/' + r.stats.distinct, 'status/2');
r = x('city,status\nHanoi,paid\n', { column: 'CITY' });
eq('by name any case', r.stats.columnName, 'city');
r = x('city,status\nHanoi,paid\n', { column: 'country' });
eq('unknown empty', r.output, '');
has('unknown lists columns', r.warnings.join(' '), 'city, status');

// all-columns summary when no column named
r = x('city,status\nHanoi,paid\nHue,paid\nHanoi,\n,pending\n', {});
eq('all mode', r.stats.mode, 'all');
eq('all output', r.output, 'column,distinct_values,blank_count,singleton_values,top_value,top_count,total_rows\ncity,2,1,1,Hanoi,2,4\nstatus,2,1,1,paid,2,4\n');

// sort orders
const sortCsv = 'v\nbanana\napple\nbanana\ncherry\napple\nbanana\n';
eq('sort count', x(sortCsv, { column: 'v' }).output.split('\n')[1], 'banana,3,50.00,1');
eq('sort value', x(sortCsv, { column: 'v', sort: 'value' }).output.split('\n').slice(1, 4).join('|'),
  'apple,2,33.33,2|banana,3,50.00,1|cherry,1,16.67,4');
eq('sort first', x(sortCsv, { column: 'v', sort: 'first' }).output.split('\n')[1], 'banana,3,50.00,1');

// semicolon file with quoted comma/newline; delimiter detected
r = x('city;note\nHanoi;"a,b"\nHue;"line1\nline2"\nHanoi;x\n', { column: 'city' });
eq('semicolon distinct', r.stats.distinct + '/' + r.stats.delimiter, '2/;');
has('semicolon count', r.output, 'Hanoi,2,66.67,1');

// quoted value containing comma is escaped back out
r = x('name\n"Smith, John"\n"Smith, John"\nAna\n', { column: 'name' });
has('quoted comma out', r.output, '"Smith, John",2,66.67,1');

// BOM + CRLF; ragged rows counted, missing cell blank
r = x('\uFEFFcity,status\r\nHanoi,paid\r\nHue\r\nHanoi,pending\r\n', { column: 'status' });
eq('bom crlf ragged', r.stats.distinct + '/' + r.stats.blankCount + '/' + r.stats.raggedRows, '2/1/1');
has('ragged warning', r.warnings.join(' '), 'missing cells were counted as blank');

// formula-like values guarded, plain text untouched; guard can be disabled
r = x('v\n=SUM(A1:A2)\n@handle\nplain\n', { column: 'v' });
has('formula guarded', r.output, "'=SUM(A1:A2),1,33.33,1");
has('at guarded', r.output, "'@handle,1,33.33,2");
r = x('v\n=SUM(A1:A2)\n', { column: 'v', guardFormula: false });
has('guard off', r.output, '=SUM(A1:A2),1,100.00,1');

// all-distinct warning for ID-like columns
r = x('id\nA-1\nA-2\nA-3\n', { column: 'id' });
has('all distinct warning', r.warnings.join(' '), 'Every row has a different value');

// no-header mode counts from the first row, columns by position
r = x('Hanoi,paid\nHue,paid\nHanoi,pending\n', { column: '#1', header: false });
eq('no header', r.stats.distinct + '/' + r.stats.inputRows, '2/3');

// empty / header-only handled honestly
r = x('', { column: 'city' });
eq('empty output', r.output, '');
has('empty warning', r.warnings.join(' '), 'empty');
r = x('city\n', { column: 'city' });
eq('header only', r.output, 'value,count,share_percent,first_seen_row\n');
eq('header only distinct', r.stats.distinct, 0);

// unclosed quote warned
r = x('city,note\nHanoi,"never closed\nHue,x\n', { column: 'city' });
has('unclosed warning', r.warnings.join(' '), 'never closed');

// columnsOf for the Show columns button
eq('columnsOf', U.columnsOf('city,status\nHanoi,paid\n', true).join(','), 'city,status');

// page hygiene: no innerHTML, sibling CTA + toolkit UTM present
eq('no innerHTML', html.includes('innerHTML'), false);
has('sibling CTA', html, 'extract-unique-values-from-csv.html?utm_source=seo');
has('toolkit UTM', html, 'utm_campaign=toolkit_count_unique_values_in_csv');
has('free in browser meta', html, 'free in your browser');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
