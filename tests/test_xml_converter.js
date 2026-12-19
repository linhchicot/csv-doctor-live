// Extracts the XML converter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-to-xml-converter.html'), 'utf8');
const m = html.match(/\/\* XML-CONVERTER-START \*\/([\s\S]*?)\/\* XML-CONVERTER-END \*\//);
if (!m) { console.log('FAIL no converter block'); process.exit(1); }
const MicroCsvXml = new Function(m[1] + '; return MicroCsvXml;')();
const cvt = MicroCsvXml.convertCsvToXml;

eq('basic + leading-zero ID stays text',
  cvt('order_id,customer\n00101,Anna\n').xml.includes('<order_id>00101</order_id>'), true);
eq('ampersand and angle brackets escaped',
  cvt('note\n"Fish & Chips <large>"\n').xml.includes('Fish &amp; Chips &lt;large&gt;'), true);
eq('quotes escaped', cvt('note\n"say ""hi"""\n').xml.includes('say &quot;hi&quot;'), true);
eq('empty cell self-closing', cvt('a,b\n1,\n').xml.includes('<b/>'), true);
eq('header with space renamed + counted',
  String(cvt('first name,age\nAnna,30\n').tags[0]) + cvt('first name,age\nAnna,30\n').renamedTags, 'first_name1');
eq('duplicate headers made unique',
  cvt('email,email\na@x,b@x\n').tags.join(','), 'email,email_2');
eq('header starting with digit prefixed',
  /^[A-Za-z_]/.test(cvt('2024_sales,x\n10,2\n').tags[0]), true);
eq('xml-prefixed header renamed', /^xml/i.test(cvt('xmlData,x\n1,2\n').tags[0]), false);
eq('semicolon delimiter detected', cvt('a;b\n1;2\n').delimiter, ';');
eq('tab delimiter detected', cvt('a\tb\n1\t2\n').delimiter, '\t');
eq('quoted comma + newline one record',
  cvt('a,b\n"x,\ny",2\nBen,3\n').rowCount, 2);
eq('empty rows skipped + counted',
  String(cvt('a,b\n1,2\n,\n3,4\n').rowCount) + cvt('a,b\n1,2\n,\n3,4\n').skippedEmpty, '21');
eq('custom root/record', cvt('a\n1\n', { root: 'feed', record: 'item' }).xml.includes('<feed>') &&
  cvt('a\n1\n', { root: 'feed', record: 'item' }).xml.includes('<item>'), true);
eq('invalid root sanitised', cvt('a\n1\n', { root: 'my feed!' }).root, 'my_feed_');
eq('compact mode joins lines without newlines',
  cvt('a\n1\n', { pretty: false }).xml.trim().split('\n').length, 1);
eq('xml declaration present', cvt('a\n1\n').xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), true);
eq('control chars stripped', cvt('a\n"x\x01y"\n').xml.includes('\x01'), false);
eq('header only is error', typeof cvt('a,b\n').error, 'string');
eq('all-empty rows is error', typeof cvt('a,b\n,\n').error, 'string');
eq('bom stripped', cvt('\ufeffa,b\n1,2\n').tags[0], 'a');
eq('widget present', String(html.includes('data-xml-converter')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`xml_converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
