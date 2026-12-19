// Extracts the join tool shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'join-two-csv-files-by-id.html'), 'utf8');
const m = html.match(/\/\* JOIN-START \*\/([\s\S]*?)\/\* JOIN-END \*\//);
if (!m) { console.log('FAIL no JOIN block'); process.exit(1); }
const J = new Function(m[1] + '; return MicroCsvJoin;')();
const x = J.joinCsv;

// guide example, auto key detection
let r = x('sku,qty\nA-100,4\nA-200,1\n', 'sku,price\nA-100,12.50\nA-300,9.99\n', {});
eq('left join output', r.output, 'sku,qty,price\nA-100,4,12.50\nA-200,1,\n');
eq('matched', r.stats.matched, 1); eq('unmatchedLeft', r.stats.unmatchedLeft, 1);
eq('unmatchedRight', r.stats.unmatchedRight, 1); eq('auto key', r.stats.leftKey, 'sku');

// inner / right / full
r = x('sku,qty\nA-100,4\nA-200,1\n', 'sku,price\nA-100,12.50\nA-300,9.99\n', { type: 'inner' });
eq('inner', r.output, 'sku,qty,price\nA-100,4,12.50\n');
r = x('sku,qty\nA-100,4\nA-200,1\n', 'sku,price\nA-100,12.50\nA-300,9.99\n', { type: 'right' });
eq('right', r.output, 'sku,qty,price\nA-100,4,12.50\nA-300,,9.99\n');
r = x('sku,qty\nA-100,4\nA-200,1\n', 'sku,price\nA-100,12.50\nA-300,9.99\n', { type: 'full' });
eq('full rows', r.stats.outputRows, 3); has('full unmatched right', r.output, 'A-300,,9.99');

// different key names, explicit
r = x('order_id,customer_ref\n1,C9\n', 'customer_id,name\nC9,Ana\n', { leftKey: 'customer_ref', rightKey: 'customer_id' });
eq('diff key names', r.output, 'order_id,customer_ref,name\n1,C9,Ana\n');
// #n addressing
r = x('a,b\nX,1\n', 'c,d\nX,2\n', { leftKey: '#1', rightKey: '#1' });
eq('#n keys', r.output, 'a,b,d\nX,1,2\n');
// unknown key throws with headers listed
try { x('a,b\nX,1\n', 'a,c\nX,2\n', { leftKey: 'nope' }); eq('unknown key throws', 'no', 'yes'); }
catch (e) { has('unknown key msg', e.message, 'not found'); }

// duplicate right keys: first wins, counted
r = x('sku,qty\nA-100,4\n', 'sku,price\nA-100,12.50\nA-100,99.99\n', {});
eq('dup first wins', r.output, 'sku,qty,price\nA-100,4,12.50\n');
eq('dup counted', r.stats.duplicateRightKeys, 1);
has('dup warning', r.stats.warnings.join(' '), 'duplicate');

// exact text: 00123 != 123, near-miss warned
r = x('id,qty\n00123,4\n', 'id,price\n123,12.50\n', {});
eq('leading zeros no match', r.stats.matched, 0); eq('nearMiss', r.stats.nearMiss, 1);
has('nearMiss warning', r.stats.warnings.join(' '), '00123 vs 123');

// blank keys never match each other
r = x('sku,qty\n,4\nA-100,1\n', 'sku,price\n,12.50\nA-100,9.99\n', {});
eq('blank no match', r.output, 'sku,qty,price\n,4,\nA-100,1,9.99\n');
eq('blankLeft', r.stats.blankLeftKeys, 1); eq('blankRight', r.stats.blankRightKeys, 1);

// trim + case opt-ins only
r = x('sku,qty\n a-100 ,4\n', 'sku,price\nA-100,12.50\n', {});
eq('no trim/case by default', r.stats.matched, 0);
r = x('sku,qty\n a-100 ,4\n', 'sku,price\nA-100,12.50\n', { trimKeys: true, caseInsensitive: true });
eq('trim+case opt-in', r.stats.matched, 1);

// column name collision renamed _right
r = x('sku,name\nA-100,Widget\n', 'sku,name\nA-100,Widget Pro\n', {});
eq('collision rename', r.output, 'sku,name,name_right\nA-100,Widget,Widget Pro\n');

// semicolon right file, comma left; quoted comma/newline survive
r = x('sku,note\nA-100,"big, red"\n', 'sku;price\nA-100;12.50\n', {});
eq('mixed delimiters', r.output, 'sku,note,price\nA-100,"big, red",12.50\n');
r = x('sku,note\nA-100,"line1\nline2"\n', 'sku,price\nA-100,12.50\n', {});
has('quoted newline', r.output, '"line1\nline2",12.50');

// keep right key, formula guard, BOM, ragged
r = x('sku,qty\nA-100,4\n', 'sku,price\nA-100,12.50\n', { keepRightKey: true });
eq('keep right key', r.output, 'sku,qty,sku_right,price\nA-100,4,A-100,12.50\n');
r = x('sku,qty\nA-100,4\n', 'sku,note\nA-100,=SUM(A1:A9)\n', {});
has('formula guard', r.output, "'=SUM(A1:A9)");
r = x('sku,qty\nA-100,4\n', 'sku,note\nA-100,-5\n', {});
has('negative number unguarded', r.output, ',-5\n');
r = x('\uFEFFsku,qty\nA-100,4,extra\nA-200\n', 'sku,price\nA-100,12.50\nA-200,1.00\n', {});
eq('BOM+ragged', r.output, 'sku,qty,price\nA-100,4,12.50\nA-200,,1.00\n');
has('ragged warning', r.stats.warnings.join(' '), 'padded/trimmed');

// no shared header: falls back to first columns with warning
r = x('ref,qty\nA-100,4\n', 'code,price\nA-100,12.50\n', {});
eq('fallback first cols', r.stats.matched, 1);
has('fallback warning', r.stats.warnings.join(' '), 'No shared header');

// empty input throws
try { x('', 'a,b\n1,2\n', {}); eq('empty throws', 'no', 'yes'); }
catch (e) { has('empty msg', e.message, 'empty'); }

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
