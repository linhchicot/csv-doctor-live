// Extracts the delimiter converter shipped in both pages and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
for (const page of ['pipe-delimited-to-csv.html', 'csv-delimiter-converter.html']) {
  const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
  const m = html.match(/\/\* DELIMITER-CONVERTER-START \*\/([\s\S]*?)\/\* DELIMITER-CONVERTER-END \*\//);
  if (!m) { fail++; console.log('FAIL no converter block in', page); continue; }
  eq(page + ' widget present', String(html.includes('data-delimiter-converter')), 'true');
  eq(page + ' no innerHTML', String(html.includes('innerHTML')), 'false');
  const { delimConvert, delimDetect } = new Function(m[1] + '; return { delimConvert, delimDetect };')();
  eq(page + ' pipe basic, comma requoted',
     delimConvert('id|name|note\n7|Ana|paid, in full\n', '|', ',', true).output,
     'id,name,note\n7,Ana,"paid, in full"\n');
  eq(page + ' quoted pipe kept as text',
     delimConvert('id|note\n8|"uses a | b testing"\n', '|', ',', true).output,
     'id,note\n8,uses a | b testing\n');
  eq(page + ' trailing pipe column dropped',
     delimConvert('a|b|\n1|2|\n', '|', ',', true).output, 'a,b\n1,2\n');
  eq(page + ' trailing kept when checkbox off',
     delimConvert('a|b|\n1|2|\n', '|', ',', false).output, 'a,b,\n1,2,\n');
  eq(page + ' trailing not dropped if some row has data',
     delimConvert('a|b|\n1|2|x\n', '|', ',', true).output, 'a,b,\n1,2,x\n');
  eq(page + ' auto-detect pipe', delimDetect('a|b|c\n1,2|3|4\n'), '|');
  eq(page + ' auto-detect ignores quoted commas', delimDetect('"x,y,z"|b\n'), '|');
  eq(page + ' auto-detect semicolon', delimDetect('a;b;c\n'), ';');
  eq(page + ' auto-detect tab', delimDetect('a\tb\tc\n'), '\t');
  eq(page + ' comma to pipe, pipe in text quoted',
     delimConvert('a,b\n"x|y",2\n', ',', '|', true).output, 'a|b\n"x|y"|2\n');
  eq(page + ' comma to tab',
     delimConvert('a,b\n1,2\n', ',', '\t', true).output, 'a\tb\n1\t2\n');
  eq(page + ' quoted newline + doubled quote survive',
     delimConvert('a|b\n"l1\nl""2"|2\n', '|', ',', true).output, 'a,b\n"l1\nl""2",2\n');
  eq(page + ' BOM + CRLF', delimConvert('\uFEFFa|b\r\n1|2\r\n', '|', ',', true).output, 'a,b\n1,2\n');
  eq(page + ' ragged kept + counted',
     String(delimConvert('a|b|c\n1|2\n', '|', ',', true).ragged), '1');
  eq(page + ' empty input', delimConvert('', 'auto', ',', true).output, '');
  let threw = false;
  try { delimConvert('a|b\n"unclosed|2\n', '|', ',', true); } catch (e) { threw = true; }
  eq(page + ' unclosed quote throws', String(threw), 'true');
}
console.log(`delimiter converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
