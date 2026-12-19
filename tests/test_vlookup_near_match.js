// Tests the pure VLOOKUP-join logic in tools/csv-vlookup-join.html, including the
// leading-zero near-match warning (left 00123 vs right 123: warn, never auto-join).
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'tools', 'csv-vlookup-join.html'), 'utf8');
const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
if (!m) { console.log('FAIL no PURE block'); process.exit(1); }
const MicroCsvJoin = new Function(m[1] + '; return MicroCsvJoin;')();
const join = (l, r, o) => MicroCsvJoin.joinCsv(l, r, Object.assign({ leftKey: 'id', rightKey: 'id' }, o || {}));

// 00123 vs 123: unmatched, warned once, lookup columns stay blank.
let r = join('id,total\n00123,10\n124,20\n', 'id,name\n123,Anna\n124,Ben\n');
eq('near matched', r.matched, 1);
eq('near unmatched', r.unmatched, 1);
eq('near count', r.nearMatchCount, 1);
eq('near example', r.nearMatchExamples.map(e => e.left + ' vs ' + e.right).join(','), '00123 vs 123');
eq('near not auto-joined', r.rows[0][2], '');

// Reverse direction (left 123, right 00123) also warns.
r = join('id\n123\n', 'id,name\n00123,Anna\n');
eq('reverse near count', r.nearMatchCount, 1);
eq('reverse near example', r.nearMatchExamples[0].right, '00123');

// Exact match is not a near-match; repeated near rows count rows, dedupe examples.
r = join('id\n00123\n00123\n123\n', 'id,name\n123,Anna\n');
eq('exact matched', r.matched, 1);
eq('repeat near rows counted', r.nearMatchCount, 2);
eq('repeat near examples deduped', r.nearMatchExamples.length, 1);

// Alphanumeric IDs (C01 vs C1) and blanks never warn.
r = join('id,note\nC01,x\n,blank\n', 'id,name\nC1,Anna\n');
eq('alphanumeric no warn', r.nearMatchCount, 0);
eq('blank unmatched', r.unmatched, 2);

// All-zero variants warn (0 vs 00); inner mode still counts the warning.
r = join('id\n0\n5\n', 'id,name\n00,Zero\n5,Five\n', { mode: 'inner' });
eq('zero near count', r.nearMatchCount, 1);
eq('inner drops unmatched', r.rowCount, 1);

// No near key on the right: plain unmatched, no warning.
r = join('id\n999\n', 'id,name\n123,Anna\n');
eq('no near no warn', r.nearMatchCount, 0);
eq('no near examples empty', r.nearMatchExamples.length, 0);

console.log(`vlookup near-match: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
