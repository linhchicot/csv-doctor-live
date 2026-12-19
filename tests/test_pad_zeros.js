// Extracts the leading-zero padder shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'fix-leading-zeros-in-csv.html'), 'utf8');
const m = html.match(/\/\* PAD-ZEROS-START \*\/([\s\S]*?)\/\* PAD-ZEROS-END \*\//);
if (!m) { console.log('FAIL no padder block'); process.exit(1); }
const { padLeadingZeros } = new Function(m[1] + '; return { padLeadingZeros };')();

eq('basic pad by header', padLeadingZeros('name,zip\nAna,123\nBen,4567\nCid,89012\n', { column: 'zip', width: 5 }).output,
   'name,zip\nAna,00123\nBen,04567\nCid,89012\n');
eq('padded count', String(padLeadingZeros('zip\n123\n4567\n89012\n', { column: 'zip', width: 5 }).padded), '2');
eq('already padded untouched', padLeadingZeros('zip\n00123\n', { column: 'zip', width: 5 }).output, 'zip\n00123\n');
eq('over-length kept + counted', padLeadingZeros('zip\n123456\n', { column: 'zip', width: 5 }).output, 'zip\n123456\n');
eq('over-length count', String(padLeadingZeros('zip\n123456\n', { column: 'zip', width: 5 }).overLength), '1');
eq('non-digit kept', padLeadingZeros('id\nC01\n', { column: 'id', width: 5 }).output, 'id\nC01\n');
eq('non-digit count', String(padLeadingZeros('id\nC01\n', { column: 'id', width: 5 }).nonDigit), '1');
eq('blank kept + counted', String(padLeadingZeros('name,zip\nAna,\n', { column: 'zip', width: 5 }).blank), '1');
eq('collision 123 vs 00123 warned', String(padLeadingZeros('zip\n123\n00123\n', { column: 'zip', width: 5 }).collisions), '1');
eq('no collision distinct', String(padLeadingZeros('zip\n123\n124\n', { column: 'zip', width: 5 }).collisions), '0');
eq('column by number', padLeadingZeros('name,zip\nAna,123\n', { column: '2', width: 5 }).output, 'name,zip\nAna,00123\n');
eq('header case-insensitive', padLeadingZeros('ZIP\n123\n', { column: 'zip', width: 5 }).output, 'ZIP\n00123\n');
eq('no header mode', padLeadingZeros('123\n45\n', { column: '1', width: 5, hasHeader: false }).output, '00123\n00045\n');
eq('quoted comma preserved', padLeadingZeros('name,zip\n"Ana, A.",123\n', { column: 'zip', width: 5 }).output,
   'name,zip\n"Ana, A.",00123\n');
eq('quoted newline preserved', padLeadingZeros('note,zip\n"l1\nl2",123\n', { column: 'zip', width: 5 }).output,
   'note,zip\n"l1\nl2",00123\n');
eq('ragged counted + padded row', String(padLeadingZeros('name,zip\nAna\n', { column: 'zip', width: 5 }).ragged), '1');
eq('phone width 10', padLeadingZeros('phone\n901234567\n', { column: 'phone', width: 10 }).output, 'phone\n0901234567\n');
let t1 = false; try { padLeadingZeros('zip\n123\n', { column: 'nope', width: 5 }); } catch (e) { t1 = true; }
eq('unknown column throws', String(t1), 'true');
let t2 = false; try { padLeadingZeros('zip\n123\n', { column: 'zip', width: 0 }); } catch (e) { t2 = true; }
eq('bad width throws', String(t2), 'true');
let t3 = false; try { padLeadingZeros('zip\n"unclosed\n', { column: 'zip', width: 5 }); } catch (e) { t3 = true; }
eq('unclosed quote throws', String(t3), 'true');
eq('widget present', String(html.includes('data-pad-zeros')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`pad_zeros: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
