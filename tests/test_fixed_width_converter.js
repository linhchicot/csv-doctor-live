// Extracts the fixed-width converter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-to-fixed-width-text.html'), 'utf8');
const m = html.match(/\/\* FIXED-WIDTH-START \*\/([\s\S]*?)\/\* FIXED-WIDTH-END \*\//);
if (!m) { console.log('FAIL no converter block'); process.exit(1); }
const F = new Function(m[1] + '; return MicroCsvFixedWidth;')();
const c = F.convertCsv;
const sample = 'id,name,amount\n1,Anna,1200\n7,Ben,95\n';

// auto widths: longest per column (name=4, amount=4, id=1), numbers right
let r = c(sample, { padNumeric: 'space' });
eq('auto widths spec', r.spec.map(s => s.width).join(','), '1,4,4');
eq('auto line 1', r.lines[0], '1Anna1200');
eq('auto line 2 text space-pad + numeric right space-pad', r.lines[1], '7Ben   95');
eq('auto all same length', r.stats.allSameLength, true);
eq('auto spec length', r.stats.specLength, 9);
eq('header excluded by default', r.stats.rows, 2);

// custom widths + zero-pad numeric (the page example)
r = c(sample, { widths: '4,10,8' });
eq('custom zero-pad line 1', r.lines[0], '0001Anna      00001200');
eq('custom zero-pad line 2', r.lines[1], '0007Ben       00000095');
eq('spec positions', r.spec.map(s => s.start + '-' + s.end).join(','), '1-4,5-14,15-22');
eq('ruler ones line', r.ruler.split('\n')[1], '1234567890123456789012');
eq('round-trip ok', r.stats.roundTripOk, true);

// leading-zero ID preserved, never parsed as number
r = c('id,name\n00123,Ana\n00456,Ben\n', { widths: '8,5' });
eq('leading-zero ID preserved + zero-padded as text', r.lines[0], '00000123Ana  ');
eq('leading-zero ID second row', r.lines[1].slice(0, 8), '00000456');

// negative zero-pad keeps sign first
r = c('n\n-12\n', { widths: '5' });
eq('negative zero-pad', r.lines[0], '-0012');

// over-length: flagged, NOT truncated, download blocked
r = c('id,name\n1,Alexander\n', { widths: '2,4' });
eq('over-length counted', r.stats.overLength, 1);
eq('over-length not truncated', r.lines[0], '01Alexander');
eq('over-length example detail', r.overLengthExamples[0].row + ':' + r.overLengthExamples[0].column + ':' + r.overLengthExamples[0].length + ':' + r.overLengthExamples[0].width, '2:2:9:4');
eq('download blocked when over-length untruncated', r.downloadBlocked, true);
eq('round-trip honestly fails when offsets shifted', r.stats.roundTripOk, false);

// truncate only on explicit opt-in
r = c('id,name\n1,Alexander\n', { widths: '2,4', truncate: true });
eq('truncate opt-in cuts to width', r.lines[0], '01Alex');
eq('truncated counted', r.stats.truncated, 1);
eq('download allowed after truncate opt-in', r.downloadBlocked, false);

// delimiter detection: semicolon, tab, pipe
eq('semicolon detected', c('id;name\n1;Ana\n', {}).stats.delimiter, ';');
eq('tab detected', c('id\tname\n1\tAna\n', {}).stats.delimiter, '\t');
eq('pipe detected', c('id|name\n1|Ana\n', {}).stats.delimiter, '|');
eq('semicolon values converted', c('id;name\n1;Ana\n', { widths: '3,3' }).lines[0], '001Ana');

// quoted comma + quoted newline replaced and counted
r = c('id,note\n1,"Ana, A"\n', { widths: '2,8' });
eq('quoted comma kept in one field', r.lines[0], '01Ana, A  ');
r = c('id,note\n1,"line1\nline2"\n2,ok\n', {});
eq('quoted newline replaced with space', /line1 line2/.test(r.lines[0]), true);
eq('quoted newline counted', r.stats.newlinesReplaced, 1);
eq('quoted newline stays one output line', r.stats.rows, 2);

// ragged + blank rows + BOM
r = c('\uFEFFid,name,city\n1,Ana\n\n2,Ben,Oslo\n', {});
eq('ragged counted', r.stats.ragged, 1);
eq('blank row skipped + counted', r.stats.blankSkipped, 1);
eq('BOM stripped from header name', r.spec[0].name, 'id');
eq('ragged row padded to spec length', r.lines.every(l => Array.from(l).length === r.stats.specLength), true);

// header include/exclude + auto width excludes header when excluded
r = c('identifier,x\n1,a\n', {});
eq('auto width ignores excluded header', r.spec[0].width, 1);
r = c('identifier,x\n1,a\n', { includeHeader: true });
eq('header included as first line', r.lines[0].startsWith('identifier'), true);
eq('auto width includes header when included', r.spec[0].width, 10);

// bad widths errors
eq('width count mismatch is error', typeof c(sample, { widths: '4,10' }).error, 'string');
eq('width count error states columns', /3 column/.test(c(sample, { widths: '4,10' }).error), true);
eq('zero width is error', typeof c(sample, { widths: '4,0,8' }).error, 'string');
eq('non-numeric width is error', typeof c(sample, { widths: '4,ten,8' }).error, 'string');
eq('decimal width is error', typeof c(sample, { widths: '4,1.5,8' }).error, 'string');

// empty / header-only errors
eq('empty input is error', typeof c('', {}).error, 'string');
eq('blank-only input is error', typeof c('\n\n', {}).error, 'string');
eq('header only (excluded) is error', typeof c('id,name\n', {}).error, 'string');

// alignment overrides
r = c('id,name\n1,Ana\n', { widths: '4,6', alignment: 'left', padNumeric: 'zero' });
eq('all-left: numeric space-padded right, not zero-padded', r.lines[0], '1   Ana   ');
r = c('id,name\n1,Ana\n', { widths: '4,6', alignment: 'right', padNumeric: 'space' });
eq('all-right space-pad', r.lines[0], '   1   Ana');

// unicode: code points counted (astral char = 1), round-trip slices cleanly
r = c('id,name\n1,A\u{1F600}b\n', {});
eq('unicode width counts code points', r.spec[1].width, 3);
eq('unicode round-trip ok', r.stats.roundTripOk, true);
r = c('id,name\n1,Åsa\n22,Bo\n', { widths: '3,5' });
eq('accented text space-padded by code points', r.lines[0], '001Åsa  ');

// round-trip slice reproduces padded originals at spec offsets
r = c(sample, { widths: '4,10,8' });
eq('slice at offsets = padded fields', r.lines.map(l =>
  r.spec.map(s => Array.from(l).slice(s.start - 1, s.end).join('')).join('|')).join(';'),
  '0001|Anna      |00001200;0007|Ben       |00000095');

console.log(pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
