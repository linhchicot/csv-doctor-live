// Extracts the NDJSON converter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'convert-csv-to-ndjson.html'), 'utf8');
const m = html.match(/\/\* NDJSON-CONVERTER-START \*\/([\s\S]*?)\/\* NDJSON-CONVERTER-END \*\//);
if (!m) { console.log('FAIL no converter block'); process.exit(1); }
const { csvToNdjson } = new Function(m[1] + '; return { csvToNdjson };')();

eq('basic typed + null', csvToNdjson('id,email,score\n1,anna@example.com,120\n2,ben@example.com,\n').output,
   '{"id":1,"email":"anna@example.com","score":120}\n{"id":2,"email":"ben@example.com","score":null}\n');
eq('leading zero stays text', csvToNdjson('id\n00123\n').output, '{"id":"00123"}\n');
eq('keptText counted', String(csvToNdjson('id,ref\n00123,1234567890123456\n').keptText), '2');
eq('long int stays text', csvToNdjson('id\n1234567890123456\n').output, '{"id":"1234567890123456"}\n');
eq('bool + negative + decimal', csvToNdjson('a,b,c\ntrue,-5,12.50\n').output, '{"a":true,"b":-5,"c":12.5}\n');
eq('zero is number', csvToNdjson('a\n0\n').output, '{"a":0}\n');
eq('untyped all strings', csvToNdjson('a,b\n12,\n', { typed: false }).output, '{"a":"12","b":""}\n');
eq('semicolon detected', csvToNdjson('id;name\n00123;Ana\n').output, '{"id":"00123","name":"Ana"}\n');
eq('tab detected', csvToNdjson('id\tname\n1\tAna\n').output, '{"id":1,"name":"Ana"}\n');
eq('quoted comma + newline one line', csvToNdjson('name,note\n"Ana, A.","l1\nl2"\n').output,
   '{"name":"Ana, A.","note":"l1\\nl2"}\n');
eq('dup header renamed', csvToNdjson('a,a\n1,2\n').output, '{"a":1,"a_2":2}\n');
eq('blank header named', csvToNdjson('a,\n1,2\n').output, '{"a":1,"column_2":2}\n');
eq('ragged missing null + counted', csvToNdjson('a,b\n1\n').output + csvToNdjson('a,b\n1\n').ragged,
   '{"a":1,"b":null}\n1');
eq('extra cells kept', csvToNdjson('a\n1,2\n').output, '{"a":1,"column_2":2}\n');
eq('header only empty', csvToNdjson('a,b\n').output, '');
eq('proto header stays key', csvToNdjson('__proto__,a\nx,1\n').output, '{"__proto__":"x","a":1}\n');
eq('bom stripped', csvToNdjson('\ufeffid\n1\n').output, '{"id":1}\n');
eq('every line parses', String(csvToNdjson('a,b\n"x""y",2\n').output.trim().split('\n')
   .every(l => { JSON.parse(l); return true; })), 'true');
let t1 = false; try { csvToNdjson('a\n"unclosed\n'); } catch (e) { t1 = true; }
eq('unclosed throws', String(t1), 'true');
eq('widget present', String(html.includes('data-ndjson-converter')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`ndjson_converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
