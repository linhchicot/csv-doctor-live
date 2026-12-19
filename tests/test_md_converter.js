// Extracts the converter functions shipped in both guide pages and tests them.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
for (const page of ['csv-to-markdown-table.html', 'markdown-table-to-csv.html']) {
  const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
  const m = html.match(/\/\* MD-CONVERTER-START \*\/([\s\S]*?)\/\* MD-CONVERTER-END \*\//);
  if (!m) { fail++; console.log('FAIL no converter block in', page); continue; }
  const { csvToMarkdown, markdownToCsv } = new Function(m[1] + '; return { csvToMarkdown, markdownToCsv };')();
  eq(page+' basic', csvToMarkdown('name,role\nAna,Admin\n').output,
     '| name | role |\n| --- | --- |\n| Ana | Admin |\n');
  eq(page+' numeric align', csvToMarkdown('item,qty\npens,12\npads,3\n').output,
     '| item | qty |\n| --- | ---: |\n| pens | 12 |\n| pads | 3 |\n');
  eq(page+' pipe escaped', csvToMarkdown('a\n"x|y"\n').output, '| a |\n| --- |\n| x\\|y |\n');
  eq(page+' quoted comma+newline', csvToMarkdown('name,note\n"Ana, A.","line1\nline2"\n').output,
     '| name | note |\n| --- | --- |\n| Ana, A. | line1<br>line2 |\n');
  eq(page+' ragged padded', csvToMarkdown('a,b\n1\n').output, '| a | b |\n| ---: | --- |\n| 1 |  |\n');
  eq(page+' ragged count', String(csvToMarkdown('a,b\n1\n').ragged), '1');
  eq(page+' md basic', markdownToCsv('| name | role |\n| --- | --- |\n| Ana | Admin |\n').output,
     'name,role\nAna,Admin\n');
  eq(page+' md align sep', markdownToCsv('| item | qty |\n| :--- | ---: |\n| pens | 12 |\n').output,
     'item,qty\npens,12\n');
  eq(page+' md escaped pipe', markdownToCsv('| a |\n| --- |\n| x\\|y |\n').output, 'a\nx|y\n');
  eq(page+' md no outer pipes', markdownToCsv('name | role\n--- | ---\nAna | Admin\n').output,
     'name,role\nAna,Admin\n');
  eq(page+' md bold/code stripped', markdownToCsv('| name | cmd |\n| --- | --- |\n| **Ana** | `ls` |\n').output,
     'name,cmd\nAna,ls\n');
  eq(page+' md comma quoted', markdownToCsv('| name |\n| --- |\n| Ana, A. |\n').output, 'name\n"Ana, A."\n');
  eq(page+' md prose skipped', String(markdownToCsv('intro text\n| a |\n| --- |\n| 1 |\n').skipped), '1');
  eq(page+' roundtrip', markdownToCsv(csvToMarkdown('name,qty\n"Ana, A.",12\n').output).output,
     'name,qty\n"Ana, A.",12\n');
  let threw = false; try { markdownToCsv('no pipes here\n'); } catch (e) { threw = true; }
  eq(page+' no-table throws', String(threw), 'true');
  let threw2 = false; try { csvToMarkdown('a\n"unclosed\n'); } catch (e) { threw2 = true; }
  eq(page+' unclosed throws', String(threw2), 'true');
  eq(page+' widget present', String(html.includes('data-md-converter')), 'true');
  eq(page+' no innerHTML', String(!html.includes('innerHTML')), 'true');
}
console.log(`md-converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
