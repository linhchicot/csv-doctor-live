// Tests dedupe-by-column leading-zero near-duplicate warning (00123 vs 123: warn, never merge).
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'tools', 'csv-dedupe-by-column.html'), 'utf8');
const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
if (!m) { console.log('FAIL no PURE block'); process.exit(1); }
const M = new Function(m[1] + '; return MicroCsvDedupe;')();
const run = (csv, opts) => M.dedupeByColumn(csv, Object.assign({ column: 'id' }, opts || {}));

let r = run('id,note\n00123,first\n123,second\n124,third\n');
eq('both kept', r.kept, 3); eq('none removed', r.removed, 0);
eq('one near group', r.nearDuplicates.length, 1);
eq('variants', r.nearDuplicates[0].variants.map(v => v.key).join(','), '00123,123');
eq('variant rows', r.nearDuplicates[0].variants.map(v => v.lines.join('+')).join(','), '2,3');

r = run('id\n007\n7\n07\n8\n');
eq('007/7/07 one group', r.nearDuplicates.length, 1);
eq('007/7/07 three variants', r.nearDuplicates[0].variants.length, 3);
eq('007/7/07 all kept', r.kept, 4);

r = run('id\n00123\n00123\n123\n');
eq('exact dup removed', r.removed, 1);
eq('exact+near warned', r.nearDuplicates.length, 1);
eq('exact lines tracked', r.nearDuplicates[0].variants[0].lines.join(','), '2,3');

r = run('id\n0\n00\n1\n');
eq('0 vs 00 warned', r.nearDuplicates.length, 1);
eq('0/00 kept', r.kept, 3);

r = run('id\nC01\nC1\n');
eq('alphanumeric not warned', r.nearDuplicates.length, 0);

r = run('id,note\n,blank one\n,blank two\n00123,x\n');
eq('blank kept', r.blankKept, 2);
eq('blank not warned', r.nearDuplicates.length, 0);

r = run('id,note\n00123,old\n123,new\n', { keep: 'last' });
eq('keep-last still warns', r.nearDuplicates.length, 1);
eq('keep-last both kept', r.kept, 2);

r = run('email,name\nanna@example.com,Anna\nANNA@example.com,Anna N.\n', { column: 'email' });
eq('email dedupe unchanged', r.removed, 1);
eq('email no near warning', r.nearDuplicates.length, 0);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
