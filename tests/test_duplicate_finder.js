// Tests the pure duplicate-finder logic shipped in tools/duplicate-finder.html,
// including the leading-zero near-duplicate warning (00123 vs 123: warn, never merge).
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'tools', 'duplicate-finder.html'), 'utf8');
const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
if (!m) { console.log('FAIL no PURE block'); process.exit(1); }
const MicroDup = new Function(m[1] + '; return MicroDup;')();

function run(csv, keyIdx) {
  const t = MicroDup.parseTable(csv);
  if (t.error) throw new Error(t.error);
  return MicroDup.findDuplicates(t.headers, t.rows, keyIdx || [0], {});
}

// 00123 vs 123: both kept, one near-duplicate group, no exact duplicate group.
let r = run('order_id,note\n00123,first\n123,second\n124,third\n');
eq('leading-zero both kept', r.kept.length, 3);
eq('leading-zero none removed', r.removed.length, 0);
eq('leading-zero no exact groups', r.groups.length, 0);
eq('leading-zero one near group', r.nearDuplicates.length, 1);
eq('leading-zero variants', r.nearDuplicates[0].variants.map(v => v.keyParts[0]).join(','), '00123,123');
eq('leading-zero variant rows', r.nearDuplicates[0].variants.map(v => v.lines.join('+')).join(','), '2,3');

// 007 vs 7 vs 07: one near group with three variants.
r = run('id\n007\n7\n07\n8\n');
eq('007/7/07 one near group', r.nearDuplicates.length, 1);
eq('007/7/07 three variants', r.nearDuplicates[0].variants.length, 3);
eq('007/7/07 all kept', r.kept.length, 4);

// Exact duplicates still dedupe and are not double-reported as near-duplicates.
r = run('id\n00123\n00123\n123\n');
eq('exact dup removed once', r.removed.length, 1);
eq('exact dup group present', r.groups.length, 1);
eq('exact+near still warned', r.nearDuplicates.length, 1);

// Non-numeric IDs that merely look similar are not near-duplicates.
r = run('id\nC01\nC1\nA00123\nA123\n');
eq('alphanumeric ids not near', r.nearDuplicates.length, 0);
eq('alphanumeric ids all kept', r.kept.length, 4);

// All-zero variants collide on "0".
r = run('id\n0\n00\n000\n');
eq('zero variants near group', r.nearDuplicates.length, 1);
eq('zero variants kept', r.kept.length, 3);

// Multi-column key: leading-zero difference in one part still warns.
r = run('order_id,region\n00123,EU\n123,EU\n123,US\n', [0, 1]);
eq('multi-key near group', r.nearDuplicates.length, 1);
eq('multi-key all kept', r.kept.length, 3);

// Blank keys untouched and never near-duplicates.
r = run('id,note\n,blank one\n,blank two\n00123,x\n');
eq('blank keys kept', r.kept.length, 3);
eq('blank keys counted', r.blankKeyRows, 2);
eq('blank keys not near', r.nearDuplicates.length, 0);

eq('warning copy shipped', String(html.includes('Near-duplicate warning')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`duplicate-finder: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
