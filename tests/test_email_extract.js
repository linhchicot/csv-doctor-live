// Extracts the email extractor shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
function has(name, hay, needle) {
  if (String(hay).includes(needle)) pass++; else { fail++; console.log('FAIL', name, 'missing', JSON.stringify(needle), 'in', JSON.stringify(String(hay).slice(0, 400))); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'extract-emails-from-csv.html'), 'utf8');
const m = html.match(/\/\* EMAIL-EXTRACT-START \*\/([\s\S]*?)\/\* EMAIL-EXTRACT-END \*\//);
if (!m) { console.log('FAIL no extractor block'); process.exit(1); }
const T = new Function(m[1] + '; return MicroCsvEmailExtract;')();
const x = T.extract;

// multiple per cell, quoted comma, dedupe case-insensitive, mailto
let r = x('name,notes\nAna,"Reach ana@example.com or ben@example.com after 5pm"\nBen,mailto:BEN@example.com\n', {});
eq('two per cell + dedupe', r.output, 'ana@example.com\nben@example.com\n');
eq('found', r.stats.found, 3); eq('dupes', r.stats.duplicates, 1); eq('rows', r.stats.rowsScanned, 2);

// column by name scans only that column
r = x('name,notes,backup\nAna,ana@example.com,other@example.com\n', { column: 'notes' });
eq('column by name', r.output, 'ana@example.com\n');
// column by number
r = x('ana@example.com,x\nben@example.com,y\n', { column: '1', header: false });
eq('column by number no header', r.output, 'ana@example.com\nben@example.com\n');
// unknown column warns with headers, empty output
r = x('name,notes\nAna,ana@example.com\n', { column: 'email' });
eq('unknown column empty', r.output, '');
has('unknown column warns', r.warnings.join(' '), 'Headers seen: name, notes');

// filename lookalike skipped + warned; obfuscated counted not guessed
r = x('notes\nlogo report@2x.png and ana [at] example.com and real@example.com\n', {});
eq('lookalike+obfuscated skipped', r.output, 'real@example.com\n');
eq('suspicious', r.stats.suspicious, 1); eq('obfuscated', r.stats.obfuscated, 1);
has('obfuscated warning', r.warnings.join(' '), 'not guessed');

// bad shapes rejected: double dot, leading dot, numeric TLD, hyphen label
r = x('notes\nana..x@example.com ana.@example.com ana@example.123 ana@-example.com ok@example.co.uk\n', {});
eq('bad shapes rejected', r.output, 'ok@example.co.uk\n');
eq('rejected counted', r.stats.rejected, 4);

// punctuation stuck to edges trimmed; plus addressing kept
r = x('notes\n"(ana+news@example.com)," <ben@example.com>.\n', {});
eq('edge punctuation', r.output, 'ana+news@example.com\nben@example.com\n');

// semicolon file + quoted newline cell still scanned
r = x('name;notes\nAna;"line one\nana@example.com"\n', {});
eq('semicolon detected', r.stats.delimiter, ';');
eq('quoted newline scanned', r.output, 'ana@example.com\n');

// source row CSV output (spreadsheet row numbers, header = 1)
r = x('name,notes\nAna,ana@example.com\nBen,ben@example.com ana@example.com\n', { includeSource: true });
eq('source csv', r.output, 'email,source_row\nana@example.com,2\nben@example.com,3\n');

// dedupe off keeps repeats
r = x('notes\nana@example.com\nANA@example.com\n', { dedupe: false });
eq('dedupe off', r.output, 'ana@example.com\nana@example.com\n');

// stray @ accounted in warning; BOM tolerated; empty input
r = x('\uFEFFnotes\nmeet @ noon, ana@example.com\n', {});
eq('bom ok', r.output, 'ana@example.com\n');
has('stray @ warning', r.warnings.join(' '), 'produced no address');
r = x('   ', {});
eq('empty output', r.output, '');
has('empty warning', r.warnings.join(' '), 'Paste some CSV');

console.log(`email-extract: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
