// Extracts the CSV comparer shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'compare-two-csv-files.html'), 'utf8');
const m = html.match(/\/\* COMPARE-CSV-START \*\/([\s\S]*?)\/\* COMPARE-CSV-END \*\//);
if (!m) { console.log('FAIL no comparer block'); process.exit(1); }
const { compareCsv } = new Function(m[1] + '; return { compareCsv };')();

const oldCsv = 'id,city\n3,Hanoi\n7,Hanoi\n8,Hue\n';
const newCsv = 'id,city\n7,Hue\n8,Hue\n9,Danang\n';
const r = compareCsv(oldCsv, newCsv, { key: 'id' });
eq('added', String(r.added), '1');
eq('removed', String(r.removed), '1');
eq('changed', String(r.changed), '1');
eq('unchanged', String(r.unchanged), '1');
eq('changed field named', String(r.report.includes('7 (city: Hanoi -> Hue)')), 'true');
eq('arithmetic closes', String(r.unchanged + r.changed + r.removed), '3');
eq('identical files', String(compareCsv(oldCsv, oldCsv, { key: 'id' }).unchanged), '3');
eq('row order ignored', String(compareCsv(oldCsv, 'id,city\n8,Hue\n3,Hanoi\n7,Hanoi\n', { key: 'id' }).changed), '0');
eq('key by number', String(compareCsv(oldCsv, newCsv, { key: '1' }).added), '1');
eq('key case-insensitive', String(compareCsv('ID,city\n1,A\n', 'id,city\n1,B\n', { key: 'id' }).changed), '1');
const near = compareCsv('id,city\n00123,Hanoi\n', 'id,city\n123,Hanoi\n', { key: 'id' });
eq('near-key not matched added', String(near.added), '1');
eq('near-key flagged', String(near.nearKeys), '1');
eq('near-key warning text', String(near.report.includes('00123 (old) vs 123 (new)')), 'true');
eq('alphanumeric no near', String(compareCsv('id\nC01\n', 'id\nC1\n', { key: 'id' }).nearKeys), '0');
eq('semicolon auto-detect', String(compareCsv('id;city\n1;A\n', 'id;city\n1;B\n', { key: 'id' }).changed), '1');
eq('quoted comma value', String(compareCsv('id,name\n1,"Ana, A."\n', 'id,name\n1,"Ana, B."\n', { key: 'id' }).changed), '1');
const dup = compareCsv('id,city\n1,A\n1,B\n', 'id,city\n1,A\n', { key: 'id' });
eq('dup old counted', String(dup.dupOld), '1');
eq('dup first wins unchanged', String(dup.unchanged), '1');
eq('blank key skipped', String(compareCsv('id,city\n,A\n1,B\n', 'id,city\n1,B\n', { key: 'id' }).unchanged), '1');
eq('new column listed', String(compareCsv('id,city\n1,A\n', 'id,city,zip\n1,A,10000\n', { key: 'id' }).report.includes('Columns only in new: zip')), 'true');
eq('ragged padded', String(compareCsv('id,city\n1\n', 'id,city\n1,\n', { key: 'id' }).unchanged), '1');
let t1 = false; try { compareCsv(oldCsv, newCsv, { key: 'nope' }); } catch (e) { t1 = true; }
eq('unknown key throws', String(t1), 'true');
let t2 = false; try { compareCsv('', newCsv, { key: 'id' }); } catch (e) { t2 = true; }
eq('empty old throws', String(t2), 'true');
let t3 = false; try { compareCsv('id\n"unclosed\n', newCsv, { key: 'id' }); } catch (e) { t3 = true; }
eq('unclosed quote throws', String(t3), 'true');
eq('widget present', String(html.includes('data-compare-csv')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`compare_csv: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
