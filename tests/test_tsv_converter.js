// Extracts the converter functions shipped in both guide pages and tests them.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
for (const page of ['csv-to-tsv-converter.html', 'convert-tsv-to-csv.html']) {
  const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
  const m = html.match(/\/\* TSV-CONVERTER-START \*\/([\s\S]*?)\/\* TSV-CONVERTER-END \*\//);
  if (!m) { fail++; console.log('FAIL no converter block in', page); continue; }
  const { convertDelimited } = new Function(m[1] + '; return { convertDelimited };')();
  eq(page+' quoted comma', convertDelimited('name,city\n"Anna, A.",Hanoi\n', ',', '\t').output, 'name\tcity\nAnna, A.\tHanoi\n');
  eq(page+' escaped quote', convertDelimited('a\n"say ""hi"""\n', ',', '\t').output, 'a\n"say ""hi"""\n');
  eq(page+' quoted newline', convertDelimited('a,b\n"x\ny",2\n', ',', '\t').output, 'a\tb\n"x\ny"\t2\n');
  eq(page+' tsv comma quoting', convertDelimited('name\tnote\nAna\tlikes tea, coffee\n', '\t', ',').output, 'name,note\nAna,"likes tea, coffee"\n');
  eq(page+' crlf+bom', convertDelimited('﻿a,b\r\n1,2\r\n', ',', '\t').output, 'a\tb\n1\t2\n');
  eq(page+' no trailing newline', convertDelimited('a,b\n1,2', ',', '\t').output, 'a\tb\n1\t2\n');
  eq(page+' roundtrip', convertDelimited(convertDelimited('a,b\n"x,y",2\n', ',', '\t').output, '\t', ',').output, 'a,b\n"x,y",2\n');
  let threw = false; try { convertDelimited('a\n"unclosed\n', ',', '\t'); } catch (e) { threw = true; }
  eq(page+' unclosed throws', String(threw), 'true');
  eq(page+' widget present', String(html.includes('data-delim-converter')), 'true');
  eq(page+' no innerHTML', String(!html.includes('innerHTML')), 'true');
}
console.log(`tsv-converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
