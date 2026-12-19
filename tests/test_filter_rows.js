// Extracts the row-filter tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'filter-csv-rows-online.html'), 'utf8');
const m = html.match(/\/\* FILTER-ROWS-START \*\/([\s\S]*?)\/\* FILTER-ROWS-END \*\//);
if (!m) { console.log('FAIL no filter-rows block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvFilter;')();
const x = T.filterRows;
const CSV = 'name,region,orders\nAna,Hanoi,12\nBen,Hue,3\nCid,hanoi,100\nDee,Hanoi,20\n';

// equals case-insensitive by default, header kept, 00123-style text untouched
let r = x(CSV, { conditions: [{ column: 'region', op: 'equals', value: 'Hanoi' }] });
eq('equals output', r.output, 'name,region,orders\nAna,Hanoi,12\nCid,hanoi,100\nDee,Hanoi,20\n');
eq('equals matched', r.stats.matched, 3); eq('equals removed', r.stats.removed, 1);
// case-sensitive
r = x(CSV, { conditions: [{ column: 'region', op: 'equals', value: 'Hanoi' }], caseSensitive: true });
eq('case sensitive matched', r.stats.matched, 2);
// numeric gt: 100 > 20 numerically (not alphabetically)
r = x(CSV, { conditions: [{ column: 'orders', op: 'gt', value: '20' }] });
eq('numeric gt', r.output, 'name,region,orders\nCid,hanoi,100\n');
// AND / OR of two conditions
r = x(CSV, { conditions: [
  { column: 'region', op: 'equals', value: 'Hanoi' },
  { column: 'orders', op: 'gt', value: '5' }], combine: 'and' });
eq('and matched', r.stats.matched, 3);
r = x(CSV, { conditions: [
  { column: 'region', op: 'equals', value: 'Hue' },
  { column: 'orders', op: 'gt', value: '50' }], combine: 'or' });
eq('or matched', r.stats.matched, 2);
// contains / starts / ends / not_equals
r = x('email\nana@example.com\nben@test.org\n', { conditions: [{ column: 'email', op: 'ends', value: '@example.com' }] });
eq('ends', r.stats.matched, 1);
r = x(CSV, { conditions: [{ column: 'name', op: 'contains', value: 'A' }] });
eq('contains ci', r.stats.matched, 1);
r = x(CSV, { conditions: [{ column: 'region', op: 'not_equals', value: 'Hanoi' }] });
eq('not_equals', r.stats.matched, 1);
// empty / not_empty; blank rows dropped and counted, not matched
r = x('name,note\nAna,\nBen,ok\n,\n', { conditions: [{ column: 'note', op: 'empty', value: '' }] });
eq('empty matched', r.stats.matched, 1); eq('blank counted', r.stats.blankRows, 1);
r = x('name,note\nAna,\nBen,ok\n', { conditions: [{ column: 'note', op: 'not_empty', value: '' }] });
eq('not_empty', r.stats.matched, 1);
// column by number and any-column
r = x(CSV, { conditions: [{ column: '2', op: 'equals', value: 'Hue' }] });
eq('column number', r.stats.matched, 1);
r = x(CSV, { conditions: [{ column: 'any', op: 'contains', value: 'hue' }] });
eq('any column', r.stats.matched, 1);
r = x(CSV, { conditions: [{ column: 'any', op: 'not_equals', value: 'Hanoi' }] });
eq('any not_equals needs all cells', r.stats.matched, 1); // only Ben,Hue,3
// regex + invalid regex rejected
r = x('code\nAB123\nCD45\n', { conditions: [{ column: 'code', op: 'regex', value: '^[A-Z]{2}\\d{3}$' }] });
eq('regex', r.stats.matched, 1);
r = x('code\nAB123\n', { conditions: [{ column: 'code', op: 'regex', value: '([' }] });
eq('bad regex empty', r.output, ''); has('bad regex warning', r.warnings.join(' '), 'Invalid regular expression');
// ISO date gt as text
r = x('name,joined\nAna,2026-01-05\nBen,2025-12-31\n', { conditions: [{ column: 'joined', op: 'gte', value: '2026-01-01' }] });
eq('iso date gte', r.stats.matched, 1);
// non-numeric cell vs numeric comparison: no match, counted
r = x('name,orders\nAna,many\nBen,9\n', { conditions: [{ column: 'orders', op: 'gt', value: '5' }] });
eq('non-numeric no match', r.stats.matched, 1); eq('non-numeric counted', r.stats.nonNumeric, 1);
// semicolon delimiter kept, quoted comma/newline survive
r = x('name;region\n"Ana, A";Hanoi\nBen;Hue\n', { conditions: [{ column: 'region', op: 'equals', value: 'Hanoi' }] });
eq('semicolon delim', r.stats.delimiter, ';'); has('quoted comma kept', r.output, 'Ana, A;Hanoi'); // semicolon file: comma needs no quoting
r = x('name,note\nAna,"line1\nline2"\nBen,ok\n', { conditions: [{ column: 'name', op: 'equals', value: 'Ana' }] });
has('quoted newline kept', r.output, 'Ana,"line1\nline2"');
// invert
r = x(CSV, { conditions: [{ column: 'region', op: 'equals', value: 'Hanoi' }], invert: true });
eq('invert', r.output, 'name,region,orders\nBen,Hue,3\n');
// no-header mode by column number
r = x('Ana,Hanoi\nBen,Hue\n', { header: false, conditions: [{ column: '2', op: 'equals', value: 'Hue' }] });
eq('no header', r.output, 'Ben,Hue\n');
// unknown column / no condition / empty input rejected with guidance
r = x(CSV, { conditions: [{ column: 'city', op: 'equals', value: 'Hanoi' }] });
eq('unknown column empty', r.output, ''); has('unknown column lists headers', r.warnings.join(' '), 'region');
r = x(CSV, { conditions: [] });
eq('no condition empty', r.output, '');
r = x('   \n', { conditions: [{ column: 'a', op: 'equals', value: 'b' }] });
eq('empty input empty', r.output, '');
// no match keeps header only + warning; ragged padded
r = x(CSV, { conditions: [{ column: 'region', op: 'equals', value: 'Nowhere' }] });
eq('no match header only', r.output, 'name,region,orders\n');
has('no match warning', r.warnings.join(' '), 'No rows matched');
r = x('name,region,orders\nAna,Hanoi\n', { conditions: [{ column: 'region', op: 'equals', value: 'Hanoi' }] });
eq('ragged padded', r.output, 'name,region,orders\nAna,Hanoi,\n');
has('ragged warning', r.warnings.join(' '), 'ragged');
// leading-zero IDs compared as exact text, never merged
r = x('id,name\n00123,Ana\n123,Ben\n', { conditions: [{ column: 'id', op: 'equals', value: '00123' }] });
eq('leading zero exact', r.output, 'id,name\n00123,Ana\n');

console.log(`filter-rows: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
