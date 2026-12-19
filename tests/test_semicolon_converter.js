// Extracts the converter functions shipped in both semicolon pages and tests them.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
for (const page of ['semicolon-csv-to-comma.html', 'semicolon-csv.html']) {
  const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
  const m = html.match(/\/\* SEMICOLON-CONVERTER-START \*\/([\s\S]*?)\/\* SEMICOLON-CONVERTER-END \*\//);
  if (!m) { fail++; console.log('FAIL no converter block in', page); continue; }
  eq(page + ' widget present', String(html.includes('data-semicolon-converter')), 'true');
  eq(page + ' no innerHTML', String(html.includes('innerHTML')), 'false');
  const { convertDelimiter } = new Function(m[1] + '; return { convertDelimiter };')();
  const S2C = 'semi-to-comma', C2S = 'comma-to-semi';
  eq(page + ' basic+decimal', convertDelimiter('product;price\nPen;12,50\n', S2C, true).output,
     'product,price\nPen,12.50\n');
  eq(page + ' thousands decimal', convertDelimiter('a;b\nx;1.234,56\n', S2C, true).output, 'a,b\nx,1234.56\n');
  eq(page + ' ambiguous 1.234 untouched', convertDelimiter('a;b\nx;1.234\n', S2C, true).output, 'a,b\nx,1.234\n');
  eq(page + ' decimals off keeps quoted', convertDelimiter('a;b\nx;12,50\n', S2C, false).output, 'a,b\nx,"12,50"\n');
  eq(page + ' quoted semicolon kept', convertDelimiter('a;b\n"x;y";2\n', S2C, true).output, 'a,b\nx;y,2\n');
  eq(page + ' quoted comma requoted', convertDelimiter('a;b\n"x,y";2\n', S2C, true).output, 'a,b\n"x,y",2\n');
  eq(page + ' quoted newline+doubled quote', convertDelimiter('a;b\n"l1\nl""2";2\n', S2C, true).output,
     'a,b\n"l1\nl""2",2\n');
  eq(page + ' negative decimal', convertDelimiter('a;b\nx;-3,25\n', S2C, true).output, 'a,b\nx,-3.25\n');
  eq(page + ' text with comma untouched', convertDelimiter('a;b\nx;hello, world\n', S2C, true).output,
     'a,b\nx,"hello, world"\n');
  eq(page + ' percent untouched', convertDelimiter('a;b\nx;12,5%\n', S2C, true).output, 'a,b\nx,"12,5%"\n');
  eq(page + ' decimals counted', String(convertDelimiter('a;b\nx;12,50\ny;1,00\n', S2C, true).decimals), '2');
  eq(page + ' ragged counted+kept', convertDelimiter('a;b;c\n1;2\n', S2C, true).output, 'a,b,c\n1,2\n');
  eq(page + ' ragged count', String(convertDelimiter('a;b;c\n1;2\n', S2C, true).ragged), '1');
  eq(page + ' BOM+CRLF', convertDelimiter('\uFEFFa;b\r\n1;2\r\n', S2C, true).output, 'a,b\n1,2\n');
  eq(page + ' blank lines dropped', convertDelimiter('a;b\n\n1;2\n', S2C, true).output, 'a,b\n1,2\n');
  eq(page + ' empty input', convertDelimiter('', S2C, true).output, '');
  eq(page + ' single col flagged', String(convertDelimiter('abc\ndef\n', S2C, true).singleCol), '2');
  eq(page + ' reverse basic+decimal', convertDelimiter('a,b\nx,12.50\n', C2S, true).output, 'a;b\nx;12,50\n');
  eq(page + ' reverse quoted semicolon', convertDelimiter('a,b\n"x;y",2\n', C2S, true).output, 'a;b\n"x;y";2\n');
  eq(page + ' reverse decimals off', convertDelimiter('a,b\nx,12.50\n', C2S, false).output, 'a;b\nx;12.50\n');
  eq(page + ' roundtrip', convertDelimiter(convertDelimiter('a;b\nx;12,50\n', S2C, true).output, C2S, true).output,
     'a;b\nx;12,50\n');
  let t = false; try { convertDelimiter('a;b\n"unclosed;2\n', S2C, true); } catch (e) { t = true; }
  eq(page + ' unclosed throws', String(t), 'true');
}
console.log(`semicolon converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
